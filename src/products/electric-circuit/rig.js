import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createGlassMaterial } from '../../kit/materials.js';
import { MODEL, createExperiment, solveCircuit } from './physics.js';

export const BASE_RADIUS = 1.63;
export const FLOOR_SCALE = 1.95;
const COIL_START = 0.58, COIL_END = 1.28, COIL_Y = 0.50, COIL_Z = -0.80;
const COIL_RADIUS = 0.12, COIL_WIRE_RADIUS = 0.006;
const COIL_SEGMENTS = 560, COIL_RADIAL = 5;
const UP = new THREE.Vector3(0, 1, 0);

function glowTexture() {
  const size = 128, data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1);
      const alpha = Math.exp(-5 * radius ** 2) * (1 - THREE.MathUtils.smoothstep(radius, 0.75, 1));
      data.set([255, 255, 255, Math.round(255 * alpha)], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'electric-circuit-workbench';
  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x20262d, metalness: 0.66, roughness: 0.38 }),
    inset: new THREE.MeshStandardMaterial({ color: 0x151b21, metalness: 0.45, roughness: 0.48 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb69b69, metalness: 0.86, roughness: 0.31 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xb5c2c8, metalness: 0.86, roughness: 0.25 }),
    copper: new THREE.MeshStandardMaterial({ color: 0xa97755, metalness: 0.80, roughness: 0.34 }),
    ceramic: new THREE.MeshStandardMaterial({ color: 0xd8d2bf, metalness: 0.05, roughness: 0.50 }),
    insulator: new THREE.MeshStandardMaterial({ color: 0x171d24, metalness: 0, roughness: 0.52 }),
    batterySleeve: new THREE.MeshStandardMaterial({ color: 0x252b32, metalness: 0, roughness: 0.46 }),
    redWire: new THREE.MeshStandardMaterial({ color: 0x9a3335, metalness: 0.12, roughness: 0.48 }),
    blueWire: new THREE.MeshStandardMaterial({ color: 0x285979, metalness: 0.12, roughness: 0.48 }),
    darkWire: new THREE.MeshStandardMaterial({ color: 0x303a42, metalness: 0.12, roughness: 0.48 }),
    glass: createGlassMaterial({
      color: 0xfff6e8, opacity: 1, transparent: false, side: THREE.FrontSide,
      transmission: 1, thickness: 0.008, roughness: 0.055, envMapIntensity: 0.75,
      clearcoat: 0.5, emissive: 0xffb83d, emissiveIntensity: 0,
    }),
    face: new THREE.MeshStandardMaterial({ color: 0xe7e2d4, metalness: 0.02, roughness: 0.82 }),
    markings: new THREE.LineBasicMaterial({ color: 0x383b38 }),
    label: new THREE.LineBasicMaterial({ color: 0xd8c8a9 }),
    highlight: new THREE.MeshBasicMaterial({ color: 0x67d3e6, toneMapped: false }),
    arrows: new THREE.MeshBasicMaterial({ color: 0x77edff, toneMapped: false }),
    arrowHalo: new THREE.MeshBasicMaterial({
      color: 0x24c8f2, transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false,
    }),
  };
  function mesh(geometry, material, x = 0, y = 0, z = 0, parent = root) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  }
  const cylinder = (r, h, material, x, y, z, parent = root, segments = 32) =>
    mesh(new THREE.CylinderGeometry(r, r, h, segments), material, x, y, z, parent);
  const box = (w, h, d, radius, material, x, y, z, parent = root) =>
    mesh(new RoundedBoxGeometry(w, h, d, 2, radius), material, x, y, z, parent);
  function auxiliary(object) {
    object.castShadow = false;
    object.userData.preserveAppearance = true;
    return object;
  }
  function torus(radius, tube, material, y) {
    const object = mesh(new THREE.TorusGeometry(radius, tube, 8, 96), material, 0, y, 0);
    object.rotation.x = Math.PI / 2;
    return object;
  }
  function segments(points, material, parent = root) {
    const object = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), material);
    parent.add(object);
    return object;
  }
  function conductor(name, points, material, parent = root, radius = 0.01) {
    const curve = new THREE.CatmullRomCurve3(points);
    const object = mesh(new THREE.TubeGeometry(curve, points.length * 12, radius, 8, false),
      material, 0, 0, 0, parent);
    object.name = name;
    return object;
  }
  function embeddedConductor(name, points, material, parent = root) {
    const path = new THREE.CurvePath();
    for (let i = 1; i < points.length; i++) path.add(new THREE.LineCurve3(points[i - 1], points[i]));
    const object = mesh(new THREE.TubeGeometry(path, points.length * 12, 0.007, 6, false),
      material, 0, 0, 0, parent);
    object.name = name;
    return object;
  }

  const profile = [
    [0, 0], [1.52, 0], [1.60, 0.035], [BASE_RADIUS, 0.07],
    [BASE_RADIUS, 0.16], [1.60, 0.20], [0, 0.20],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const base = mesh(new THREE.LatheGeometry(profile, 96), mat.base);
  base.name = 'bevelled-circuit-platform';
  cylinder(1.605, 0.012, mat.brass, 0, 0.187, 0, root, 96);
  cylinder(1.565, 0.019, mat.inset, 0, 0.207, 0, root, 96);
  torus(1.535, 0.004, mat.brass, 0.218);
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    cylinder(0.026, 0.009, mat.silver, 1.48 * Math.cos(angle), 0.222, 1.48 * Math.sin(angle));
  }

  const positions = {
    batteryPositive: [-1.20, -0.48], batteryNegative: [-1.20, 0.48],
    mainIn: [-1.05, -0.94], mainOut: [-0.62, -0.94],
    meterIn: [-0.32, -0.90], meterOut: [0.32, -0.90],
    rheostatTop: [0.52, -0.98], rheostatEnd: [0.52, -0.58],
    lampALeft: [-0.72, 0.74], lampARight: [-0.28, 0.74],
    lampBLeft: [0.28, 0.74], lampBRight: [0.72, 0.74],
    branchAIn: [-0.69, 0.12], branchAOut: [-0.31, 0.12],
    branchBIn: [0.31, 0.12], branchBOut: [0.69, 0.12],
    junctionPositive: [0, -0.18], junctionNegative: [-0.90, 1.10],
  };
  const terminals = Object.fromEntries(Object.entries(positions).map(([name, [x, z]]) =>
    [name, new THREE.Vector3(x, 0.315, z)]));
  const parallelParts = new THREE.Group();
  parallelParts.name = 'parallel-branch-switches';
  root.add(parallelParts);
  for (const [name, point] of Object.entries(terminals)) {
    const parent = name.startsWith('branch') || name.startsWith('junction') ? parallelParts : root;
    cylinder(0.046, 0.022, name === 'batteryPositive' ? mat.redWire : mat.inset,
      point.x, 0.231, point.z, parent);
    const post = cylinder(0.029, 0.070, mat.brass, point.x, 0.276, point.z, parent);
    post.name = `terminal-${name}-post`;
    const cap = cylinder(0.039, 0.012, mat.brass, point.x, 0.317, point.z, parent);
    cap.name = `terminal-${name}-cap`;
    cylinder(0.012, 0.002, mat.insulator, point.x, 0.324, point.z, parent, 16);
  }

  const battery = new THREE.Group();
  battery.name = 'battery-pack';
  root.add(battery);
  const batteryBase = box(0.54, 0.055, 1.08, 0.025, mat.insulator, -1.20, 0.247, 0, battery);
  batteryBase.name = 'battery-pack-base';
  const holderFloor = box(0.50, 0.065, 0.66, 0.018, mat.insulator, -1.20, 0.307, 0, battery);
  holderFloor.name = 'battery-holder-floor';
  for (const [side, x] of [['left', -1.4375], ['right', -0.9625]]) {
    const wall = box(0.035, 0.15, 0.66, 0.01, mat.insulator, x, 0.4145, 0, battery);
    wall.name = `battery-holder-${side}-wall`;
  }
  for (const [side, z] of [['rear', -0.315], ['front', 0.315]]) {
    const wall = box(0.44, 0.13, 0.03, 0.008, mat.insulator, -1.20, 0.405, z, battery);
    wall.name = `battery-holder-${side}-wall`;
  }
  box(0.02, 0.10, 0.46, 0.006, mat.insulator, -1.20, 0.39, 0, battery);
  for (const [index, x] of [-1.31, -1.09].entries()) {
    const positiveEnd = index === 0 ? -1 : 1;
    const cell = cylinder(0.092, 0.46, mat.batterySleeve, x, 0.428, 0, battery);
    cell.name = `battery-cell-${index}-sleeve`;
    cell.rotation.x = Math.PI / 2;
    for (const z of [-0.205, 0.205]) {
      mesh(new THREE.TorusGeometry(0.092, 0.0025, 6, 32), mat.silver, x, 0.428, z, battery);
    }
    for (const side of [-1, 1]) {
      const end = cylinder(0.09, 0.014, mat.silver, x, 0.428, side * 0.236, battery);
      end.rotation.x = Math.PI / 2;
      if (side === positiveEnd) {
        const button = cylinder(0.027, 0.018, mat.silver, x, 0.428, side * 0.251, battery);
        button.name = `battery-cell-${index}-positive`;
        button.rotation.x = Math.PI / 2;
      } else {
        end.name = `battery-cell-${index}-negative`;
      }
    }
  }
  const positiveContact = box(0.14, 0.15, 0.018, 0.004, mat.brass, -1.31, 0.415, -0.265, battery);
  positiveContact.name = 'battery-positive-contact';
  const negativeContact = box(0.14, 0.15, 0.018, 0.004, mat.brass, -1.09, 0.415, -0.251, battery);
  negativeContact.name = 'battery-negative-contact';
  const batteryBridge = box(0.32, 0.13, 0.032, 0.004, mat.brass, -1.20, 0.428, 0.25, battery);
  batteryBridge.name = 'battery-series-contact';
  embeddedConductor('battery-positive-link', [
    terminals.batteryPositive.clone(), new THREE.Vector3(-1.20, 0.247, -0.48),
    new THREE.Vector3(-1.31, 0.247, -0.48), new THREE.Vector3(-1.31, 0.247, -0.265),
    new THREE.Vector3(-1.31, 0.415, -0.265),
  ], mat.silver, battery);
  embeddedConductor('battery-negative-link', [
    terminals.batteryNegative.clone(), new THREE.Vector3(-1.20, 0.247, 0.48),
    new THREE.Vector3(-1.09, 0.247, 0.48), new THREE.Vector3(-1.09, 0.247, -0.251),
    new THREE.Vector3(-1.09, 0.415, -0.251),
  ], mat.silver, battery);
  for (const z of [-0.48, 0.48]) {
    const material = z < 0 ? mat.redWire : mat.ceramic;
    const mark = new THREE.Group();
    mark.name = z < 0 ? 'battery-positive-mark' : 'battery-negative-mark';
    battery.add(mark);
    box(0.085, 0.006, 0.014, 0.003, material, -1.37, 0.278, z, mark);
    if (z < 0) box(0.014, 0.006, 0.085, 0.003, material, -1.37, 0.278, z, mark);
  }

  function switchBlade(name, left, right, parent) {
    const a = terminals[left], b = terminals[right];
    const switchBase = box(b.x - a.x + 0.12, 0.07, 0.18, 0.025, mat.base,
      (a.x + b.x) / 2, 0.264, a.z, parent);
    switchBase.name = name.replace('-blade', '-base');
    const pivot = new THREE.Group();
    pivot.name = name;
    pivot.position.set(a.x, 0.34, a.z);
    parent.add(pivot);
    box(b.x - a.x, 0.038, 0.052, 0.012, mat.silver, (b.x - a.x) / 2, 0, 0, pivot);
    box(0.105, 0.065, 0.075, 0.018, mat.inset, b.x - a.x - 0.025, 0.01, 0, pivot);
    return pivot;
  }
  const mainSwitch = switchBlade('main-switch-blade', 'mainIn', 'mainOut', root);
  const branchA = switchBlade('branch-a-switch-blade', 'branchAIn', 'branchAOut', parallelParts);
  const branchB = switchBlade('branch-b-switch-blade', 'branchBIn', 'branchBOut', parallelParts);

  const meterBase = box(0.80, 0.055, 0.32, 0.025, mat.insulator, 0, 0.247, -0.90);
  meterBase.name = 'ammeter-base';
  const meterSupport = box(0.18, 0.13, 0.10, 0.02, mat.insulator, 0, 0.33, -0.90);
  meterSupport.name = 'ammeter-support';
  const meterCase = cylinder(0.245, 0.12, mat.base, 0, 0.61, -0.88);
  meterCase.name = 'ammeter-housing';
  meterCase.rotation.x = Math.PI / 2;
  for (const [name, side] of [['meterIn', -1], ['meterOut', 1]]) {
    embeddedConductor(`${name}-link`, [
      terminals[name].clone(), new THREE.Vector3(side * 0.32, 0.247, -0.90),
      new THREE.Vector3(side * 0.055, 0.247, -0.90), new THREE.Vector3(side * 0.055, 0.38, -0.90),
    ], mat.silver);
  }
  const meterFace = mesh(new THREE.CircleGeometry(0.215, 48), mat.face, 0, 0.61, -0.812);
  meterFace.name = 'ammeter-face';
  mesh(new THREE.TorusGeometry(0.226, 0.010, 8, 64), mat.brass, 0, 0.61, -0.807);
  const marks = [];
  for (let i = 0; i <= 10; i++) {
    const angle = Math.PI / 4 - i * Math.PI / 20;
    const direction = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
    marks.push(direction.clone().multiplyScalar(i % 5 === 0 ? 0.15 : 0.165),
      direction.clone().multiplyScalar(0.185));
  }
  marks.push(new THREE.Vector3(-0.025, -0.105, 0), new THREE.Vector3(0, -0.045, 0),
    new THREE.Vector3(0, -0.045, 0), new THREE.Vector3(0.025, -0.105, 0),
    new THREE.Vector3(-0.013, -0.080, 0), new THREE.Vector3(0.013, -0.080, 0));
  const meterMarks = segments(marks, mat.markings);
  meterMarks.position.set(0, 0.61, -0.801);
  const meterNeedle = new THREE.Group();
  meterNeedle.position.set(0, 0.61, -0.793);
  root.add(meterNeedle);
  box(0.012, 0.17, 0.008, 0.003, mat.redWire, 0, 0.085, 0, meterNeedle);
  const meterPivot = mesh(new THREE.SphereGeometry(0.018, 12, 8), mat.brass, 0, 0, 0, meterNeedle);
  meterPivot.castShadow = false;

  const rheostatBase = box(0.99, 0.055, 0.52, 0.025, mat.insulator, 0.93, 0.247, COIL_Z);
  rheostatBase.name = 'rheostat-base';
  for (const x of [0.54, 1.32]) {
    const support = box(0.065, 0.37, 0.13, 0.014, mat.insulator, x, 0.45, COIL_Z);
    if (x === 0.54) support.name = 'rheostat-fixed-support';
  }
  const core = cylinder(0.112, COIL_END - COIL_START, mat.ceramic, 0.93, COIL_Y, COIL_Z);
  core.rotation.z = Math.PI / 2;
  const coilPoints = [];
  const turns = 28, pointCount = turns * 16;
  for (let i = 0; i <= pointCount; i++) {
    const t = i / pointCount, angle = t * turns * Math.PI * 2;
    coilPoints.push(new THREE.Vector3(
      COIL_START + (COIL_END - COIL_START) * t,
      COIL_Y + COIL_RADIUS * Math.sin(angle), COIL_Z + COIL_RADIUS * Math.cos(angle)));
  }
  const coilCurve = new THREE.CatmullRomCurve3(coilPoints);
  const coil = mesh(new THREE.TubeGeometry(coilCurve, COIL_SEGMENTS, COIL_WIRE_RADIUS, COIL_RADIAL, false), mat.copper);
  coil.name = 'rheostat-coil';
  // The collar contacts the first turn without bridging subsequent turns.
  const fixedX = COIL_START - COIL_WIRE_RADIUS;
  const fixedContact = mesh(new THREE.TorusGeometry(COIL_RADIUS, COIL_WIRE_RADIUS, 8, 64),
    mat.copper, fixedX, COIL_Y, COIL_Z);
  fixedContact.name = 'rheostat-fixed-contact';
  fixedContact.rotation.y = Math.PI / 2;
  const highlightGeometry = new THREE.TubeGeometry(coilCurve, COIL_SEGMENTS, 0.0075, COIL_RADIAL, false);
  const coilHighlight = auxiliary(mesh(highlightGeometry, mat.highlight));
  coilHighlight.name = 'connected-rheostat-wire';
  const rail = cylinder(0.018, 0.85, mat.silver, 0.93, 0.74, COIL_Z);
  rail.rotation.z = Math.PI / 2;
  const railTerminal = box(0.035, 0.43, 0.035, 0.008, mat.silver, 0.52, 0.52, -0.98);
  railTerminal.name = 'rheostat-rail-terminal';
  box(0.035, 0.035, 0.18, 0.008, mat.silver, 0.52, 0.74, -0.89);
  embeddedConductor('rheostat-coil-link', [
    terminals.rheostatEnd.clone(), new THREE.Vector3(0.52, 0.247, -0.58),
    new THREE.Vector3(0.52, 0.247, COIL_Z), new THREE.Vector3(0.54, 0.247, COIL_Z),
    new THREE.Vector3(0.54, COIL_Y + COIL_RADIUS, COIL_Z),
    new THREE.Vector3(fixedX, COIL_Y + COIL_RADIUS, COIL_Z),
  ], mat.copper);
  const wiper = new THREE.Group();
  wiper.name = 'sliding-rheostat-wiper';
  wiper.position.z = COIL_Z;
  root.add(wiper);
  const wiperClamp = box(0.12, 0.10, 0.14, 0.018, mat.brass, 0, 0.74, 0, wiper);
  wiperClamp.name = 'rheostat-wiper-clamp';
  const wiperGrip = box(0.13, 0.055, 0.15, 0.018, mat.insulator, 0, 0.817, 0, wiper);
  wiperGrip.name = 'rheostat-wiper-insulator';
  box(0.034, 0.15, 0.038, 0.006, mat.silver, 0, 0.64, 0, wiper);
  const wiperContact = box(0.07, 0.025, 0.08, 0.006, mat.copper, 0, 0.625, 0, wiper);
  wiperContact.name = 'rheostat-wiper-contact';

  const glowMap = glowTexture();
  function lamp(name, x, letter) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, 0, 0.74);
    root.add(group);
    const lampBase = cylinder(0.27, 0.042, mat.insulator, 0, 0.241, 0, group);
    lampBase.name = `${name}-base`;
    const socketProfile = [
      [0.128, 0.262], [0.137, 0.272], [0.137, 0.285], [0.13, 0.292],
      [0.13, 0.395], [0.125, 0.405], [0.101, 0.405], [0.099, 0.395],
      [0.099, 0.275], [0.128, 0.262],
    ].map(([radius, y]) => new THREE.Vector2(radius, y));
    const insulator = mesh(new THREE.LatheGeometry(socketProfile, 48), mat.insulator, 0, 0, 0, group);
    insulator.name = `${name}-socket-insulator`;
    const core = cylinder(0.09, 0.064, mat.insulator, 0, 0.30, 0, group);
    core.name = `${name}-contact-insulator`;
    const socket = mesh(new THREE.CylinderGeometry(0.099, 0.099, 0.125, 32, 1, true),
      mat.brass, 0, 0.335, 0, group);
    socket.name = `${name}-socket-shell`;
    const contact = cylinder(0.025, 0.020, mat.silver, 0, 0.338, 0, group);
    contact.name = `${name}-center-contact`;
    const screw = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.115, 32, 1, true),
      mat.silver, 0, 0.4075, 0, group);
    screw.name = `${name}-screw-shell`;
    const threadPoints = [];
    for (let i = 0; i <= 144; i++) {
      const t = i / 144, angle = t * 4.5 * Math.PI * 2;
      threadPoints.push(new THREE.Vector3(0.094 * Math.cos(angle), 0.35 + t * 0.11,
        0.094 * Math.sin(angle)));
    }
    const thread = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(threadPoints), 144, 0.005, 6, false),
      mat.silver, 0, 0, 0, group);
    thread.name = `${name}-screw-thread`;
    const socketRim = mesh(new THREE.RingGeometry(0.096, 0.101, 32), mat.brass, 0, 0.402, 0, group);
    socketRim.rotation.x = -Math.PI / 2;
    const rim = mesh(new THREE.RingGeometry(0.068, 0.09, 32), mat.silver, 0, 0.465, 0, group);
    rim.rotation.x = -Math.PI / 2;
    embeddedConductor(`${name}-shell-link`, [
      new THREE.Vector3(-0.22, 0.315, 0), new THREE.Vector3(-0.22, 0.245, 0),
      new THREE.Vector3(-0.099, 0.245, 0), new THREE.Vector3(-0.099, 0.30, 0),
    ], mat.brass, group);
    embeddedConductor(`${name}-center-link`, [
      new THREE.Vector3(0.22, 0.315, 0), new THREE.Vector3(0.22, 0.245, 0),
      new THREE.Vector3(0, 0.245, 0), new THREE.Vector3(0, 0.338, 0),
    ], mat.brass, group);
    const glassProfile = new THREE.SplineCurve([
      [0.068, 0.46], [0.07, 0.49], [0.078, 0.515], [0.108, 0.548],
      [0.145, 0.59], [0.16, 0.635], [0.16, 0.675], [0.147, 0.72],
      [0.119, 0.755], [0.075, 0.78], [0.038, 0.793], [0, 0.797],
    ].map(([radius, y]) => new THREE.Vector2(radius, y))).getPoints(64);
    const glassMaterial = mat.glass.clone();
    const bulb = mesh(new THREE.LatheGeometry(glassProfile, 48), glassMaterial, 0, 0, 0, group);
    bulb.castShadow = false;
    bulb.renderOrder = 2;
    const stem = mesh(new THREE.CylinderGeometry(0.008, 0.015, 0.15, 16),
      mat.glass, 0, 0.535, 0, group);
    stem.castShadow = false;
    conductor(`${name}-shell-support`, [
      new THREE.Vector3(-0.09, 0.445, 0), new THREE.Vector3(-0.012, 0.505, 0),
      new THREE.Vector3(-0.008, 0.58, 0), new THREE.Vector3(-0.052, 0.702, 0),
    ], mat.silver, group, 0.0025);
    conductor(`${name}-center-support`, [
      new THREE.Vector3(0, 0.338, 0), new THREE.Vector3(0.008, 0.505, 0),
      new THREE.Vector3(0.008, 0.58, 0), new THREE.Vector3(0.052, 0.702, 0),
    ], mat.silver, group, 0.0025);
    const filamentMaterial = new THREE.MeshStandardMaterial({
      color: 0x493a2d, emissive: 0xffd190, emissiveIntensity: 0, metalness: 0.15, roughness: 0.40,
    });
    const filamentPoints = Array.from({ length: 193 }, (_, i) => {
      const t = i / 192, arch = Math.sin(Math.PI * t), angle = t * 16 * Math.PI * 2;
      return new THREE.Vector3((t * 2 - 1) * 0.052,
        0.702 + arch * (0.012 + 0.002 * Math.sin(angle)), arch * 0.002 * Math.cos(angle));
    });
    const filament = auxiliary(mesh(new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3(filamentPoints), 256, 0.0015, 6, false), filamentMaterial, 0, 0, 0, group));
    const glow = new THREE.Group();
    glow.name = `${name}-soft-glow`;
    glow.userData.framingIgnore = true;
    function radiance(color, width, height, y, order) {
      const material = new THREE.SpriteMaterial({
        map: glowMap, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
        depthTest: true, depthWrite: false, toneMapped: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.position.y = y;
      sprite.scale.set(width, height, 1);
      sprite.renderOrder = order;
      glow.add(sprite);
      return material;
    }
    const glowMaterial = radiance(0xffa238, 0.82, 0.82, 0.69, 4);
    const auraMaterial = radiance(0xffc25a, 0.30, 0.34, 0.70, 5);
    const hotspotMaterial = radiance(0xfff3d9, 0.07, 0.07, 0.714, 6);
    hotspotMaterial.color.multiplyScalar(2.2);
    const light = new THREE.PointLight(0xff922c, 0, 1.15, 2);
    light.position.set(0, 0.708, 0);
    group.add(light);
    const strokes = letter === 'A'
      ? [[-0.04, 0.04, 0, -0.04], [0, -0.04, 0.04, 0.04], [-0.022, 0, 0.022, 0]]
      : [[-0.035, -0.04, -0.035, 0.04], [-0.035, -0.04, 0.015, -0.04],
        [0.015, -0.04, 0.035, -0.02], [0.035, -0.02, 0.015, 0],
        [0.015, 0, -0.035, 0], [0.015, 0, 0.035, 0.02],
        [0.035, 0.02, 0.015, 0.04], [0.015, 0.04, -0.035, 0.04]];
    const labelPoints = strokes.flatMap(([x1, z1, x2, z2]) => [
      new THREE.Vector3(x1, 0.225, 0.34 + z1),
      new THREE.Vector3(x2, 0.225, 0.34 + z2),
    ]);
    segments(labelPoints, mat.label, group);
    return {
      group, bulb, glassMaterial, filament, filamentMaterial,
      glow, glowMaterial, auraMaterial, hotspotMaterial, light,
    };
  }
  const lamps = [lamp('lamp-a', -0.50, 'A'), lamp('lamp-b', 0.50, 'B')];

  const groups = {};
  for (const name of ['common', 'tail', 'series', 'parallel', 'dimmer']) {
    groups[name] = new THREE.Group();
    groups[name].name = `cables-${name}`;
    root.add(groups[name]);
  }
  const definitions = [
    ['common', 'batteryPositive', 'mainIn', 'supply', 'redWire', [[-1.28, -0.68]]],
    ['common', 'mainOut', 'meterIn', 'supply', 'redWire', []],
    ['tail', 'lampBLeft', 'lampARight', 'supply', 'blueWire', []],
    ['tail', 'lampALeft', 'batteryNegative', 'supply', 'darkWire', [[-0.98, 0.82]]],
    ['series', 'meterOut', 'lampBRight', 'supply', 'blueWire', [[1.38, -0.42], [1.30, 0.48]]],
    ['dimmer', 'meterOut', 'rheostatTop', 'supply', 'blueWire', []],
    ['dimmer', 'rheostatEnd', 'lampBRight', 'supply', 'blueWire', [[1.36, -0.35], [1.30, 0.48]]],
    ['parallel', 'meterOut', 'junctionPositive', 'supply', 'blueWire', [[0.43, -0.45]]],
    ['parallel', 'junctionPositive', 'branchAIn', 'lampA', 'blueWire', [[-0.38, -0.14]]],
    ['parallel', 'branchAOut', 'lampARight', 'lampA', 'blueWire', []],
    ['parallel', 'lampALeft', 'junctionNegative', 'lampA', 'darkWire', []],
    ['parallel', 'junctionPositive', 'branchBIn', 'lampB', 'blueWire', []],
    ['parallel', 'branchBOut', 'lampBRight', 'lampB', 'blueWire', []],
    ['parallel', 'lampBLeft', 'junctionNegative', 'lampB', 'darkWire', [[0.12, 1.08], [-0.45, 1.17]]],
    ['parallel', 'junctionNegative', 'batteryNegative', 'supply', 'darkWire', [[-1.17, 0.90]]],
  ];
  const arrowGeometry = new THREE.ConeGeometry(0.026, 0.065, 8);
  const shaftGeometry = new THREE.CylinderGeometry(0.0075, 0.0075, 0.055, 8);
  const haloGeometry = new THREE.ConeGeometry(0.039, 0.09, 8);
  const cables = definitions.map(([group, from, to, flow, material, via], index) => {
    const points = [terminals[from], ...via.map(([x, z]) => new THREE.Vector3(x, 0.34, z)), terminals[to]];
    const curve = new THREE.CatmullRomCurve3(points.map(point => point.clone()));
    curve.arcLengthDivisions = 100;
    const wire = mesh(new THREE.TubeGeometry(curve, 48, 0.017, 6, false), mat[material], 0, 0, 0, groups[group]);
    wire.name = `cable-${from}-${to}`;
    const arrowGroup = new THREE.Group();
    arrowGroup.userData.framingIgnore = true;
    groups[group].add(arrowGroup);
    const count = Math.max(1, Math.min(3, Math.floor(curve.getLength() / 0.24)));
    const arrows = Array.from({ length: count }, () => {
      const arrow = new THREE.Group();
      arrowGroup.add(arrow);
      auxiliary(mesh(shaftGeometry, mat.arrows, 0, -0.034, 0, arrow));
      auxiliary(mesh(arrowGeometry, mat.arrows, 0, 0.02, 0, arrow));
      auxiliary(mesh(haloGeometry, mat.arrowHalo, 0, 0.02, 0, arrow));
      return arrow;
    });
    return { group, from, to, flow, curve, wire, arrowGroup, arrow: arrows[0], arrows, index };
  });

  const anchors = [
    [-1.20, 0.42, 0], [-0.84, 0.40, -0.94], [0.93, 0.72, COIL_Z], [0.50, 0.70, 0.74],
  ].map(([x, y, z]) => {
    const anchor = new THREE.Object3D();
    anchor.position.set(x, y, z);
    root.add(anchor);
    return anchor;
  });
  const targets = {
    main: new THREE.Box3(new THREE.Vector3(-1.12, 0.22, -1.08), new THREE.Vector3(-0.55, 0.66, -0.80)),
    branchA: new THREE.Box3(new THREE.Vector3(-0.76, 0.22, -0.02), new THREE.Vector3(-0.24, 0.65, 0.26)),
    branchB: new THREE.Box3(new THREE.Vector3(0.24, 0.22, -0.02), new THREE.Vector3(0.76, 0.65, 0.26)),
    slider: new THREE.Box3(),
  };
  let experiment = createExperiment(), solution, currentTime = 0;
  const tangent = new THREE.Vector3();
  function setTime(time) {
    currentTime = time;
    cables.forEach(({ curve, arrowGroup, arrows, flow, index }) => {
      arrowGroup.visible = solution.active[flow];
      if (!arrowGroup.visible) return;
      arrows.forEach((arrow, markerIndex) => {
        const phase = ((time / 3 + index * 0.173 + markerIndex / arrows.length) % 1 + 1) % 1;
        const t = 0.03 + 0.94 * phase;
        curve.getPointAt(t, arrow.position);
        arrow.position.y += 0.022;
        curve.getTangentAt(t, tangent).normalize();
        arrow.quaternion.setFromUnitVectors(UP, tangent);
        arrow.scale.setScalar(Math.min(1, phase / 0.08, (1 - phase) / 0.08));
      });
    });
  }
  function setExperiment(next) {
    experiment = createExperiment(next);
    solution = solveCircuit(experiment);
    groups.tail.visible = experiment.preset !== 'parallel';
    groups.series.visible = experiment.preset === 'series';
    groups.parallel.visible = experiment.preset === 'parallel';
    groups.dimmer.visible = experiment.preset === 'dimmer';
    parallelParts.visible = experiment.preset === 'parallel';
    coilHighlight.visible = experiment.preset === 'dimmer';
    mainSwitch.rotation.z = experiment.mainClosed ? 0 : 0.65;
    branchA.rotation.z = experiment.branchAClosed ? 0 : 0.65;
    branchB.rotation.z = experiment.branchBClosed ? 0 : 0.65;
    wiper.position.x = COIL_START + experiment.slider * (COIL_END - COIL_START);
    targets.slider.min.set(wiper.position.x - 0.18, 0.50, COIL_Z - 0.18);
    targets.slider.max.set(wiper.position.x + 0.18, 0.87, COIL_Z + 0.18);
    highlightGeometry.setDrawRange(0, Math.floor(experiment.slider * COIL_SEGMENTS) * COIL_RADIAL * 6);
    meterNeedle.rotation.z = Math.PI / 4 - Math.PI / 2 * Math.min(1, solution.current);
    lamps.forEach((lamp, index) => {
      const brightness = Math.sqrt(solution.lampPowers[index] / (MODEL.voltage ** 2 / MODEL.lampResistance));
      lamp.filamentMaterial.emissiveIntensity = brightness ? 0.65 + brightness * 18 : 0;
      lamp.glassMaterial.emissiveIntensity = brightness * 0.08;
      lamp.glow.visible = brightness > 0;
      lamp.glowMaterial.opacity = brightness * 0.30;
      lamp.auraMaterial.opacity = brightness * 0.40;
      lamp.hotspotMaterial.opacity = brightness * 0.85;
      lamp.light.intensity = brightness * 2.0;
    });
    setTime(currentTime);
    return solution;
  }
  function setEnvironment(kind) {
    if (kind !== 'paper' && kind !== 'dark') throw new RangeError(`Unknown circuit environment: ${kind}`);
    mat.highlight.color.setHex(kind === 'paper' ? 0x12677a : 0x67d3e6);
    mat.arrows.color.setHex(kind === 'paper' ? 0x006882 : 0x77edff);
    mat.arrowHalo.color.setHex(kind === 'paper' ? 0x0088a3 : 0x24c8f2);
  }
  setExperiment(experiment);

  const safety = [];
  for (let i = 0; i < 64; i++) {
    const angle = i * Math.PI / 32, radius = FLOOR_SCALE * 1.263;
    safety.push(radius * Math.cos(angle), -0.012, radius * Math.sin(angle));
  }
  const bounds = new THREE.Box3().setFromObject(root);
  // Optical glow must not enlarge the physical rig or shift its camera fit.
  for (const lamp of lamps) lamp.group.add(lamp.glow);
  return {
    root,
    bounds: { top: bounds.max.y + 0.04, bottom: Math.min(0, bounds.min.y), halfW: BASE_RADIUS },
    parts: [], joints: anchors, mat,
    framingSafety: { points: safety, radius: 0.02 },
    body: {
      base, terminals, cables, groups, parallelParts, mainSwitch, branchA, branchB,
      meterNeedle, coilHighlight, highlightGeometry, wiper, lamps, targets,
      sliderStart: new THREE.Vector3(COIL_START, 0.74, COIL_Z),
      sliderEnd: new THREE.Vector3(COIL_END, 0.74, COIL_Z),
      setExperiment, setTime, setEnvironment,
      get experiment() { return experiment; },
      get solution() { return solution; },
      get time() { return currentTime; },
    },
  };
}
