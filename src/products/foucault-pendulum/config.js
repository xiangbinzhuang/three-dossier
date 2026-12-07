import { DEFAULT_GAIN, DEFAULT_LATITUDE, MODEL, sample, simulate } from './physics.js';
import { createRig } from './rig.js';

let experiment = simulate();

export default {
  name: 'FOUCAULT PENDULUM',
  qaGlobal: 'DOSSIER',
  clock: { duration: MODEL.duration, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },
  views: {
    hero: { yaw: 0.35, pitch: 0.24 },
    front: { yaw: 0, pitch: 0.08 },
    side: { yaw: 1.18, pitch: 0.18 },
    top: { yaw: 0, pitch: 1.38 },
  },
  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: { clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 } },
  callouts: [
    { no: '01', label: 'FREE PIVOT', zh: '单绳自由悬点', side: 'right', dy: -28,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'PENDULUM BOB', zh: '金属摆球', side: 'left', dy: 8,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'EARTH-FIXED DIAL', zh: '地面参考刻度', side: 'right', dy: 20,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'REAR SUSPENSION', zh: '后置悬臂', side: 'left', dy: 34,
      anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        for (let i = 0; i <= N; i++) {
          const state = sample(experiment, MODEL.duration * i / N);
          a.push(0.5 - 0.44 * state.east / MODEL.amplitude);
          b.push(0.5 - 0.44 * state.north / MODEL.amplitude);
        }
        return { a, b };
      },
    },
    layers: ['SUSPENSION', 'SINGLE WIRE', 'BOB', 'COMPASS', 'BASE'],
  },
  createRig,

  init({ product, stage, runtime, look, dom, hud, seek }) {
    const el = (id) => document.getElementById(id);
    const ui = {
      latitude: el('fc-latitude'), latitudeValue: el('fc-latitude-value'),
      gain: el('fc-gain'), gainValue: el('fc-gain-value'),
      reset: el('fc-reset'), real: el('fc-real'),
      direction: el('fc-direction'), note: el('fc-note'),
      turn: el('fc-turn'), rate: el('fc-rate'), period: el('fc-period'),
      swing: el('fc-swing'), elapsed: el('fc-elapsed'),
    };
    const buttons = [...dom.actions.querySelectorAll('[data-action]')];
    const state = {};
    const markColor = product.mat.marks.color.clone();
    experiment = simulate();
    stage.ground.position.y = -stage.halfH - 0.01;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(1.04);

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }

    function syncControls() {
      const { latitude, gain, rate, period, frequency } = experiment;
      ui.latitude.value = String(latitude);
      ui.gain.value = String(gain);
      setText(ui.latitudeValue, latitude === 0 ? '0°' : `${Math.abs(latitude)}° ${latitude > 0 ? 'N' : 'S'}`);
      setText(ui.gainValue, `×${gain}`);
      setText(ui.direction, latitude === 0 ? 'NO PRECESSION' : latitude > 0 ? 'CW · NORTH' : 'CCW · SOUTH');
      setText(ui.note, gain === 1 ? 'REAL RATE' : `DEMO ×${gain}`);
      setText(ui.rate, `${(Math.abs(rate) * 180 / Math.PI * 3600).toFixed(2)}°/h`);
      setText(ui.period, latitude === 0 ? 'NO PRECESSION' : `${(period / 3600).toFixed(2)} h`);
      setText(ui.swing, `${(2 * Math.PI / frequency).toFixed(2)} s`);
      const action = latitude === 0 ? 'equator' : latitude > 0 ? 'north' : 'south';
      for (const button of buttons) {
        const active = button.dataset.action === action;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }

    function setParameters(latitude, gain) {
      experiment = simulate(latitude, gain);
      syncControls();
      product.body.setTrajectory(experiment);
      hud.drawLane();
      seek(0);
    }

    function tick(dt, time) {
      sample(experiment, time, state);
      product.body.setFrame(state, time);
      product.mat.marks.color.copy(look.mode === 'xray' ? look.EDGE_MAT.color : markColor);
      setText(ui.turn, `${(state.bearing * 180 / Math.PI).toFixed(1)}°`);
      const hours = Math.floor(state.rotationTime / 3600);
      const minutes = Math.floor(state.rotationTime % 3600 / 60);
      setText(ui.elapsed, `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`);
      setText(dom.status.querySelector('b'), runtime.playing ? 'RUNNING · EARTH-FIXED VIEW' : 'PAUSED · EARTH-FIXED VIEW');
    }

    function act(id) {
      if (!['north', 'equator', 'south'].includes(id)) throw new RangeError(`Unknown Foucault action: ${id}`);
      const latitude = Math.abs(experiment.latitude) || DEFAULT_LATITUDE;
      setParameters(id === 'equator' ? 0 : id === 'north' ? latitude : -latitude, experiment.gain);
      return id;
    }

    syncControls();
    product.body.setTrajectory(experiment);
    tick(0, 0);
    ui.latitude.addEventListener('input', () => setParameters(Number(ui.latitude.value), experiment.gain));
    ui.gain.addEventListener('input', () => setParameters(experiment.latitude, Number(ui.gain.value)));
    ui.real.addEventListener('click', () => setParameters(experiment.latitude, 1));
    ui.reset.addEventListener('click', () => setParameters(DEFAULT_LATITUDE, DEFAULT_GAIN));
    return {
      tick, act, setParameters,
      get parameters() { return { latitude: experiment.latitude, gain: experiment.gain }; },
      get state() { return { ...state }; },
    };
  },
};
