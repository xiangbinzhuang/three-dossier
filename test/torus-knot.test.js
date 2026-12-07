import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MODEL, SHAPES, TorusKnotCurve, sample } from '../src/products/torus-knot/curve.js';
import { createRig } from '../src/products/torus-knot/rig.js';
import config from '../src/products/torus-knot/config.js';
import { createLook } from '../src/kit/look.js';

test('torus knots close smoothly and point markers move at nearly constant arc speed with deterministic seeks', () => {
  for (const id of Object.keys(SHAPES)) {
    const curve = new TorusKnotCurve(id);
    assert.ok(curve.getPoint(0).distanceTo(curve.getPoint(1)) < 1e-12);
    assert.ok(curve.getTangent(0).distanceTo(curve.getTangent(1)) < 1e-12);
    const expectedSpeed = curve.getLength() / MODEL.duration;
    for (let i = 1; i < 100; i++) {
      const time = MODEL.duration * i / 100, h = 1e-4;
      const state = sample(curve, time);
      const radial = Math.hypot(state.position.x, state.position.y) - MODEL.majorRadius;
      assert.ok(Math.abs(radial ** 2 + state.position.z ** 2 - MODEL.minorRadius ** 2) < 1e-12);
      const before = sample(curve, time - h), after = sample(curve, time + h);
      const speed = after.position.distanceTo(before.position) / (2 * h);
      assert.ok(Math.abs(speed / expectedSpeed - 1) < 0.003);
      const tangent = after.position.clone().sub(before.position).normalize();
      assert.ok(tangent.distanceTo(curve.getTangent(state.parameter)) < 1e-6);
    }
    const first = sample(curve, 1.2375);
    sample(curve, 20);
    sample(curve, 0);
    assert.deepEqual(sample(curve, 1.2375), first);
    const last = sample(curve, MODEL.duration);
    assert.equal(last.majorTurns, curve.shape.p);
    assert.equal(last.minorTurns, curve.shape.q);
    assert.ok(last.position.distanceTo(sample(curve, 0).position) < 1e-12);
  }
  for (const id of ['unknown', 'constructor', '__proto__']) assert.throws(() => new TorusKnotCurve(id), RangeError);
  for (const time of [NaN, Infinity, -1, MODEL.duration + 1]) assert.throws(() => sample(new TorusKnotCurve(), time), RangeError);
  assert.throws(() => sample({}, 0), TypeError);
});

test('front projections have the expected crossings while separate strands have real depth and tube clearance', () => {
  const N = 997;
  for (const id of Object.keys(SHAPES)) {
    const curve = new TorusKnotCurve(id), points = curve.getSpacedPoints(N);
    let crossings = 0, gap = Infinity;
    for (let i = 0; i < N; i++) {
      const a = points[i], b = points[i + 1];
      const ux = b.x - a.x, uy = b.y - a.y;
      for (let j = i + 2; j < N; j++) {
        if (i === 0 && j === N - 1) continue;
        const c = points[j], d = points[j + 1];
        const separation = Math.min(j - i, N - j + i) * curve.getLength() / N;
        if (separation > Math.PI * MODEL.tubeRadius * 2) gap = Math.min(gap, a.distanceTo(c));
        const vx = d.x - c.x, vy = d.y - c.y;
        const denominator = ux * vy - uy * vx;
        if (Math.abs(denominator) < 1e-12) continue;
        const s = ((c.x - a.x) * vy - (c.y - a.y) * vx) / denominator;
        const t = ((c.x - a.x) * uy - (c.y - a.y) * ux) / denominator;
        if (s <= 1e-9 || s >= 1 - 1e-9 || t <= 1e-9 || t >= 1 - 1e-9) continue;
        const z1 = a.z + s * (b.z - a.z), z2 = c.z + t * (d.z - c.z);
        assert.ok(Math.abs(z1 - z2) > 2 * MODEL.tubeRadius, `collapsed crossing in ${id}`);
        crossings++;
      }
    }
    assert.equal(crossings, curve.crossings, id);
    assert.ok(gap > 2 * MODEL.tubeRadius, `tube collision in ${id}`);
  }
});

test('metal tubes have matching seam positions and normals and the reference circle follows the point', () => {
  const rig = createRig(), vertex = new THREE.Vector3();
  const { body } = rig;
  assert.equal(rig.root.position.length(), 0);
  body.setReference(true);
  for (const id of Object.keys(SHAPES)) {
    const curve = new TorusKnotCurve(id);
    body.setCurve(curve);
    const geometry = body.tube.geometry;
    const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
    const stride = MODEL.radialSegments + 1;
    for (let j = 0; j < stride; j++) {
      const end = MODEL.tubularSegments * stride + j;
      assert.equal(position.getX(j), position.getX(end));
      assert.equal(position.getY(j), position.getY(end));
      assert.equal(position.getZ(j), position.getZ(end));
      assert.equal(normal.getX(j), normal.getX(end));
      assert.equal(normal.getY(j), normal.getY(end));
      assert.equal(normal.getZ(j), normal.getZ(end));
    }
    for (let i = 0; i < position.count; i++) {
      vertex.fromBufferAttribute(position, i);
      const radial = Math.hypot(vertex.x, vertex.y) - MODEL.majorRadius;
      assert.ok(Math.hypot(radial, vertex.z) <= MODEL.minorRadius + MODEL.tubeRadius + 1e-6);
    }
    for (let i = 0; i <= 96; i++) {
      const state = sample(curve, MODEL.duration * i / 96);
      body.setFrame(state);
      rig.root.updateMatrixWorld(true);
      assert.ok(body.marker.getWorldPosition(vertex).distanceTo(state.position) < 1e-12);
      const local = body.minor.worldToLocal(state.position.clone());
      assert.ok(Math.abs(local.y) < 1e-12);
      assert.ok(Math.abs(Math.hypot(local.x, local.z) - MODEL.minorRadius) < 1e-12);
      let nearest = Infinity;
      for (let j = 0; j < rig.framingSafety.points.length; j += 3) {
        nearest = Math.min(nearest, vertex.fromArray(rig.framingSafety.points, j).distanceTo(state.position));
      }
      assert.ok(nearest + MODEL.markerRadius < rig.framingSafety.radius);
    }
  }
  assert.throws(() => body.setCurve({}), TypeError);
  assert.throws(() => body.setReference('yes'), TypeError);
});

test('knot controls replace live X-RAY geometry, retain helper appearance and preserve pause and seek state', () => {
  class Control {
    constructor(action) {
      this.textContent = ''; this.dataset = { action }; this.listeners = {}; this.attributes = {};
      this.classList = { toggle: (_name, value) => { this.active = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(name, value) { this.attributes[name] = value; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = ['tk-reference', 'tk-reset', 'tk-type', 'tk-pair', 'tk-phase',
    'tk-major', 'tk-minor', 'tk-length', 'tk-speed', 'tk-crossings'];
  const controls = Object.fromEntries(ids.map((id) => [id, new Control()]));
  const buttons = Object.keys(SHAPES).map((action) => new Control(action));
  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: (id) => controls[id], body: { dataset: { env: 'dark' } } };
  try {
    const runtime = { playing: false }, status = new Control(), rig = createRig();
    const look = createLook({ root: rig.root });
    let extra, redraws = 0, reframes = 0, disposals = 0;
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
    rig.body.tube.geometry.addEventListener('dispose', () => { disposals++; });
    extra.act('cinquefoil');
    assert.deepEqual(extra.parameters, { shape: 'cinquefoil', p: 2, q: 5 });
    assert.equal(disposals, 1);
    assert.notDeepEqual(config.hud.lane.series(60), initialWave);
    look.setMode('xray');
    const previousEdges = look.edgeLines[0].geometry;
    const previousPoints = previousEdges.getAttribute('position').array.slice();
    let edgesDisposed = false;
    previousEdges.addEventListener('dispose', () => { edgesDisposed = true; });
    extra.act('three-four');
    assert.equal(edgesDisposed, true);
    assert.notEqual(look.edgeLines[0].geometry, previousEdges);
    const edges = look.edgeLines[0].geometry.getAttribute('position');
    assert.notDeepEqual(edges.array, previousPoints);
    const geometry = rig.body.tube.geometry, indices = geometry.userData.xrayEdges;
    const position = geometry.getAttribute('position');
    for (let i = 0; i < indices.length; i += 113) {
      assert.equal(edges.getX(i), position.getX(indices[i]));
      assert.equal(edges.getY(i), position.getY(indices[i]));
      assert.equal(edges.getZ(i), position.getZ(indices[i]));
    }
    assert.equal(controls['tk-crossings'].textContent, '8 · MINIMUM');
    assert.deepEqual(buttons.map((button) => button.attributes['aria-pressed']), ['false', 'false', 'true']);
    extra.tick(0, 1.2375);
    const first = extra.state;
    controls['tk-reference'].dispatch('click');
    assert.equal(extra.referenceVisible, true);
    assert.equal(rig.body.reference.visible, true);
    assert.deepEqual(extra.state, first);
    assert.equal(reframes, 2);
    for (const mode of ['clay', 'shaded', 'xray', 'shaded']) {
      look.setMode(mode);
      assert.equal(rig.body.marker.layers.mask, 1);
      assert.equal(rig.body.surface.layers.mask, 1);
      assert.equal(rig.body.marker.material, rig.mat.marker);
      assert.equal(rig.body.surface.material, rig.mat.surface);
    }
    assert.equal(rig.body.tube.material, rig.mat.tube);
    extra.tick(0, 20);
    extra.tick(0, 1.2375);
    assert.deepEqual(extra.state, first);
    globalThis.document.body.dataset.env = 'paper';
    extra.tick(0, 1.2375);
    assert.equal(rig.mat.minor.color.getHex(), 0x257b91);
    controls['tk-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, { shape: 'trefoil', p: 2, q: 3 });
    assert.equal(extra.referenceVisible, true);
    assert.equal(runtime.playing, false);
    assert.equal(status.textContent, 'PAUSED · ONE CLOSED PATH');
    assert.equal(redraws, 3);
    assert.equal(reframes, 3);
    assert.deepEqual(seeks, [0, 0, 0]);
    assert.throws(() => extra.setShape('unknown'), RangeError);
    assert.throws(() => extra.act(undefined), TypeError);
    assert.throws(() => extra.setReference(1), TypeError);
    assert.deepEqual(extra.parameters, { shape: 'trefoil', p: 2, q: 3 });
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
