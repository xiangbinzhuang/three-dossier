import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { EXCITERS, MODEL, MODES, createExperiment, demonstration, driveForces, frequency, measure, modeShape, nodalSegments, sample } from '../src/products/chladni/physics.js';
import { PLATE_SIDE, PLATE_TOP, WORLD_SCALE, createRig } from '../src/products/chladni/rig.js';
import config from '../src/products/chladni/config.js';
import { createLook } from '../src/kit/look.js';
import { createAutoFraming } from '../src/kit/framing.js';

test('square-plate modes satisfy the supported boundaries, analytic slopes and flexural dispersion', () => {
  const { young: E, thickness: h, density: rho, poisson: nu, side: a } = MODEL;
  for (const [id, { m, n }] of Object.entries(MODES)) {
    const omega = Math.PI ** 2 * (m * m + n * n) / (a * a) * h * Math.sqrt(E / (12 * rho * (1 - nu * nu)));
    assert.ok(Math.abs(frequency(id) * 2 * Math.PI / omega - 1) < 1e-12);
    for (const mix of [-1, 0, 1]) {
      for (let i = 0; i <= 20; i++) {
        const t = i / 20;
        for (const [u, v] of [[0, t], [1, t], [t, 0], [t, 1]]) {
          assert.ok(Math.abs(modeShape(id, mix, u, v).value) < 1e-12);
        }
      }
      const u = 0.237, v = 0.413, d = 1e-5;
      const center = modeShape(id, mix, u, v);
      const left = modeShape(id, mix, u - d, v).value, right = modeShape(id, mix, u + d, v).value;
      const bottom = modeShape(id, mix, u, v - d).value, top = modeShape(id, mix, u, v + d).value;
      assert.ok(Math.abs((right - left) / (2 * d) - center.du) < 1e-6);
      assert.ok(Math.abs((top - bottom) / (2 * d) - center.dv) < 1e-6);
      const laplacian = (right + left + bottom + top - 4 * center.value) / (d * d);
      assert.ok(Math.abs(laplacian + Math.PI ** 2 * (m * m + n * n) * center.value) < 2e-5);
    }
    assert.ok(Math.abs(frequency(id) / frequency('one-three') - (m * m + n * n) / 10) < 1e-12);
  }
  assert.ok(Math.abs(frequency('one-three') - 234.30889217354422) < 1e-10);
  for (const id of ['constructor', '__proto__', 'unknown']) assert.throws(() => createExperiment(id), RangeError);
  for (const mix of [NaN, Infinity, -1.01, 1.01]) assert.throws(() => createExperiment('one-three', mix), RangeError);
  for (const drive of [NaN, 0, 9.9, 81]) assert.throws(() => createExperiment('one-three', 1, drive), RangeError);
  assert.throws(() => modeShape('one-three', 0, -0.01, 0), RangeError);
});

test('off-center actuator forces span every selected degenerate mode mixture', () => {
  for (const id of Object.keys(MODES)) {
    for (const mix of [-1, -0.35, 0, 0.7, 1]) {
      const experiment = createExperiment(id, mix);
      let first = 0, second = 0;
      EXCITERS.forEach(({ u, v }, i) => {
        first += experiment.forcing[i] * modeShape(id, 0, u, v).value;
        second += experiment.forcing[i] * modeShape(id, 0, v, u).value;
      });
      assert.ok(first > 0.1, `${id}/${mix}: excitation does not reach the modal pair`);
      assert.ok(Math.abs(second - mix * first) < 1e-12, `${id}/${mix}: wrong modal force ratio`);
      assert.ok(experiment.forcing.every((force) => Number.isFinite(force) && Math.abs(force) <= 1));
    }
  }
});

test('the formation sequence starts with stationary sand and ramps excitation before migration', () => {
  const experiment = createExperiment(), initial = sample(experiment, 0);
  assert.deepEqual(sample(experiment, MODEL.driveStart), initial);
  assert.ok(driveForces(experiment, MODEL.driveStart / 2).every((force) => force === 0));
  assert.ok(driveForces(experiment, MODEL.driveStart + MODEL.driveRise + 0.25).some((force) => Math.abs(force) > 0.1));
  assert.equal(demonstration(MODEL.driveStart / 2).envelope, 0);
  const midway = demonstration(MODEL.driveStart + MODEL.driveRise / 2);
  assert.ok(midway.envelope > 0 && midway.envelope < 1);
  assert.equal(demonstration(MODEL.driveStart + MODEL.driveRise).envelope, 1);
  assert.equal(demonstration(MODEL.compareStart - 0.1).contour, 0);
  assert.ok(demonstration(MODEL.compareStart + 0.5).contour > 0);
  const forming = sample(experiment, 6.2375);
  assert.notDeepEqual(forming, initial);
  const later = sample(experiment, 12), end = sample(experiment, MODEL.duration);
  assert.ok(measure(experiment, forming).energy > measure(experiment, later).energy);
  assert.ok(measure(experiment, later).energy > measure(experiment, end).energy);
  assert.deepEqual(sample(experiment, 6.2375), forming);
  for (const time of [NaN, -1, MODEL.duration + 0.1]) assert.throws(() => demonstration(time), RangeError);
});

test('deterministic sand transport conserves grains, stays on the plate and approaches actual modal nodes', () => {
  for (const id of Object.keys(MODES)) {
    for (const mix of [-1, 1]) {
      const experiment = createExperiment(id, mix);
      const initial = sample(experiment, 0), start = measure(experiment, initial);
      const first = sample(experiment, 1.2375);
      const final = sample(experiment, MODEL.duration), end = measure(experiment, final);
      assert.ok(end.energy < start.energy * 0.015, `${id}/${mix}: excessive residual energy ${end.energy / start.energy}`);
      assert.ok(end.nearNodes > 0.94, `${id}/${mix}: only ${end.nearNodes} near nodes`);
      assert.equal(final.length, initial.length);
      for (const coordinate of final) assert.ok(coordinate >= MODEL.margin - 1e-7 && coordinate <= 1 - MODEL.margin + 1e-7);
      assert.deepEqual(sample(experiment, 1.2375), first);
      assert.deepEqual(sample(experiment, 0), initial);
      const segments = nodalSegments(experiment);
      assert.ok(segments.length > 100);
      for (let i = 0; i < segments.length; i += 4) {
        const u = (segments[i] + segments[i + 2]) / 2, v = (segments[i + 1] + segments[i + 3]) / 2;
        assert.ok(Math.abs(modeShape(id, mix, u, v).value) < 0.004, `${id}: contour misses node`);
      }
    }
  }
  const weak = createExperiment('one-three', 1, 20), strong = createExperiment('one-three', 1, 80);
  assert.ok(measure(strong, sample(strong, 3)).energy < measure(weak, sample(weak, 3)).energy);
  assert.deepEqual(sample(strong, 0), sample(weak, 0));
  for (const time of [NaN, Infinity, -1, MODEL.duration + 1]) assert.throws(() => sample(weak, time), RangeError);
  assert.throws(() => sample({}, 0), TypeError);
  assert.throws(() => sample(weak, 0, new Float32Array(2)), TypeError);
});

test('deforming plate, grains and live X-RAY geometry remain consistent with modal displacement and safety bounds', () => {
  const rig = createRig(), { body } = rig;
  const look = createLook({ root: rig.root });
  const spin = new THREE.Group();
  spin.add(rig.root);
  const framing = createAutoFraming({
    product: rig, spin, camera: new THREE.PerspectiveCamera(22, 1.6, 0.2, 60),
    layout: { w: 1440, h: 900, area: { width: 860, height: 714 } },
  });
  assert.doesNotThrow(() => framing.refresh());
  body.setModeShape(true);
  assert.equal(body.nodes.visible, false, 'do not draw the final nodal pattern before excitation');
  look.setMode('xray');
  const line = look.edgeLines.find((edge) => edge.parent === body.plate);
  const initialEdges = line.geometry.getAttribute('position').array.slice();
  const point = {}, matrix = new THREE.Matrix4(), center = new THREE.Vector3();
  rig.root.updateMatrixWorld(true);
  for (const id of Object.keys(MODES)) {
    for (const arm of body.braces.children) {
      const vertices = arm.geometry.getAttribute('position');
      for (let i = 0; i < vertices.count; i++) {
        center.fromBufferAttribute(vertices, i).applyMatrix4(arm.matrixWorld);
        const u = center.x / PLATE_SIDE + 0.5, v = center.z / PLATE_SIDE + 0.5;
        if (u < 0 || u > 1 || v < 0 || v > 1) continue;
        const peak = Math.hypot(modeShape(id, 0, u, v).value, modeShape(id, 0, v, u).value);
        const minimumUnderside = PLATE_TOP - MODEL.thickness * WORLD_SCALE
          - 80e-6 * WORLD_SCALE * MODEL.deflectionGain * peak;
        assert.ok(center.y < minimumUnderside - 0.001, `${id}: fixed support arm intersects the flexing plate`);
      }
    }
    const experiment = createExperiment(id, -1, 80);
    body.setExperiment(experiment);
    const sand = sample(experiment, 2.25);
    body.setFrame(sand, 2.25);
    look.syncEdges();
    const positions = body.plate.geometry.getAttribute('position');
    const normals = body.plate.geometry.getAttribute('normal');
    for (let i = 0; i < positions.count; i++) {
      const u = positions.getX(i) / PLATE_SIDE + 0.5, v = positions.getZ(i) / PLATE_SIDE + 0.5;
      modeShape(id, -1, u, v, point);
      assert.ok(Math.abs(center.fromBufferAttribute(normals, i).length() - 1) < 1e-6);
      if (u === 0 || u === 1 || v === 0 || v === 1) {
        assert.ok(Math.abs(Math.abs(positions.getY(i)) - MODEL.thickness * WORLD_SCALE / 2) < 1e-6);
      }
    }
    const time = 3;
    body.setFrame(sand, time);
    look.syncEdges();
    for (let i = 0; i < MODEL.grainCount; i += 29) {
      body.grains.getMatrixAt(i, matrix);
      center.setFromMatrixPosition(matrix);
      assert.ok(Math.abs(center.x - (sand[i * 2] - 0.5) * PLATE_SIDE) < 1e-6);
      assert.ok(Math.abs(center.z - (sand[i * 2 + 1] - 0.5) * PLATE_SIDE) < 1e-6);
      assert.ok(Math.abs(center.x) + body.radii[i] <= PLATE_SIDE / 2);
      assert.ok(Math.abs(center.z) + body.radii[i] <= PLATE_SIDE / 2);
      assert.ok(Math.abs(center.y - PLATE_TOP) + body.radii[i] < rig.framingSafety.radius);
    }
    const vertices = line.geometry.getAttribute('position');
    const indices = body.plate.geometry.userData.xrayEdges;
    for (let i = 0; i < indices.length; i += 97) {
      assert.equal(vertices.getX(i), positions.getX(indices[i]));
      assert.equal(vertices.getY(i), positions.getY(indices[i]));
      assert.equal(vertices.getZ(i), positions.getZ(indices[i]));
    }
    assert.notDeepEqual(vertices.array, initialEdges);
    for (const mode of ['clay', 'shaded', 'xray']) {
      look.setMode(mode);
      assert.equal(body.grains.material, rig.mat.grains);
      assert.equal(body.grains.layers.mask, 1);
      assert.equal(body.grains.count, MODEL.grainCount);
    }
    assert.doesNotThrow(() => framing.refresh());
    body.setFrame(sample(experiment, 6.125), 6.125);
    rig.root.updateMatrixWorld(true);
    for (const actuator of body.actuators) {
      actuator.pad.localToWorld(center.set(0, 0.009, 0));
      const localShape = modeShape(id, -1, actuator.port.u, actuator.port.v).value;
      const expected = PLATE_TOP - MODEL.thickness * WORLD_SCALE
        + experiment.drive * 1e-6 * WORLD_SCALE * MODEL.deflectionGain
        * demonstration(6.125).envelope * Math.cos(2 * Math.PI * MODEL.displayHz * 6.125) * localShape;
      assert.ok(Math.abs(center.y - expected) < 1e-6, 'actuator tip must follow the plate at its real contact point');
      assert.ok(Math.abs(actuator.moving.position.y) > 0.001);
    }
    body.setFrame(sample(experiment, MODEL.compareStart + 2), MODEL.compareStart + 2);
    assert.equal(body.nodes.visible, true, 'reference contours are introduced only after the formation stage');
  }
  assert.throws(() => body.setModeShape('yes'), TypeError);
});

test('visible hopping is absent before excitation and subsides at actual nodal lines', () => {
  const rig = createRig(), { body } = rig, experiment = createExperiment('three-five', 1, 80);
  body.setExperiment(experiment);
  body.setModeShape(true);
  const matrix = new THREE.Matrix4(), center = new THREE.Vector3(), point = {};
  function clearances(time) {
    const sand = sample(experiment, time);
    body.setFrame(sand, time);
    const displacement = experiment.drive * 1e-6 * WORLD_SCALE * MODEL.deflectionGain
      * demonstration(time).envelope * Math.cos(2 * Math.PI * MODEL.displayHz * time);
    const result = [];
    for (let i = 0; i < MODEL.grainCount; i++) {
      body.grains.getMatrixAt(i, matrix);
      center.setFromMatrixPosition(matrix);
      modeShape(experiment.mode.id, experiment.mix, sand[i * 2], sand[i * 2 + 1], point);
      result.push({ height: center.y - PLATE_TOP - displacement * point.value, value: point.value, radius: body.radii[i] });
    }
    return result;
  }
  const resting = clearances(0);
  assert.ok(resting.every(({ height, radius }) => height > 0 && height < radius * 1.2));
  assert.ok(body.actuators.every(({ moving, arrow }) => moving.position.y === 0 && !arrow.visible));
  const hopping = clearances(5.15);
  assert.ok(hopping.some(({ height, radius }) => height > radius * 3), 'grain hops must be large enough to see');
  const quiet = clearances(21.15).filter(({ value }) => Math.abs(value) < 0.06);
  assert.ok(quiet.length > MODEL.grainCount * 0.94);
  assert.ok(quiet.every(({ height, radius }) => height < radius * 2), 'grains at nodes must not keep hopping');
});

test('Chladni controls preserve pause state and camera stability while changing modes, mixture and nodal overlays', () => {
  class Control {
    constructor(action) {
      this.textContent = ''; this.value = ''; this.dataset = { action }; this.attributes = {}; this.listeners = {};
      this.classList = { toggle: (_name, value) => { this.active = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this.attributes[name] = value; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = ['ch-mix', 'ch-mix-value', 'ch-drive', 'ch-drive-value', 'ch-mode', 'ch-reset',
    'ch-pair', 'ch-frequency', 'ch-settled', 'ch-energy', 'ch-phase', 'ch-gain',
    'ch-inside', 'ch-step-caption', 'ch-explanation', 'ch-force-a', 'ch-force-b'];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  const buttons = Object.keys(MODES).map((id) => new Control(id));
  const steps = Array.from({ length: 4 }, (_, i) => {
    const step = new Control(); step.dataset.chStep = String(i); return step;
  });
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id], body: { dataset: { env: 'dark' } } };
  try {
    const rig = createRig(), look = createLook({ root: rig.root }), runtime = { playing: false };
    const status = new Control(), seeks = [];
    let extra, reframes = 0, redraws = 0;
    const key = new THREE.DirectionalLight();
    const dial = new THREE.Group();
    for (const [inner, outer] of [[1.176, 1.218], [1.256, 1.263], [0.878, 0.886]]) {
      dial.add(new THREE.Mesh(new THREE.RingGeometry(inner, outer).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial()));
    }
    const stage = {
      ground: new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.ShadowMaterial()),
      halfH: (rig.bounds.top - rig.bounds.bottom) / 2, dial, renderer: { shadowMap: {} }, scene: new THREE.Scene(),
      lights: { key, fill: new THREE.DirectionalLight(), rim: new THREE.DirectionalLight(), hemi: new THREE.HemisphereLight() },
    };
    rig.root.position.y = -stage.halfH;
    extra = config.init({
      product: rig, look, runtime,
      stage,
      dom: {
        actions: { querySelectorAll: () => buttons }, status: { querySelector: () => status },
        section: { querySelectorAll: () => steps },
        modes: { querySelector: () => ({ click: () => look.setMode('shaded') }) },
      },
      hud: { drawLane: () => { redraws++; } },
      seek: (time) => { assert.ok(extra, 'seek during initialization'); seeks.push(time); extra.tick(0, time); },
      refreshFraming: () => { reframes++; },
    });
    assert.equal(dial.visible, true);
    assert.ok(Math.abs(dial.position.y - stage.ground.position.y - 0.004) < 1e-10);
    const box = rig.body.base.geometry.boundingBox;
    const footprint = Math.hypot(box.max.x, box.max.z);
    assert.ok(dial.children[0].geometry.parameters.innerRadius * dial.scale.x > footprint,
      'the outer reference ring must clear the rectangular base');
    assert.equal(extra.modeVisible, true);
    assert.equal(extra.cutaway, false);
    assert.equal(rig.body.braces.visible, true);
    assert.equal(rig.body.nodes.visible, false);
    assert.equal(Number(controls['ch-force-a'].textContent), 0);
    assert.equal(Number(controls['ch-force-b'].textContent), 0);
    const originalWave = config.hud.lane.series(100);
    extra.tick(0, 1.2375);
    const first = extra.positions;
    controls['ch-mode'].dispatch('click');
    assert.equal(extra.modeVisible, false);
    assert.equal(rig.body.nodes.visible, false);
    assert.equal(controls['ch-gain'].textContent, '1× · 1 Hz');
    assert.equal(reframes, 0);
    assert.deepEqual(extra.positions, first);
    extra.setModeShape(true);
    extra.act('two-four');
    assert.deepEqual(extra.parameters, { mode: 'two-four', mix: 1, drive: 50 });
    assert.equal(controls['ch-frequency'].textContent, '468.6 Hz');
    assert.equal(extra.modeVisible, true);
    assert.notDeepEqual(config.hud.lane.series(100), originalWave);
    controls['ch-mix'].value = '-0.5';
    controls['ch-mix'].dispatch('input');
    controls['ch-drive'].value = '80';
    controls['ch-drive'].dispatch('input');
    assert.deepEqual(extra.parameters, { mode: 'two-four', mix: -0.5, drive: 80 });
    assert.equal(controls['ch-frequency'].textContent, '468.6 Hz');
    assert.equal(runtime.playing, false);
    assert.match(status.textContent, /^PAUSED/);
    assert.equal(reframes, 3);
    extra.tick(0, 5);
    const frame = extra.positions;
    controls['ch-inside'].dispatch('click');
    assert.equal(extra.cutaway, true);
    assert.equal(rig.body.braces.visible, false);
    assert.equal(rig.body.supports.visible, true);
    assert.ok(rig.body.actuators.every(({ moving }) => moving.visible));
    assert.equal(rig.mat.plate.transparent, true);
    assert.ok(rig.mat.plate.opacity < 0.3);
    assert.equal(rig.body.plate.castShadow, false);
    assert.equal(reframes, 3);
    assert.deepEqual(extra.positions, frame);
    look.setMode('xray');
    extra.tick(0, 5);
    assert.equal(extra.cutaway, false);
    assert.equal(rig.body.braces.visible, true);
    assert.ok(rig.body.braces.children.every((arm) =>
      look.edgeLines.some((line) => line.parent === arm && line.visible)));
    assert.equal(rig.mat.plate.opacity, 1);
    extra.setCutaway(true);
    assert.equal(look.mode, 'shaded');
    assert.equal(extra.cutaway, true);
    extra.setCutaway(false);
    assert.equal(rig.body.braces.visible, true);
    extra.setCutaway(true);
    look.setMode('clay');
    extra.tick(0, 5);
    assert.equal(extra.cutaway, false);
    assert.equal(rig.body.braces.visible, true);
    extra.tick(0, 5.15);
    const expectedForces = driveForces(rig.body.experiment, 5.15);
    assert.equal(Number(controls['ch-force-a'].textContent), Number(expectedForces[0].toFixed(2)));
    assert.equal(Number(controls['ch-force-b'].textContent), Number(expectedForces[1].toFixed(2)));
    extra.tick(0, 5);
    assert.equal(Number(controls['ch-force-a'].textContent), 0, 'same-bucket seeks must refresh force readouts');
    extra.tick(0, 0);
    extra.tick(0, 5);
    assert.deepEqual(extra.positions, frame);
    globalThis.document.body.dataset.env = 'paper';
    extra.tick(0, 5);
    assert.equal(rig.mat.nodes.color.getHex(), 0x257b91);
    controls['ch-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { mode: 'three-five', mix: 1, drive: 50 });
    assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['false', 'false', 'true']);
    assert.equal(redraws, 4);
    assert.deepEqual(seeks, [0, 0, 0, 0]);
    assert.throws(() => extra.act('unknown'), RangeError);
    assert.throws(() => extra.setParameters('one-three', 2), RangeError);
    assert.throws(() => extra.setModeShape(1), TypeError);
    assert.throws(() => extra.setCutaway(1), TypeError);
    assert.deepEqual(extra.parameters, { mode: 'three-five', mix: 1, drive: 50 });
    extra.setParameters('one-three', 1, 10);
    extra.tick(0, MODEL.duration);
    assert.ok(extra.metrics.nearNodes < 0.94);
    assert.match(controls['ch-explanation'].textContent, /尚未收敛/);
    controls['ch-reset'].dispatch('click');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
