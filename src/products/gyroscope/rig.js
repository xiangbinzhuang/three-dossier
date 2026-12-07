import * as THREE from 'three';
import { MODEL, axis, sample, simulate } from './physics.js';

export const BASE_TOP = 0.18;
export const PIVOT_HEIGHT = 1.02;
export const POST_RADIUS = 0.038;
export const SHAFT_LENGTH = 0.88;
export const SPIN_DISPLAY_SCALE = 1 / 20;
const TRAIL_SECONDS = 8;
const FRAMES = MODEL.duration * MODEL.sampleRate;

export function createRig() {
  const root = new THREE.Group();
  root.name = 'gyroscope';
  const mat = {
    base: new THREE.MeshStandardMaterial({ color: 0x1d252c, metalness: 0.72, roughness: 0.33 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x9b8059, metalness: 0.9, roughness: 0.29 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xa8b5bf, metalness: 0.92, roughness: 0.24 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd4a866, metalness: 0.94, roughness: 0.22 }),
    paint: new THREE.MeshStandardMaterial({ color: 0xf2742a, metalness: 0.25, roughness: 0.4 }),
    marks: new THREE.LineBasicMaterial({ color: 0xc1cbd2, transparent: true, opacity: 0.65 }),
  };

  function mesh(geometry, material, x, y, z, parent = root) {
    const object = new THREE.Mesh(geometry, material);
    object.position.set(x, y, z);
    object.castShadow = true;
    parent.add(object);
    return object;
  }

  function cylinder(radius, height, material, x, y, z, parent = root) {
    return mesh(new THREE.CylinderGeometry(radius, radius, height, 64),
      material, x, y, z, parent);
  }

  cylinder(0.84, 0.12, mat.base, 0, 0.06, 0);
  cylinder(0.825, 0.025, mat.trim, 0, 0.1325, 0);
  cylinder(0.81, 0.035, mat.base, 0, 0.1625, 0);
  const dialY = BASE_TOP + 0.006;
  const circle = Array.from({ length: 128 }, (_, i) => {
    const angle = 2 * Math.PI * i / 128;
    return new THREE.Vector3(0.68 * Math.sin(angle), dialY, 0.68 * Math.cos(angle));
  });
  root.add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(circle), mat.marks));
  const ticks = [];
  for (let i = 0; i < 48; i++) {
    const angle = 2 * Math.PI * i / 48;
    for (const radius of [i % 4 === 0 ? 0.63 : 0.655, 0.68]) {
      ticks.push(new THREE.Vector3(radius * Math.sin(angle), dialY, radius * Math.cos(angle)));
    }
  }
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), mat.marks));

  cylinder(0.095, 0.045, mat.trim, 0, BASE_TOP + 0.0225, 0);
  const postBottom = BASE_TOP + 0.035;
  const postTop = PIVOT_HEIGHT - 0.018;
  const post = mesh(new THREE.CylinderGeometry(POST_RADIUS, 0.055, postTop - postBottom, 48),
    mat.steel, 0, (postBottom + postTop) / 2, 0);
  post.name = 'single-point-support';
  const pivot = mesh(new THREE.SphereGeometry(0.035, 32, 24), mat.brass, 0, PIVOT_HEIGHT, 0);
  pivot.name = 'fixed-ball-joint';

  const carrier = new THREE.Group();
  carrier.name = 'transported-axis';
  carrier.position.copy(pivot.position);
  root.add(carrier);
  const shaft = cylinder(0.018, SHAFT_LENGTH, mat.steel, 0, SHAFT_LENGTH / 2, 0, carrier);
  shaft.name = 'massless-shaft';
  cylinder(0.03, 0.024, mat.trim, 0, SHAFT_LENGTH - 0.012, 0, carrier);
  const tip = new THREE.Object3D();
  tip.position.y = SHAFT_LENGTH;
  carrier.add(tip);

  const rotor = new THREE.Group();
  rotor.name = 'spinning-flywheel';
  rotor.position.y = MODEL.offset;
  carrier.add(rotor);
  const flywheel = cylinder(MODEL.radius, MODEL.thickness, mat.brass, 0, 0, 0, rotor);
  flywheel.name = 'uniform-cylinder-flywheel';
  cylinder(0.314, MODEL.thickness + 0.006, mat.steel, 0, 0, 0, rotor);
  for (const y of [-MODEL.thickness / 2 + 0.009, MODEL.thickness / 2 - 0.009]) {
    const rim = mesh(new THREE.TorusGeometry(0.35, 0.01, 12, 80), mat.brass, 0, y, 0, rotor);
    rim.rotation.x = Math.PI / 2;
  }
  cylinder(0.086, 0.19, mat.steel, 0, 0, 0, rotor);
  for (const side of [-1, 1]) {
    cylinder(0.066, 0.027, mat.trim, 0, side * 0.106, 0, rotor);
    for (let i = 0; i < 6; i++) {
      const angle = 2 * Math.PI * i / 6;
      mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.012, 12), mat.trim,
        0.22 * Math.sin(angle), side * 0.069, 0.22 * Math.cos(angle), rotor);
    }
    mesh(new THREE.BoxGeometry(0.065, 0.004, 0.024), mat.paint, 0.265, side * 0.065, 0, rotor);
  }

  const vectors = new THREE.Group();
  vectors.name = 'momentum-and-torque-directions';
  vectors.position.copy(pivot.position);
  vectors.userData.framingIgnore = true;
  root.add(vectors);
  function arrow(color, length, name) {
    const helper = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(), length, color, 0.09, 0.045);
    helper.name = name;
    helper.cone.userData.preserveAppearance = true;
    helper.cone.userData.framingIgnore = true;
    vectors.add(helper);
    return helper;
  }
  const momentum = arrow(0x71d9e8, 0.78, 'angular-momentum-direction');
  const torque = arrow(0xf0a25b, 0.46, 'gravity-torque-direction');
  function setVectors(visible) {
    if (typeof visible !== 'boolean') throw new TypeError('Vector visibility must be a boolean');
    vectors.visible = visible;
  }
  setVectors(false);

  const trailGeometry = new THREE.BufferGeometry();
  trailGeometry.setAttribute('position', new THREE.BufferAttribute(
    new Float32Array((FRAMES + 1) * 3), 3).setUsage(THREE.DynamicDrawUsage));
  const trail = new THREE.Line(trailGeometry, new THREE.LineBasicMaterial({
    color: 0x71d9e8, transparent: true, opacity: 0.5, depthWrite: false,
  }));
  trail.name = 'axis-tip-trail';
  trail.frustumCulled = false;
  trail.userData.framingIgnore = true;
  root.add(trail);

  const safety = { points: new Float32Array((FRAMES + 17) * 3), radius: 0.40 };
  const n = new Float64Array(3);
  const direction = new THREE.Vector3();
  function setTrajectory(experiment) {
    const position = trailGeometry.getAttribute('position');
    for (let i = 0; i <= FRAMES; i++) {
      axis(experiment.trajectory.subarray(i * 7, i * 7 + 7), n);
      position.setXYZ(i, SHAFT_LENGTH * n[0], PIVOT_HEIGHT + SHAFT_LENGTH * n[1], SHAFT_LENGTH * n[2]);
      safety.points.set([MODEL.offset * n[0], PIVOT_HEIGHT + MODEL.offset * n[1],
        MODEL.offset * n[2]], i * 3);
    }
    for (let i = 0; i < 16; i++) {
      const angle = 2 * Math.PI * i / 16;
      safety.points.set([0.46 * Math.sin(angle), PIVOT_HEIGHT, 0.46 * Math.cos(angle)],
        (FRAMES + 1 + i) * 3);
    }
    position.needsUpdate = true;
  }

  function setFrame(state, time, spin) {
    carrier.quaternion.fromArray(state).normalize();
    rotor.rotation.y = spin * time * SPIN_DISPLAY_SCALE;
    direction.set(state[4], state[5], state[6]).normalize();
    momentum.setDirection(direction);
    axis(state, n);
    direction.set(n[2], 0, -n[0]).normalize();
    torque.setDirection(direction);
    const start = Math.max(0, Math.ceil((time - TRAIL_SECONDS) * MODEL.sampleRate));
    const finish = Math.min(FRAMES, Math.floor(time * MODEL.sampleRate));
    trailGeometry.setDrawRange(start, finish - start + 1);
  }

  const initial = simulate();
  setTrajectory(initial);
  setFrame(sample(initial, 0), 0, initial.spin);
  const baseAnchor = new THREE.Object3D();
  baseAnchor.position.set(0.68, BASE_TOP, 0);
  root.add(baseAnchor);
  return {
    root,
    bounds: { top: PIVOT_HEIGHT + MODEL.offset + safety.radius, bottom: 0, halfW: 0.84 },
    framingSafety: safety,
    parts: [],
    joints: [pivot, flywheel, tip, baseAnchor],
    mat,
    body: {
      carrier, rotor, flywheel, shaft, pivot, post, tip, trail,
      vectors: { group: vectors, momentum, torque },
      setFrame, setTrajectory, setVectors,
    },
  };
}
