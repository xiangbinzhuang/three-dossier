import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createGlassMaterial } from '../../kit/materials.js';
import { COMPASSES, MODEL, createExperiment, fieldAt, sampleNeedle, simulateNeedles, traceFieldLines } from './physics.js';

export const BASE_RADIUS = 1.50;
export const FLOOR_SCALE = 1.42;
const UP = new THREE.Vector3(0, 1, 0);
const MAX_LINES = 40;
const DIRECTION_PERIOD = 4;

function poleTexture(letter, color) {
  const glyph = letter === 'N'
    ? ['10001', '11001', '11001', '10101', '10011', '10011', '10001']
    : ['01111', '10000', '10000', '01110', '00001', '00001', '11110'];
  const data = new Uint8Array(64 * 64 * 4);
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const row = Math.floor((y - 11) / 6), column = Math.floor((x - 17) / 6);
      const ink = row >= 0 && row < 7 && column >= 0 && column < 5 && glyph[row][column] === '1';
      data.set(ink ? [245, 242, 231, 255] : [...color, 255], (y * 64 + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, 64, 64);
  texture.flipY = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

function baseGeometry() {
  const profile = [
    [0, 0], [1.39, 0], [1.47, 0.035], [1.50, 0.065],
    [1.50, 0.165], [1.47, 0.20], [0, 0.20],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 96);
  const indices = [];
  for (let column = 0; column < 96; column += 12) {
    for (let row = 1; row < profile.length - 1; row++) {
      indices.push(column * profile.length + row, column * profile.length + row + 1);
    }
  }
  for (const row of [1, 3, 4, 5]) {
    for (let column = 0; column < 96; column++) {
      indices.push(column * profile.length + row, (column + 1) * profile.length + row);
    }
  }
  geometry.userData.xrayEdges = indices;
  return geometry;
}

function observationPlate() {
  const shape = new THREE.Shape();
  shape.absarc(0, 0, 1.40, 0, Math.PI * 2, false);
  const slot = new THREE.Path();
  slot.moveTo(-1.18, -0.055);
  slot.lineTo(1.18, -0.055);
  slot.absarc(1.18, 0, 0.055, -Math.PI / 2, Math.PI / 2, false);
  slot.lineTo(-1.18, 0.055);
  slot.absarc(-1.18, 0, 0.055, Math.PI / 2, Math.PI * 1.5, false);
  shape.holes.push(slot);
  return new THREE.ExtrudeGeometry(shape, {
    depth: 0.04, bevelEnabled: false, curveSegments: 128,
  }).rotateX(-Math.PI / 2).translate(0, MODEL.plateTop - 0.04, 0);
}

export function createRig() {
  const root = new THREE.Group();
  root.name = 'magnetic-field-workbench';
  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x20262c, metalness: 0.62, roughness: 0.42 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xb69b69, metalness: 0.87, roughness: 0.35 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xaebbc5, metalness: 0.86, roughness: 0.27 }),
    recess: new THREE.MeshStandardMaterial({ color: 0x10161c, metalness: 0.30, roughness: 0.65 }),
    red: new THREE.MeshStandardMaterial({ color: 0x9d3034, metalness: 0.26, roughness: 0.38 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x28598e, metalness: 0.30, roughness: 0.34 }),
    glass: createGlassMaterial({ color: 0xc6e2e8, opacity: 0.18, roughness: 0.07 }),
    face: new THREE.MeshStandardMaterial({ color: 0xe7e1cf, metalness: 0.02, roughness: 0.80 }),
    north: new THREE.MeshStandardMaterial({ color: 0xbc3438, metalness: 0.25, roughness: 0.38 }),
    south: new THREE.MeshStandardMaterial({ color: 0xc0c9cd, metalness: 0.72, roughness: 0.30 }),
    ticks: new THREE.LineBasicMaterial({ color: 0x47483f, transparent: true, opacity: 0.80 }),
    field: new THREE.MeshBasicMaterial({ color: 0x85d7e8, transparent: true, opacity: 0.52, toneMapped: false }),
    arrows: new THREE.MeshBasicMaterial({ color: 0x9de8f5, transparent: true, opacity: 0.92, toneMapped: false }),
    selected: new THREE.MeshBasicMaterial({ color: 0xffaa62 }),
    nullPoint: new THREE.LineBasicMaterial({ color: 0xa9dce6, transparent: true, opacity: 0.80 }),
    tagN: new THREE.MeshBasicMaterial({ map: poleTexture('N', [157, 48, 52]) }),
    tagS: new THREE.MeshBasicMaterial({ map: poleTexture('S', [40, 89, 142]) }),
  };
  function mesh(geometry, material, x = 0, y = 0, z = 0, parent = root) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  }
  const cylinder = (r, h, material, x, y, z, parent = root, segments = 48) =>
    mesh(new THREE.CylinderGeometry(r, r, h, segments), material, x, y, z, parent);
  const box = (w, h, d, radius, material, x, y, z, parent = root) =>
    mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material, x, y, z, parent);
  function torus(radius, tube, material, y, parent = root) {
    const object = mesh(new THREE.TorusGeometry(radius, tube, 8, 96), material, 0, y, 0, parent);
    object.rotation.x = Math.PI / 2;
    return object;
  }
  function auxiliary(object) {
    object.castShadow = false;
    object.userData.preserveAppearance = true;
    return object;
  }

  const base = mesh(baseGeometry(), mat.base);
  base.name = 'bevelled-nonmagnetic-base';
  cylinder(1.485, 0.018, mat.brass, 0, 0.177, 0, root, 96);
  cylinder(1.447, 0.020, mat.base, 0, 0.207, 0, root, 96);
  torus(1.405, 0.003, mat.brass, 0.218);
  const standoffs = [];
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + i * Math.PI / 2;
    const x = 1.26 * Math.cos(angle), z = 1.26 * Math.sin(angle);
    cylinder(0.070, 0.014, mat.silver, x, 0.224, z);
    const post = cylinder(0.036, 0.245, mat.brass, x, 0.3475, z);
    cylinder(0.060, 0.009, mat.silver, x, MODEL.plateTop + 0.0045, z);
    standoffs.push(post);
  }
  const plate = mesh(observationPlate(), mat.glass);
  plate.name = 'slotted-clear-observation-plate';
  plate.castShadow = false;
  plate.renderOrder = 2;
  torus(1.395, 0.005, mat.silver, MODEL.plateTop - 0.020);
  const rail = cylinder(0.025, 2.40, mat.silver, 0, 0.35, 0);
  rail.rotation.z = Math.PI / 2;
  for (const x of [-1.20, 1.20]) {
    cylinder(0.058, 0.133, mat.brass, x, 0.2835, 0);
    cylinder(0.065, 0.012, mat.silver, x, 0.223, 0);
  }

  const barSlots = Array.from({ length: 2 }, (_, index) => {
    const group = new THREE.Group();
    group.name = `magnet-carriage-${index + 1}`;
    root.add(group);
    cylinder(0.052, 0.07, mat.brass, 0, 0.35, 0, group);
    cylinder(0.026, 0.33, mat.silver, 0, 0.515, 0, group);
    cylinder(0.070, 0.018, mat.brass, 0, 0.671, 0, group);
    const magnet = new THREE.Group();
    magnet.position.y = MODEL.magnetY;
    magnet.name = `bar-magnet-${index + 1}`;
    group.add(magnet);
    box(0.39, 0.20, 0.26, 0.014, mat.red, -0.195, 0, 0, magnet);
    box(0.39, 0.20, 0.26, 0.014, mat.blue, 0.195, 0, 0, magnet);
    for (const [x, material] of [[-0.205, mat.tagN], [0.205, mat.tagS]]) {
      const front = auxiliary(mesh(new THREE.PlaneGeometry(0.115, 0.135), material, x, 0, 0.1305, magnet));
      front.renderOrder = 3;
      const top = auxiliary(mesh(new THREE.PlaneGeometry(0.115, 0.135), material, x, 0.1005, 0, magnet));
      top.rotation.x = -Math.PI / 2;
      top.renderOrder = 3;
    }
    return { group, magnet };
  });

  const compassGroup = new THREE.Group();
  compassGroup.name = 'eight-fixed-compass-instruments';
  root.add(compassGroup);
  const tickPoints = [];
  const needleShape = new THREE.Shape();
  needleShape.moveTo(0, -0.018);
  needleShape.lineTo(0.078, 0);
  needleShape.lineTo(0, 0.018);
  needleShape.closePath();
  const needleGeometry = new THREE.ExtrudeGeometry(needleShape, {
    depth: 0.008, bevelEnabled: false,
  }).rotateX(-Math.PI / 2);
  const compasses = COMPASSES.map((point, index) => {
    const group = new THREE.Group();
    group.name = `compass-${index + 1}`;
    group.position.set(point.x, 0, point.z);
    compassGroup.add(group);
    cylinder(0.112, 0.052, mat.brass, 0, MODEL.plateTop + 0.026, 0, group);
    cylinder(0.099, 0.005, mat.face, 0, 0.565, 0, group);
    torus(0.106, 0.006, mat.brass, 0.570, group);
    const selected = auxiliary(mesh(new THREE.RingGeometry(0.119, 0.123, 48),
      mat.selected, 0, MODEL.plateTop + 0.002, 0, group));
    selected.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 16; i++) {
      const angle = i * Math.PI / 8;
      for (const radius of [i % 4 === 0 ? 0.078 : 0.085, 0.093]) {
        tickPoints.push(new THREE.Vector3(
          point.x + radius * Math.cos(angle), 0.569, point.z + radius * Math.sin(angle)));
      }
    }
    const needle = new THREE.Group();
    needle.name = `compass-needle-${index + 1}`;
    needle.position.y = MODEL.needleY;
    group.add(needle);
    const north = auxiliary(mesh(needleGeometry, mat.north, 0, 0, 0, needle));
    north.name = 'north-seeking-red-tip';
    const south = auxiliary(mesh(needleGeometry, mat.south, 0, 0, 0, needle));
    south.rotation.y = Math.PI;
    cylinder(0.009, 0.026, mat.silver, 0, 0.579, 0, group);
    mesh(new THREE.SphereGeometry(0.012, 16, 8), mat.brass, 0, 0.594, 0, group);
    return { group, needle, north, selected };
  });
  compassGroup.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(tickPoints), mat.ticks));

  const fieldGroup = new THREE.Group();
  fieldGroup.name = 'static-magnetic-field-lines';
  root.add(fieldGroup);
  const arrowGeometry = new THREE.ConeGeometry(0.015, 0.060, 8);
  const fieldSlots = Array.from({ length: MAX_LINES }, () => {
    const group = new THREE.Group();
    fieldGroup.add(group);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    const tube = auxiliary(mesh(geometry, mat.field, 0, 0, 0, group));
    const arrows = Array.from({ length: 2 }, () => {
      const arrow = auxiliary(mesh(arrowGeometry, mat.arrows, 0, MODEL.magnetY, 0, group));
      arrow.userData.framingIgnore = true;
      return arrow;
    });
    return { group, tube, arrows, curve: null };
  });
  const midpoint = new THREE.Group();
  midpoint.name = 'midpoint-field-sample';
  midpoint.position.y = MODEL.magnetY;
  const marker = [
    [-0.025, 0, 0], [0.025, 0, 0], [0, -0.025, 0], [0, 0.025, 0],
    [0, 0, -0.025], [0, 0, 0.025],
  ].map(point => new THREE.Vector3(...point));
  midpoint.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(marker), mat.nullPoint));
  root.add(midpoint);

  const selectedAnchor = new THREE.Object3D();
  const fieldAnchor = new THREE.Object3D();
  const sourceAnchor = new THREE.Object3D();
  sourceAnchor.position.set(-0.2, 0, 0.13);
  barSlots[0].magnet.add(sourceAnchor);
  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(1.1, 0.18, 0.85);
  root.add(selectedAnchor, fieldAnchor, baseAnchor);

  let experiment, simulation, paths;
  let selected = 0, currentTime = 0;
  const arrowField = {}, arrowDirection = new THREE.Vector3();
  function setFrame(time) {
    const samples = compasses.map((compass, index) => {
      const state = sampleNeedle(simulation, index, time);
      compass.needle.rotation.y = -state.angle;
      return state;
    });
    fieldSlots.forEach((slot, index) => {
      if (!slot.group.visible) return;
      slot.arrows.forEach((arrow, i) => {
        const phase = (time / DIRECTION_PERIOD + index * 0.173 + i / slot.arrows.length) % 1;
        slot.curve.getPointAt(0.015 + 0.97 * phase, arrow.position);
        fieldAt(experiment, arrow.position, arrowField);
        arrowDirection.set(arrowField.x, arrowField.y, arrowField.z).normalize();
        arrow.quaternion.setFromUnitVectors(UP, arrowDirection);
        arrow.scale.setScalar(Math.min(1, phase / 0.06, (1 - phase) / 0.06));
      });
    });
    currentTime = time;
    return samples;
  }
  function setProbe(index) {
    if (!Number.isInteger(index) || index < 0 || index >= compasses.length) {
      throw new RangeError('Compass probe must be between 0 and 7');
    }
    selected = index;
    compasses.forEach((compass, i) => { compass.selected.visible = i === index; });
    selectedAnchor.position.set(COMPASSES[index].x, 0.60, COMPASSES[index].z);
  }
  function setExperiment(next, nextSimulation = simulateNeedles(next)) {
    const nextPaths = traceFieldLines(next);
    if (!nextPaths.length || nextPaths.length > fieldSlots.length) {
      throw new Error(`Unexpected magnetic field line count: ${nextPaths.length}`);
    }
    experiment = next; simulation = nextSimulation; paths = nextPaths;
    barSlots.forEach((bar, index) => {
      const magnet = experiment.magnets[index];
      bar.group.visible = !!magnet;
      if (magnet) {
        bar.group.position.x = magnet.x;
        bar.magnet.rotation.y = magnet.direction === -1 ? 0 : Math.PI;
      }
    });
    fieldSlots.forEach((slot, index) => {
      const path = paths[index];
      slot.group.visible = !!path;
      if (!path) return;
      const curve = new THREE.CatmullRomCurve3(path.map(p => new THREE.Vector3(p.x, p.y, p.z)),
        false, 'centripetal');
      curve.arcLengthDivisions = Math.max(200, path.length * 2);
      slot.curve = curve;
      const geometry = new THREE.TubeGeometry(curve, Math.min(220, path.length - 1), 0.0032, 5, false);
      slot.tube.geometry.dispose();
      slot.tube.geometry = geometry;
    });
    const middle = paths[Math.floor(paths.length / 2)];
    const point = middle[Math.floor(middle.length / 2)];
    fieldAnchor.position.set(point.x, point.y, point.z);
    midpoint.visible = experiment.configuration !== 'single';
    setFrame(0);
  }
  function setEnvironment(kind) {
    if (kind !== 'paper' && kind !== 'dark') throw new RangeError(`Unknown magnetic environment: ${kind}`);
    mat.field.color.setHex(kind === 'paper' ? 0x186c86 : 0x85d7e8);
    mat.arrows.color.setHex(kind === 'paper' ? 0x115e78 : 0x9de8f5);
    mat.nullPoint.color.setHex(kind === 'paper' ? 0x176980 : 0xa9dce6);
  }
  setExperiment(createExperiment());
  setProbe(0);

  const safety = [];
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24;
    for (const y of [-0.012, MODEL.fieldTop]) {
      safety.push(MODEL.fieldRadius * Math.cos(angle), y, MODEL.fieldRadius * Math.sin(angle));
    }
  }
  const boxBounds = new THREE.Box3().setFromObject(root);
  for (let i = 0; i < safety.length; i += 3) boxBounds.expandByPoint(new THREE.Vector3().fromArray(safety, i));
  return {
    root,
    bounds: {
      top: boxBounds.max.y + 0.035, bottom: Math.min(0, boxBounds.min.y),
      halfW: Math.max(Math.abs(boxBounds.min.x), Math.abs(boxBounds.max.x),
        Math.abs(boxBounds.min.z), Math.abs(boxBounds.max.z)),
    },
    parts: [], joints: [sourceAnchor, selectedAnchor, fieldAnchor, baseAnchor], mat,
    framingSafety: { points: safety, radius: 0.04 },
    body: {
      base, plate, rail, standoffs, barSlots, compasses, compassGroup, fieldGroup, fieldSlots, midpoint,
      setExperiment, setProbe, setFrame, setEnvironment,
      setVisible(kind, visible) {
        if (typeof visible !== 'boolean') throw new TypeError('Magnetic display visibility must be boolean');
        if (kind === 'field') fieldGroup.visible = visible;
        else if (kind === 'compasses') compassGroup.visible = visible;
        else throw new RangeError(`Unknown magnetic display: ${kind}`);
      },
      get experiment() { return experiment; },
      get simulation() { return simulation; },
      get paths() { return paths; },
      get probe() { return selected; },
      get time() { return currentTime; },
    },
  };
}
