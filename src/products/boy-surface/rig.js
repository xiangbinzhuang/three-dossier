import * as THREE from 'three';
import { ShaderChunk } from 'three';
import { createGlassMaterial } from '../../kit/materials.js';

export const TAU = Math.PI * 2;
export const SCALE = 0.34;
export const POLE_RADIUS = Math.cbrt((3 - Math.sqrt(5)) / 2);

const SQ5 = Math.sqrt(5);
const NU = 192;
const NV = 864;
const RIM_STEPS = 512;
const SHADER_DOT_NL = 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );';
const PHYSICAL_INCLUDE = '#include <lights_physical_pars_fragment>';

const cadd = (a, b) => [a[0] + b[0], a[1] + b[1]];
const csub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cscale = (a, k) => [a[0] * k, a[1] * k];
const cmul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a, b) => {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
};
const cpow = (a, n) => {
  let result = [1, 0];
  let base = a;
  for (let k = n; k > 0; k >>= 1) {
    if (k & 1) result = cmul(result, base);
    base = cmul(base, base);
  }
  return result;
};
const timesI = (a) => [-a[1], a[0]];
const minusTimesI = (a) => [a[1], -a[0]];

function mapPoint(p, out) {
  return out.set(p[0] * SCALE, p[2] * SCALE, p[1] * SCALE);
}

function mapVector(p, out) {
  return out.set(p[0] * SCALE, p[2] * SCALE, p[1] * SCALE);
}

function evaluate(x, y) {
  const w = [x, y];
  const w2 = cpow(w, 2);
  const w3 = cmul(w2, w);
  const w4 = cmul(w2, w2);
  const w5 = cmul(w4, w);
  const w6 = cmul(w3, w3);
  const D = cadd(cadd(w6, cscale(w3, SQ5)), [-1, 0]);
  const den = D[0] * D[0] + D[1] * D[1];

  if (den < 1e-28) return { p: [0, 0, 0], px: null, py: null, singular: true };

  const Dp = cadd(cscale(w5, 6), cscale(w2, 3 * SQ5));
  const n1 = csub(w, w5);
  const n2 = cadd(w, w5);
  const n3 = cadd([1, 0], w6);
  const n1p = csub([1, 0], cscale(w4, 5));
  const n2p = cadd([1, 0], cscale(w4, 5));
  const n3p = cscale(w5, 6);
  const D2 = cmul(D, D);
  const h1 = cdiv(n1, D);
  const h2 = cdiv(n2, D);
  const h3 = cdiv(n3, D);
  const dh1 = cdiv(csub(cmul(n1p, D), cmul(n1, Dp)), D2);
  const dh2 = cdiv(csub(cmul(n2p, D), cmul(n2, Dp)), D2);
  const dh3 = cdiv(csub(cmul(n3p, D), cmul(n3, Dp)), D2);

  const g = [-1.5 * h1[1], -1.5 * h2[0], h3[1] - 0.5];
  const g2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
  const p = [g[0] / g2, g[1] / g2, g[2] / g2];
  const gx = [-1.5 * dh1[1], -1.5 * dh2[0], dh3[1]];
  const gy = [-1.5 * dh1[0], 1.5 * dh2[1], dh3[0]];
  const projectDerivative = (dg) => {
    const dot = g[0] * dg[0] + g[1] * dg[1] + g[2] * dg[2];
    return dg.map((value, i) => (value * g2 - 2 * g[i] * dot) / (g2 * g2));
  };
  return { p, px: projectDerivative(gx), py: projectDerivative(gy), singular: false };
}

/** Bryant–Kusner parametrisation, with the mathematical z axis mapped to scene y. */
export function surface(r, v, out = new THREE.Vector3()) {
  const result = evaluate(r * Math.cos(v), r * Math.sin(v));
  return mapPoint(result.p, out);
}

/** Analytic unit normal from the Cartesian parameter derivatives. */
export function normalAt(r, v, out = new THREE.Vector3()) {
  let result = evaluate(r * Math.cos(v), r * Math.sin(v));
  if (result.singular) {
    result = evaluate((r - 1e-5) * Math.cos(v), (r - 1e-5) * Math.sin(v));
  }
  mapVector(result.px, _px);
  mapVector(result.py, _py);
  return out.crossVectors(_px, _py).normalize();
}

export function areaElement(r, v) {
  let result = evaluate(r * Math.cos(v), r * Math.sin(v));
  if (result.singular) result = evaluate((r - 1e-5) * Math.cos(v), (r - 1e-5) * Math.sin(v));
  mapVector(result.px, _px);
  mapVector(result.py, _py);
  return _cross.crossVectors(_px, _py).length();
}

function buildSurface() {
  const radialRings = Array.from({ length: NU }, (_, i) => (i + 1) / NU);
  radialRings.push(POLE_RADIUS);
  radialRings.sort((a, b) => a - b);
  const ringCount = radialRings.length;
  const vertexCount = 1 + ringCount * NV;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array((6 * ringCount - 3) * NV);
  const xrayEdges = [];
  const xrayGrid = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  surface(0, 0, p);
  normalAt(0, 0, n);
  positions[0] = p.x; positions[1] = p.y; positions[2] = p.z;
  normals[0] = n.x; normals[1] = n.y; normals[2] = n.z;

  for (let i = 0; i < ringCount; i++) {
    const r = radialRings[i];
    for (let j = 0; j < NV; j++) {
      const v = (TAU * j) / NV;
      const k = 1 + i * NV + j;
      surface(r, v, p);
      normalAt(r, v, n);
      positions[k * 3] = p.x;
      positions[k * 3 + 1] = p.y;
      positions[k * 3 + 2] = p.z;
      normals[k * 3] = n.x;
      normals[k * 3 + 1] = n.y;
      normals[k * 3 + 2] = n.z;
      uvs[k * 2] = (r + 1) * 0.5;
      uvs[k * 2 + 1] = j / NV;
    }
  }

  let k = 0;
  for (let j = 0; j < NV; j++) {
    const j1 = (j + 1) % NV;
    indices[k++] = 0;
    indices[k++] = 1 + j;
    indices[k++] = 1 + j1;
    if (j % (NV / 12) === 0) xrayGrid.push(0, 1 + j);
  }
  for (let i = 1; i < ringCount; i++) {
    const inner = 1 + (i - 1) * NV;
    const outer = 1 + i * NV;
    const ring = radialRings[i];
    const showRing = Math.abs(ring * 6 - Math.round(ring * 6)) < 1e-8;
    for (let j = 0; j < NV; j++) {
      const j1 = (j + 1) % NV;
      const a = inner + j;
      const b = outer + j;
      const c = outer + j1;
      const d = inner + j1;
      indices[k++] = a; indices[k++] = b; indices[k++] = d;
      indices[k++] = b; indices[k++] = c; indices[k++] = d;
      // Antipodal rim points describe the same physical curve twice.
      if (ring === 1 && j < NV / 2) xrayEdges.push(b, c);
      if (j % (NV / 12) === 0) xrayGrid.push(a, b);
      if (showRing && (ring < 1 || j < NV / 2)) xrayGrid.push(b, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.userData.xrayEdges = xrayEdges;
  geometry.userData.xrayGrid = xrayGrid;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = 'boy-surface-projective-disk';
  return geometry;
}

function surfaceMaterial() {
  const material = createGlassMaterial({
    color: 0x638d98,
    opacity: 0.55,
    roughness: 0.12,
    envMapIntensity: 0.8,
    clearcoat: 0.8,
    clearcoatRoughness: 0.06,
    specularIntensity: 0.75,
    emissive: 0x46656b,
    emissiveIntensity: 0.15,
  });
  material.onBeforeCompile = (shader) => {
    const physicalChunk = ShaderChunk.lights_physical_pars_fragment;
    if (!physicalChunk.includes(SHADER_DOT_NL)) {
      throw new Error('Boy surface shader patch target dotNL was not found');
    }
    if (!shader.fragmentShader.includes(PHYSICAL_INCLUDE)) {
      throw new Error('Boy surface shader include lights_physical_pars_fragment was not found');
    }
    shader.fragmentShader = shader.fragmentShader.replace(
      PHYSICAL_INCLUDE,
      physicalChunk.replace(
        SHADER_DOT_NL,
        'float dotNL = saturate( abs( dot( geometryNormal, directLight.direction ) ) );',
      ),
    );
  };
  material.customProgramCacheKey = () => 'boy-surface-absolute-dotnl-v1';
  return material;
}

function makeTube(points, radius, material, segments, closed = true) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  return new THREE.Mesh(new THREE.TubeGeometry(curve, segments, radius, 8, closed), material);
}

const _px = new THREE.Vector3();
const _py = new THREE.Vector3();
const _cross = new THREE.Vector3();

const rimArcTable = new Float64Array(RIM_STEPS + 1);
{
  const previous = new THREE.Vector3();
  const current = new THREE.Vector3();
  surface(1, 0, previous);
  for (let i = 1; i <= RIM_STEPS; i++) {
    surface(1, (Math.PI * i) / RIM_STEPS, current);
    rimArcTable[i] = rimArcTable[i - 1] + current.distanceTo(previous);
    previous.copy(current);
  }
}
export const RIM_LENGTH = rimArcTable[RIM_STEPS];

export function rimAngleAtPhase(phase) {
  const target = THREE.MathUtils.clamp(phase, 0, 1) * RIM_LENGTH;
  let lo = 0, hi = RIM_STEPS;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (rimArcTable[mid] < target) lo = mid;
    else hi = mid;
  }
  const span = rimArcTable[hi] - rimArcTable[lo];
  const fraction = span > 0 ? (target - rimArcTable[lo]) / span : 0;
  return Math.PI * ((lo + fraction) / RIM_STEPS);
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'boy-surface';

  const mat = {
    surface: surfaceMaterial(),
    rim: new THREE.MeshStandardMaterial({
      color: 0xdf5a1e,
      roughness: 0.34,
      metalness: 0.16,
      emissive: new THREE.Color(0xdf5a1e),
      emissiveIntensity: 0.18,
    }),
    rimGhost: new THREE.MeshBasicMaterial({
      color: 0xdf5a1e,
      transparent: true,
      opacity: 0.2,
      depthTest: false,
      depthWrite: false,
    }),
    net: new THREE.MeshStandardMaterial({
      color: 0x397985,
      roughness: 0.42,
      metalness: 0.1,
    }),
    bead: new THREE.MeshStandardMaterial({
      color: 0x242724,
      roughness: 0.24,
      metalness: 0.16,
      emissive: new THREE.Color(0xdf5a1e),
      emissiveIntensity: 0.55,
    }),
    plate: new THREE.MeshBasicMaterial({
      color: 0xdf5a1e,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
      depthTest: false,
      depthWrite: false,
    }),
    marker: new THREE.MeshBasicMaterial({
      color: 0xdf5a1e,
      depthTest: false,
      depthWrite: false,
    }),
    trail: new THREE.LineBasicMaterial({
      color: 0xdf5a1e,
      transparent: true,
      opacity: 0.6,
    }),
  };

  const film = new THREE.Mesh(buildSurface(), mat.surface);
  film.name = 'film';
  film.castShadow = true;
  film.receiveShadow = true;
  root.add(film);

  const rimPoints = [];
  for (let i = 0; i < 384; i++) rimPoints.push(surface(1, (Math.PI * i) / 384));
  const rim = new THREE.Group();
  rim.name = 'double-rim';
  const rimHalo = makeTube(rimPoints, 0.0062, mat.rimGhost, 768, true);
  rimHalo.renderOrder = 2;
  const rimLine = makeTube(rimPoints, 0.0035, mat.rim, 768, true);
  rimLine.renderOrder = 3;
  rim.add(rimHalo, rimLine);
  root.add(rim);

  const net = new THREE.Group();
  net.name = 'three-meridians';
  const netRadii = Array.from({ length: 97 }, (_, i) => i / 96);
  netRadii.push(POLE_RADIUS);
  netRadii.sort((a, b) => a - b);
  for (let j = 0; j < 3; j++) {
    const v = (TAU * j) / 3;
    const points = netRadii.map((r) => surface(r, v));
    const line = makeTube(points, 0.0026, mat.net, 320, false);
    line.name = `meridian-${j}`;
    net.add(line);
  }
  root.add(net);

  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.012, 16, 12), mat.marker);
  marker.name = 'triple-point';
  marker.position.set(0, 0, 0);
  marker.renderOrder = 5;
  root.add(marker);

  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.013, 20, 14), mat.bead);
  bead.name = 'rim-rider';
  bead.castShadow = false;
  root.add(bead);
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.032, 0.032), mat.plate);
  plate.name = 'rim-normal';
  plate.renderOrder = 4;
  root.add(plate);

  const trailCount = 384;
  const trailPositions = new Float32Array(trailCount * 3);
  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trail = new THREE.Line(trailGeometry, mat.trail);
  trail.name = 'rim-trail';
  root.add(trail);

  const makeAnchor = (name, r, v) => {
    const anchor = new THREE.Object3D();
    anchor.name = name;
    surface(r, v, anchor.position);
    root.add(anchor);
    return anchor;
  };
  const rimAnchor = makeAnchor('rimAnchor', 1, 0.45);
  const tripleAnchor = makeAnchor('tripleAnchor', POLE_RADIUS, 0);
  const symmetryAnchor = makeAnchor('symmetryAnchor', 0.84, TAU / 3);
  const riderAnchor = makeAnchor('riderAnchor', 1, 0);

  const rimLength = RIM_LENGTH;
  const n0 = normalAt(1, 0);

  const _point = new THREE.Vector3();
  const _normal = new THREE.Vector3();
  const _trailPoint = new THREE.Vector3();
  const _normalQ = new THREE.Quaternion();
  const _localZ = new THREE.Vector3(0, 0, 1);

  function rimSample(phase) {
    const v = rimAngleAtPhase(phase);
    const point = surface(1, v, new THREE.Vector3());
    const normal = normalAt(1, v, new THREE.Vector3());
    return { v, p: point, n: normal, nn: normal.dot(n0) };
  }

  function placeFrame(phase) {
    const sample = rimSample(phase);
    _point.copy(sample.p);
    _normal.copy(sample.n);
    bead.position.copy(_point).addScaledVector(_normal, 0.006);
    plate.position.copy(_point).addScaledVector(_normal, 0.003);
    _normalQ.setFromUnitVectors(_localZ, _normal);
    plate.quaternion.copy(_normalQ);
    riderAnchor.position.copy(_point);
    return { p: _point, n: _normal, v: sample.v, nn: sample.nn };
  }

  function setTrail(phase) {
    const s = THREE.MathUtils.clamp(phase, 0, 1);
    const count = Math.max(2, Math.ceil(s * (trailCount - 1)) + 1);
    for (let i = 0; i < count; i++) {
      const v = rimAngleAtPhase(s * (i / (count - 1)));
      surface(1, v, _trailPoint);
      normalAt(1, v, _normal);
      _trailPoint.addScaledVector(_normal, 0.008);
      const k = i * 3;
      trailPositions[k] = _trailPoint.x;
      trailPositions[k + 1] = _trailPoint.y;
      trailPositions[k + 2] = _trailPoint.z;
    }
    trailGeometry.attributes.position.needsUpdate = true;
    trailGeometry.setDrawRange(0, count);
  }

  const box = film.geometry.boundingBox;
  const bounds = {
    top: box.max.y,
    bottom: box.min.y,
    halfW: Math.max(Math.abs(box.min.x), Math.abs(box.max.x), Math.abs(box.min.z), Math.abs(box.max.z)),
  };

  let action = 'double';
  function setAction(kind) {
    if (kind !== 'film' && kind !== 'double' && kind !== 'net') return action;
    action = kind;
    rim.visible = kind !== 'film';
    net.visible = kind === 'net';
    marker.visible = kind !== 'film';
    bead.visible = kind === 'double';
    plate.visible = kind === 'double';
    trail.visible = kind === 'double';
    return action;
  }

  const body = {
    scale: SCALE,
    rimLength,
    arcAt: (phase) => THREE.MathUtils.clamp(phase, 0, 1) * rimLength,
    rimSample,
    placeFrame,
    setTrail,
    setAction,
    get action() { return action; },
    film,
    rim,
    net,
    marker,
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
    joints: [rimAnchor, tripleAnchor, symmetryAnchor, riderAnchor],
    mat,
    body,
  };
}
