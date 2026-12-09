import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createAutoFraming, getFrameArea } from '../src/kit/framing.js';
import { createExplode } from '../src/kit/explode.js';
import { createOrbit } from '../src/kit/orbit.js';
import { createRig as createPendulum } from '../src/products/double-pendulum/rig.js';
import { MODEL, sample, simulate } from '../src/products/double-pendulum/physics.js';

function frameFixture(rotating = false) {
  const spin = new THREE.Group();
  const root = new THREE.Group();
  const parent = new THREE.Group();
  parent.rotation.z = 0.2;
  root.add(parent);
  spin.add(root);
  const left = new THREE.Group();
  const sliding = new THREE.Group();
  parent.add(left, sliding);
  const a = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.6));
  const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.8));
  a.position.x = -0.5;
  b.position.set(0.8, 0.4, 0.2);
  left.add(a);
  sliding.add(b);
  const product = {
    root, tilt: 0.2,
    parts: [
      { name: 'left', g: left, off: new THREE.Vector3(-1.6, 0.1, 0.4) },
      { name: 'sliding', g: sliding, off: new THREE.Vector3(0, 0, 0) },
    ],
  };
  const layout = {
    w: 1200, h: 600,
    area: { left: 310, right: 900, top: 60, bottom: 470, width: 590, height: 410 },
  };
  const camera = new THREE.PerspectiveCamera(22, layout.w / layout.h, 0.2, 60);
  const explodeCfg = { k: 1.1, slideOffsets: { sliding: -1.4 }, tyPush: 0 };
  const framing = createAutoFraming({ product, spin, camera, layout, explode: explodeCfg, rotating });
  const explode = createExplode({
    product, framing, cfg: explodeCfg,
    orbit: { goal: {}, view: { yaw: 0 }, setTween() {} },
  });
  return { spin, product, layout, camera, framing, explode, meshes: [a, b] };
}

function positionCamera({ camera, layout, framing }, ex, { yaw, pitch, spinA = 0 }) {
  const { area, w, h } = layout;
  const distance = framing.fitDist(ex, { yaw, pitch, spinA });
  const center = framing.center;
  const targetY = center.y + framing.tyPush * ex;
  camera.aspect = w / h;
  camera.setViewOffset(w, h, -(area.left + area.right - w) / 2,
    -(area.top + area.bottom - h) / 2, w, h);
  camera.position.set(
    center.x + distance * Math.sin(yaw) * Math.cos(pitch),
    targetY + distance * Math.sin(pitch),
    center.z + distance * Math.cos(yaw) * Math.cos(pitch),
  );
  camera.lookAt(center.x, targetY, center.z);
  camera.updateMatrixWorld(true);
}

function assertInArea(point, camera, layout) {
  const projected = point.clone().project(camera);
  const x = (projected.x + 1) * layout.w / 2;
  const y = (1 - projected.y) * layout.h / 2;
  const { area } = layout;
  assert.ok(x >= area.left - 1e-4 && x <= area.right + 1e-4,
    `x=${x} outside [${area.left}, ${area.right}]`);
  assert.ok(y >= area.top - 1e-4 && y <= area.bottom + 1e-4,
    `y=${y} outside [${area.top}, ${area.bottom}]`);
  assert.ok(projected.z >= -1 && projected.z <= 1);
}

function assertMeshesInArea(fixture) {
  fixture.spin.updateWorldMatrix(true, true);
  const point = new THREE.Vector3();
  for (const mesh of fixture.meshes) {
    const position = mesh.geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
      assertInArea(point, fixture.camera, fixture.layout);
    }
  }
}

test('safe area follows visible panels and remains positive in a constrained layout', () => {
  const area = getFrameArea({
    width: 1200, height: 600, mobile: false,
    mast: { right: 280 }, controls: { left: 940 },
    section: { left: 920, width: 250, height: 120 },
    bottom: { top: 480, width: 1160, height: 100 },
    toggle: { bottom: 48, width: 60, height: 30 },
  });
  assert.deepEqual(area, {
    left: 296, right: 904, top: 60, bottom: 468,
    width: 608, height: 408, constrained: false,
  });
  const constrained = getFrameArea({
    width: 320, height: 480, mobile: true,
    mast: { bottom: 250 }, controls: { top: 210 },
  });
  assert.equal(constrained.constrained, true);
  assert.ok(constrained.width > 0 && constrained.height > 0);
  assert.ok(constrained.top >= 0 && constrained.bottom <= 480);
});

test('mesh projection fits the safe area through rotations and both kinds of explode offset', () => {
  const fixture = frameFixture(true);
  const { framing, explode, spin } = fixture;
  framing.refresh();
  const angle = { yaw: 0.45, pitch: 0.3 };
  const assembledDistance = framing.fitDist(0, angle);
  for (const ex of [0, 0.5, 1]) {
    explode.apply(ex);
    positionCamera(fixture, ex, angle);
    for (let i = 0; i < 24; i++) {
      spin.rotation.y = Math.PI * 2 * i / 24;
      assertMeshesInArea(fixture);
    }
  }
  explode.apply(1);
  framing.refresh();
  explode.apply(0);
  assert.ok(Math.abs(framing.fitDist(0, angle) - assembledDistance) < 1e-5);
});

test('dynamic safety points affect the fit without becoming the visual subject', () => {
  const fixture = frameFixture();
  fixture.product.framingSafety = { points: [2.4, 2.8, 0.1], radius: 0.2 };
  fixture.framing.refresh();
  positionCamera(fixture, 0, { yaw: 0.4, pitch: 0.18 });
  assertMeshesInArea(fixture);
  for (const offset of [
    [0.2, 0, 0], [-0.2, 0, 0], [0, 0.2, 0],
    [0, -0.2, 0], [0, 0, 0.2], [0, 0, -0.2],
  ]) {
    assertInArea(new THREE.Vector3(2.4, 2.8, 0.1).add(new THREE.Vector3(...offset)),
      fixture.camera, fixture.layout);
  }
});

test('zero explode scale keeps the assembled fit', () => {
  const { product, spin, camera, layout } = frameFixture();
  const framing = createAutoFraming({
    product, spin, camera, layout, cfg: { exK: 0 }, explode: { tyPush: 0 },
  });
  framing.refresh();
  const angle = { yaw: 0.4, pitch: 0.18 };
  assert.equal(framing.fitDist(0, angle), framing.fitDist(1, angle));
});

test('resizing keeps the chosen zoom, including an active pinch', () => {
  const fixture = frameFixture();
  const { framing, camera, layout } = fixture;
  framing.refresh();
  const listeners = {};
  const canvas = {
    addEventListener(type, fn) { listeners[type] = fn; },
    setPointerCapture() {},
    classList: { add() {}, remove() {} },
  };
  const orbit = createOrbit({
    camera, canvas, framing, presets: {}, initial: { yaw: 0.35, pitch: 0.2 },
    getExTarget: () => 0, getSpinA: () => 0,
  });
  orbit.reframe({ immediate: true });
  listeners.wheel({ deltaY: -1, preventDefault() {} });
  const oldBase = framing.fitDist(0, { yaw: 0.35, pitch: 0.2 });
  const zoom = orbit.goal.dist / oldBase;

  listeners.pointerdown({ pointerId: 1, clientX: 100, clientY: 100 });
  listeners.pointerdown({ pointerId: 2, clientX: 200, clientY: 100 });
  layout.w = 390; layout.h = 844;
  layout.area = { left: 12, right: 378, top: 150, bottom: 610, width: 366, height: 460 };
  camera.aspect = layout.w / layout.h;
  orbit.reframe({ immediate: true });
  const newBase = framing.fitDist(0, { yaw: 0.35, pitch: 0.2 });
  assert.ok(Math.abs(orbit.goal.dist / newBase - zoom) < 1e-10);
  const resizedDistance = orbit.goal.dist;
  listeners.pointermove({ pointerId: 2, clientX: 200, clientY: 100 });
  assert.ok(Math.abs(orbit.goal.dist - resizedDistance) < 1e-10);
  listeners.pointerup({ pointerId: 2 });
  listeners.pointerup({ pointerId: 1 });
});

test('object gestures do not orbit, and cancellation or a second finger safely returns to camera gestures', () => {
  const listeners = {}, calls = [];
  const canvas = {
    style: {},
    addEventListener(type, fn) { listeners[type] = fn; },
    setPointerCapture() {},
    classList: { add() {}, remove() {} },
  };
  const handler = {
    start(e) { calls.push(['start', e.pointerId]); return e.claim; },
    move(e) { calls.push(['move', e.pointerId]); },
    end(e, cancelled) { calls.push(['end', cancelled]); },
  };
  const orbit = createOrbit({
    camera: new THREE.PerspectiveCamera(), canvas,
    framing: { auto: false, fitDist: () => 10, baseTY: 0 },
    presets: {}, getInteraction: () => handler,
  });
  const event = (id, x, claim = false) => ({ pointerId: id, clientX: x, clientY: 100, claim });
  const yaw = orbit.goal.yaw;
  listeners.pointerdown(event(1, 100, true));
  listeners.pointermove(event(1, 140));
  assert.equal(orbit.goal.yaw, yaw);
  listeners.pointercancel(event(1, 140));
  assert.deepEqual(calls, [['start', 1], ['move', 1], ['end', true]]);
  assert.equal(orbit.dragging, false);

  listeners.pointerdown(event(2, 100, true));
  listeners.pointerdown(event(3, 200));
  assert.deepEqual(calls.at(-1), ['end', true]);
  listeners.pointermove(event(3, 240));
  assert.ok(orbit.goal.dist < 10);
  const distance = orbit.goal.dist;
  listeners.pointerdown(event(4, 300));
  listeners.pointerup(event(2, 100));
  listeners.pointermove(event(3, 240));
  assert.equal(orbit.goal.dist, distance);
  listeners.lostpointercapture(event(4, 300));
  listeners.pointermove(event(3, 230));
  assert.notEqual(orbit.goal.yaw, yaw);
  listeners.pointerup(event(3, 230));
  assert.equal(orbit.dragging, false);
});

test('pendulum trajectories stay in the safe area between samples after parameter changes', () => {
  const spin = new THREE.Group();
  const product = createPendulum();
  product.root.position.y = -(product.bounds.top + product.bounds.bottom) / 2;
  spin.add(product.root);
  const layouts = [
    { w: 1200, h: 600, area: { left: 304, right: 926, top: 60, bottom: 456, width: 622, height: 396 } },
    { w: 390, h: 844, area: { left: 12, right: 378, top: 176, bottom: 561, width: 366, height: 385 } },
  ];
  const offsets = [
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1],
  ].map((xyz) => new THREE.Vector3(...xyz));
  const center = new THREE.Vector3();
  const point = new THREE.Vector3();
  for (const [angle, difference] of [[0, 0.1], [120, 0.1], [160, 5]]) {
    const experiment = simulate(angle, difference);
    product.body.setTrajectories(experiment);
    product.body.setFrame(sample(experiment.primary, 0), sample(experiment.comparison, 0), 0);
    for (const layout of layouts) {
      const camera = new THREE.PerspectiveCamera(22, layout.w / layout.h, 0.2, 60);
      const framing = createAutoFraming({ product, spin, camera, layout, explode: { tyPush: 0 } });
      framing.refresh();
      positionCamera({ camera, layout, framing }, 0, { yaw: 0.35, pitch: 0.18 });
      for (let frame = 0; frame < MODEL.duration * MODEL.sampleRate; frame++) {
        const time = (frame + 0.5) / MODEL.sampleRate;
        product.body.setFrame(sample(experiment.primary, time), sample(experiment.comparison, time), time);
        spin.updateWorldMatrix(true, true);
        for (const bob of [
          product.body.primary.first, product.body.primary.second,
          product.body.comparison.first, product.body.comparison.second,
        ]) {
          bob.getWorldPosition(center);
          for (const offset of offsets) {
            point.copy(center).addScaledVector(offset, bob.geometry.parameters.radius);
            assertInArea(point, camera, layout);
          }
        }
      }
    }
  }
});
