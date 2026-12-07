import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DEFAULT_ANGLE, DEFAULT_DIFFERENCE, MODEL, energy, positions, sample, simulate,
} from '../src/products/double-pendulum/physics.js';
import { createLook } from '../src/kit/look.js';
import config from '../src/products/double-pendulum/config.js';
import { BASE_TOP, LOWER_RADIUS, PIVOT_HEIGHT, createRig } from '../src/products/double-pendulum/rig.js';

test('the ideal pendulum conserves energy and keeps both rods at fixed lengths', () => {
  const scale = (MODEL.mass1 + MODEL.mass2) * MODEL.gravity * MODEL.length1
    + MODEL.mass2 * MODEL.gravity * MODEL.length2;
  for (const [angle, difference] of [[-160, 5], [-150, 0.1], [0, 0.1], [60, 2], [120, 0.1], [160, 5]]) {
    const { primary, comparison } = simulate(angle, difference);
    for (const trajectory of [primary, comparison]) {
      const initialEnergy = energy(sample(trajectory, 0));
      for (let t = 0; t <= MODEL.duration; t += 0.5) {
        const state = sample(trajectory, t);
        const p = positions(state);
        assert.ok(Math.abs(energy(state) - initialEnergy) / scale < 1e-4);
        assert.ok(Math.abs(Math.hypot(p.x1, p.y1) - MODEL.length1) < 1e-12);
        assert.ok(Math.abs(Math.hypot(p.x2 - p.x1, p.y2 - p.y1) - MODEL.length2) < 1e-12);
      }
    }
  }
});

test('sub-frame states retain energy during a fast, nearly aligned swing', () => {
  const { comparison } = simulate(160, 5);
  const scale = (MODEL.mass1 + MODEL.mass2) * MODEL.gravity * MODEL.length1
    + MODEL.mass2 * MODEL.gravity * MODEL.length2;
  const initialEnergy = energy(sample(comparison, 0));
  const betweenFrames = sample(comparison, 12.25 + 1 / 120);
  assert.ok(Math.abs(energy(betweenFrames) - initialEnergy) / scale < 1e-4);
});

test('nearby initial angles can lead to visibly different trajectories', () => {
  const { primary, comparison } = simulate(DEFAULT_ANGLE, DEFAULT_DIFFERENCE);
  const distance = (time) => {
    const a = positions(sample(primary, time));
    const b = positions(sample(comparison, time));
    return Math.hypot(a.x2 - b.x2, a.y2 - b.y2);
  };
  assert.ok(distance(0) < 0.003);
  assert.ok(Array.from({ length: 13 }, (_, i) => distance(12 + i)).some((d) => d > 0.25));
  assert.deepEqual(simulate(DEFAULT_ANGLE, 0).primary, simulate(DEFAULT_ANGLE, 0).comparison);
});

test('trajectory samples are reproducible regardless of seek order', () => {
  const { primary } = simulate();
  const at = sample(primary, 7.123);
  sample(primary, 19.8);
  sample(primary, 0);
  assert.deepEqual(sample(primary, 7.123), at);
  assert.deepEqual(sample(primary, 0), primary.slice(0, 4));
  assert.deepEqual(sample(primary, MODEL.duration), primary.slice(-4));
  assert.throws(() => sample(primary, NaN), RangeError);
  assert.throws(() => simulate(161, 0.1), RangeError);
  assert.throws(() => simulate(120, -0.1), RangeError);
});

test('folded rods and comparison stay clear of the solid rig', () => {
  const rig = createRig();
  for (const [angle, time] of [[160, 0], [120, 136 / MODEL.sampleRate]]) {
    const experiment = simulate(angle, 0);
    const a = sample(experiment.primary, time);
    const b = sample(experiment.comparison, time);
    rig.body.setFrame(a, b, time);
    rig.root.updateMatrixWorld(true);

    const { primary, comparison, pivotCap, pivotGuide, supportArm } = rig.body;
    const pivot = primary.upper.getWorldPosition(new THREE.Vector3());
    const joint = primary.first.getWorldPosition(new THREE.Vector3());
    const bob = primary.second.getWorldPosition(new THREE.Vector3());
    const radius = primary.second.geometry.parameters.radius;
    const rodRadius = primary.upperRod.geometry.parameters.radiusTop;
    const closest = new THREE.Line3(pivot, joint).closestPointToPoint(bob, true, new THREE.Vector3());
    assert.ok(Math.hypot(bob.x - pivot.x, bob.y - pivot.y) < radius + 0.036);
    assert.ok(bob.distanceTo(closest) > radius + rodRadius);
    assert.ok(bob.z - radius > new THREE.Box3().setFromObject(pivotCap).max.z);

    const upperBox = new THREE.Box3().setFromObject(primary.upperRod);
    const lowerBox = new THREE.Box3().setFromObject(primary.lowerRod);
    assert.ok(lowerBox.min.z > upperBox.max.z);
    const solidBox = new THREE.Box3().setFromObject(primary.upper);
    const ghostBox = new THREE.Box3().setFromObject(comparison.upper);
    assert.ok(ghostBox.max.z < solidBox.min.z);

    const endpoints = pivotGuide.geometry.attributes.position;
    const start = new THREE.Vector3().fromBufferAttribute(endpoints, 0).applyMatrix4(pivotGuide.matrixWorld);
    const end = new THREE.Vector3().fromBufferAttribute(endpoints, 1).applyMatrix4(pivotGuide.matrixWorld);
    const ghostPivot = comparison.upper.getWorldPosition(new THREE.Vector3());
    const supportBox = new THREE.Box3().setFromObject(supportArm);
    assert.ok(supportBox.containsPoint(start));
    assert.ok(end.distanceTo(ghostPivot) < 1e-12);
    assert.ok(Math.hypot(start.x - pivot.x, start.y - pivot.y) < 1e-12);
    assert.ok(end.z < supportBox.min.z);
    assert.ok(new THREE.Box3().setFromObject(pivotGuide).max.z < solidBox.min.z);
  }
});

test('the comparison remains translucent through display mode changes', () => {
  const rig = createRig();
  const look = createLook({ root: rig.root });
  const ghost = rig.body.comparison.second;
  const solid = rig.body.primary.second;
  const ghostMaterial = ghost.material;
  for (const mode of ['clay', 'xray', 'shaded']) {
    look.setMode(mode);
    assert.equal(ghost.material, ghostMaterial);
    assert.ok(ghost.material.transparent);
    assert.ok(ghost.layers.test(new THREE.Layers()));
    if (mode === 'clay') assert.equal(solid.material, look.CLAY);
    if (mode === 'xray') {
      assert.equal(solid.layers.mask, 2);
      assert.ok(!ghost.children.some((child) => child.isLineSegments && child.visible));
    }
  }
  assert.equal(solid.material, rig.mat.brass);
});

test('the rendered masses and trails follow the computed trajectories within safe bounds', () => {
  const rig = createRig();
  const experiment = simulate();
  rig.body.setTrajectories(experiment);
  for (const time of [0, 0.25, 4, 8, 12, 19.5, 24]) {
    const a = sample(experiment.primary, time);
    const b = sample(experiment.comparison, time);
    rig.body.setFrame(a, b, time);
    rig.root.updateMatrixWorld(true);
    for (const [state, pendulum] of [[a, rig.body.primary], [b, rig.body.comparison]]) {
      const expected = positions(state);
      const first = pendulum.first.getWorldPosition(new THREE.Vector3());
      const second = pendulum.second.getWorldPosition(new THREE.Vector3());
      assert.ok(Math.abs(first.x - expected.x1) < 1e-12);
      assert.ok(Math.abs(first.y - PIVOT_HEIGHT - expected.y1) < 1e-12);
      assert.ok(Math.abs(second.x - expected.x2) < 1e-12);
      assert.ok(Math.abs(second.y - PIVOT_HEIGHT - expected.y2) < 1e-12);
      assert.ok(second.y - LOWER_RADIUS > BASE_TOP);
      assert.ok(second.y + LOWER_RADIUS <= rig.bounds.top);
      assert.ok(Math.hypot(second.x, second.z) + LOWER_RADIUS <= rig.bounds.halfW);
    }
    const index = time * MODEL.sampleRate;
    const path = rig.body.primaryTrail.geometry.attributes.position;
    const expected = positions(a);
    assert.ok(Math.abs(path.getX(index) - expected.x2) < 1e-6);
    assert.ok(Math.abs(path.getY(index) - PIVOT_HEIGHT - expected.y2) < 1e-6);
    for (const [pendulum, trail] of [
      [rig.body.primary, rig.body.primaryTrail], [rig.body.comparison, rig.body.comparisonTrail],
    ]) {
      const bob = pendulum.second.getWorldPosition(new THREE.Vector3());
      assert.ok(Math.abs(trail.position.z - bob.z) < 0.02);
    }
  }
  rig.body.setAction('single');
  assert.equal(rig.body.comparison.upper.visible, false);
  assert.equal(rig.body.pivotGuide.parent, rig.body.comparison.upper);
  assert.equal(rig.body.comparisonTrail.visible, false);
  rig.body.setAction('compare');
  assert.equal(rig.body.comparison.upper.visible, true);
  assert.equal(rig.body.comparisonTrail.visible, true);
  const buffer = rig.body.primaryTrail.geometry.attributes.position;
  rig.body.setTrajectories(simulate(100, 1));
  assert.equal(rig.body.primaryTrail.geometry.attributes.position, buffer);
});

test('parameter controls preserve playback state', () => {
  class Control {
    constructor(value = '') {
      this.value = value;
      this.textContent = '';
      this.listeners = {};
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute() {}
    dispatch(type) { this.listeners[type](); }
  }
  const ids = [
    'dp-angle', 'dp-difference', 'dp-angle-value', 'dp-difference-value',
    'dp-reset', 'dp-first', 'dp-second', 'dp-separation', 'dp-readout',
  ];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  controls['dp-angle'].value = '42';
  controls['dp-difference'].value = '2';
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id] };
  try {
    const runtime = { playing: false };
    const status = new Control();
    const stage = { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1 };
    stage.dial.visible = false;
    const waveB = { style: {} };
    let redraws = 0;
    let reframes = 0;
    const seeks = [];
    let extra;
    extra = config.init({
      product: createRig(), stage, runtime,
      dom: { status: { querySelector: () => status }, waveB },
      hud: { drawLane: () => { redraws++; } },
      seek: (time) => { seeks.push(time); extra.tick(0, time); },
      refreshFraming: () => { reframes++; },
    });
    assert.equal(controls['dp-angle'].value, String(DEFAULT_ANGLE));
    assert.equal(controls['dp-difference'].value, String(DEFAULT_DIFFERENCE));
    assert.equal(stage.dial.visible, true);
    assert.ok(stage.dial.position.y > stage.ground.position.y);
    assert.ok(stage.dial.position.y < -stage.halfH);
    const before = config.hud.lane.series(30);
    controls['dp-angle'].value = '130';
    controls['dp-angle'].dispatch('input');
    assert.deepEqual(extra.parameters, { angle: 130, difference: 0.1 });
    assert.notDeepEqual(config.hud.lane.series(30), before);
    assert.equal(redraws, 1);
    assert.deepEqual(seeks, [0]);
    assert.equal(runtime.playing, false);
    extra.act('single');
    extra.tick(0, 0);
    assert.equal(waveB.style.display, 'none');
    assert.equal(controls['dp-separation'].textContent, '—');
    extra.act('compare');
    extra.tick(0, 0);
    assert.equal(waveB.style.display, '');
    assert.notEqual(controls['dp-separation'].textContent, '—');

    controls['dp-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { angle: DEFAULT_ANGLE, difference: DEFAULT_DIFFERENCE });
    assert.equal(redraws, 2);
    assert.equal(reframes, 2);
    assert.throws(() => extra.setParameters(NaN, 0.1), RangeError);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
