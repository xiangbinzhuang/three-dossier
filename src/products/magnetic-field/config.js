import { DEFAULT_GAP, MODEL, createExperiment, fieldAt, sampleNeedle, simulateNeedles } from './physics.js';
import { FLOOR_SCALE, createRig } from './rig.js';

let experiment = createExperiment();
let simulation = simulateNeedles(experiment);
let probe = 0;
const degrees = angle => ((angle * 180 / Math.PI) % 360 + 360) % 360;
const deviation = state => state.alignment === null
  ? null : Math.acos(Math.max(-1, Math.min(1, state.alignment))) * 180 / Math.PI;

export default {
  name: 'MAGNETIC FIELD · FIELD WORKBENCH',
  qaGlobal: 'DOSSIER',
  clock: { duration: MODEL.duration, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },
  views: {
    hero: { yaw: -0.65, pitch: 0.52 },
    front: { yaw: 0, pitch: 0.18 },
    side: { yaw: -1.15, pitch: 0.35 },
    top: { yaw: 0, pitch: 1.38 },
  },
  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: { clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 } },
  callouts: [
    { no: '01', label: 'PERMANENT MAGNET', zh: '红 N / 蓝 S · 固定磁化',
      side: 'left', dy: -28, anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'FIELD SAMPLE', zh: '指南针只响应水平磁场',
      side: 'right', dy: 28, anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'STATIC FIELD LINES', zh: '移动箭头只示意 N → S 场向',
      side: 'right', dy: -35, anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'OBSERVATION STAGE', zh: '非磁性底座 · 开槽透明盘',
      side: 'left', dy: 36, anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        const samples = Array.from({ length: N + 1 }, (_, i) =>
          sampleNeedle(simulation, probe, MODEL.duration * i / N));
        const maxVelocity = Math.max(1, ...samples.map(state => Math.abs(state.velocity)));
        return {
          a: samples.map(state => state.alignment === null ? 0.5 : 0.5 - 0.44 * state.alignment),
          b: samples.map(state => 0.5 - 0.42 * state.velocity / maxVelocity),
        };
      },
    },
    layers: ['FIXED MAGNETS', 'STATIC FIELD', 'COMPASSES', 'CLEAR PLATE', 'NONMAGNETIC BASE'],
  },
  createRig,

  init({ product, stage, runtime, dom, hud, seek, refreshFraming }) {
    const body = product.body;
    experiment = body.experiment;
    simulation = body.simulation;
    probe = 0;
    let fieldVisible = true, compassesVisible = true, lastEnvironment = '';
    const el = id => document.getElementById(id);
    const ui = Object.fromEntries([
      'gap', 'gap-value', 'probe', 'probe-value', 'reset', 'field', 'bearing', 'configuration',
      'midpoint', 'bx', 'by', 'bz', 'error', 'alignment', 'direction', 'readout', 'line-count',
    ].map(key => [key, el(`mf-${key}`)]));
    const setups = [...el('mf-setup').querySelectorAll('[data-setup]')];
    const actions = [...dom.actions.querySelectorAll('[data-action]')];
    stage.ground.position.y = -stage.halfH - 0.012;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(FLOOR_SCALE);
    stage.dial.visible = true;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    function syncControls() {
      ui.gap.value = String(experiment.gap);
      ui.gap.disabled = experiment.configuration === 'single';
      setText(ui['gap-value'], ui.gap.disabled ? 'PAIR ONLY' : `${experiment.gap.toFixed(2)} u`);
      ui.probe.value = String(probe + 1);
      setText(ui['probe-value'], `#${String(probe + 1).padStart(2, '0')}`);
      setText(ui.configuration, experiment.configuration.toUpperCase());
      setText(ui['line-count'], String(body.paths.length));
      for (const button of setups) {
        const active = button.dataset.setup === experiment.configuration;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
      for (const button of actions) {
        if (button.dataset.action !== 'field' && button.dataset.action !== 'compass') continue;
        const active = button.dataset.action === 'field' ? fieldVisible : compassesVisible;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
      const midpoint = experiment.configuration === 'single'
        ? null : fieldAt(experiment, { x: 0, y: MODEL.magnetY, z: 0 });
      setText(ui.midpoint, midpoint === null ? 'PAIR ONLY'
        : Math.hypot(midpoint.x, midpoint.y, midpoint.z) < 1e-8 ? '0 · NULL'
          : `${Math.hypot(midpoint.x, midpoint.y, midpoint.z).toFixed(2)} a.u.`);
    }
    function tick(dt, time) {
      const samples = body.setFrame(time);
      const state = samples[probe];
      const error = deviation(state);
      if (document.body.dataset.env !== lastEnvironment) {
        lastEnvironment = document.body.dataset.env;
        body.setEnvironment(lastEnvironment);
      }
      setText(ui.field, `${state.horizontal.toFixed(3)} a.u.`);
      setText(ui.bearing, state.bearing === null ? 'UNDEFINED' : `${degrees(state.bearing).toFixed(1)}°`);
      for (const axis of ['x', 'y', 'z']) setText(ui[`b${axis}`], state.field[axis].toFixed(3));
      setText(ui.error, error === null ? 'NO DIRECTION' : `${error.toFixed(1)}°`);
      setText(ui.alignment, error === null ? 'NO HORIZONTAL FIELD' : error < 1 ? 'ALIGNED' : 'ALIGNING');
      setText(ui.direction, state.bearing === null ? 'UNDEFINED' : `${degrees(state.angle).toFixed(1)}°`);
      const settled = samples.every(sample => sample.alignment === null || deviation(sample) < 1);
      const phase = settled ? 'ALIGNED' : 'ALIGNING';
      setText(ui.readout, `NEEDLES ${phase} · DIRECTION CUES`);
      setText(dom.status.querySelector('b'), `${runtime.playing ? phase : 'PAUSED'} · STATIC FIELD`);
    }
    function setParameters(changes) {
      const next = createExperiment({
        configuration: experiment.configuration, gap: experiment.gap, polarity: experiment.polarity,
        ...changes,
      });
      const nextSimulation = simulateNeedles(next);
      body.setExperiment(next, nextSimulation);
      experiment = next; simulation = nextSimulation;
      syncControls();
      hud.drawLane();
      seek(0);
      refreshFraming();
    }
    function selectProbe(index) {
      body.setProbe(index);
      probe = index;
      syncControls();
      hud.drawLane();
      tick(0, runtime.t);
    }
    function act(id) {
      if (id === 'field') {
        fieldVisible = !fieldVisible;
        body.setVisible('field', fieldVisible);
        syncControls();
      } else if (id === 'compass') {
        compassesVisible = !compassesVisible;
        body.setVisible('compasses', compassesVisible);
        syncControls();
      } else if (id === 'flip') {
        setParameters(experiment.configuration === 'single'
          ? { polarity: -experiment.polarity }
          : { configuration: experiment.configuration === 'unlike' ? 'like' : 'unlike' });
      } else if (id === 'release') {
        seek(0);
      } else {
        throw new RangeError(`Unknown magnetic action: ${id}`);
      }
      return id;
    }
    for (const button of setups) {
      button.addEventListener('click', () => setParameters({ configuration: button.dataset.setup }));
    }
    ui.gap.addEventListener('input', () => setParameters({ gap: Number(ui.gap.value) }));
    ui.probe.addEventListener('input', () => selectProbe(Number(ui.probe.value) - 1));
    ui.reset.addEventListener('click', () => {
      fieldVisible = true; compassesVisible = true;
      body.setVisible('field', true);
      body.setVisible('compasses', true);
      selectProbe(0);
      setParameters({ configuration: 'single', gap: DEFAULT_GAP, polarity: 1 });
    });
    syncControls();
    return {
      act, tick, setParameters, selectProbe,
      get parameters() {
        return { configuration: experiment.configuration, gap: experiment.gap, polarity: experiment.polarity };
      },
      get state() {
        const state = sampleNeedle(simulation, probe, body.time);
        return { ...state, error: deviation(state), probe, fieldVisible, compassesVisible };
      },
    };
  },
};
