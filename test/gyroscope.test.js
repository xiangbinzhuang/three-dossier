import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULT_ANGLE, DEFAULT_SPEED, MODEL, axis, energy, precessionRate, sample, simulate } from '../src/products/gyroscope/physics.js';
import { BASE_TOP, PIVOT_HEIGHT, SHAFT_LENGTH, SPIN_DISPLAY_SCALE, createRig } from '../src/products/gyroscope/rig.js';
import config from '../src/products/gyroscope/config.js';
import { createLook } from '../src/kit/look.js';

test('gyroscope conserves energy, vertical momentum and axial momentum across its controls', () => {
  for (const speed of [MODEL.minSpeed, DEFAULT_SPEED, MODEL.maxSpeed]) {
    for (const angle of [MODEL.minAngle, DEFAULT_ANGLE, MODEL.maxAngle]) {
      for (const launch of ['release', 'steady']) {
        const experiment = simulate(speed, angle, launch);
        const first = sample(experiment, 0);
        const initialEnergy = energy(first);
        for (let i = 0; i <= 480; i++) {
          const state = sample(experiment, MODEL.duration * i / 480);
          const n = axis(state);
          const parallel = state[4] * n[0] + state[5] * n[1] + state[6] * n[2];
          assert.ok(Math.abs(energy(state) / initialEnergy - 1) < 1e-6);
          assert.equal(state[5], first[5]);
          assert.ok(Math.abs(parallel / experiment.momentum - 1) < 1e-6);
          assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-12);
          assert.ok(n[1] > 0, `axis fell below the pivot plane at ${speed} rpm / ${angle} degrees`);
        }
      }
    }
  }
});

test('release produces nutation while steady launch follows the exact slow precession root', () => {
  const released = simulate(MODEL.minSpeed, 55);
  const steady = simulate(MODEL.minSpeed, 55, 'steady');
  const fast = simulate(MODEL.maxSpeed, 55, 'steady');
  const tilt = (state) => Math.acos(axis(state)[1]);
  const initialTilt = 55 * Math.PI / 180;
  let maxTilt = initialTilt;
  assert.ok(Math.abs(precessionRate(sample(released, 0))) < 1e-12);
  for (let i = 0; i <= 240; i++) {
    const time = MODEL.duration * i / 240;
    maxTilt = Math.max(maxTilt, tilt(sample(released, time)));
    const state = sample(steady, time);
    assert.ok(Math.abs(tilt(state) - initialTilt) < 1e-7);
    assert.ok(Math.abs(precessionRate(state) - steady.steadyRate) < 1e-7);
    const n = axis(state);
    assert.ok(Math.abs(n[0] - Math.sin(initialTilt) * Math.cos(steady.steadyRate * time)) < 1e-7);
    assert.ok(Math.abs(n[2] + Math.sin(initialTilt) * Math.sin(steady.steadyRate * time)) < 1e-7);
  }
  assert.ok(maxTilt - initialTilt > 0.15);
  assert.ok(fast.steadyRate < steady.steadyRate);
  const torque = MODEL.mass * MODEL.gravity * MODEL.offset;
  assert.ok(Math.abs(MODEL.transverseInertia * Math.cos(initialTilt) * steady.steadyRate ** 2 -
    steady.momentum * steady.steadyRate + torque) < 1e-12);
});

test('angular momentum derivative is the gravitational torque and arbitrary seeks are deterministic', () => {
  const experiment = simulate();
  const expected = sample(experiment, 1.2375);
  sample(experiment, 20);
  sample(experiment, 0);
  assert.deepEqual(sample(experiment, 1.2375), expected);
  const h = 1e-5;
  const before = sample(experiment, 1.2375 - h), after = sample(experiment, 1.2375 + h);
  const n = axis(expected);
  const torque = MODEL.mass * MODEL.gravity * MODEL.offset;
  assert.ok(Math.abs((after[4] - before[4]) / (2 * h) - torque * n[2]) < 1e-7);
  assert.ok(Math.abs((after[6] - before[6]) / (2 * h) + torque * n[0]) < 1e-7);
  for (const time of [-1, NaN, Infinity, MODEL.duration + 1]) assert.throws(() => sample(experiment, time), RangeError);
  for (const speed of [0, NaN, MODEL.maxSpeed + 1]) assert.throws(() => simulate(speed), RangeError);
  for (const angle of [0, NaN, MODEL.maxAngle + 1]) assert.throws(() => simulate(DEFAULT_SPEED, angle), RangeError);
  assert.throws(() => simulate(DEFAULT_SPEED, DEFAULT_ANGLE, 'unknown'), RangeError);
});

test('flywheel and shaft stay connected to the single pivot without striking the base or post', () => {
  const rig = createRig();
  const { body } = rig;
  const meshes = [];
  body.carrier.traverse((object) => { if (object.isMesh) meshes.push(object); });
  const vertex = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (const experiment of [simulate(MODEL.minSpeed, MODEL.maxAngle), simulate(MODEL.maxSpeed, MODEL.minAngle, 'steady')]) {
    body.setTrajectory(experiment);
    for (let frame = 0; frame <= 96; frame++) {
      const time = MODEL.duration * frame / 96;
      const state = sample(experiment, time), n = new THREE.Vector3().fromArray(axis(state));
      body.setFrame(state, time, experiment.spin);
      rig.root.updateMatrixWorld(true);
      const origin = body.shaft.localToWorld(new THREE.Vector3(0, -SHAFT_LENGTH / 2, 0));
      assert.ok(origin.distanceTo(body.pivot.position) < 1e-12);
      const centre = body.flywheel.getWorldPosition(new THREE.Vector3());
      assert.ok(centre.distanceTo(body.pivot.position.clone().addScaledVector(n, MODEL.offset)) < 1e-12);
      const orientation = body.rotor.getWorldQuaternion(new THREE.Quaternion());
      assert.ok(up.clone().applyQuaternion(orientation).distanceTo(n) < 1e-12);
      assert.equal(body.rotor.rotation.y, experiment.spin * time * SPIN_DISPLAY_SCALE);
      for (const mesh of meshes) {
        const position = mesh.geometry.getAttribute('position');
        for (let i = 0; i < position.count; i++) {
          vertex.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
          assert.ok(vertex.y > BASE_TOP + 0.04);
          if (vertex.y < PIVOT_HEIGHT - 0.04) assert.ok(Math.hypot(vertex.x, vertex.z) > 0.06);
          if (mesh.parent === body.rotor) assert.ok(vertex.distanceTo(centre) < rig.framingSafety.radius);
        }
      }
      const tip = body.tip.getWorldPosition(new THREE.Vector3());
      const trail = body.trail.geometry.getAttribute('position');
      assert.ok(vertex.fromBufferAttribute(trail, frame * 15).distanceTo(tip) < 1e-7);
    }
  }
});

test('momentum and torque arrows show the model directions and survive display mode changes', () => {
  const rig = createRig(), experiment = simulate(MODEL.minSpeed, MODEL.maxAngle);
  const { body } = rig;
  const look = createLook({ root: rig.root });
  body.setVectors(true);
  for (const mode of ['shaded', 'clay', 'xray', 'shaded']) {
    look.setMode(mode);
    for (const time of [0, 0.2375, 3.5, MODEL.duration]) {
      const state = sample(experiment, time);
      body.setFrame(state, time, experiment.spin);
      rig.root.updateMatrixWorld(true);
      const expectedL = new THREE.Vector3(state[4], state[5], state[6]).normalize();
      const expectedTorque = new THREE.Vector3().fromArray(axis(state)).cross(new THREE.Vector3(0, -1, 0)).normalize();
      for (const [helper, expected] of [[body.vectors.momentum, expectedL], [body.vectors.torque, expectedTorque]]) {
        const direction = new THREE.Vector3(0, 1, 0).applyQuaternion(helper.getWorldQuaternion(new THREE.Quaternion()));
        assert.ok(direction.distanceTo(expected) < 1e-12);
        assert.ok(helper.getWorldPosition(new THREE.Vector3()).distanceTo(body.pivot.position) < 1e-12);
        assert.equal(helper.cone.layers.mask, 1);
        assert.ok(helper.cone.material.color.equals(helper.line.material.color));
      }
    }
  }
  body.setFrame(sample(experiment, 0), 0, experiment.spin);
  assert.deepEqual(body.trail.geometry.drawRange, { start: 0, count: 1 });
  body.setFrame(sample(experiment, 12), 12, experiment.spin);
  assert.deepEqual(body.trail.geometry.drawRange, { start: 240, count: 481 });
});

test('gyroscope controls rebuild the experiment, preserve pause and make seeks deterministic', () => {
  class Control {
    constructor(action) {
      this.value = ''; this.textContent = '';
      this.dataset = { action }; this.listeners = {}; this.attributes = {};
      this.classList = { toggle: (_name, value) => { this.active = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this.attributes[name] = value; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = ['gy-speed', 'gy-speed-value', 'gy-angle', 'gy-angle-value', 'gy-reset',
    'gy-vectors', 'gy-launch', 'gy-tilt', 'gy-rate', 'gy-momentum', 'gy-drift'];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  const buttons = ['release', 'steady'].map((action) => new Control(action));
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id], body: { dataset: { env: 'dark' } } };
  try {
    const runtime = { playing: false }, status = new Control(), rig = createRig();
    const look = createLook({ root: rig.root }), originalMarks = rig.mat.marks.color.clone();
    let extra, redraws = 0, reframes = 0;
    const seeks = [];
    extra = config.init({
      product: rig, runtime, look,
      stage: { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1 },
      dom: { actions: { querySelectorAll: () => buttons }, status: { querySelector: () => status } },
      hud: { drawLane: () => { redraws++; } },
      seek: (time) => { seeks.push(time); extra.tick(0, time); },
      refreshFraming: () => { reframes++; },
    });
    const initialWave = config.hud.lane.series(60);
    controls['gy-speed'].value = '600';
    controls['gy-speed'].dispatch('input');
    controls['gy-angle'].value = '70';
    controls['gy-angle'].dispatch('input');
    assert.deepEqual(extra.parameters, { speed: 600, angle: 70, launch: 'release' });
    assert.notDeepEqual(config.hud.lane.series(60), initialWave);
    extra.act('steady');
    assert.equal(controls['gy-launch'].textContent, 'STEADY PRECESSION');
    assert.deepEqual(buttons.map((b) => b.attributes['aria-pressed']), ['false', 'true']);
    controls['gy-vectors'].dispatch('click');
    assert.equal(extra.vectorsVisible, true);
    assert.equal(rig.body.vectors.group.visible, true);
    assert.equal(controls['gy-vectors'].attributes['aria-pressed'], 'true');
    extra.tick(0, 1.2375);
    const expected = extra.state, phase = rig.body.rotor.rotation.y;
    extra.tick(0, 20);
    extra.tick(0, 1.2375);
    assert.deepEqual(extra.state, expected);
    assert.equal(rig.body.rotor.rotation.y, phase);
    controls['gy-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { speed: DEFAULT_SPEED, angle: DEFAULT_ANGLE, launch: 'release' });
    assert.equal(runtime.playing, false);
    assert.equal(status.textContent, 'PAUSED · FIXED-PIVOT MODEL');
    assert.equal(controls['gy-rate'].textContent, '0.000 rad/s');
    assert.equal(redraws, 4);
    assert.equal(reframes, 4);
    assert.deepEqual(seeks, [0, 0, 0, 0]);
    assert.throws(() => extra.setParameters(NaN, 40), RangeError);
    assert.throws(() => extra.act('invalid'), RangeError);
    assert.throws(() => extra.setVectors('yes'), TypeError);
    assert.deepEqual(extra.parameters, { speed: DEFAULT_SPEED, angle: DEFAULT_ANGLE, launch: 'release' });
    look.setMode('xray');
    extra.tick(0, 0);
    assert.ok(rig.mat.marks.color.equals(look.EDGE_MAT.color));
    globalThis.document.body.dataset.env = 'paper';
    extra.tick(0, 0);
    assert.equal(rig.body.trail.material.color.getHex(), 0x257b91);
    assert.equal(rig.body.vectors.momentum.cone.material.color.getHex(), 0x257b91);
    look.setMode('shaded');
    extra.tick(0, 0);
    assert.ok(rig.mat.marks.color.equals(originalMarks));
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
