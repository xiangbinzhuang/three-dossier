import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { MODEL, createExperiment, solveCircuit } from '../src/products/electric-circuit/physics.js';
import { createRig } from '../src/products/electric-circuit/rig.js';
import { createCircuitInteraction } from '../src/products/electric-circuit/interaction.js';
import { createLook } from '../src/kit/look.js';
import config from '../src/products/electric-circuit/config.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} != ${expected}`);

test('series lamps carry the same current and the main switch opens the complete circuit', () => {
  const closed = solveCircuit(createExperiment({ preset: 'series' }));
  close(closed.current, 0.25);
  close(closed.totalResistance, 24);
  assert.deepEqual(closed.lampCurrents, [0.25, 0.25]);
  assert.deepEqual(closed.lampVoltages, [3, 3]);
  assert.deepEqual(closed.lampPowers, [0.75, 0.75]);

  const open = solveCircuit(createExperiment({ preset: 'series', mainClosed: false }));
  assert.equal(open.totalResistance, null);
  assert.equal(open.current, 0);
  assert.deepEqual(open.lampPowers, [0, 0]);
  assert.deepEqual(open.active, { supply: false, lampA: false, lampB: false, rheostat: false });
});

test('parallel branches respond independently and their currents add', () => {
  const both = solveCircuit(createExperiment({ preset: 'parallel' }));
  assert.deepEqual(both.lampCurrents, [0.5, 0.5]);
  assert.deepEqual(both.lampVoltages, [6, 6]);
  close(both.current, 1);
  close(both.totalResistance, 6);

  for (const [branchAClosed, branchBClosed, currents] of [
    [false, true, [0, 0.5]], [true, false, [0.5, 0]], [false, false, [0, 0]],
  ]) {
    const state = solveCircuit(createExperiment({ preset: 'parallel', branchAClosed, branchBClosed }));
    assert.deepEqual(state.lampCurrents, currents);
    close(state.current, currents[0] + currents[1]);
    assert.equal(state.totalResistance, state.current ? 12 : null);
  }
  const mainOpen = solveCircuit(createExperiment({ preset: 'parallel', mainClosed: false }));
  assert.deepEqual(mainOpen.lampCurrents, [0, 0]);
  assert.equal(mainOpen.totalResistance, null);
});

test('the rheostat changes the connected resistance, current and lamp power continuously', () => {
  assert.equal(solveCircuit().preset, 'dimmer');
  let previousCurrent = Infinity, previousPower = Infinity;
  for (let step = 0; step <= 100; step++) {
    const slider = step / 100;
    const state = solveCircuit(createExperiment({ preset: 'dimmer', slider }));
    close(state.rheostatResistance, slider * MODEL.rheostatMax);
    close(state.current, MODEL.voltage / (2 * MODEL.lampResistance + state.rheostatResistance));
    close(state.lampPowers[0], state.lampPowers[1]);
    close(state.sourcePower, state.lampPowers[0] + state.lampPowers[1] + state.rheostatPower);
    assert.ok(state.current < previousCurrent);
    assert.ok(state.lampPowers[0] < previousPower);
    previousCurrent = state.current;
    previousPower = state.lampPowers[0];
  }
  const open = solveCircuit(createExperiment({ preset: 'dimmer', slider: 1, mainClosed: false }));
  assert.equal(open.rheostatResistance, MODEL.rheostatMax);
  assert.equal(open.current, 0);
  assert.equal(open.active.rheostat, false);
});

test('invalid circuit presets, switches and slider values are rejected', () => {
  assert.throws(() => createExperiment({ preset: 'free-wiring' }), RangeError);
  assert.throws(() => createExperiment({ mainClosed: 1 }), TypeError);
  assert.throws(() => createExperiment({ branchAClosed: 'open' }), TypeError);
  for (const slider of [-0.01, 1.01, NaN, Infinity]) {
    assert.throws(() => createExperiment({ slider }), RangeError);
  }
});

test('visible wiring, switches, lamps and wiper follow the same circuit state', () => {
  const { body } = createRig();
  const pathExists = (skip) => {
    const edges = body.cables.filter(cable => body.groups[cable.group].visible)
      .map(cable => [cable.from, cable.to]);
    if (body.experiment.mainClosed) edges.push(['mainIn', 'mainOut']);
    edges.push(['meterIn', 'meterOut'], ['lampALeft', 'lampARight'], ['lampBLeft', 'lampBRight']);
    if (body.experiment.preset === 'parallel') {
      if (body.experiment.branchAClosed) edges.push(['branchAIn', 'branchAOut']);
      if (body.experiment.branchBClosed) edges.push(['branchBIn', 'branchBOut']);
    }
    if (body.experiment.preset === 'dimmer') edges.push(['rheostatTop', 'rheostatEnd']);
    const seen = new Set(['batteryPositive']), queue = ['batteryPositive'];
    while (queue.length) {
      const current = queue.shift();
      for (const [a, b] of edges) {
        if (skip?.includes(a) && skip?.includes(b)) continue;
        const next = a === current ? b : b === current ? a : null;
        if (next && !seen.has(next)) { seen.add(next); queue.push(next); }
      }
    }
    return seen.has('batteryNegative');
  };
  for (const preset of ['series', 'parallel', 'dimmer']) {
    body.setExperiment(createExperiment({ preset }));
    assert.ok(pathExists(), `${preset} should form a complete circuit`);
    assert.equal(body.groups[preset].visible, true);
    if (preset === 'parallel') {
      assert.ok(pathExists(['lampALeft', 'lampARight']));
      assert.ok(pathExists(['lampBLeft', 'lampBRight']));
      body.setExperiment(createExperiment({ preset, branchAClosed: false }));
      assert.ok(pathExists());
      assert.equal(body.branchA.rotation.z > 0, true);
      assert.equal(body.lamps[0].filamentMaterial.emissiveIntensity, 0);
      assert.equal(body.lamps[0].glowMaterial.opacity, 0);
      assert.equal(body.lamps[0].light.intensity, 0);
      assert.ok(body.lamps[1].filamentMaterial.emissiveIntensity > 0);
      assert.ok(body.cables.filter(cable => cable.flow === 'lampA').every(cable => !cable.arrowGroup.visible));
      body.setExperiment(createExperiment({ preset, branchAClosed: false, branchBClosed: false }));
      assert.equal(pathExists(), false);
    } else {
      assert.equal(pathExists(['lampALeft', 'lampARight']), false);
      assert.equal(pathExists(['lampBLeft', 'lampBRight']), false);
      if (preset === 'dimmer') assert.equal(pathExists(['rheostatTop', 'rheostatEnd']), false);
    }
    body.setExperiment(createExperiment({ preset, mainClosed: false }));
    assert.equal(pathExists(), false);
    assert.ok(body.mainSwitch.rotation.z > 0);
    assert.ok(body.lamps.every(lamp => lamp.filamentMaterial.emissiveIntensity === 0 &&
      lamp.glowMaterial.opacity === 0 && lamp.light.intensity === 0));
    assert.ok(body.cables.every(cable => !cable.arrowGroup.visible));
  }

  body.setExperiment(createExperiment({ slider: 0 }));
  const start = body.wiper.position.x;
  assert.equal(body.highlightGeometry.drawRange.count, 0);
  body.setExperiment(createExperiment({ slider: 0.5 }));
  assert.ok(body.wiper.position.x > start && body.wiper.position.x < body.sliderEnd.x);
  assert.equal(body.highlightGeometry.drawRange.count, body.highlightGeometry.index.count / 2);
  const positions = body.highlightGeometry.getAttribute('position');
  const radialSegments = body.highlightGeometry.parameters.radialSegments;
  const lastRing = body.highlightGeometry.drawRange.count / (radialSegments * 6) * (radialSegments + 1);
  let averageX = 0;
  for (let i = 0; i < radialSegments; i++) averageX += positions.getX(lastRing + i) / radialSegments;
  assert.ok(Math.abs(averageX - body.wiper.position.x) < 0.002);
  body.setExperiment(createExperiment({ slider: 1 }));
  close(body.wiper.position.x, body.sliderEnd.x);
  assert.equal(body.highlightGeometry.drawRange.count, body.highlightGeometry.index.count);
  body.setTime(1.25);
  const arrow = body.cables[0].arrow.position.clone();
  body.setTime(13.25);
  assert.ok(arrow.distanceTo(body.cables[0].arrow.position) < 1e-10);
});

test('lamp glass and soft glow track power independently across display modes', () => {
  const { root, body } = createRig();
  const glass = body.lamps.map(lamp => lamp.bulb.material);
  assert.notEqual(glass[0], glass[1]);
  const radiance = (lamp, index) => [
    glass[index].emissiveIntensity, lamp.filamentMaterial.emissiveIntensity, lamp.light.intensity,
    ...lamp.glow.children.map(sprite => sprite.material.opacity),
  ];
  let previous = body.lamps.map(radiance).map(values => values.map(() => -Infinity));
  for (const slider of [1, 0.5, 0]) {
    body.setExperiment(createExperiment({ slider }));
    const current = body.lamps.map(radiance);
    current.forEach((values, index) => values.forEach((value, channel) =>
      assert.ok(value > previous[index][channel], `lamp ${index} channel ${channel} must follow power`)));
    previous = current;
  }
  body.setExperiment(createExperiment({ preset: 'parallel' }));
  const poweredB = radiance(body.lamps[1], 1);
  const look = createLook({ root });
  look.setMode('clay');
  const clayEmission = look.CLAY.emissiveIntensity;
  body.setExperiment(createExperiment({ preset: 'parallel', branchAClosed: false }));
  assert.equal(look.CLAY.emissiveIntensity, clayEmission, 'lamp power must not tint the shared clay material');
  assert.ok(radiance(body.lamps[0], 0).every(value => value === 0));
  assert.equal(body.lamps[0].glow.visible, false);
  assert.deepEqual(radiance(body.lamps[1], 1), poweredB);
  look.setMode('shaded');
  assert.equal(body.lamps[0].bulb.material, glass[0]);
  look.setMode('xray');
  body.setExperiment(createExperiment({ mainClosed: false }));
  assert.ok(body.lamps.every((lamp, index) =>
    !lamp.glow.visible && radiance(lamp, index).every(value => value === 0)));
});

test('cables stop at terminals and enclosed component contacts remain connected', () => {
  const { root, body } = createRig();
  root.updateMatrixWorld(true);
  const object = name => {
    const result = root.getObjectByName(name);
    assert.ok(result, `missing ${name}`);
    return result;
  };
  const bounds = name => new THREE.Box3().setFromObject(object(name));
  for (const [base, ...posts] of [
    ['battery-pack-base', 'batteryPositive', 'batteryNegative'],
    ['main-switch-base', 'mainIn', 'mainOut'],
    ['ammeter-base', 'meterIn', 'meterOut'],
    ['rheostat-base', 'rheostatTop', 'rheostatEnd'],
    ['lamp-a-base', 'lampALeft', 'lampARight'],
    ['lamp-b-base', 'lampBLeft', 'lampBRight'],
    ['branch-a-switch-base', 'branchAIn', 'branchAOut'],
    ['branch-b-switch-base', 'branchBIn', 'branchBOut'],
  ]) {
    const box = bounds(base);
    for (const post of posts) {
      const point = body.terminals[post];
      assert.ok(point.x >= box.min.x && point.x <= box.max.x &&
        point.z >= box.min.z && point.z <= box.max.z, `${post} is outside ${base}`);
      assert.ok(box.max.y >= 0.231 && box.min.y <= point.y, `${post} does not meet ${base}`);
    }
  }
  const pathEnd = (name, end) => {
    const link = object(name);
    return link.localToWorld(link.geometry.parameters.path.getPoint(end).clone());
  };
  function connected(name, post, target) {
    assert.ok(pathEnd(name, 0).distanceTo(body.terminals[post]) < 1e-8, `${name} misses ${post}`);
    assert.ok(bounds(target).expandByScalar(0.007).containsPoint(pathEnd(name, 1)),
      `${name} misses ${target}`);
  }
  function enclosed(name, post, ...housing) {
    const link = object(name);
    const regions = [`terminal-${post}-post`, `terminal-${post}-cap`, ...housing]
      .map(region => bounds(region).expandByScalar(0.007));
    for (const point of link.geometry.parameters.path.getPoints(20)) {
      const world = link.localToWorld(point);
      assert.ok(regions.some(region => region.containsPoint(world)), `${name} is exposed at ${world.toArray()}`);
    }
  }
  for (const cable of body.cables) {
    assert.ok(cable.curve.getPoint(0).distanceTo(body.terminals[cable.from]) < 1e-8);
    assert.ok(cable.curve.getPoint(1).distanceTo(body.terminals[cable.to]) < 1e-8);
  }
  connected('battery-positive-link', 'batteryPositive', 'battery-positive-contact');
  connected('battery-negative-link', 'batteryNegative', 'battery-negative-contact');
  enclosed('battery-positive-link', 'batteryPositive', 'battery-pack-base',
    'battery-holder-floor', 'battery-holder-rear-wall', 'battery-positive-contact');
  enclosed('battery-negative-link', 'batteryNegative', 'battery-pack-base',
    'battery-holder-floor', 'battery-holder-rear-wall', 'battery-negative-contact');
  connected('meterIn-link', 'meterIn', 'ammeter-housing');
  connected('meterOut-link', 'meterOut', 'ammeter-housing');
  enclosed('meterIn-link', 'meterIn', 'ammeter-base', 'ammeter-support', 'ammeter-housing');
  enclosed('meterOut-link', 'meterOut', 'ammeter-base', 'ammeter-support', 'ammeter-housing');
  connected('rheostat-coil-link', 'rheostatEnd', 'rheostat-fixed-contact');
  enclosed('rheostat-coil-link', 'rheostatEnd', 'rheostat-base',
    'rheostat-fixed-support', 'rheostat-fixed-contact');
  const fixedContact = object('rheostat-fixed-contact'), coil = object('rheostat-coil');
  const { radius, tube } = fixedContact.geometry.parameters;
  const distanceToContact = point => {
    const local = fixedContact.worldToLocal(coil.localToWorld(point.clone()));
    return Math.hypot(Math.hypot(local.x, local.y) - radius, local.z);
  };
  const turns = coil.geometry.parameters.path.getPoints(448);
  const contactDistance = tube + coil.geometry.parameters.radius;
  assert.ok(distanceToContact(turns[0]) < contactDistance, 'the fixed contact must touch the first coil turn');
  assert.ok(turns.slice(16).every(point => distanceToContact(point) > contactDistance),
    'the fixed contact must not bridge later coil turns');
  assert.ok(bounds('rheostat-rail-terminal').expandByScalar(0.012).containsPoint(body.terminals.rheostatTop));
  assert.ok(bounds('battery-positive-contact').intersectsBox(bounds('battery-cell-0-positive')));
  assert.ok(bounds('battery-negative-contact').intersectsBox(bounds('battery-cell-1-negative')));
  assert.ok(bounds('battery-series-contact').intersectsBox(bounds('battery-cell-0-negative')));
  assert.ok(bounds('battery-series-contact').intersectsBox(bounds('battery-cell-1-positive')));
  for (const [a, b] of [
    ['battery-positive-contact', 'battery-negative-contact'],
    ['battery-positive-contact', 'battery-series-contact'],
    ['battery-negative-contact', 'battery-series-contact'],
  ]) assert.ok(!bounds(a).intersectsBox(bounds(b)), `${a} shorts to ${b}`);
  const positivePath = object('battery-positive-link').geometry.parameters.path.getPoints(20);
  const negativePath = object('battery-negative-link').geometry.parameters.path.getPoints(20);
  assert.ok(positivePath.every(a => negativePath.every(b => a.distanceTo(b) > 0.014)),
    'battery terminal links must remain isolated');
  for (const name of ['battery-pack-base', 'battery-holder-floor', 'battery-holder-left-wall',
    'battery-holder-right-wall', 'battery-holder-rear-wall', 'battery-holder-front-wall',
    'ammeter-base', 'rheostat-base', 'rheostat-fixed-support']) {
    assert.equal(object(name).material.metalness, 0, `${name} must be insulating`);
  }
  object('battery-positive-mark');
  object('battery-negative-mark');
  for (const index of [0, 1]) {
    const sleeve = object(`battery-cell-${index}-sleeve`);
    const shell = bounds(sleeve.name), positive = bounds(`battery-cell-${index}-positive`);
    const negative = bounds(`battery-cell-${index}-negative`);
    const size = shell.getSize(new THREE.Vector3());
    assert.ok(size.z / size.x < 3.2 && sleeve.material.metalness === 0);
    assert.ok(shell.min.x > bounds('battery-holder-left-wall').max.x &&
      shell.max.x < bounds('battery-holder-right-wall').min.x &&
      shell.min.z > bounds('battery-holder-rear-wall').max.z &&
      shell.max.z < bounds('battery-holder-front-wall').min.z &&
      shell.min.y <= bounds('battery-holder-floor').max.y);
    const positiveProjection = index === 0 ? shell.min.z - positive.min.z : positive.max.z - shell.max.z;
    const negativeProjection = index === 0 ? negative.max.z - shell.max.z : shell.min.z - negative.min.z;
    assert.ok(positiveProjection > negativeProjection, 'the positive button must protrude beyond the flat negative cap');
  }
  const grip = object('rheostat-wiper-insulator');
  assert.equal(grip.material.metalness, 0);
  assert.equal(grip.parent, body.wiper);
  assert.ok(bounds('rheostat-wiper-clamp').expandByScalar(0.001).intersectsBox(bounds(grip.name)));
  const coilPoints = object('rheostat-coil').geometry.parameters.path.getPoints(560);
  for (let step = 0; step <= 100; step++) {
    const slider = step / 100;
    body.setExperiment(createExperiment({ slider }));
    root.updateMatrixWorld(true);
    const contact = bounds('rheostat-wiper-contact').expandByScalar(0.006);
    assert.ok(coilPoints.some(point => contact.containsPoint(point)), `wiper misses coil at ${slider}`);
  }
  for (const [index, letter] of ['a', 'b'].entries()) {
    connected(`lamp-${letter}-shell-link`, `lamp${letter.toUpperCase()}Left`, `lamp-${letter}-socket-shell`);
    connected(`lamp-${letter}-center-link`, `lamp${letter.toUpperCase()}Right`, `lamp-${letter}-center-contact`);
    for (const [side, lead] of [['Left', 'shell'], ['Right', 'center']]) {
      enclosed(`lamp-${letter}-${lead}-link`, `lamp${letter.toUpperCase()}${side}`,
        `lamp-${letter}-base`, `lamp-${letter}-socket-insulator`,
        `lamp-${letter}-contact-insulator`, `lamp-${letter}-socket-shell`, `lamp-${letter}-center-contact`);
    }
    const housing = object(`lamp-${letter}-socket-insulator`);
    assert.equal(housing.material.metalness, 0);
    const screw = bounds(`lamp-${letter}-screw-shell`);
    const housingBounds = bounds(housing.name);
    assert.ok(screw.min.y < housingBounds.max.y && screw.max.y > housingBounds.max.y,
      'the threaded bulb must sit inside the insulating socket');
    const thread = object(`lamp-${letter}-screw-thread`);
    const threadPath = thread.geometry.parameters.path;
    assert.ok(threadPath.getPoint(0).y < housingBounds.max.y &&
      threadPath.getPoint(1).y > housingBounds.max.y, 'the screw thread must enter the socket');
    const glassPoints = body.lamps[index].bulb.geometry.parameters.points;
    assert.ok(Math.max(...glassPoints.map(point => point.x)) > glassPoints[0].x * 1.8);
    assert.ok(glassPoints.at(-1).x < 0.001, 'the pear-shaped bulb must have a closed crown');
    const centerLead = object(`lamp-${letter}-center-link`);
    const socket = object(`lamp-${letter}-socket-shell`);
    const { radiusTop, height } = socket.geometry.parameters;
    for (const lead of [centerLead, object(`lamp-${letter}-center-support`)]) {
      assert.ok(lead.geometry.parameters.path.getPoints(100).every(point => {
        const local = socket.worldToLocal(lead.localToWorld(point));
        const radius = Math.hypot(local.x, local.z);
        return Math.abs(local.y) > height / 2 + 0.007 || Math.abs(radius - radiusTop) > 0.007;
      }), 'center contact must remain electrically isolated from the shell');
    }
    const filament = body.lamps[index].filament;
    const filamentPath = filament.geometry.parameters.path;
    for (const [end, support, contact] of [
      [0, `lamp-${letter}-shell-support`, `lamp-${letter}-screw-shell`],
      [1, `lamp-${letter}-center-support`, `lamp-${letter}-center-contact`],
    ]) {
      const filamentEnd = filament.localToWorld(filamentPath.getPoint(end).clone());
      assert.ok(filamentEnd.distanceTo(pathEnd(support, 1)) < 1e-8);
      assert.ok(bounds(contact).expandByScalar(0.012).containsPoint(pathEnd(support, 0)));
    }
  }
});

test('energized wires show multiple moving direction markers and open wires show none', () => {
  const { body } = createRig();
  const cable = body.cables.find(item => item.from === 'lampBLeft' && item.to === 'lampARight');
  assert.ok(cable.arrows.length > 1);
  body.setTime(0.7);
  const before = cable.arrows.map(arrow => arrow.position.clone());
  body.setTime(1);
  assert.ok(cable.arrowGroup.visible);
  assert.ok(cable.arrows.some((arrow, index) => arrow.position.distanceTo(before[index]) > 0.01));
  body.setExperiment(createExperiment({ mainClosed: false }));
  assert.ok(body.cables.every(item => !item.arrowGroup.visible));
});

test('projected model interactions toggle switches and drag the connected resistance', () => {
  const { root, body } = createRig();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
  camera.position.set(0, 7, 4);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  root.updateMatrixWorld(true);
  const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 800 }) };
  const point = local => {
    const p = local.clone().applyMatrix4(root.matrixWorld).project(camera);
    return { clientX: (p.x + 1) * 400, clientY: (1 - p.y) * 400, button: 0 };
  };
  const interaction = createCircuitInteraction({
    canvas, camera, root, body,
    setParameters: changes => body.setExperiment({ ...body.experiment, ...changes }),
    act: name => body.setExperiment({ ...body.experiment, [`${name}Closed`]: !body.experiment[`${name}Closed`] }),
  });
  const switchPoint = point(body.targets.main.getCenter(new THREE.Vector3()));
  assert.equal(interaction.start({ ...switchPoint, button: 2 }), false);
  assert.equal(interaction.start(switchPoint), true);
  interaction.end(switchPoint, true);
  assert.equal(body.experiment.mainClosed, true);
  assert.equal(interaction.start(switchPoint), true);
  interaction.end({ ...switchPoint, clientX: switchPoint.clientX + 20 }, false);
  assert.equal(body.experiment.mainClosed, true);
  assert.equal(interaction.start(switchPoint), true);
  interaction.end(switchPoint, false);
  assert.equal(body.experiment.mainClosed, false);

  const sliderPoint = point(body.targets.slider.getCenter(new THREE.Vector3()));
  const start = point(body.sliderStart), end = point(body.sliderEnd);
  assert.equal(interaction.hover(sliderPoint), 'ew-resize');
  assert.equal(interaction.start(sliderPoint), true);
  const dragged = {
    ...sliderPoint, clientX: sliderPoint.clientX + (end.clientX - start.clientX) * 0.25,
    clientY: sliderPoint.clientY + (end.clientY - start.clientY) * 0.25,
  };
  interaction.move(dragged);
  interaction.end(dragged, false);
  close(body.experiment.slider, 0.75);
});

test('controls, schematic and physical state stay synchronized without restarting playback', () => {
  class Control {
    constructor(dataset = {}) {
      this.dataset = dataset; this.value = ''; this.textContent = ''; this.listeners = {};
      this.attributes = {}; this.label = { textContent: '' };
      this.classList = { toggle: (key, value) => { this[key] = value; } };
    }
    addEventListener(type, fn) { this.listeners[type] = fn; }
    setAttribute(key, value) { this.attributes[key] = value; }
    querySelector() { return this.label; }
    dispatch(type) { this.listeners[type](); }
  }
  const ids = [
    'setups', 'preset', 'current', 'lamp-powers', 'resistance', 'rheostat',
    'slider', 'slider-value', 'reset', 'state', 'readout', 'lamp-a', 'lamp-b',
    'voltage-a', 'voltage-b', 'source-power', 'resistor-power', 'diagram',
    'diagram-main', 'diagram-a', 'diagram-b', 'diagram-wiper',
  ];
  const controls = Object.fromEntries(ids.map(id => [`ec-${id}`, new Control()]));
  const setups = ['series', 'parallel', 'dimmer'].map(setup => new Control({ setup }));
  const actions = ['main', 'branchA', 'branchB'].map(action => new Control({ action }));
  const diagrams = ['series', 'parallel', 'dimmer'].map(diagram => new Control({ diagram }));
  controls['ec-setups'].querySelectorAll = () => setups;
  controls['ec-diagram'].querySelectorAll = () => diagrams;
  const previous = globalThis.document;
  globalThis.document = { getElementById: id => controls[id], body: { dataset: { env: 'dark' } } };
  try {
    const rig = createRig(), runtime = { t: 4.25, playing: false }, led = new Control();
    const extra = config.init({
      product: rig, runtime,
      stage: { ground: new THREE.Group(), dial: new THREE.Group(), halfH: 1, camera: new THREE.PerspectiveCamera() },
      dom: { canvas: {}, actions: { querySelectorAll: () => actions }, status: { querySelector: () => led } },
      hud: { drawLane() {} },
    });
    assert.equal(controls['ec-preset'].textContent, 'DIMMER');
    assert.equal(actions[1].disabled, true);
    assert.equal(actions[1].label.textContent, 'A N/A');
    controls['ec-slider'].value = '0.123456';
    controls['ec-slider'].dispatch('input');
    close(extra.parameters.slider, 0.123456);
    close(extra.state.rheostatResistance, 0.123456 * MODEL.rheostatMax);
    assert.equal(controls['ec-slider-value'].textContent, '3.0 Ω');
    const wiper = controls['ec-diagram-wiper'].attributes.d.match(/V5 H([\d.]+) V([\d.]+)/);
    close(Number(wiper[1]), 120 + 0.123456 * 48);
    close(Number(wiper[2]), 16 + (Number(wiper[1]) - 124) * 2);
    extra.act('main');
    assert.equal(extra.state.current, 0);
    assert.equal(controls['ec-diagram-main'].attributes.y2, '8');
    assert.equal(led.neg, true);
    extra.act('main');
    setups[1].dispatch('click');
    assert.equal(controls['ec-slider'].disabled, true);
    assert.equal(actions[1].disabled, false);
    assert.equal(diagrams[1].attributes.display, 'inline');
    extra.act('branchA');
    assert.deepEqual(extra.state.lampCurrents, [0, 0.5]);
    assert.equal(actions[1].label.textContent, 'A OFF');
    assert.equal(controls['ec-diagram-a'].attributes.y2, '26');
    assert.equal(controls['ec-diagram-b'].attributes.y2, '61');
    assert.match(controls['ec-diagram'].attributes['aria-label'], /灯 A 灭，灯 B 亮/);
    assert.deepEqual(runtime, { t: 4.25, playing: false });
    setups[2].dispatch('click');
    assert.equal(actions[1].label.textContent, 'A N/A');
    controls['ec-reset'].dispatch('click');
    assert.deepEqual(extra.parameters, createExperiment());
    for (const series of Object.values(config.hud.lane.series(20))) {
      assert.ok(series.every(value => Number.isFinite(value) && value >= 0 && value <= 1));
    }
    assert.throws(() => extra.act('branchA'), RangeError);
    assert.throws(() => extra.setParameters({ slider: 2 }), RangeError);
  } finally {
    globalThis.document = previous;
  }
});
