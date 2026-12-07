import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DEFAULT_ANGLE, MODEL, energy, horizontalMomentum, positions, sample, simulate,
} from '../src/products/newton-cradle/physics.js';
import { createHud } from '../src/kit/hud.js';
import { createLoop } from '../src/kit/loop.js';
import config from '../src/products/newton-cradle/config.js';
import {
  BASE_TOP, PIVOT_HEIGHT, POST_RADIUS, POST_X, RAIL_DEPTH, createRig,
} from '../src/products/newton-cradle/rig.js';

test('ideal cradle preserves energy, separation, and periodic motion for every release mode', () => {
  for (const angle of [MODEL.minAngle, DEFAULT_ANGLE, MODEL.maxAngle]) {
    for (const count of [1, 2, 3]) {
      const experiment = simulate(angle, count);
      const first = sample(experiment, 0);
      const initialEnergy = energy(first);
      for (let i = 0; i <= 800; i++) {
        const state = sample(experiment, experiment.period * i / 800);
        assert.ok(Math.abs(energy(state) - initialEnergy) < 1e-9);
        const balls = positions(state);
        for (let j = 0; j < balls.length - 1; j++) {
          const a = balls[j], b = balls[j + 1];
          assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= 2 * MODEL.radius - 1e-12);
        }
      }
      const last = sample(experiment, experiment.period * MODEL.cycles);
      for (let i = 0; i < MODEL.count; i++) {
        assert.ok(Math.abs(last.angles[i] - first.angles[i]) < 1e-12);
        assert.ok(Math.abs(last.velocities[i] - first.velocities[i]) < 1e-12);
      }
    }
  }
});

test('instantaneous impacts transfer equal-mass groups without changing momentum or energy', () => {
  for (const count of [1, 2, 3]) {
    const experiment = simulate(40, count);
    for (const impact of [experiment.quarter, 3 * experiment.quarter]) {
      const before = sample(experiment, impact - 1e-7);
      const at = sample(experiment, impact);
      const after = sample(experiment, impact + 1e-7);
      assert.ok(Math.abs(horizontalMomentum(before) - horizontalMomentum(after)) < 1e-9);
      assert.ok(Math.abs(energy(before) - energy(after)) < 1e-9);
      assert.ok(at.angles.every((angle) => Math.abs(angle) < 1e-12));
      const active = Array.from(at.velocities, (velocity, i) => Math.abs(velocity) > 1e-9 ? i : -1)
        .filter((i) => i >= 0);
      const expected = impact === experiment.quarter
        ? Array.from({ length: count }, (_, i) => MODEL.count - count + i)
        : Array.from({ length: count }, (_, i) => i);
      assert.deepEqual(active, expected);
      if (count === 3) assert.ok(Math.abs(before.velocities[2] - after.velocities[2]) < 1e-9);
      const p1 = positions(before), p2 = positions(after);
      for (let i = 0; i < MODEL.count; i++) {
        assert.ok(Math.hypot(p1[i].x - p2[i].x, p1[i].y - p2[i].y) < 1e-6);
      }
    }
  }
});

test('period responds to amplitude and arbitrary seeks are deterministic', () => {
  const small = simulate(MODEL.minAngle);
  const large = simulate(MODEL.maxAngle);
  const linearPeriod = 2 * Math.PI * Math.sqrt(MODEL.length / MODEL.gravity);
  assert.ok(small.period > linearPeriod);
  assert.ok(large.period > small.period);
  const state = sample(large, 2.371);
  sample(large, 7.24);
  sample(large, 0);
  assert.deepEqual(sample(large, 2.371), state);
  assert.throws(() => sample(large, NaN), RangeError);
  assert.throws(() => sample(large, -1), RangeError);
  assert.throws(() => simulate(MODEL.maxAngle + 1), RangeError);
  assert.throws(() => simulate(35, 0), RangeError);
  assert.throws(() => simulate(35, 2.5), RangeError);
});

test('timeline follows a changing finite duration without altering integer-clock formatting', () => {
  const clock = { duration: 12, omega: 0 };
  const runtime = { t: 0, spinA: 0, labels: false, playing: true, orbit: false };
  const text = { textContent: '' };
  const hud = createHud({ cfg: {}, dom: { timeText: text } });
  const loop = createLoop({
    clock, runtime, hud,
    stage: {
      renderer: { render() {} },
      scene: { updateMatrixWorld() {} },
      spin: { rotation: {} },
      camera: {},
    },
    orbit: { apply() {}, update() {} },
    explode: { update() {} },
    callouts: { update() {} },
  });
  loop.seek(1.25);
  assert.equal(text.textContent, '00:01.2 / 00:12');
  clock.duration = 2.75;
  assert.equal(loop.DUR, 2.75);
  loop.seek(5);
  assert.equal(runtime.t, 2.75);
  assert.equal(text.textContent, '00:02.7 / 00:02.8');
  loop.advance(0.5);
  assert.equal(runtime.t, 0.5);
  clock.duration = 0;
  assert.throws(() => loop.advance(0.5), RangeError);
});

test('the upper frame is a continuous closed tube connected to supports and string anchors', () => {
  const rig = createRig();
  const { frame, rearSupports, balls } = rig.body;
  const { path, tubularSegments, radialSegments, closed } = frame.geometry.parameters;
  assert.equal(closed, true);
  for (let i = 0; i < path.curves.length; i++) {
    const current = path.curves[i];
    const next = path.curves[(i + 1) % path.curves.length];
    assert.ok(current.getPoint(1).distanceTo(next.getPoint(0)) < 1e-12);
    assert.ok(current.getTangent(1).dot(next.getTangent(0)) > 0.99999);
  }
  const positions = frame.geometry.getAttribute('position');
  const vertex = (row, column) => new THREE.Vector3().fromBufferAttribute(
    positions, row * (radialSegments + 1) + column,
  );
  for (let j = 0; j <= radialSegments; j++) {
    assert.ok(vertex(0, j).distanceTo(vertex(tubularSegments, j)) < 1e-6);
  }
  for (let i = 0; i <= tubularSegments; i++) {
    assert.ok(vertex(i, 0).distanceTo(vertex(i, radialSegments)) < 1e-6);
  }

  const pathPoints = path.getSpacedPoints(2048);
  const connections = [
    ...rearSupports.map((support) => new THREE.Vector3(support.position.x, PIVOT_HEIGHT, support.position.z)),
    ...balls.flatMap(({ anchors }) => anchors),
  ];
  for (const connection of connections) {
    assert.ok(Math.min(...pathPoints.map((point) => point.distanceTo(connection))) < POST_RADIUS);
  }
});

test('both fixed-length strings remain attached and all balls clear the frame', () => {
  const rig = createRig();
  rig.root.updateMatrixWorld(true);
  assert.equal(rig.body.rearSupports.length, 2);
  assert.ok(rig.body.rearSupports.every((support) => support.position.z < 0));
  const stringLength = Math.hypot(MODEL.length, RAIL_DEPTH) - MODEL.radius;
  for (const count of [1, 2, 3]) {
    const experiment = simulate(MODEL.maxAngle, count);
    for (let frame = 0; frame <= 80; frame++) {
      const state = sample(experiment, experiment.period * frame / 80);
      const centres = positions(state);
      rig.body.setFrame(state);
      rig.root.updateMatrixWorld(true);
      for (let i = 0; i < MODEL.count; i++) {
        const { ball, anchors, wires } = rig.body.balls[i];
        const centre = ball.getWorldPosition(new THREE.Vector3());
        assert.ok(Math.abs(centre.x - centres[i].x) < 1e-12);
        assert.ok(Math.abs(centre.y - PIVOT_HEIGHT - centres[i].y) < 1e-12);
        assert.ok(centre.y - MODEL.radius > BASE_TOP);
        assert.ok(Math.hypot(centre.x, centre.z) + MODEL.radius < rig.bounds.halfW);
        for (const x of [-POST_X, POST_X]) {
          assert.ok(Math.hypot(centre.x - x, centre.z + RAIL_DEPTH) > MODEL.radius + POST_RADIUS);
        }
        assert.ok(centre.y + MODEL.radius < PIVOT_HEIGHT - POST_RADIUS);
        for (let j = 0; j < wires.length; j++) {
          const wire = wires[j];
          const start = wire.localToWorld(new THREE.Vector3(0, -0.5, 0));
          const end = wire.localToWorld(new THREE.Vector3(0, 0.5, 0));
          assert.ok(start.distanceTo(anchors[j]) < 1e-12);
          assert.ok(Math.abs(end.distanceTo(centre) - MODEL.radius) < 1e-12);
          assert.ok(Math.abs(start.distanceTo(end) - stringLength) < 1e-12);
        }
        const tensions = anchors.map((anchor) => anchor.clone().sub(centre).normalize());
        const resultant = tensions[0].add(tensions[1]);
        const towardMidpoint = new THREE.Vector3(
          anchors[0].x - centre.x, PIVOT_HEIGHT - centre.y, 0,
        ).normalize();
        assert.ok(Math.abs(resultant.z) < 1e-12);
        assert.ok(resultant.clone().normalize().distanceTo(towardMidpoint) < 1e-12);
        assert.ok(Math.abs(resultant.length() - 2 * MODEL.length / Math.hypot(MODEL.length, RAIL_DEPTH)) < 1e-12);
      }
    }
  }
});

test('release controls update the simulation and period without resuming playback', () => {
  class Control {
    constructor(action) {
      this.value = '';
      this.textContent = '';
      this.dataset = { action };
      this.attributes = {};
      this.listeners = {};
      this.active = false;
      this.classList = { toggle: (name, value) => { if (name === 'on') this.active = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this.attributes[name] = value; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = [
    'nc-angle', 'nc-angle-value', 'nc-reset', 'nc-left', 'nc-right',
    'nc-energy', 'nc-momentum', 'nc-period', 'nc-count',
  ];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  const buttons = ['one', 'two', 'three'].map((action) => new Control(action));
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id] };
  try {
    const runtime = { playing: false };
    const status = new Control();
    const stage = { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1 };
    let redraws = 0;
    const seeks = [];
    let extra;
    extra = config.init({
      product: createRig(), stage, runtime,
      dom: { actions: { querySelectorAll: () => buttons }, status: { querySelector: () => status } },
      hud: { drawLane: () => { redraws++; } },
      seek: (time) => { seeks.push(time); extra.tick(0, time); },
    });
    const beforeDuration = config.clock.duration;
    const beforeWave = config.hud.lane.series(30);
    controls['nc-angle'].value = '45';
    controls['nc-angle'].dispatch('input');
    assert.deepEqual(extra.parameters, { angle: 45, count: 1 });
    assert.ok(config.clock.duration > beforeDuration);
    assert.notDeepEqual(config.hud.lane.series(30), beforeWave);
    assert.equal(runtime.playing, false);
    assert.equal(status.textContent, 'PAUSED · IDEAL IMPACT');
    assert.equal(stage.dial.visible, true);
    assert.ok(stage.dial.position.y > stage.ground.position.y);

    extra.act('three');
    assert.deepEqual(extra.parameters, { angle: 45, count: 3 });
    assert.deepEqual(buttons.map((button) => button.active), [false, false, true]);
    assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['false', 'false', 'true']);
    assert.equal(controls['nc-count'].textContent, '3 / 5');
    controls['nc-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { angle: DEFAULT_ANGLE, count: 1 });
    assert.deepEqual(buttons.map((button) => button.active), [true, false, false]);
    assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['true', 'false', 'false']);
    assert.equal(runtime.playing, false);
    assert.equal(redraws, 3);
    assert.deepEqual(seeks, [0, 0, 0]);
    assert.throws(() => extra.act('four'), RangeError);
    assert.throws(() => extra.setParameters(NaN, 1), RangeError);
    assert.deepEqual(extra.parameters, { angle: DEFAULT_ANGLE, count: 1 });
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
