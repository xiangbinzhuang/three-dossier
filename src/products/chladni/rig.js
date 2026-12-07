import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EXCITERS, MODEL, createExperiment, demonstration, driveForces, flight, modeShape, nodalSegments, random, sample } from './physics.js';

export const PLATE_SIDE = 2;
export const WORLD_SCALE = PLATE_SIDE / MODEL.side;
export const PLATE_TOP = 1.18;
export const BASE_TOP = 0.225;
const PLATE_THICKNESS = MODEL.thickness * WORLD_SCALE;
const SEGMENTS = 64;

function finishTexture() {
  const N = 256, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const grain = 0.68 + 0.17 * random(y, 30) + 0.15 * random(y * N + x, 31);
      const offset = (y * N + x) * 4, value = Math.round(grain * 255);
      data.set([value, value, value, 255], offset);
    }
  }
  const texture = new THREE.DataTexture(data, N, N);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function contactTexture() {
  const N = 128, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const radius = Math.hypot((x + 0.5) / N * 2 - 1, (y + 0.5) / N * 2 - 1);
      data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - radius) ** 2)], (y * N + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, N, N);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function plateGeometry() {
  const geometry = new THREE.BoxGeometry(PLATE_SIDE, PLATE_THICKNESS, PLATE_SIDE, SEGMENTS, 1, SEGMENTS);
  const stride = SEGMENTS + 1, top = stride * 4, bottom = top + stride ** 2, edges = [];
  for (const face of [top, bottom]) {
    for (let i = 0; i < SEGMENTS; i++) {
      edges.push(face + i, face + i + 1, face + SEGMENTS * stride + i, face + SEGMENTS * stride + i + 1);
      edges.push(face + i * stride, face + (i + 1) * stride,
        face + i * stride + SEGMENTS, face + (i + 1) * stride + SEGMENTS);
    }
  }
  for (let row = 8; row < SEGMENTS; row += 8) {
    for (let i = 0; i < SEGMENTS; i++) {
      edges.push(top + row * stride + i, top + row * stride + i + 1,
        top + i * stride + row, top + (i + 1) * stride + row);
    }
  }
  geometry.userData.xrayEdges = edges;
  geometry.getAttribute('position').setUsage(THREE.DynamicDrawUsage);
  geometry.getAttribute('normal').setUsage(THREE.DynamicDrawUsage);
  return geometry;
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'chladni';
  const brushed = finishTexture();
  const mat = {
    base: new THREE.MeshStandardMaterial({
      color: 0x242729, metalness: 0.5, roughness: 0.58, roughnessMap: brushed, bumpMap: brushed, bumpScale: 0.0007,
    }),
    brass: new THREE.MeshStandardMaterial({
      color: 0xb69a65, metalness: 0.88, roughness: 0.45, roughnessMap: brushed, envMapIntensity: 1.3,
    }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb3bdc6, metalness: 0.9, roughness: 0.28, roughnessMap: brushed }),
    plate: new THREE.MeshPhysicalMaterial({
      color: 0x3e454b, metalness: 0.72, roughness: 0.50, roughnessMap: brushed, envMapIntensity: 0.75,
      bumpMap: brushed, bumpScale: 0.00025, anisotropy: 0.35, clearcoat: 0.12, clearcoatRoughness: 0.38,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x11171b, metalness: 0.05, roughness: 0.86 }),
    recess: new THREE.MeshStandardMaterial({ color: 0x13181b, metalness: 0.4, roughness: 0.65 }),
    grains: new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.02, roughness: 0.92 }),
    coilA: new THREE.MeshStandardMaterial({ color: 0xb77743, metalness: 0.78, roughness: 0.38, emissive: 0x66240b }),
    coilB: new THREE.MeshStandardMaterial({ color: 0xb77743, metalness: 0.78, roughness: 0.38, emissive: 0x66240b }),
    nodes: new THREE.LineBasicMaterial({ color: 0x8bc4ce, transparent: true, opacity: 0.75, depthWrite: false }),
    etching: new THREE.LineBasicMaterial({ color: 0xbca676, transparent: true, opacity: 0.45 }),
    contact: new THREE.MeshBasicMaterial({
      color: 0x05090c, map: contactTexture(), transparent: true, opacity: 0.55, depthWrite: false,
    }),
  };
  mat.housing = mat.brass.clone();
  mat.housing.side = THREE.DoubleSide;
  function mesh(geometry, material, x, y, z, parent = root) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  }
  const box = (w, h, d, radius, material, x, y, z, parent = root) =>
    mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material, x, y, z, parent);
  const cylinder = (r, h, material, x, y, z, parent = root, segments = 64) =>
    mesh(new THREE.CylinderGeometry(r, r, h, segments), material, x, y, z, parent);
  function screw(x, y, z) {
    cylinder(0.026, 0.007, mat.steel, x, y, z, root, 24);
    cylinder(0.0105, 0.0015, mat.recess, x, y + 0.004, z, root, 6);
  }
  const contact = new THREE.Group();
  contact.name = 'soft-contact-occlusion';
  contact.userData.framingIgnore = true;
  root.add(contact);
  function contactPatch(width, depth, x, y, z) {
    const patch = mesh(new THREE.PlaneGeometry(width, depth), mat.contact, x, y, z, contact);
    patch.rotation.x = -Math.PI / 2;
    patch.castShadow = false;
    patch.userData.preserveAppearance = true;
  }

  for (const x of [-0.99, 0.99]) {
    for (const z of [-0.89, 0.89]) {
      contactPatch(0.32, 0.32, x, 0.0005, z);
      cylinder(0.085, 0.052, mat.rubber, x, 0.026, z);
      cylinder(0.079, 0.014, mat.brass, x, 0.05, z);
    }
  }
  const base = box(2.42, 0.12, 2.22, 0.045, mat.base, 0, 0.113, 0);
  base.name = 'bevelled-instrument-base';
  box(2.40, 0.024, 2.20, 0.011, mat.brass, 0, 0.175, 0);
  box(2.35, 0.05, 2.15, 0.022, mat.base, 0, 0.20, 0);
  for (const x of [-1.08, 1.08]) for (const z of [-0.98, 0.98]) screw(x, BASE_TOP + 0.0035, z);

  contactPatch(0.95, 0.95, 0, BASE_TOP + 0.0006, 0);
  cylinder(0.29, 0.045, mat.steel, 0, BASE_TOP + 0.0225, 0);
  cylinder(0.26, 0.026, mat.brass, 0, BASE_TOP + 0.058, 0);
  const pedestal = mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.45, 64, 1, true, 1.08, Math.PI * 2 - 1.26),
    mat.housing, 0, 0.515, 0);
  pedestal.name = 'open-support-and-exciter-housing';
  cylinder(0.23, 0.026, mat.steel, 0, 0.30, 0);
  const upperGuide = mesh(new THREE.TorusGeometry(0.222, 0.012, 8, 64), mat.steel, 0, 0.74, 0);
  upperGuide.rotation.x = Math.PI / 2;
  for (let i = 0; i < 6; i++) {
    const angle = Math.PI * 2 * i / 6;
    screw(0.265 * Math.cos(angle), BASE_TOP + 0.049, 0.265 * Math.sin(angle));
  }
  cylinder(0.075, 0.19, mat.steel, 0, 0.842, 0);
  cylinder(0.115, 0.025, mat.brass, 0, 0.9495, 0);
  const supportY = PLATE_TOP - PLATE_THICKNESS - 0.025;
  const braces = new THREE.Group();
  braces.name = 'fixed-edge-frame-braces';
  root.add(braces);
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI * i / 2;
    const a = new THREE.Vector3(0, 0.962, 0);
    const b = new THREE.Vector3(0.99 * Math.cos(angle), supportY - 0.01, 0.99 * Math.sin(angle));
    const arm = box(0.041, a.distanceTo(b), 0.048, 0.012, mat.steel,
      (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, braces);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
  }
  const supports = new THREE.Group();
  supports.name = 'four-simply-supported-edges';
  root.add(supports);
  for (const sign of [-1, 1]) {
    box(2.07, 0.05, 0.055, 0.009, mat.brass, 0, supportY, sign, supports);
    box(0.055, 0.05, 1.97, 0.009, mat.brass, sign, supportY, 0, supports);
  }

  const windingPath = new THREE.CatmullRomCurve3(Array.from({ length: 241 }, (_, i) => {
    const angle = i / 240 * Math.PI * 24;
    return new THREE.Vector3(0.044 * Math.cos(angle), 0.40 + i / 240 * 0.20, 0.044 * Math.sin(angle));
  }));
  const winding = new THREE.TubeGeometry(windingPath, 240, 0.0032, 6, false);
  const actuators = EXCITERS.map((port, index) => {
    const driver = new THREE.Group();
    driver.name = `off-center-drive-${index === 0 ? 'A' : 'B'}`;
    const x = index === 0 ? -0.078 : 0.078, z = 0.048;
    driver.position.set(x, 0, z);
    root.add(driver);
    for (const y of [0.37, 0.645]) {
      const guide = mesh(new THREE.TorusGeometry(0.054, 0.009, 8, 32), mat.steel, 0, y, 0, driver);
      guide.rotation.x = Math.PI / 2;
    }
    const moving = new THREE.Group();
    moving.name = 'moving-coil-and-transmission';
    driver.add(moving);
    cylinder(0.017, 0.36, mat.steel, 0, 0.51, 0, moving, 24);
    const coil = mesh(winding, index === 0 ? mat.coilA : mat.coilB, 0, 0, 0, moving);
    coil.name = 'copper-voice-coil';
    coil.userData.preserveAppearance = true;
    cylinder(0.027, 0.015, mat.brass, 0, 0.6875, 0, moving, 24);
    const start = new THREE.Vector3(0, 0.695, 0);
    const end = new THREE.Vector3((port.u - 0.5) * PLATE_SIDE - x,
      PLATE_TOP - PLATE_THICKNESS - 0.009, (port.v - 0.5) * PLATE_SIDE - z);
    const rod = cylinder(0.01, start.distanceTo(end), mat.steel,
      end.x / 2, (start.y + end.y) / 2, end.z / 2, moving, 16);
    rod.name = 'off-center-force-transmission';
    rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
    const pad = cylinder(0.025, 0.018, mat.brass, end.x, end.y, end.z, moving, 24);
    pad.name = 'off-center-plate-contact';
    const arrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, 0.79, 0.082), 0.09, index === 0 ? 0xffa16a : 0x8bd8e8, 0.024, 0.014);
    arrow.name = 'relative-alternating-drive-force';
    arrow.visible = false;
    arrow.userData.framingIgnore = true;
    arrow.traverse((object) => { object.userData.preserveAppearance = true; });
    driver.add(arrow);
    return { moving, coil, arrow, pad, port, modeValue: 0 };
  });

  const knob = new THREE.Group();
  knob.position.set(0.88, BASE_TOP, 0.88);
  root.add(knob);
  cylinder(0.079, 0.015, mat.steel, 0, 0.0075, 0, knob);
  cylinder(0.066, 0.042, mat.recess, 0, 0.032, 0, knob, 48);
  cylinder(0.064, 0.009, mat.brass, 0, 0.0575, 0, knob);
  box(0.006, 0.002, 0.031, 0.0008, mat.recess, 0, 0.063, -0.035, knob);
  const ticks = [];
  for (let i = 0; i <= 16; i++) {
    const angle = -Math.PI * 0.75 + i * Math.PI * 1.5 / 16;
    for (const r of [0.092, i % 4 === 0 ? 0.112 : 0.102]) {
      ticks.push(new THREE.Vector3(0.88 + r * Math.sin(angle), BASE_TOP + 0.001, 0.88 - r * Math.cos(angle)));
    }
  }
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), mat.etching));

  const plate = mesh(plateGeometry(), mat.plate, 0, PLATE_TOP - PLATE_THICKNESS / 2, 0);
  plate.name = 'flexural-steel-plate';
  plate.frustumCulled = false;
  const positions = plate.geometry.getAttribute('position'), normals = plate.geometry.getAttribute('normal');
  const rest = positions.array.slice(), restNormals = normals.array.slice();
  const values = new Float32Array(positions.count * 3);
  const nodes = new THREE.LineSegments(new THREE.BufferGeometry(), mat.nodes);
  nodes.name = 'analytic-zero-displacement-contours';
  nodes.userData.framingIgnore = true;
  root.add(nodes);

  const grains = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat.grains, MODEL.grainCount);
  grains.name = 'individual-sand-grains';
  grains.castShadow = true;
  grains.frustumCulled = false;
  grains.userData.preserveAppearance = true;
  grains.userData.framingIgnore = true;
  grains.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(grains);
  const radii = new Float32Array(MODEL.grainCount), heights = new Float32Array(MODEL.grainCount);
  const phases = new Float32Array(MODEL.grainCount);
  const dummy = new THREE.Object3D(), color = new THREE.Color(), grainVertex = new THREE.Vector3();
  const grainVertices = grains.geometry.getAttribute('position');
  for (let i = 0; i < MODEL.grainCount; i++) {
    const radius = 0.0033 + 0.0013 * random(i, 3);
    dummy.rotation.set(random(i, 4) * Math.PI, random(i, 5) * Math.PI, random(i, 6) * Math.PI);
    dummy.scale.set(radius, radius * (0.65 + 0.25 * random(i, 7)), radius * (0.75 + 0.3 * random(i, 8)));
    dummy.updateMatrix();
    grains.setMatrixAt(i, dummy.matrix);
    color.setHSL(0.105 + 0.02 * random(i, 9), 0.22 + 0.12 * random(i, 10), 0.67 + 0.19 * random(i, 11));
    grains.setColorAt(i, color);
    radii[i] = Math.max(dummy.scale.x, dummy.scale.y, dummy.scale.z);
    let lowest = Infinity;
    for (let vertex = 0; vertex < grainVertices.count; vertex++) {
      grainVertex.fromBufferAttribute(grainVertices, vertex).applyMatrix4(dummy.matrix);
      lowest = Math.min(lowest, grainVertex.y);
    }
    heights[i] = -lowest + 0.00015;
    phases[i] = random(i, 13);
  }

  const antinodeAnchor = new THREE.Object3D(), nodeAnchor = new THREE.Object3D(), edgeAnchor = new THREE.Object3D();
  edgeAnchor.position.set(-1, PLATE_TOP, 0.4);
  root.add(antinodeAnchor, nodeAnchor, edgeAnchor);
  let experiment = createExperiment(), modeVisible = false, cutaway = false, antinodeValue = 0;
  let lastState = demonstration(0);
  const point = {};
  function setExperiment(next) {
    modeShape(next.mode.id, next.mix, 0.5, 0.5, point);
    experiment = next;
    for (let i = 0; i < positions.count; i++) {
      modeShape(next.mode.id, next.mix, rest[i * 3] / PLATE_SIDE + 0.5, rest[i * 3 + 2] / PLATE_SIDE + 0.5, point);
      values.set([point.value, point.du / PLATE_SIDE, point.dv / PLATE_SIDE], i * 3);
    }
    const segments = nodalSegments(next), linePositions = new Float32Array(segments.length / 2 * 3);
    let nearest = Infinity;
    for (let i = 0; i < segments.length; i += 2) {
      linePositions.set([(segments[i] - 0.5) * PLATE_SIDE, PLATE_TOP + 0.002, (segments[i + 1] - 0.5) * PLATE_SIDE], i / 2 * 3);
      const distance = (segments[i] - 0.65) ** 2 + (segments[i + 1] - 0.5) ** 2;
      if (distance < nearest) {
        nearest = distance;
        nodeAnchor.position.set(linePositions[i / 2 * 3], PLATE_TOP + 0.014, linePositions[i / 2 * 3 + 2]);
      }
    }
    let peak = 0;
    for (let i = 0; i < positions.count; i++) {
      if (restNormals[i * 3 + 1] < 0.5 || Math.abs(rest[i * 3]) > 0.8 || Math.abs(rest[i * 3 + 2]) > 0.8) continue;
      if (Math.abs(values[i * 3]) > peak) {
        peak = Math.abs(values[i * 3]);
        antinodeValue = values[i * 3];
        antinodeAnchor.position.set(rest[i * 3], PLATE_TOP + 0.014, rest[i * 3 + 2]);
      }
    }
    for (const actuator of actuators) {
      actuator.modeValue = modeShape(next.mode.id, next.mix, actuator.port.u, actuator.port.v, point).value;
    }
    const previous = nodes.geometry;
    nodes.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(linePositions, 3));
    previous.dispose();
    knob.rotation.y = -next.mix * Math.PI * 0.75;
  }
  function setModeShape(visible) {
    if (typeof visible !== 'boolean') throw new TypeError('Mode-shape visibility must be a boolean');
    modeVisible = visible;
    nodes.visible = visible && lastState.contour > 0;
  }
  function setCutaway(visible) {
    if (typeof visible !== 'boolean') throw new TypeError('Teaching cutaway visibility must be a boolean');
    if (cutaway === visible) return;
    cutaway = visible;
    braces.visible = !visible;
    mat.plate.transparent = visible;
    mat.plate.opacity = visible ? 0.18 : 1;
    mat.plate.depthWrite = !visible;
    mat.plate.needsUpdate = true;
    plate.castShadow = !visible;
  }
  function setFrame(sand, time) {
    lastState = demonstration(time);
    const amplitude = experiment.drive * 1e-6 * WORLD_SCALE * lastState.envelope * (modeVisible ? MODEL.deflectionGain : 1);
    const phase = Math.PI * 2 * MODEL.displayHz * time;
    const displacement = amplitude * Math.cos(phase);
    for (let i = 0; i < positions.count; i++) {
      const offset = i * 3;
      positions.array[offset + 1] = rest[offset + 1] + displacement * values[offset];
      if (Math.abs(restNormals[offset + 1]) > 0.5) {
        const x = -displacement * values[offset + 1], z = -displacement * values[offset + 2];
        const sign = restNormals[offset + 1], inverse = sign / Math.hypot(x, 1, z);
        normals.setXYZ(i, x * inverse, inverse, z * inverse);
      }
    }
    positions.needsUpdate = true;
    normals.needsUpdate = true;
    nodes.visible = modeVisible && lastState.contour > 0;
    mat.nodes.opacity = 0.75 * lastState.contour;
    antinodeAnchor.position.y = PLATE_TOP + displacement * antinodeValue + 0.014;
    const forces = driveForces(experiment, time);
    actuators.forEach((actuator, i) => {
      actuator.moving.position.y = displacement * actuator.modeValue;
      const force = forces[i];
      actuator.coil.material.emissiveIntensity = Math.abs(force) * 0.65;
      actuator.arrow.visible = Math.abs(force) > 0.025;
      actuator.arrow.position.y = 0.79 + actuator.moving.position.y;
      actuator.arrow.setDirection(new THREE.Vector3(0, force < 0 ? -1 : 1, 0));
      actuator.arrow.setLength(0.04 + Math.abs(force) * 0.10, 0.024, 0.014);
    });
    const matrices = grains.instanceMatrix.array;
    for (let i = 0; i < MODEL.grainCount; i++) {
      const u = sand[i * 2], v = sand[i * 2 + 1];
      modeShape(experiment.mode.id, experiment.mix, u, v, point);
      const hop = MODEL.hopHeight * Math.max(0, Math.abs(point.value) - 0.06)
        * experiment.drive / 80 * lastState.envelope * flight(time, phases[i]);
      matrices[i * 16 + 12] = (u - 0.5) * PLATE_SIDE;
      const slope = Math.hypot(displacement * point.du / PLATE_SIDE, displacement * point.dv / PLATE_SIDE);
      matrices[i * 16 + 13] = PLATE_TOP + displacement * point.value + heights[i] + radii[i] * slope + hop;
      matrices[i * 16 + 14] = (v - 0.5) * PLATE_SIDE;
    }
    grains.instanceMatrix.needsUpdate = true;
  }
  setExperiment(experiment);
  setModeShape(false);
  setFrame(sample(experiment, 0), 0);
  return {
    root,
    bounds: { top: PLATE_TOP + 0.12, bottom: 0, halfW: 1.21 },
    framingSafety: { points: [-1, PLATE_TOP, -1, 1, PLATE_TOP, -1, -1, PLATE_TOP, 1, 1, PLATE_TOP, 1], radius: 0.12 },
    parts: [],
    joints: [antinodeAnchor, nodeAnchor, pedestal, edgeAnchor],
    mat,
    body: {
      plate, grains, radii, supports, braces, base, pedestal, nodes, knob, contact, actuators,
      setExperiment, setModeShape, setCutaway, setFrame,
      get experiment() { return experiment; },
      get modeVisible() { return modeVisible; },
      get cutaway() { return cutaway; },
    },
  };
}
