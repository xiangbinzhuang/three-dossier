import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { DEFAULT_GAIN, DEFAULT_LATITUDE, MODEL, precessionRate, sample, simulate } from '../src/products/foucault-pendulum/physics.js';
import { BASE_TOP, PIVOT_HEIGHT, SUPPORT_RADIUS, createRig } from '../src/products/foucault-pendulum/rig.js';
import config from '../src/products/foucault-pendulum/config.js';
import { createLook } from '../src/kit/look.js';

test('Foucault precession follows latitude, hemisphere and the sidereal day', () => {
  const north = simulate(90, 1), south = simulate(-90, 1), equator = simulate(0, MODEL.maxGain);
  assert.ok(Math.abs(north.period / 3600 - 23.9344696) < 1e-7);
  assert.equal(south.period, north.period);
  assert.equal(south.rate, -north.rate);
  assert.ok(Math.abs(simulate(30, 1).period - 2 * north.period) < 1e-9);
  assert.equal(equator.period, Infinity);
  for (const time of [0, 1, 12, 48]) {
    const state = sample(equator, time);
    assert.equal(Math.abs(state.east), 0);
    assert.equal(state.bearing, 0);
  }
  assert.ok(Math.abs(sample(north, north.period / 4).bearing - Math.PI / 2) < 1e-12);
  assert.ok(Math.abs(sample(south, south.period / 4).bearing + Math.PI / 2) < 1e-12);
  assert.equal(precessionRate(48), simulate(48, MODEL.maxGain).rate);
});

test('linear Coriolis motion starts at rest, satisfies the equations and conserves energy', () => {
  const omega2 = MODEL.gravity / MODEL.length;
  for (const latitude of [-90, -48, 0, 48, 90]) {
    for (const gain of [1, DEFAULT_GAIN, MODEL.maxGain]) {
      const experiment = simulate(latitude, gain);
      const first = sample(experiment, 0);
      assert.equal(Math.abs(first.east), 0);
      assert.equal(first.north, MODEL.amplitude);
      assert.equal(Math.abs(first.eastVelocity), 0);
      assert.equal(Math.abs(first.northVelocity), 0);
      const energy = 0.5 * omega2 * MODEL.amplitude ** 2;
      for (let i = 1; i <= 100; i++) {
        const time = MODEL.duration * i / 101;
        const state = sample(experiment, time);
        const h = 1e-4;
        const before = sample(experiment, time - h), after = sample(experiment, time + h);
        const eastAcceleration = (after.eastVelocity - before.eastVelocity) / (2 * h);
        const northAcceleration = (after.northVelocity - before.northVelocity) / (2 * h);
        assert.ok(Math.abs(eastAcceleration + omega2 * state.east - 2 * experiment.beta * state.northVelocity) < 1e-7);
        assert.ok(Math.abs(northAcceleration + omega2 * state.north + 2 * experiment.beta * state.eastVelocity) < 1e-7);
        assert.ok(Math.hypot(state.east, state.north) <= MODEL.amplitude + 1e-12);
        const currentEnergy = 0.5 * (state.eastVelocity ** 2 + state.northVelocity ** 2 +
          omega2 * (state.east ** 2 + state.north ** 2));
        assert.ok(Math.abs(currentEnergy - energy) < 1e-12);
      }
      assert.ok(experiment.frequency / Math.sqrt(omega2) < 1.008);
    }
  }
});

test('precession gain preserves real-rate readouts and seeks remain deterministic', () => {
  const real = simulate(48, 1), demo = simulate(48, DEFAULT_GAIN);
  assert.equal(demo.period, real.period);
  assert.equal(sample(demo, 12).bearing, sample(real, 12).bearing * DEFAULT_GAIN);
  const expected = sample(demo, 3.275);
  sample(demo, 20);
  sample(demo, 0);
  assert.deepEqual(sample(demo, 3.275), expected);
  const south = sample(simulate(-48, DEFAULT_GAIN), 3.275);
  assert.equal(south.east, -expected.east);
  assert.equal(south.north, expected.north);
  for (const latitude of [NaN, Infinity, -91, 91]) assert.throws(() => simulate(latitude), RangeError);
  for (const gain of [NaN, 0, MODEL.maxGain + 1]) assert.throws(() => simulate(48, gain), RangeError);
  for (const time of [NaN, Infinity, -1]) assert.throws(() => sample(demo, time), RangeError);
});

test('single wire, rear support and projected trail remain connected throughout the swing', () => {
  const rig = createRig();
  const { body } = rig;
  const experiment = simulate(90, MODEL.maxGain);
  body.setTrajectory(experiment);
  const path = body.support.geometry.parameters.path;
  for (let i = 0; i < path.curves.length - 1; i++) {
    assert.ok(path.curves[i].getPoint(1).distanceTo(path.curves[i + 1].getPoint(0)) < 1e-12);
    assert.ok(path.curves[i].getTangent(1).dot(path.curves[i + 1].getTangent(0)) > 0.99999);
  }
  const rear = path.curves[0];
  assert.ok(rear.getPoint(0).z < -MODEL.amplitude - MODEL.radius - SUPPORT_RADIUS);
  const trail = body.trail.geometry.getAttribute('position');
  for (let frame = 0; frame <= MODEL.duration * 10; frame++) {
    const time = frame / 10;
    const state = sample(experiment, time);
    body.setFrame(state, time);
    rig.root.updateMatrixWorld(true);
    const centre = body.ball.getWorldPosition(new THREE.Vector3());
    const start = body.wire.localToWorld(new THREE.Vector3(0, -0.5, 0));
    const end = body.wire.localToWorld(new THREE.Vector3(0, 0.5, 0));
    assert.ok(start.distanceTo(body.pivot.position) < 1e-12);
    assert.ok(Math.abs(end.distanceTo(centre) - MODEL.radius) < 1e-12);
    assert.ok(Math.abs(start.distanceTo(end) - (MODEL.length - MODEL.radius)) < 1e-12);
    assert.ok(Math.abs(centre.distanceTo(body.pivot.position) - MODEL.length) < 1e-12);
    const tip = body.tip.localToWorld(new THREE.Vector3(0, 0.02, 0));
    assert.ok(tip.y > BASE_TOP + 0.015);
    assert.ok(Math.abs(trail.getX(frame * 6) - state.east) < 1e-7);
    assert.ok(Math.abs(trail.getZ(frame * 6) + state.north) < 1e-7);
    assert.equal(body.plane.rotation.y, -state.bearing);
  }
  body.setFrame(sample(experiment, 0), 0);
  assert.deepEqual(body.trail.geometry.drawRange, { start: 0, count: 1 });
});

test('Foucault controls reset trajectories without changing pause state or accepting invalid inputs', () => {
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
  const ids = ['fc-latitude', 'fc-latitude-value', 'fc-gain', 'fc-gain-value', 'fc-reset',
    'fc-real', 'fc-direction', 'fc-note', 'fc-turn', 'fc-rate', 'fc-period', 'fc-swing', 'fc-elapsed'];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  const buttons = ['north', 'equator', 'south'].map((action) => new Control(action));
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id] };
  try {
    const runtime = { playing: false };
    const status = new Control();
    const rig = createRig();
    const look = createLook({ root: rig.root });
    const originalMarks = rig.mat.marks.color.clone();
    let extra, redraws = 0;
    const seeks = [];
    extra = config.init({
      product: rig, runtime, look,
      stage: { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1 },
      dom: { actions: { querySelectorAll: () => buttons }, status: { querySelector: () => status } },
      hud: { drawLane: () => { redraws++; } },
      seek: (time) => { seeks.push(time); extra.tick(0, time); },
    });
    const beforeWave = config.hud.lane.series(60);
    controls['fc-latitude'].value = '-90';
    controls['fc-latitude'].dispatch('input');
    assert.deepEqual(extra.parameters, { latitude: -90, gain: DEFAULT_GAIN });
    assert.notDeepEqual(config.hud.lane.series(60), beforeWave);
    assert.equal(controls['fc-direction'].textContent, 'CCW · SOUTH');
    extra.act('equator');
    assert.equal(controls['fc-period'].textContent, 'NO PRECESSION');
    assert.equal(controls['fc-rate'].textContent, '0.00°/h');
    extra.act('north');
    assert.equal(extra.parameters.latitude, DEFAULT_LATITUDE);
    assert.deepEqual(buttons.map((b) => b.attributes['aria-pressed']), ['true', 'false', 'false']);
    controls['fc-real'].dispatch('click');
    assert.equal(extra.parameters.gain, 1);
    assert.equal(controls['fc-note'].textContent, 'REAL RATE');
    controls['fc-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { latitude: DEFAULT_LATITUDE, gain: DEFAULT_GAIN });
    assert.equal(runtime.playing, false);
    assert.equal(status.textContent, 'PAUSED · EARTH-FIXED VIEW');
    assert.equal(redraws, 5);
    assert.deepEqual(seeks, [0, 0, 0, 0, 0]);
    assert.throws(() => extra.setParameters(NaN, 1), RangeError);
    assert.throws(() => extra.act('invalid'), RangeError);
    assert.deepEqual(extra.parameters, { latitude: DEFAULT_LATITUDE, gain: DEFAULT_GAIN });
    look.setMode('xray');
    extra.tick(0, 0);
    assert.ok(rig.mat.marks.color.equals(look.EDGE_MAT.color));
    look.setEdgeStyle(0xbedcf0, 0.66);
    extra.tick(0, 0);
    assert.ok(rig.mat.marks.color.equals(look.EDGE_MAT.color));
    look.setMode('shaded');
    extra.tick(0, 0);
    assert.ok(rig.mat.marks.color.equals(originalMarks));
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
