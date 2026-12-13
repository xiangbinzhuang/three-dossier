import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  MODEL, createExperiment, nodePairCount, nodeZ, waveCoefficients, waveHeight, wavePeriod,
} from '../src/products/wave-interference/physics.js';
import { createWaveInteraction } from '../src/products/wave-interference/interaction.js';
import { BARRIER_X, DISPLAY_AMPLITUDE, WORLD_SCALE, createRig } from '../src/products/wave-interference/rig.js';
import { createLook } from '../src/kit/look.js';
import config from '../src/products/wave-interference/config.js';

const near = (a, b, epsilon = 1e-10) => assert.ok(Math.abs(a - b) < epsilon, `${a} != ${b}`);

test('wave parameters reject non-finite and out-of-range values', () => {
  for (const wavelength of [NaN, Infinity, MODEL.minWavelength - 0.001, MODEL.maxWavelength + 0.001]) {
    assert.throws(() => createExperiment({ wavelength }), RangeError);
  }
  for (const separation of [NaN, Infinity, MODEL.minSeparation - 0.001, MODEL.maxSeparation + 0.001]) {
    assert.throws(() => createExperiment({ separation }), RangeError);
  }
  assert.throws(() => waveHeight(createExperiment(), 0, 0, NaN), RangeError);
});

test('incident plane waves travel at the stated speed and repeat without a seam', () => {
  const experiment = createExperiment({ wavelength: 0.1 });
  const x = -0.27, time = 0.17, shift = 0.03;
  near(waveHeight(experiment, x, -0.2, time), waveHeight(experiment, x, 0.2, time));
  near(waveHeight(experiment, x, 0, time),
    waveHeight(experiment, x + shift, 0, time + shift / MODEL.speed));
  near(waveHeight(experiment, x, 0, time),
    waveHeight(experiment, x, 0, time + MODEL.cycles * wavePeriod(experiment)));
});

test('coherent slit waves are symmetric and cancel on their analytic nodal lines', () => {
  const experiment = createExperiment({ wavelength: 0.08, separation: 0.22 });
  assert.equal(nodePairCount(experiment), 3);
  for (const x of [0.03, 0.2, 0.45]) {
    const center = waveCoefficients(experiment, x, 0);
    near(Math.hypot(center.cos, center.sin), 1);
    near(waveHeight(experiment, x, 0.11, 0.13), waveHeight(experiment, x, -0.11, 0.13));
    for (let order = 0; order < nodePairCount(experiment); order++) {
      const z = nodeZ(experiment, order, x);
      for (const side of [-1, 1]) {
        const { cos, sin } = waveCoefficients(experiment, x, side * z);
        near(Math.hypot(cos, sin), 0);
        near(waveHeight(experiment, x, side * z, 0.13), 0);
      }
    }
  }
  assert.equal(nodeZ(experiment, 3, 0.2), null);
});

test('wavelength and slit separation move fringes in opposite directions', () => {
  const x = 0.25;
  const baseline = createExperiment({ wavelength: 0.1, separation: 0.18 });
  const longer = createExperiment({ wavelength: 0.12, separation: 0.18 });
  const wider = createExperiment({ wavelength: 0.1, separation: 0.24 });
  assert.ok(nodeZ(longer, 0, x) > nodeZ(baseline, 0, x));
  assert.ok(nodeZ(wider, 0, x) < nodeZ(baseline, 0, x));
  assert.equal(nodePairCount(createExperiment({ wavelength: 0.16, separation: 0.08 })), 0);
});

test('slit geometry, wave surface and nodal overlay follow the same experiment', () => {
  const { root, body } = createRig();
  for (const separation of [MODEL.minSeparation, 0.18, MODEL.maxSeparation]) {
    const experiment = createExperiment({ wavelength: 0.08, separation });
    body.setExperiment(experiment);
    const [negative, middle, positive] = body.barrierSegments;
    const edge = (segment, side) => segment.position.z + side * segment.scale.z / 2;
    const apertures = [[edge(negative, 1), edge(middle, -1)], [edge(middle, 1), edge(positive, -1)]];
    for (const [low, high] of apertures) near(high - low, MODEL.slitWidth * WORLD_SCALE);
    near((apertures[1][0] + apertures[1][1] - apertures[0][0] - apertures[0][1]) / 2,
      separation * WORLD_SCALE);
    near(body.handles.positive.position.z, separation * WORLD_SCALE / 2);
    near(body.handles.negative.position.z, -separation * WORLD_SCALE / 2);

    body.setFrame(0.27);
    const position = body.surface.geometry.getAttribute('position');
    const stride = body.surface.geometry.parameters.widthSegments + 1;
    for (const index of [stride * 8 + 120, Math.floor(position.count / 2), position.count - stride * 8 - 121]) {
      const x = position.getX(index) / WORLD_SCALE - MODEL.barrierX;
      const z = position.getZ(index) / WORLD_SCALE;
      near(position.getY(index), DISPLAY_AMPLITUDE * waveHeight(experiment, x, z, 0.27), 1e-7);
    }
    const node = body.nodeLines.find(item => item.order === 0 && item.sign === 1);
    const x = (node.points.getX(15) - BARRIER_X) / WORLD_SCALE;
    near(node.points.getZ(15) / WORLD_SCALE, nodeZ(experiment, 0, x), 1e-6);
  }
  body.setNodesVisible(true);
  assert.equal(body.nodeGroup.visible, true);
  assert.throws(() => body.setNodesVisible('yes'), TypeError);
  const look = createLook({ root });
  const waterMaterial = body.surface.material;
  for (const mode of ['clay', 'xray', 'shaded']) {
    look.setMode(mode);
    assert.equal(body.surface.material, waterMaterial);
    assert.equal(body.surface.layers.mask, 1, 'wave surface stays visible in every display mode');
  }
});

test('water has a closed depth and its four sides follow the moving surface', () => {
  const { root, body } = createRig();
  const surface = body.surface.geometry.getAttribute('position');
  const sides = body.waterSides.geometry.getAttribute('position');
  const sideColors = body.waterSides.geometry.getAttribute('color');
  const sideNormals = body.waterSides.geometry.getAttribute('normal');
  const surfaceNormals = body.surface.geometry.getAttribute('normal');
  const floor = new THREE.Box3().setFromObject(root.getObjectByName('tank-floor'));
  const bottom = body.waterBottom.position.y;
  const layers = sides.count / body.perimeter.length;
  near(bottom, floor.max.y, 1e-6);
  assert.ok(body.surface.position.y - bottom > DISPLAY_AMPLITUDE);
  assert.equal(body.waterSides.geometry.index.count, body.perimeter.length * (layers - 1) * 6);
  for (const time of [0, 0.13, 0.32]) {
    body.setFrame(time);
    for (let i = 0; i < body.perimeter.length; i++) {
      const top = body.perimeter[i];
      for (let layer = 0; layer < layers; layer++) {
        const side = i * layers + layer, t = layer / (layers - 1);
        near(sides.getX(side), surface.getX(top), 1e-6);
        near(sides.getZ(side), surface.getZ(top), 1e-6);
        if (layer === 0) {
          near(sides.getY(side), surface.getY(top), 1e-6);
          near(sideNormals.getX(side), surfaceNormals.getX(top), 1e-6);
          near(sideNormals.getY(side), surfaceNormals.getY(top), 1e-6);
          near(sideNormals.getZ(side), surfaceNormals.getZ(top), 1e-6);
        } else if (t === 1) {
          near(body.waterSides.position.y + sides.getY(side), bottom, 1e-6);
        }
      }
    }
  }
  body.setFrame(0.13);
  const edgeHeight = sides.getY(0), paddle = body.paddle.position.x;
  const light = body.waterBed.geometry.getAttribute('color').array.slice();
  const volumeLight = sideColors.array.slice();
  const reflectionOffset = body.surface.material.normalMap.offset.clone();
  assert.notEqual(sideColors.getY(0), sideColors.getY(layers - 1), 'water changes color with depth');
  body.setFrame(0.13 + wavePeriod(body.experiment));
  near(sides.getY(0), edgeHeight, 1e-6);
  near(body.paddle.position.x, paddle, 1e-10);
  near(body.surface.material.normalMap.offset.x, reflectionOffset.x);
  near(body.surface.material.normalMap.offset.y, reflectionOffset.y);
  const repeatedLight = body.waterBed.geometry.getAttribute('color').array;
  for (let i = 0; i < light.length; i++) near(repeatedLight[i], light[i], 1e-6);
  for (let i = 0; i < volumeLight.length; i++) near(sideColors.array[i], volumeLight[i], 1e-6);
  body.setFrame(0.13 + wavePeriod(body.experiment) / 4);
  assert.notEqual(body.paddle.position.x, paddle);
  assert.ok(body.waterBed.geometry.getAttribute('color').array.some((value, i) => Math.abs(value - light[i]) > 0.001));
  assert.ok(sideColors.array.some((value, i) => Math.abs(value - volumeLight[i]) > 0.01));
  assert.ok(body.surface.material.normalMap.offset.distanceTo(reflectionOffset) > 0.01);
  const look = createLook({ root });
  look.setMode('xray');
  assert.equal(body.waterSides.layers.mask, 1);
  assert.equal(body.waterBottom.layers.mask, 1);
});

test('waterline curvature and underwater wave motion fade smoothly with depth', () => {
  const { body } = createRig();
  const surface = body.surface.geometry.getAttribute('position');
  const sides = body.waterSides.geometry.getAttribute('position');
  const layers = sides.count / body.perimeter.length;
  const geometry = body.surface.geometry.parameters;
  const row = Math.floor(geometry.heightSegments / 2), stride = geometry.widthSegments + 1;
  const samples = [];
  for (const wavelength of [MODEL.minWavelength, MODEL.maxWavelength]) {
    body.setExperiment(createExperiment({ wavelength }));
    body.setFrame(0);
    const first = sides.array.slice();
    const before = surface.array.slice();
    body.setFrame(wavePeriod(body.experiment) / 2);
    const side = body.perimeter.findIndex((_, i) =>
      Math.abs(first[3 * i * layers + 1] - sides.getY(i * layers)) > 0.02);
    assert.ok(side >= 0);
    const movement = Array.from({ length: layers }, (_, layer) =>
      Math.abs(first[3 * (side * layers + layer) + 1] - sides.getY(side * layers + layer)));
    for (let layer = 1; layer < layers; layer++) {
      assert.ok(movement[layer] < movement[layer - 1], `movement should fade at depth ${layer}`);
    }
    near(movement[layers - 1], 0, 1e-6);
    samples.push(movement[2] / movement[0]);

    const edge = row * stride;
    const center = row * stride + 10;
    const edgeWave = DISPLAY_AMPLITUDE * waveHeight(body.experiment,
      surface.getX(edge) / WORLD_SCALE - MODEL.barrierX, surface.getZ(edge) / WORLD_SCALE, 0);
    const centerWave = DISPLAY_AMPLITUDE * waveHeight(body.experiment,
      surface.getX(center) / WORLD_SCALE - MODEL.barrierX, surface.getZ(center) / WORLD_SCALE, 0);
    assert.ok(edgeWave - before[3 * edge + 1] > 0.04, 'waterline bends smoothly below the wave');
    near(centerWave, before[3 * center + 1], 1e-7);
  }
  assert.ok(samples[0] < samples[1], 'shorter waves fade faster');
});

test('surface slopes change on both sides of the barrier as the waves move', () => {
  const { body } = createRig();
  const position = body.surface.geometry.getAttribute('position');
  const normal = body.surface.geometry.getAttribute('normal');
  body.setFrame(0.07);
  const first = normal.array.slice();
  body.setFrame(0.19);
  const maximum = { incident: 0, transmitted: 0 };
  for (let i = 0; i < position.count; i++) {
    const region = position.getX(i) < BARRIER_X - 0.1 ? 'incident'
      : position.getX(i) > BARRIER_X + 0.1 ? 'transmitted' : null;
    if (!region) continue;
    const offset = i * 3;
    const change = Math.hypot(
      normal.array[offset] - first[offset], normal.array[offset + 1] - first[offset + 1],
      normal.array[offset + 2] - first[offset + 2],
    );
    maximum[region] = Math.max(maximum[region], change);
    near(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)), 1, 1e-6);
  }
  assert.ok(maximum.incident > 0.05);
  assert.ok(maximum.transmitted > 0.05);
});

test('incident waves stay rounded at the shortest wavelength and have visible height', () => {
  const { body } = createRig();
  const geometry = body.surface.geometry;
  const position = geometry.getAttribute('position');
  const stride = geometry.parameters.widthSegments + 1;
  const row = Math.floor(geometry.parameters.heightSegments / 2);
  body.setExperiment(createExperiment({ wavelength: MODEL.minWavelength }));
  body.setFrame(0.13);
  let maximumError = 0;
  for (let col = 0; col < stride - 1; col++) {
    const left = row * stride + col, right = left + 1;
    if (col < 6 || position.getX(right) >= BARRIER_X - 0.05) continue;
    const x = (position.getX(left) + position.getX(right)) / (2 * WORLD_SCALE) - MODEL.barrierX;
    const z = position.getZ(left) / WORLD_SCALE;
    const expected = DISPLAY_AMPLITUDE * waveHeight(body.experiment, x, z, body.time);
    maximumError = Math.max(maximumError, Math.abs((position.getY(left) + position.getY(right)) / 2 - expected));
  }
  assert.ok(maximumError < DISPLAY_AMPLITUDE * 0.018, `wave interpolation error ${maximumError}`);

  body.setExperiment(createExperiment());
  body.setFrame(0.13);
  const heights = [];
  for (let col = 0; col < stride; col++) {
    const index = row * stride + col;
    if (position.getX(index) < BARRIER_X - 0.05) heights.push(position.getY(index));
  }
  assert.ok(Math.max(...heights) - Math.min(...heights) > 0.048, 'incident crests have visible height');
});

test('refracted light converges below crests and develops through the water depth', () => {
  const { body } = createRig();
  body.setFrame(0.13);
  const surface = body.surface.geometry.getAttribute('position');
  const floor = body.waterBed.geometry.getAttribute('color');
  const floorPosition = body.waterBed.geometry.getAttribute('position');
  const sides = body.waterSides.geometry.getAttribute('color');
  const layers = sides.count / body.perimeter.length;
  assert.ok(layers >= 5, 'underwater lighting is sampled at intermediate depths');
  const farSide = body.surface.geometry.parameters.height / 2;
  const incident = body.perimeter
    .map((vertex, side) => ({ vertex, side }))
    .filter(({ vertex }) => Math.abs(surface.getZ(vertex) - farSide) < 1e-6 &&
      surface.getX(vertex) < BARRIER_X - 0.1);
  const crest = incident.reduce((best, item) => surface.getY(item.vertex) > surface.getY(best.vertex) ? item : best);
  const trough = incident.reduce((best, item) => surface.getY(item.vertex) < surface.getY(best.vertex) ? item : best);
  const floorIncident = [];
  for (let i = 0; i < floorPosition.count; i++) {
    if (Math.abs(floorPosition.getZ(i) - farSide) >= 1e-6 || floorPosition.getX(i) >= BARRIER_X - 0.1) continue;
    const x = floorPosition.getX(i) / WORLD_SCALE - MODEL.barrierX;
    const z = floorPosition.getZ(i) / WORLD_SCALE;
    floorIncident.push({ index: i, height: waveHeight(body.experiment, x, z, body.time) });
  }
  const floorCrest = floorIncident.reduce((best, item) => item.height > best.height ? item : best);
  const floorTrough = floorIncident.reduce((best, item) => item.height < best.height ? item : best);
  assert.ok(floor.getX(floorCrest.index) > floor.getX(floorTrough.index), 'a convex crest focuses light');
  const contrastAt = depth => sides.getX(crest.side * layers + depth) / sides.getX(trough.side * layers + depth);
  assert.ok(contrastAt(0) > 1, 'near-surface light follows the wave');
  assert.ok(contrastAt(layers - 1) > 1, 'refracted light remains visible at the bottom');
});

test('dragging either slit handle changes the actual separation', () => {
  const { root, body } = createRig();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(-4, 7, 5);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 }) };
  const point = local => {
    const p = local.clone().applyMatrix4(root.matrixWorld).project(camera);
    return { clientX: (p.x + 1) * 400, clientY: (1 - p.y) * 400, button: 0 };
  };
  const interaction = createWaveInteraction({
    canvas, camera, root, body,
    setParameters: changes => body.setExperiment({ ...body.experiment, ...changes }),
  });
  for (const name of ['positive', 'negative']) {
    const startPoint = point(body.targets[name].getCenter(new THREE.Vector3()));
    const startAxis = point(body.handleAxes[name].start), endAxis = point(body.handleAxes[name].end);
    const before = body.experiment.separation;
    assert.equal(interaction.hover(startPoint), 'grab');
    assert.equal(interaction.start(startPoint), true);
    const dragged = {
      ...startPoint, clientX: startPoint.clientX + (endAxis.clientX - startAxis.clientX) * 0.25,
      clientY: startPoint.clientY + (endAxis.clientY - startAxis.clientY) * 0.25,
    };
    interaction.move(dragged);
    interaction.end(dragged, false);
    near(body.experiment.separation, before + (MODEL.maxSeparation - MODEL.minSeparation) * 0.25);
  }
});

test('controls preserve playback phase while wavelength, slit spacing and nodal display change', () => {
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
  const ids = [
    'wavelength', 'wavelength-value', 'separation', 'separation-value', 'reset',
    'lambda', 'gap', 'frequency', 'period', 'nodes', 'state', 'readout',
    'wavelength-readout', 'gap-readout', 'frequency-readout', 'nodes-readout',
  ];
  const controls = Object.fromEntries(ids.map(id => [`ww-${id}`, new Control()]));
  const actions = ['waves', 'nodes'].map(action => new Control({ action }));
  const previous = globalThis.document;
  globalThis.document = { getElementById: id => controls[id] };
  try {
    const rig = createRig(), runtime = { t: 2.375, playing: false };
    let redraws = 0;
    const extra = config.init({
      product: rig, runtime,
      stage: { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1, camera: new THREE.PerspectiveCamera() },
      dom: { canvas: {}, actions: { querySelectorAll: () => actions } },
      hud: { drawLane() { redraws++; } },
      seek: time => { runtime.t = time; rig.body.setFrame(time); },
    });
    const cycles = runtime.t / wavePeriod(extra.parameters);
    controls['ww-wavelength'].value = '12.4';
    controls['ww-wavelength'].dispatch('input');
    near(extra.parameters.wavelength, 0.124);
    near(runtime.t / wavePeriod(extra.parameters), cycles);
    near(config.clock.duration, MODEL.cycles * 0.124 / MODEL.speed);
    assert.equal(runtime.playing, false);
    assert.equal(controls['ww-frequency'].textContent, '1.61 Hz');
    controls['ww-separation'].value = '24';
    controls['ww-separation'].dispatch('input');
    near(rig.body.experiment.separation, 0.24);
    near(runtime.t / wavePeriod(extra.parameters), cycles);
    assert.equal(controls['ww-gap-readout'].textContent, '24.0 cm');
    extra.act('nodes');
    assert.equal(rig.body.nodeGroup.visible, true);
    assert.equal(actions[1].attributes['aria-pressed'], 'true');
    extra.act('waves');
    assert.equal(rig.body.nodeGroup.visible, false);
    assert.throws(() => extra.act('unknown'), RangeError);
    controls['ww-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, createExperiment());
    near(runtime.t / wavePeriod(extra.parameters), cycles);
    assert.equal(runtime.playing, false);
    assert.equal(redraws, 3);
  } finally {
    globalThis.document = previous;
  }
});
