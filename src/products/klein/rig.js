import * as THREE from 'three';
import { createGlassMaterial } from '../../kit/materials.js';

export const TAU = Math.PI * 2;
export const A = 2.6;
export const SCALE = 0.1701;
export const TILT = Math.PI / 4;

const NU = 192;
const NV = 128;
const SIN_TILT = Math.sin(TILT);
const COS_TILT = Math.cos(TILT);

function components(u, v) {
  const uh = u * 0.5;
  const u2 = Math.cos(uh), u1 = Math.sin(uh);
  const v1 = Math.sin(v), v2 = Math.sin(2 * v);
  const R = A + u2 * v1 - u1 * v2;
  const Z = u1 * v1 + u2 * v2;
  const Ru = -0.5 * (u1 * v1 + u2 * v2);
  const Rv = u2 * Math.cos(v) - 2 * u1 * Math.cos(2 * v);
  const Zu = 0.5 * (u2 * v1 - u1 * v2);
  const Zv = u1 * Math.cos(v) + 2 * u2 * Math.cos(2 * v);
  return { R, Z, Ru, Rv, Zu, Zv };
}

function toSceneVector(x, y, z, out) {
  return out.set(
    x * SCALE,
    (z * COS_TILT - y * SIN_TILT) * SCALE,
    (z * SIN_TILT + y * COS_TILT) * SCALE,
  );
}

/** The figure-8 immersion, rotated into the dossier's y-up scene and scaled. */
export function surface(u, v, out = new THREE.Vector3()) {
  const { R, Z } = components(u, v);
  return toSceneVector(R * Math.cos(u), R * Math.sin(u), Z, out);
}

/** Analytic parameter tangents in scene coordinates. */
export function tangents(u, v, du = new THREE.Vector3(), dv = new THREE.Vector3()) {
  const { R, Z, Ru, Rv, Zu, Zv } = components(u, v);
  const cu = Math.cos(u), su = Math.sin(u);
  toSceneVector(Ru * cu - R * su, Ru * su + R * cu, Zu, du);
  toSceneVector(Rv * cu, Rv * su, Zv, dv);
  return { du, dv };
}

/** The analytic normal; the duplicated u seam deliberately has opposite normals. */
export function normalAt(u, v, out = new THREE.Vector3()) {
  const { du, dv } = tangents(u, v, _du, _dv);
  return out.crossVectors(du, dv).normalize();
}

export function areaElement(u, v) {
  const { du, dv } = tangents(u, v, _du, _dv);
  return _cross.crossVectors(du, dv).length();
}

function buildSurface() {
  const count = (NU + 1) * NV;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const index = new Uint32Array(NU * NV * 6);
  const xrayEdges = [];
  const xrayGrid = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let i = 0; i <= NU; i++) {
    const u = (TAU * i) / NU;
    for (let j = 0; j < NV; j++) {
      const v = (TAU * j) / NV;
      const k = i * NV + j;
      surface(u, v, p);
      normalAt(u, v, n);
      position[k * 3] = p.x;
      position[k * 3 + 1] = p.y;
      position[k * 3 + 2] = p.z;
      normal[k * 3] = n.x;
      normal[k * 3 + 1] = n.y;
      normal[k * 3 + 2] = n.z;
      uv[k * 2] = i / NU;
      uv[k * 2 + 1] = j / NV;
    }
  }

  let k = 0;
  for (let i = 0; i < NU; i++) {
    for (let j = 0; j < NV; j++) {
      const j1 = (j + 1) % NV;
      const a = i * NV + j;
      const b = (i + 1) * NV + j;
      const c = (i + 1) * NV + j1;
      const d = i * NV + j1;
      index[k++] = a; index[k++] = b; index[k++] = d;
      index[k++] = b; index[k++] = c; index[k++] = d;
      // Draw the parameter seam once and both sheets of the double curve.
      if (i === 0) xrayEdges.push(a, d);
      if (j === 0 || j === NV / 2) xrayEdges.push(a, b);
      if (i % (NU / 8) === 0) xrayGrid.push(a, d);
      if (j % (NV / 8) === 0) xrayGrid.push(a, b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  geometry.userData.xrayEdges = xrayEdges;
  geometry.userData.xrayGrid = xrayGrid;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = 'figure8-immersion';
  return geometry;
}

function tube(points, radius, material, segments, closed = true) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, closed), material);
}

function curveGroup(name, points, radius, solidMaterial, ghostMaterial, segments) {
  const group = new THREE.Group();
  group.name = name;
  const ghost = tube(points, radius * 1.75, ghostMaterial, segments);
  ghost.renderOrder = 2;
  const solid = tube(points, radius, solidMaterial, segments);
  solid.renderOrder = 3;
  group.add(ghost, solid);
  return group;
}

const _du = new THREE.Vector3();
const _dv = new THREE.Vector3();
const _cross = new THREE.Vector3();
const _n0 = normalAt(0, 0);

export function pathSample(phase) {
  const s = THREE.MathUtils.clamp(phase, 0, 1);
  const u = TAU * s;
  const p = surface(u, 0);
  const n = normalAt(u, 0);
  return {
    u,
    v: 0,
    x: p.x,
    y: p.y,
    z: p.z,
    radius: A * SCALE,
    nn: n.dot(_n0),
  };
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'klein-figure8';

  const mat = {
    glass: createGlassMaterial(),
    accent: new THREE.MeshStandardMaterial({
      color: 0xdf5a1e,
      roughness: 0.34,
      metalness: 0.12,
      emissive: new THREE.Color(0xdf5a1e),
      emissiveIntensity: 0.14,
    }),
    accentGhost: new THREE.MeshBasicMaterial({
      color: 0xdf5a1e,
      transparent: true,
      opacity: 0.2,
      depthTest: false,
      depthWrite: false,
    }),
    seam: new THREE.MeshStandardMaterial({
      color: 0x327e91,
      roughness: 0.4,
      metalness: 0.12,
      emissive: new THREE.Color(0x327e91),
      emissiveIntensity: 0.12,
    }),
    seamGhost: new THREE.MeshBasicMaterial({
      color: 0x327e91,
      transparent: true,
      opacity: 0.18,
      depthTest: false,
      depthWrite: false,
    }),
    bead: new THREE.MeshStandardMaterial({
      color: 0x242724,
      roughness: 0.25,
      metalness: 0.16,
      emissive: new THREE.Color(0xdf5a1e),
      emissiveIntensity: 0.5,
    }),
    plate: new THREE.MeshBasicMaterial({
      color: 0xdf5a1e,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
    trail: new THREE.LineBasicMaterial({
      color: 0xdf5a1e,
      transparent: true,
      opacity: 0.62,
    }),
  };

  const shell = new THREE.Mesh(buildSurface(), mat.glass);
  shell.name = 'surface';
  shell.castShadow = true;
  shell.receiveShadow = true;
  root.add(shell);

  const doublePoints = [];
  for (let i = 0; i < 192; i++) doublePoints.push(surface((TAU * i) / 192, 0));
  const crossing = curveGroup('double-curve', doublePoints, 0.0032, mat.accent, mat.accentGhost, 384);
  root.add(crossing);

  const seamPoints = [];
  for (let i = 0; i < 192; i++) seamPoints.push(surface(0, (TAU * i) / 192));
  const seam = curveGroup('lemniscate-seam', seamPoints, 0.0025, mat.seam, mat.seamGhost, 384);
  root.add(seam);

  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.014, 20, 14), mat.bead);
  bead.name = 'rider';
  bead.castShadow = false;
  root.add(bead);

  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.034, 0.034), mat.plate);
  plate.name = 'normal-indicator';
  plate.renderOrder = 4;
  root.add(plate);

  const trailCount = 180;
  const trailPositions = new Float32Array(trailCount * 3);
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trail = new THREE.Line(trailGeometry, mat.trail);
  trail.name = 'rider-trail';
  root.add(trail);

  const makeAnchor = (name, u, v) => {
    const anchor = new THREE.Object3D();
    anchor.name = name;
    surface(u, v, anchor.position);
    root.add(anchor);
    return anchor;
  };
  const doubleAnchor = makeAnchor('doubleAnchor', 0.82, 0);
  const seamAnchor = makeAnchor('seamAnchor', 0, 1.18);
  const foldAnchor = makeAnchor('foldAnchor', 0, Math.PI / 2);
  const riderAnchor = makeAnchor('riderAnchor', 0, 0);

  const _p = new THREE.Vector3();
  const _n = new THREE.Vector3();
  const _trailPoint = new THREE.Vector3();
  const _normalQ = new THREE.Quaternion();
  const _localZ = new THREE.Vector3(0, 0, 1);
  const _zero = new THREE.Vector3();

  function placeFrame(phase) {
    const s = THREE.MathUtils.clamp(phase, 0, 1);
    const u = TAU * s;
    surface(u, 0, _p);
    normalAt(u, 0, _n);
    bead.position.copy(_p).addScaledVector(_n, 0.006);
    plate.position.copy(_p).addScaledVector(_n, 0.003);
    _normalQ.setFromUnitVectors(_localZ, _n);
    plate.quaternion.copy(_normalQ);
    riderAnchor.position.copy(_p);
    return { p: _p, n: _n };
  }

  function setTrail(phase) {
    const s = THREE.MathUtils.clamp(phase, 0, 1);
    const count = Math.max(2, Math.ceil(s * (trailCount - 1)) + 1);
    for (let i = 0; i < count; i++) {
      const u = TAU * s * (i / (count - 1));
      surface(u, 0, _trailPoint);
      normalAt(u, 0, _n);
      _trailPoint.addScaledVector(_n, 0.008);
      const k = i * 3;
      trailPositions[k] = _trailPoint.x;
      trailPositions[k + 1] = _trailPoint.y;
      trailPositions[k + 2] = _trailPoint.z;
    }
    trailGeometry.attributes.position.needsUpdate = true;
    trailGeometry.setDrawRange(0, count);
  }

  const box = shell.geometry.boundingBox;
  const bounds = {
    top: box.max.y,
    bottom: box.min.y,
    halfW: Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)),
  };

  let action = 'double';
  function setAction(kind) {
    if (kind !== 'full' && kind !== 'double' && kind !== 'seam') return action;
    action = kind;
    crossing.visible = kind === 'double';
    seam.visible = kind === 'seam';
    bead.visible = kind === 'double';
    plate.visible = kind === 'double';
    trail.visible = kind === 'double';
    return action;
  }

  const body = {
    A,
    scale: SCALE,
    arcTotal: TAU * A * SCALE,
    arcAt: (phase) => THREE.MathUtils.clamp(phase, 0, 1) * TAU * A * SCALE,
    placeFrame,
    setTrail,
    setAction,
    get action() { return action; },
    get crossingCount() { return doublePoints.length; },
    shell,
    crossing,
    seam,
    bead,
    plate,
    trail,
  };

  placeFrame(0);
  setTrail(0);
  setAction(action);

  return {
    root,
    bounds,
    parts: [],
    joints: [doubleAnchor, seamAnchor, foldAnchor, riderAnchor],
    mat,
    body,
  };
}
