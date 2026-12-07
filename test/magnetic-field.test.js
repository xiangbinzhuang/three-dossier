import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLook } from '../src/kit/look.js';
import config from '../src/products/magnetic-field/config.js';
import { COMPASSES, MODEL, createExperiment, fieldAt, insideMagnet, sampleNeedle, simulateNeedles, traceFieldLines } from '../src/products/magnetic-field/physics.js';
import { createRig } from '../src/products/magnetic-field/rig.js';

const magnitude = vector => Math.hypot(vector.x, vector.y, vector.z);
const close = (actual, expected, tolerance = 1e-10) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} != ${expected}`);

test('the external bar field has the correct polarity, dipole limit and zero divergence', () => {
  const experiment = createExperiment();
  for (const x of [-2, 2]) {
    const field = fieldAt(experiment, { x, y: MODEL.magnetY, z: 0 });
    assert.ok(field.x < 0);
    close(field.y, 0); close(field.z, 0);
  }
  assert.ok(fieldAt(experiment, { x: 0, y: MODEL.magnetY, z: 2 }).x > 0);
  const far = fieldAt(experiment, { x: 20, y: MODEL.magnetY, z: 0 });
  assert.ok(Math.abs(far.x / (-4 * MODEL.halfLength / 20 ** 3) - 1) < 0.001);
  const point = { x: 1.3, y: 1.1, z: 0.65 };
  const original = fieldAt(experiment, point);
  const reversed = fieldAt(createExperiment({ polarity: -1 }), point);
  let divergence = 0;
  for (const axis of ['x', 'y', 'z']) {
    close(original[axis], -reversed[axis]);
    const plus = fieldAt(experiment, { ...point, [axis]: point[axis] + 1e-5 });
    const minus = fieldAt(experiment, { ...point, [axis]: point[axis] - 1e-5 });
    divergence += (plus[axis] - minus[axis]) / 2e-5;
  }
  close(divergence, 0, 1e-7);
});

test('two bars superpose and like facing poles produce a genuine midpoint null', () => {
  const single = createExperiment();
  const point = { x: 0.2, y: 1.4, z: 0.6 };
  for (const configuration of ['unlike', 'like']) {
    for (const gap of [MODEL.minGap, 0.42, MODEL.maxGap]) {
      const experiment = createExperiment({ configuration, gap });
      const combined = fieldAt(experiment, point);
      const left = fieldAt(single, { ...point, x: point.x - experiment.magnets[0].x });
      const right = fieldAt(single, { ...point, x: point.x - experiment.magnets[1].x });
      for (const axis of ['x', 'y', 'z']) {
        close(combined[axis], left[axis] + (configuration === 'like' ? -1 : 1) * right[axis]);
      }
      const middle = fieldAt(experiment, { x: 0, y: MODEL.magnetY, z: 0 });
      if (configuration === 'like') assert.ok(magnitude(middle) < 1e-12);
      else {
        assert.ok(middle.x < 0);
        close(middle.y, 0); close(middle.z, 0);
      }
    }
  }
});

test('the pole-face field agrees with a resolved surface integral, including coplanar edge extensions', () => {
  const experiment = createExperiment(), count = 160;
  for (const point of [
    { x: -MODEL.halfLength - 0.03, y: MODEL.magnetY + 0.08, z: 0 },
    { x: -MODEL.halfLength - 0.03, y: MODEL.magnetY + 0.04, z: 0.06 },
    { x: -MODEL.halfLength, y: MODEL.magnetY + MODEL.halfHeight, z: -0.5 },
  ]) {
    const expected = new THREE.Vector3();
    for (const end of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        for (let j = 0; j < count; j++) {
          const x = point.x - end * MODEL.halfLength;
          const y = point.y - MODEL.magnetY - MODEL.halfHeight * ((i + 0.5) * 2 / count - 1);
          const z = point.z - MODEL.halfDepth * ((j + 0.5) * 2 / count - 1);
          const scale = -end / (count * count * (x * x + y * y + z * z) ** 1.5);
          expected.add(new THREE.Vector3(x, y, z).multiplyScalar(scale));
        }
      }
    }
    const actual = fieldAt(experiment, point);
    assert.ok(new THREE.Vector3(actual.x, actual.y, actual.z).distanceTo(expected) / expected.length() < 0.0003);
  }
});

test('visible field segments follow B without entering a magnet or inventing a closure at the observation boundary', () => {
  for (const configuration of ['single', 'unlike', 'like']) {
    for (const gap of [MODEL.minGap, 0.42, MODEL.maxGap]) {
      const experiment = createExperiment({ configuration, gap });
      const paths = traceFieldLines(experiment);
      assert.ok(paths.length >= 6 && paths.length <= 40);
      for (const path of paths) {
        const nearest = point => experiment.magnets.reduce((a, b) =>
          Math.abs(point.x - a.x) < Math.abs(point.x - b.x) ? a : b);
        const first = path[0], last = path[path.length - 1];
        if (insideMagnet(experiment, first, 0.025)) {
          assert.ok((first.x - nearest(first).x) * nearest(first).direction > 0);
        }
        if (insideMagnet(experiment, last, 0.025)) {
          assert.ok((last.x - nearest(last).x) * nearest(last).direction < 0);
        }
        for (let i = 0; i < path.length; i++) {
          const point = path[i];
          assert.equal(insideMagnet(experiment, point), false);
          assert.ok(Math.hypot(point.x, point.z) <= MODEL.fieldRadius);
          assert.ok(point.y > MODEL.plateTop && point.y <= MODEL.fieldTop);
          if (i === 0 || i === path.length - 1) continue;
          const a = path[i - 1], b = path[i + 1], field = fieldAt(experiment, point);
          const tangent = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
          assert.ok(tangent.dot(new THREE.Vector3(field.x, field.y, field.z).normalize()) > 0.995);
        }
      }
    }
  }
});

test('field segments cover every compass and central pole lines extend axially before bending', () => {
  for (const configuration of ['single', 'unlike', 'like']) {
    for (const gap of [MODEL.minGap, 0.42, MODEL.maxGap]) {
      for (const polarity of [-1, 1]) {
        const experiment = createExperiment({ configuration, gap, polarity });
        const paths = traceFieldLines(experiment);
        for (const compass of COMPASSES) {
          const distance = Math.min(...paths.flat().map(point =>
            Math.hypot(point.x - compass.x, point.y - compass.y, point.z - compass.z)));
          assert.ok(distance < 0.065, `${configuration}/${gap}/${polarity}: compass distance ${distance}`);
        }
      }
    }
  }
  const paths = traceFieldLines(createExperiment());
  assert.ok(paths.some(path => {
    const first = path[0], next = path[1];
    const tangent = new THREE.Vector3(next.x - first.x, next.y - first.y, next.z - first.z).normalize();
    return Math.hypot(first.y - MODEL.magnetY, first.z) < 0.06 && tangent.x < -0.95 &&
      path.some(point => point.x < -MODEL.halfLength - 0.20) &&
      path.some(point => Math.hypot(point.y - MODEL.magnetY, point.z) > 0.30);
  }), 'No field line leaves the central pole axially and then bends outward');
  const experiment = createExperiment();
  assert.ok(paths.some(path => {
    const first = path[0], last = path[path.length - 1];
    return first.x < -MODEL.halfLength && last.x > MODEL.halfLength &&
      insideMagnet(experiment, first, 0.025) && insideMagnet(experiment, last, 0.025) &&
      path.some(point => point.x < -MODEL.halfLength - 0.20) &&
      path.some(point => Math.hypot(point.y - MODEL.magnetY, point.z) > 0.50);
  }), 'The viewing volume contains only cropped legs instead of complete return arches');
});

test('damped compass motion loses energy and reproducibly aligns with horizontal B', () => {
  for (const configuration of ['single', 'unlike', 'like']) {
    const simulation = simulateNeedles(createExperiment({ configuration }));
    for (let index = 0; index < COMPASSES.length; index++) {
      let previousEnergy = Infinity;
      for (let tenth = 0; tenth <= MODEL.duration * 10; tenth++) {
        const state = sampleNeedle(simulation, index, tenth / 10);
        const energy = 0.5 * state.velocity ** 2 - MODEL.torque *
          (state.field.x * Math.cos(state.angle) + state.field.z * Math.sin(state.angle));
        assert.ok(energy <= previousEnergy + 1e-7);
        previousEnergy = energy;
      }
      assert.ok(sampleNeedle(simulation, index, MODEL.duration).alignment > 0.99999);
      const state = sampleNeedle(simulation, index, 2.317);
      sampleNeedle(simulation, index, 9.3);
      assert.deepEqual(sampleNeedle(simulation, index, 2.317), state);
    }
  }
  const zero = simulateNeedles(createExperiment());
  zero.fields[0] = { x: 0, y: 1, z: 0 };
  const state = sampleNeedle(zero, 0, 0);
  assert.equal(state.bearing, null);
  assert.equal(state.alignment, null);
});

test('all compasses rest on the plate and movable magnet stems pass through a real slot', () => {
  const rig = createRig();
  rig.root.updateMatrixWorld(true);
  const plate = new THREE.Box3().setFromObject(rig.body.plate);
  close(plate.max.y, MODEL.plateTop, 1e-7);
  for (const post of rig.body.standoffs) {
    close(new THREE.Box3().setFromObject(post).max.y, plate.min.y, 1e-7);
  }
  for (const compass of rig.body.compasses) {
    close(new THREE.Box3().setFromObject(compass.group).min.y, MODEL.plateTop, 1e-7);
  }
  for (const gap of [MODEL.minGap, MODEL.maxGap]) {
    rig.body.setExperiment(createExperiment({ configuration: 'unlike', gap }));
    rig.root.updateMatrixWorld(true);
    for (const bar of rig.body.barSlots) {
      const origin = new THREE.Vector3(bar.group.position.x, 1.5, 0);
      const ray = new THREE.Raycaster(origin, new THREE.Vector3(0, -1, 0));
      assert.equal(ray.intersectObject(rig.body.plate).length, 0);
    }
    const left = rig.body.barSlots[0].group.position.x + MODEL.halfLength;
    const right = rig.body.barSlots[1].group.position.x - MODEL.halfLength;
    close(right - left, gap);
    const box = new THREE.Box3().setFromObject(rig.root);
    assert.ok(box.min.y >= rig.bounds.bottom - 1e-7);
    assert.ok(box.max.y <= rig.bounds.top + 1e-7);
  }
});

test('rendered needles and animated arrowheads agree with the calculated field in every display mode', () => {
  const rig = createRig();
  const look = createLook({ root: rig.root });
  const original = rig.body.fieldSlots[0].tube.material;
  for (const mode of ['shaded', 'clay', 'xray']) {
    look.setMode(mode);
    for (const configuration of ['single', 'unlike', 'like']) {
      rig.body.setExperiment(createExperiment({ configuration }));
      rig.body.setFrame(MODEL.duration);
      rig.root.updateMatrixWorld(true);
      for (let i = 0; i < rig.body.compasses.length; i++) {
        const red = rig.body.compasses[i].north;
        const start = red.localToWorld(new THREE.Vector3());
        const tip = red.localToWorld(new THREE.Vector3(0.078, 0, 0));
        const field = rig.body.simulation.fields[i];
        const horizontal = new THREE.Vector3(field.x, 0, field.z).normalize();
        assert.ok(tip.sub(start).normalize().dot(horizontal) > 0.99999);
      }
      for (const slot of rig.body.fieldSlots.filter(slot => slot.group.visible)) {
        assert.equal(slot.tube.material, original);
        assert.ok(slot.tube.layers.test(new THREE.Layers()));
        for (const arrow of slot.arrows) {
          const field = fieldAt(rig.body.experiment, arrow.position);
          assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion)
            .dot(new THREE.Vector3(field.x, field.y, field.z).normalize()) > 0.999999);
        }
      }
    }
  }
  assert.ok(look.edgeLines.some(line => line.parent === rig.body.base && line.geometry.attributes.position.count > 0));
  const first = rig.body.compasses[0].needle.rotation.y;
  const positions = rig.body.fieldSlots[0].tube.geometry.attributes.position.array.slice();
  rig.body.setFrame(0.3);
  rig.body.setFrame(MODEL.duration);
  assert.equal(rig.body.compasses[0].needle.rotation.y, first);
  assert.deepEqual(rig.body.fieldSlots[0].tube.geometry.attributes.position.array, positions);
  const dark = original.color.getHex();
  rig.body.setEnvironment('paper');
  assert.notEqual(original.color.getHex(), dark);
  rig.body.setEnvironment('dark');
  assert.equal(original.color.getHex(), dark);
});

test('direction arrows advance along fixed field geometry and reproduce pause, seek and timeline-wrap poses', () => {
  const rig = createRig();
  for (const configuration of ['single', 'unlike', 'like']) {
    for (const gap of [MODEL.minGap, 0.42, MODEL.maxGap]) {
      for (const polarity of [-1, 1]) {
        rig.body.setExperiment(createExperiment({ configuration, gap, polarity }));
        const slots = rig.body.fieldSlots.filter(slot => slot.group.visible);
        const geometry = slots[0].tube.geometry;
        const vertices = geometry.attributes.position.array.slice();
        rig.body.setFrame(0.3);
        const arrows = slots.flatMap(slot => slot.arrows);
        const before = arrows.map(arrow => arrow.position.clone());
        rig.body.setFrame(0.301);
        arrows.forEach((arrow, i) => {
          const movement = arrow.position.clone().sub(before[i]);
          const field = fieldAt(rig.body.experiment, before[i]);
          assert.ok(movement.length() > 1e-8);
          assert.ok(movement.normalize().dot(new THREE.Vector3(field.x, field.y, field.z).normalize()) > 0.99);
        });
        for (const time of [0.3, 4.7, 11.99, 12, 0.3]) {
          rig.body.setFrame(time);
          for (const arrow of arrows) {
            const field = fieldAt(rig.body.experiment, arrow.position);
            assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(arrow.quaternion)
              .dot(new THREE.Vector3(field.x, field.y, field.z).normalize()) > 0.999999);
          }
        }
        arrows.forEach((arrow, i) => assert.ok(arrow.position.distanceTo(before[i]) < 1e-12));
        rig.body.setFrame(0.3);
        arrows.forEach((arrow, i) => assert.ok(arrow.position.distanceTo(before[i]) < 1e-12));
        rig.body.setFrame(0);
        const initial = arrows.map(arrow => arrow.position.clone());
        rig.body.setFrame(MODEL.duration);
        arrows.forEach((arrow, i) => assert.ok(arrow.position.distanceTo(initial[i]) < 1e-12));
        assert.equal(slots[0].tube.geometry, geometry);
        assert.deepEqual(geometry.attributes.position.array, vertices);
      }
    }
  }
});

test('presets, pole flips, probe selection and reset preserve pause state and seek deterministically', () => {
  class Control {
    constructor(dataset = {}) {
      this.dataset = dataset; this.value = ''; this.textContent = ''; this.listeners = {};
      this.attributes = {};
      this.classList = { toggle: (key, value) => { this[key] = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(key, value) { this.attributes[key] = value; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = ['gap', 'gap-value', 'probe', 'probe-value', 'reset', 'field', 'bearing', 'configuration',
    'midpoint', 'bx', 'by', 'bz', 'error', 'alignment', 'direction', 'readout', 'line-count', 'setup'];
  const controls = Object.fromEntries(ids.map(id => [`mf-${id}`, new Control()]));
  const setups = ['single', 'unlike', 'like'].map(setup => new Control({ setup }));
  controls['mf-setup'].querySelectorAll = () => setups;
  const actions = ['field', 'compass', 'flip', 'release'].map(action => new Control({ action }));
  const previous = globalThis.document;
  globalThis.document = { getElementById: id => controls[id], body: { dataset: { env: 'dark' } } };
  try {
    const runtime = { t: 0, playing: false };
    const rig = createRig(), status = new Control();
    let extra, reframes = 0;
    extra = config.init({
      product: rig, runtime,
      stage: { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1 },
      dom: { actions: { querySelectorAll: () => actions }, status: { querySelector: () => status } },
      hud: { drawLane() {} },
      seek: time => { runtime.t = time; extra.tick(0, time); },
      refreshFraming: () => { reframes++; },
    });
    assert.equal(reframes, 0);
    assert.equal(controls['mf-gap'].disabled, true);
    extra.act('flip');
    assert.equal(extra.parameters.polarity, -1);
    setups[1].dispatch('click');
    assert.equal(controls['mf-gap'].disabled, false);
    controls['mf-gap'].value = '0.90';
    controls['mf-gap'].dispatch('input');
    close(extra.parameters.gap, 0.9);
    extra.act('flip');
    assert.equal(extra.parameters.configuration, 'like');
    assert.equal(controls['mf-midpoint'].textContent, '0 · NULL');
    runtime.t = 4.317;
    extra.tick(0, runtime.t);
    controls['mf-probe'].value = '8';
    controls['mf-probe'].dispatch('input');
    assert.equal(extra.state.probe, 7);
    close(runtime.t, 4.317);
    assert.equal(rig.body.probe, 7);
    extra.act('field'); extra.act('compass');
    assert.equal(rig.body.fieldGroup.visible, false);
    assert.equal(rig.body.compassGroup.visible, false);
    extra.act('release');
    assert.equal(runtime.t, 0);
    assert.equal(runtime.playing, false);
    assert.match(status.textContent, /PAUSED/);
    controls['mf-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { configuration: 'single', gap: 0.42, polarity: 1 });
    assert.equal(extra.state.probe, 0);
    assert.equal(extra.state.fieldVisible, true);
    assert.equal(extra.state.compassesVisible, true);
    for (const series of Object.values(config.hud.lane.series(20))) {
      assert.ok(series.every(value => Number.isFinite(value) && value >= 0 && value <= 1));
    }
    assert.throws(() => extra.act('invalid'), RangeError);
  } finally {
    globalThis.document = previous;
  }
});

test('the experiment rejects invalid inputs instead of evaluating an undefined internal field', () => {
  for (const options of [{ gap: 0 }, { gap: Infinity }, { configuration: 'other' }, { polarity: 0 }]) {
    assert.throws(() => createExperiment(options), RangeError);
  }
  const experiment = createExperiment();
  assert.throws(() => fieldAt(experiment, { x: 0, y: MODEL.magnetY, z: 0 }), RangeError);
  assert.throws(() => fieldAt(experiment, { x: NaN, y: 0, z: 0 }), RangeError);
  const simulation = simulateNeedles(experiment);
  assert.throws(() => sampleNeedle(simulation, 8, 0), RangeError);
  assert.throws(() => sampleNeedle(simulation, 0, -1), RangeError);
  assert.throws(() => sampleNeedle(simulation, 0, Infinity), RangeError);
});
