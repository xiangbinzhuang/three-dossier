import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createGlassMaterial } from '../../kit/materials.js';
import { solveOptics } from './physics.js';

export const BLOCK_RADIUS = 0.83;
export const BLOCK_CENTER = Object.freeze({ x: 0.18, y: 1.31 });
export const BASE_TOP = 0.22;

const BLOCK_DEPTH = 0.48;
const SOURCE_RADIUS = BLOCK_RADIUS + 0.38;
const SOURCE_FRONT = 0.218;
const MIN_RAY_Y = BASE_TOP + 0.06;
const MAX_RAY_X = 1.53;
const PULSE_PERIOD = 3;
const UP = new THREE.Vector3(0, 1, 0);

export function createRig() {
  const root = new THREE.Group();
  root.name = 'refraction-experiment';

  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x1b2025, metalness: 0.7, roughness: 0.35 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x8c7046, metalness: 0.88, roughness: 0.3 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xaeb4b6, metalness: 0.88, roughness: 0.24 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x292f34, metalness: 0.8, roughness: 0.3 }),
    glass: createGlassMaterial({ color: 0xc3e6ee, opacity: 0.25, roughness: 0.065 }),
    lens: new THREE.MeshBasicMaterial({ color: 0x8af2ff, toneMapped: false }),
  };

  function mesh(geometry, material, parent, x = 0, y = 0, z = 0, shadow = true) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = shadow;
    parent.add(object);
    return object;
  }

  function box(width, height, depth, radius, material, x, y, z) {
    return mesh(new RoundedBoxGeometry(width, height, depth, 4, radius), material, root, x, y, z);
  }

  function cylinder(radius, length, material, parent, x, y, z, alongZ = false) {
    const object = mesh(new THREE.CylinderGeometry(radius, radius, length, 32),
      material, parent, x, y, z);
    if (alongZ) object.rotation.x = Math.PI / 2;
    return object;
  }

  box(3.2, 0.12, 1.12, 0.035, mat.trim, 0, 0.06, 0);
  box(3.12, 0.10, 1.04, 0.025, mat.base, 0, 0.17, 0);
  box(0.52, 0.012, 0.12, 0.005, mat.dark, 0.94, 0.226, 0.31);
  for (const x of [-1.46, 1.46]) {
    for (const z of [-0.43, 0.43]) cylinder(0.018, 0.008, mat.steel, root, x, 0.225, z);
  }

  const shape = new THREE.Shape();
  shape.moveTo(0, BLOCK_RADIUS);
  shape.absarc(0, 0, BLOCK_RADIUS, Math.PI / 2, 3 * Math.PI / 2, false);
  shape.lineTo(0, BLOCK_RADIUS);
  const block = mesh(new THREE.ExtrudeGeometry(shape, {
    depth: BLOCK_DEPTH, bevelEnabled: false, curveSegments: 96,
  }), mat.glass, root, BLOCK_CENTER.x, BLOCK_CENTER.y, -BLOCK_DEPTH / 2, false);
  block.name = 'semicircular-optical-block';
  block.renderOrder = 2;

  const outlineMaterial = new THREE.LineBasicMaterial({
    color: 0xb9eff8, transparent: true, opacity: 0.55, depthWrite: false,
  });
  const outlinePoints = [];
  for (let i = 0; i <= 96; i++) {
    const a = Math.PI / 2 + Math.PI * i / 96;
    outlinePoints.push(new THREE.Vector3(
      BLOCK_CENTER.x + BLOCK_RADIUS * Math.cos(a),
      BLOCK_CENTER.y + BLOCK_RADIUS * Math.sin(a), 0,
    ));
  }
  outlinePoints.push(outlinePoints[0].clone());
  for (const z of [-BLOCK_DEPTH / 2, BLOCK_DEPTH / 2]) {
    const outline = new THREE.Line(new THREE.BufferGeometry().setFromPoints(outlinePoints), outlineMaterial);
    outline.position.z = z;
    root.add(outline);
  }

  const railZ = -0.43;
  const railPoints = [];
  for (let i = 0; i <= 80; i++) {
    const a = THREE.MathUtils.degToRad(i);
    railPoints.push(new THREE.Vector3(
      BLOCK_CENTER.x - SOURCE_RADIUS * Math.cos(a),
      BLOCK_CENTER.y + SOURCE_RADIUS * Math.sin(a), railZ,
    ));
  }
  const rail = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPoints), 96, 0.012, 8),
    mat.trim, root);
  rail.name = 'laser-guide-rail';
  for (let angle = 0; angle <= 80; angle += 10) {
    const a = THREE.MathUtils.degToRad(angle);
    const direction = new THREE.Vector3(-Math.cos(a), Math.sin(a), 0);
    const tick = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.075, 8),
      mat.steel, root,
      BLOCK_CENTER.x + SOURCE_RADIUS * direction.x,
      BLOCK_CENTER.y + SOURCE_RADIUS * direction.y, railZ);
    tick.quaternion.setFromUnitVectors(UP, direction);
  }
  const postX = BLOCK_CENTER.x - SOURCE_RADIUS;
  cylinder(0.065, 0.035, mat.trim, root, postX, BASE_TOP + 0.018, railZ);
  const post = cylinder(0.026, BLOCK_CENTER.y - BASE_TOP, mat.steel, root,
    postX, (BLOCK_CENTER.y + BASE_TOP) / 2, railZ);
  const supports = [];
  for (const drop of [0.35, 0.50]) {
    const y = BLOCK_CENTER.y - drop;
    const x = BLOCK_CENTER.x - Math.sqrt(BLOCK_RADIUS ** 2 - drop ** 2) + 0.015;
    const arm = cylinder(0.018, x - postX, mat.steel, root, (postX + x) / 2, y, railZ);
    arm.rotation.z = Math.PI / 2;
    const depth = -BLOCK_DEPTH / 2 - railZ;
    const connector = cylinder(0.022, depth, mat.steel, root, x, y, railZ + depth / 2, true);
    cylinder(0.032, 0.014, mat.trim, root, x, y, -BLOCK_DEPTH / 2 - 0.007, true);
    supports.push({ arm, connector });
  }

  const source = new THREE.Group();
  source.name = 'laser-source';
  root.add(source);
  cylinder(0.086, 0.32, mat.dark, source, 0, 0, 0);
  cylinder(0.095, 0.045, mat.steel, source, 0, -0.13, 0);
  cylinder(0.094, 0.055, mat.trim, source, 0, 0.14, 0);
  cylinder(0.066, 0.025, mat.dark, source, 0, 0.19, 0);
  const lens = cylinder(0.052, 0.006, mat.lens, source, 0, SOURCE_FRONT - 0.003, 0);
  lens.userData.preserveAppearance = true;
  cylinder(0.023, -railZ, mat.steel, source, 0, 0, railZ / 2, true);

  const normal = new THREE.Line(new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(BLOCK_CENTER.x - 0.55, BLOCK_CENTER.y, 0),
    new THREE.Vector3(BLOCK_CENTER.x + 0.55, BLOCK_CENTER.y, 0),
  ]), new THREE.LineDashedMaterial({
    color: 0xffc28b, transparent: true, opacity: 0.65,
    dashSize: 0.045, gapSize: 0.035, depthTest: false, depthWrite: false,
  }));
  normal.name = 'surface-normal';
  normal.computeLineDistances();
  normal.renderOrder = 4;
  root.add(normal);

  const angleGeometry = new THREE.BufferGeometry();
  angleGeometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(33 * 3), 3));
  const angleArc = new THREE.Line(angleGeometry, new THREE.LineBasicMaterial({
    color: 0xffbd80, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false,
  }));
  angleArc.name = 'incident-angle';
  angleArc.renderOrder = 5;
  root.add(angleArc);

  const rayGeometry = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true);
  function makeRay(name) {
    const group = new THREE.Group();
    group.name = name;
    const core = mesh(rayGeometry, new THREE.MeshBasicMaterial({
      color: 0xc5fbff, transparent: true, opacity: 0.95,
      depthTest: false, depthWrite: false, toneMapped: false,
    }), group, 0, 0, 0, false);
    core.scale.set(0.0065, 1, 0.0065);
    core.userData.preserveAppearance = true;
    core.renderOrder = 7;
    root.add(group);
    return {
      group,
      setEnvironment(light) {
        core.material.color.setHex(light ? 0x087d98 : 0xc5fbff);
      },
      place(start, end, power) {
        const direction = end.clone().sub(start);
        const length = direction.length();
        group.visible = length > 1e-8 && power > 1e-8;
        if (!group.visible) return;
        group.position.copy(start).add(end).multiplyScalar(0.5);
        group.quaternion.setFromUnitVectors(UP, direction.multiplyScalar(1 / length));
        group.scale.y = length;
        const brightness = Math.sqrt(power);
        core.material.opacity = 0.95 * brightness;
      },
    };
  }

  const rays = {
    incidentAir: makeRay('incident-air'),
    incidentGlass: makeRay('incident-glass'),
    reflectedGlass: makeRay('reflected-glass'),
    reflectedAir: makeRay('reflected-air'),
    transmitted: makeRay('transmitted-air'),
  };
  for (const ray of Object.values(rays)) ray.group.userData.framingIgnore = true;

  function makePulse(name) {
    const group = new THREE.Group();
    group.name = name;
    const glow = mesh(new THREE.SphereGeometry(0.055, 16, 12), new THREE.MeshBasicMaterial({
      color: 0x3bd8ff, transparent: true, opacity: 0.25,
      blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, toneMapped: false,
    }), group, 0, 0, 0, false);
    const core = mesh(new THREE.SphereGeometry(0.018, 16, 12), new THREE.MeshBasicMaterial({
      color: 0xe6ffff, transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    }), group, 0, 0, 0, false);
    for (const object of [glow, core]) {
      object.userData.preserveAppearance = true;
      object.renderOrder = 8;
    }
    root.add(group);
    return {
      group,
      setEnvironment(light) {
        core.material.color.setHex(light ? 0x087d98 : 0xe6ffff);
        glow.material.color.setHex(light ? 0x2698b1 : 0x3bd8ff);
        glow.material.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
      },
      place(point, power, visible) {
        group.visible = visible && power > 1e-8;
        if (!group.visible) return;
        group.position.copy(point);
        core.material.opacity = Math.sqrt(power);
        glow.material.opacity = 0.25 * Math.sqrt(power);
      },
    };
  }
  const pulses = {
    incident: makePulse('incident-pulse'),
    reflected: makePulse('reflected-pulse'),
    transmitted: makePulse('transmitted-pulse'),
  };
  for (const pulse of Object.values(pulses)) pulse.group.userData.framingIgnore = true;

  const hit = new THREE.Object3D();
  hit.position.set(BLOCK_CENTER.x, BLOCK_CENTER.y, 0);
  root.add(hit);
  const blockAnchor = new THREE.Object3D();
  blockAnchor.position.set(BLOCK_CENTER.x - BLOCK_RADIUS * 0.65, BLOCK_CENTER.y, 0);
  root.add(blockAnchor);
  const railAnchor = new THREE.Object3D();
  railAnchor.position.set(postX, BLOCK_CENTER.y, railZ);
  root.add(railAnchor);

  let paths;
  let current;
  let lastTime = 0;

  function limitLength(start, direction, length) {
    if (direction.y < -1e-12) {
      length = Math.min(length, (start.y - MIN_RAY_Y) / -direction.y);
    }
    if (direction.x > 1e-12) {
      length = Math.min(length, (MAX_RAY_X - start.x) / direction.x);
    } else if (direction.x < -1e-12) {
      length = Math.min(length, (start.x + MAX_RAY_X) / -direction.x);
    }
    return Math.max(0, length);
  }

  function setSolution(solution) {
    current = solution;
    mat.glass.ior = solution.index;
    const angle = THREE.MathUtils.degToRad(solution.angle);
    const direction = new THREE.Vector3(Math.cos(angle), -Math.sin(angle), 0);
    const reflectedDirection = new THREE.Vector3(-direction.x, direction.y, 0);
    const center = hit.position.clone();
    source.position.copy(center).addScaledVector(direction, -SOURCE_RADIUS);
    source.quaternion.setFromUnitVectors(UP, direction);

    const nose = center.clone().addScaledVector(direction, -(SOURCE_RADIUS - SOURCE_FRONT));
    const entry = center.clone().addScaledVector(direction, -BLOCK_RADIUS);
    const reflectedExit = center.clone().addScaledVector(reflectedDirection, BLOCK_RADIUS);
    const reflectedLength = limitLength(reflectedExit, reflectedDirection,
      SOURCE_RADIUS - SOURCE_FRONT - BLOCK_RADIUS);
    const reflectedEnd = reflectedExit.clone().addScaledVector(reflectedDirection, reflectedLength);
    let transmittedEnd = null;
    let transmittedDirection = null;
    if (solution.refractedAngle !== null) {
      const transmittedAngle = THREE.MathUtils.degToRad(solution.refractedAngle);
      transmittedDirection = new THREE.Vector3(Math.cos(transmittedAngle), -Math.sin(transmittedAngle), 0);
      const length = limitLength(center, transmittedDirection, 1.32);
      transmittedEnd = center.clone().addScaledVector(transmittedDirection, length);
    }

    rays.incidentAir.place(nose, entry, 1);
    rays.incidentGlass.place(entry, center, 1);
    rays.reflectedGlass.place(center, reflectedExit, solution.reflectance);
    rays.reflectedAir.place(reflectedExit, reflectedEnd, solution.reflectance);
    if (transmittedEnd) rays.transmitted.place(center, transmittedEnd, solution.transmittance);
    else rays.transmitted.group.visible = false;

    const positions = angleGeometry.attributes.position;
    for (let i = 0; i <= 32; i++) {
      const a = angle * i / 32;
      positions.setXYZ(i,
        BLOCK_CENTER.x - 0.28 * Math.cos(a),
        BLOCK_CENTER.y + 0.28 * Math.sin(a), 0);
    }
    positions.needsUpdate = true;
    angleArc.visible = solution.angle > 0;
    paths = {
      nose, entry, hit: center, reflectedExit, reflectedEnd, transmittedEnd,
      incidentDirection: direction, reflectedDirection, transmittedDirection,
    };
    setFrame(lastTime);
  }

  function setFrame(time) {
    lastTime = time;
    const incomingAir = paths.nose.distanceTo(paths.entry);
    const incomingOpticalLength = incomingAir + BLOCK_RADIUS * current.index;
    const reflectedAir = paths.reflectedExit.distanceTo(paths.reflectedEnd);
    const reflectedOpticalLength = BLOCK_RADIUS * current.index + reflectedAir;
    const transmittedLength = paths.transmittedEnd ? paths.hit.distanceTo(paths.transmittedEnd) : 0;
    const distance = (time % PULSE_PERIOD) / PULSE_PERIOD
      * (incomingOpticalLength + Math.max(reflectedOpticalLength, transmittedLength) + 0.25);
    const incidentDistance = distance <= incomingAir
      ? distance
      : incomingAir + Math.min(BLOCK_RADIUS, (distance - incomingAir) / current.index);
    pulses.incident.place(paths.nose.clone().addScaledVector(paths.incidentDirection, incidentDistance),
      1, distance <= incomingOpticalLength);
    const outgoingDistance = distance - incomingOpticalLength;
    const reflectedDistance = outgoingDistance <= BLOCK_RADIUS * current.index
      ? outgoingDistance / current.index
      : BLOCK_RADIUS + outgoingDistance - BLOCK_RADIUS * current.index;
    pulses.reflected.place(paths.hit.clone().addScaledVector(paths.reflectedDirection, reflectedDistance),
      current.reflectance, outgoingDistance >= 0 && outgoingDistance <= reflectedOpticalLength);
    const transmittedPoint = paths.transmittedDirection
      ? paths.hit.clone().addScaledVector(paths.transmittedDirection, outgoingDistance)
      : paths.hit;
    pulses.transmitted.place(transmittedPoint, current.transmittance,
      outgoingDistance >= 0 && outgoingDistance <= transmittedLength);
  }

  function setEnvironment(kind) {
    if (kind !== 'paper' && kind !== 'dark') throw new RangeError(`Unknown environment: ${kind}`);
    const light = kind === 'paper';
    for (const ray of Object.values(rays)) ray.setEnvironment(light);
    for (const pulse of Object.values(pulses)) pulse.setEnvironment(light);
    mat.lens.color.setHex(light ? 0x168ca5 : 0x8af2ff);
    mat.glass.color.setHex(light ? 0x8eb5bf : 0xc3e6ee);
    mat.glass.opacity = light ? 0.32 : 0.25;
    outlineMaterial.color.setHex(light ? 0x548d9b : 0xb9eff8);
    normal.material.color.setHex(light ? 0xa85a20 : 0xffc28b);
    angleArc.material.color.setHex(light ? 0xa85a20 : 0xffbd80);
  }

  setSolution(solveOptics());
  const box3 = new THREE.Box3().setFromObject(root);
  return {
    root,
    bounds: {
      top: Math.max(box3.max.y, BLOCK_CENTER.y + SOURCE_RADIUS + 0.25),
      bottom: Math.min(0, box3.min.y),
      halfW: Math.hypot(1.6, 0.56) + 0.04,
    },
    parts: [],
    framingSafety: {
      points: [
        -1.6, -0.055, -0.56, 1.6, -0.055, -0.56,
        -1.6, 2.77, -0.56, 1.6, 2.77, -0.56,
        -1.6, -0.055, 0.56, 1.6, -0.055, 0.56,
        -1.6, 2.77, 0.56, 1.6, 2.77, 0.56,
      ],
    },
    joints: [source, hit, blockAnchor, railAnchor],
    mat,
    body: {
      block, source, rail, post, supports, normal, angleArc, rays, pulses,
      setSolution, setFrame, setEnvironment,
      get paths() { return paths; },
    },
  };
}
