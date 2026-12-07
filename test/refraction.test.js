import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createLook } from '../src/kit/look.js';
import config from '../src/products/refraction/config.js';
import { DEFAULT_ANGLE, DEFAULT_INDEX, solveOptics } from '../src/products/refraction/physics.js';
import { BASE_TOP, BLOCK_CENTER, BLOCK_RADIUS, createRig } from '../src/products/refraction/rig.js';

test('the flat interface follows Snell’s law and unpolarized Fresnel power', () => {
  const normal = solveOptics(0, 1.5);
  assert.equal(normal.refractedAngle, 0);
  assert.ok(Math.abs(normal.reflectance - 0.04) < 1e-12);
  assert.ok(Math.abs(normal.transmittance - 0.96) < 1e-12);

  const angled = solveOptics(30, 1.5);
  assert.ok(Math.abs(angled.refractedAngle - 48.59037789072914) < 1e-10);
  assert.ok(angled.reflectance > 0.055 && angled.reflectance < 0.056);
  assert.ok(Math.abs(angled.reflectance + angled.transmittance - 1) < 1e-12);
  assert.equal(angled.totalInternalReflection, false);
});

test('the transmitted ray becomes grazing at the critical angle and vanishes above it', () => {
  for (const index of [1.1, 1.33, 1.5, 1.8]) {
    const critical = Math.asin(1 / index) * 180 / Math.PI;
    const below = solveOptics(critical - 0.001, index);
    const at = solveOptics(critical, index);
    const above = solveOptics(critical + 0.001, index);
    assert.ok(Math.abs(at.criticalAngle - critical) < 1e-12);
    assert.equal(below.totalInternalReflection, false);
    assert.ok(below.refractedAngle < 90);
    assert.equal(at.totalInternalReflection, false);
    assert.ok(Math.abs(at.refractedAngle - 90) < 0.00001);
    assert.ok(Math.abs(at.reflectance - 1) < 0.00001);
    assert.equal(above.totalInternalReflection, true);
    assert.equal(above.refractedAngle, null);
    assert.equal(above.reflectance, 1);
    assert.equal(above.transmittance, 0);
  }
});

test('the optics model rejects inputs outside the supported experiment', () => {
  assert.equal(solveOptics().angle, DEFAULT_ANGLE);
  assert.equal(solveOptics().index, DEFAULT_INDEX);
  for (const angle of [-1, 81, NaN, Infinity]) {
    assert.throws(() => solveOptics(angle, 1.5), RangeError);
  }
  for (const index of [1.09, 1.81, NaN, Infinity]) {
    assert.throws(() => solveOptics(30, index), RangeError);
  }
});

test('the drawn rays meet the curved face normally and obey the flat-interface solution', () => {
  const rig = createRig();
  const center = new THREE.Vector3(BLOCK_CENTER.x, BLOCK_CENTER.y, 0);
  const close = (actual, expected) => assert.ok(actual.distanceTo(expected) < 1e-10);
  for (const index of [1.1, 1.5, 1.8]) {
    for (const angle of [0, 20, 35, 42, 60, 80]) {
      const solution = solveOptics(angle, index);
      rig.body.setSolution(solution);
      rig.root.updateMatrixWorld(true);
      const p = rig.body.paths;
      assert.ok(Math.abs(p.entry.distanceTo(center) - BLOCK_RADIUS) < 1e-12);
      assert.ok(Math.abs(p.reflectedExit.distanceTo(center) - BLOCK_RADIUS) < 1e-12);
      close(p.entry.clone().sub(center).normalize(), p.incidentDirection.clone().negate());
      close(p.reflectedExit.clone().sub(center).normalize(), p.reflectedDirection);
      close(p.reflectedDirection, new THREE.Vector3(-p.incidentDirection.x, p.incidentDirection.y, 0));
      close(rig.body.source.localToWorld(new THREE.Vector3(0, 0.218, 0)), p.nose);
      assert.ok(p.reflectedEnd.y > BASE_TOP);

      const endpoints = (ray) => [
        ray.group.localToWorld(new THREE.Vector3(0, -0.5, 0)),
        ray.group.localToWorld(new THREE.Vector3(0, 0.5, 0)),
      ];
      const [incidentStart, incidentEnd] = endpoints(rig.body.rays.incidentGlass);
      close(incidentStart, p.entry);
      close(incidentEnd, center);
      const [reflectedStart, reflectedEnd] = endpoints(rig.body.rays.reflectedGlass);
      close(reflectedStart, center);
      close(reflectedEnd, p.reflectedExit);
      if (solution.totalInternalReflection) {
        assert.equal(p.transmittedEnd, null);
        assert.equal(rig.body.rays.transmitted.group.visible, false);
      } else {
        assert.ok(p.transmittedEnd.y > BASE_TOP);
        const drawnAngle = Math.atan2(-p.transmittedDirection.y, p.transmittedDirection.x) * 180 / Math.PI;
        assert.ok(Math.abs(drawnAngle - solution.refractedAngle) < 1e-10);
        const [start, end] = endpoints(rig.body.rays.transmitted);
        close(start, center);
        close(end, p.transmittedEnd);
      }

      const box = new THREE.Box3().setFromObject(rig.root);
      assert.ok(box.min.y >= rig.bounds.bottom - 1e-10);
      assert.ok(box.max.y <= rig.bounds.top + 1e-10);
      assert.ok(Math.hypot(
        Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
        Math.max(Math.abs(box.min.z), Math.abs(box.max.z)),
      ) <= rig.bounds.halfW);
    }
  }
});

test('no displayed ray passes through opaque hardware at any supported angle', () => {
  const rig = createRig();
  const hardware = [];
  rig.root.traverse((object) => {
    if (object.isMesh && object !== rig.body.block && !object.userData.preserveAppearance) {
      hardware.push(object);
    }
  });
  for (const index of [1.1, 1.33, 1.5, 1.8]) {
    for (let tenth = 0; tenth <= 800; tenth++) {
      const angle = tenth / 10;
      rig.body.setSolution(solveOptics(angle, index));
      rig.root.updateMatrixWorld(true);
      const p = rig.body.paths;
      const segments = [
        [p.nose, p.entry], [p.entry, p.hit],
        [p.hit, p.reflectedExit], [p.reflectedExit, p.reflectedEnd],
      ];
      if (p.transmittedEnd) segments.push([p.hit, p.transmittedEnd]);
      for (const [start, end] of segments) {
        const direction = end.clone().sub(start);
        const length = direction.length();
        if (length <= 0.00002) continue;
        const ray = new THREE.Raycaster(start, direction.normalize(), 0.00001, length - 0.00001);
        const intersections = ray.intersectObjects(hardware);
        assert.deepEqual(intersections.map((hit) => hit.object.name), [],
          `hardware intersects ray at ${angle}°, n=${index}`);
      }
    }
  }
});

test('the optical block is connected to its post behind the ray plane', () => {
  const rig = createRig();
  rig.root.updateMatrixWorld(true);
  const post = new THREE.Box3().setFromObject(rig.body.post);
  const block = new THREE.Box3().setFromObject(rig.body.block);
  for (const { arm, connector } of rig.body.supports) {
    const armBox = new THREE.Box3().setFromObject(arm);
    const connectorBox = new THREE.Box3().setFromObject(connector);
    assert.ok(armBox.intersectsBox(post));
    assert.ok(armBox.intersectsBox(connectorBox));
    assert.ok(Math.abs(connectorBox.max.z - block.min.z) < 1e-8);
    assert.ok(Math.hypot(
      connector.position.x - BLOCK_CENTER.x, connector.position.y - BLOCK_CENTER.y,
    ) < BLOCK_RADIUS);
    assert.ok(connectorBox.max.z < 0);
  }
});

test('laser paths have no separate outer glow', () => {
  const rig = createRig();
  for (const [name, ray] of Object.entries(rig.body.rays)) {
    assert.equal(ray.group.children.filter((child) => child.isMesh).length, 1,
      `${name} has a separate glow`);
  }
});

test('ray pulses are reproducible and remain visible in display modes', () => {
  const rig = createRig();
  rig.body.setSolution(solveOptics(55, 1.5));
  rig.body.setFrame(1.5);
  const first = rig.body.pulses.reflected.group.position.clone();
  rig.body.setFrame(0.2);
  rig.body.setFrame(1.5);
  assert.deepEqual(rig.body.pulses.reflected.group.position, first);
  assert.equal(rig.body.rays.transmitted.group.visible, false);

  const look = createLook({ root: rig.root });
  const ray = rig.body.rays.reflectedGlass.group.children[0];
  const original = ray.material;
  for (const mode of ['clay', 'xray', 'shaded']) {
    look.setMode(mode);
    assert.equal(ray.material, original);
    assert.ok(ray.layers.test(new THREE.Layers()));
  }
  const darkColor = ray.material.color.getHex();
  rig.body.setEnvironment('paper');
  assert.notEqual(ray.material.color.getHex(), darkColor);
  rig.body.setEnvironment('dark');
  assert.equal(ray.material.color.getHex(), darkColor);
  assert.throws(() => rig.body.setEnvironment('invalid'), RangeError);
});

test('slowed pulses travel through glass at 1/n of their air speed', () => {
  const rig = createRig();
  const index = 1.5;
  rig.body.setSolution(solveOptics(35, index));
  const p = rig.body.paths;
  const incomingAir = p.nose.distanceTo(p.entry);
  const incomingOptical = incomingAir + BLOCK_RADIUS * index;
  const reflectedOptical = BLOCK_RADIUS * index + p.reflectedExit.distanceTo(p.reflectedEnd);
  const transmittedLength = p.hit.distanceTo(p.transmittedEnd);
  const secondsPerOpticalUnit = 3 / (incomingOptical + Math.max(reflectedOptical, transmittedLength) + 0.25);
  const point = (name, distance) => {
    rig.body.setFrame(distance * secondsPerOpticalUnit);
    const pulse = rig.body.pulses[name].group;
    assert.equal(pulse.visible, true);
    return pulse.position.clone();
  };
  const travel = (name, start) => point(name, start).distanceTo(point(name, start + 0.1));
  const air = travel('incident', 0.02);
  assert.ok(Math.abs(travel('incident', incomingAir + 0.2) / air - 1 / index) < 1e-12);
  assert.ok(Math.abs(travel('reflected', incomingOptical + 0.2) / air - 1 / index) < 1e-12);
  assert.ok(Math.abs(travel('reflected', incomingOptical + BLOCK_RADIUS * index + 0.02) / air - 1) < 1e-12);
  assert.ok(Math.abs(travel('transmitted', incomingOptical + 0.2) / air - 1) < 1e-12);
});

test('parameter controls and presets update the experiment without changing playback', () => {
  class Control {
    constructor(action) {
      this.value = '';
      this.textContent = '';
      this.listeners = {};
      this.dataset = action ? { action } : {};
      this.attributes = {};
      this.classList = { toggle: (name, value) => { this[name] = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this.attributes[name] = value; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = [
    'opt-angle', 'opt-index', 'opt-angle-value', 'opt-index-value', 'opt-reset',
    'opt-state', 'opt-critical', 'opt-top-transmission', 'opt-top-refracted', 'opt-incident', 'opt-refracted',
    'opt-critical-readout', 'opt-index-readout', 'opt-reflectance', 'opt-transmittance', 'opt-readout',
  ];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  const buttons = [new Control('refract'), new Control('total')];
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id], body: { dataset: { env: 'dark' } } };
  try {
    const runtime = { t: 0, playing: false };
    const status = new Control();
    const stage = { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1 };
    const rig = createRig();
    let redraws = 0;
    const extra = config.init({
      product: rig, stage, runtime,
      dom: { actions: { querySelectorAll: () => buttons }, status: { querySelector: () => status } },
      hud: { drawLane: () => { redraws++; } },
    });
    assert.deepEqual(extra.parameters, { angle: DEFAULT_ANGLE, index: DEFAULT_INDEX });
    assert.equal(stage.dial.visible, true);
    assert.ok(stage.dial.position.y > stage.ground.position.y);
    controls['opt-index'].value = '1.1';
    controls['opt-index'].dispatch('input');
    assert.equal(extra.parameters.index, 1.1);
    extra.act('total');
    assert.ok(extra.parameters.angle > extra.solution.criticalAngle);
    assert.equal(controls['opt-state'].textContent, 'TOTAL REFLECTION');
    assert.equal(controls['opt-refracted'].textContent, '—');
    assert.equal(controls['opt-top-refracted'].textContent, '—');
    assert.equal(controls['opt-transmittance'].textContent, '0.0%');
    assert.equal(buttons[1].attributes['aria-pressed'], 'true');
    assert.equal(rig.body.rays.transmitted.group.visible, false);
    extra.tick(0, 0);
    assert.equal(status.textContent, 'TOTAL REFLECTION · PAUSED');
    assert.equal(runtime.playing, false);

    extra.act('refract');
    assert.ok(extra.parameters.angle < extra.solution.criticalAngle);
    assert.equal(buttons[0].attributes['aria-pressed'], 'true');
    assert.ok(extra.solution.transmittance > 0);
    const series = config.hud.lane.series(4);
    assert.equal(series.a[0], 1 - extra.solution.reflectance);
    assert.equal(series.b[4], 1 - extra.solution.transmittance);
    extra.setParameters(34.4, 1.77);
    assert.equal(controls['opt-critical'].textContent, '34.4003°');
    assert.equal(controls['opt-state'].textContent, 'REFRACTION');
    extra.setParameters(38.4, 1.61);
    assert.equal(controls['opt-critical'].textContent, '38.3978°');
    assert.equal(controls['opt-state'].textContent, 'TOTAL REFLECTION');
    controls['opt-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { angle: DEFAULT_ANGLE, index: DEFAULT_INDEX });
    assert.ok(redraws >= 5);
    assert.throws(() => extra.setParameters(NaN, 1.5), RangeError);
    assert.throws(() => extra.act('invalid'), RangeError);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
