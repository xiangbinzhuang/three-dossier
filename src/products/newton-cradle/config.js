import {
  DEFAULT_ANGLE, DEFAULT_COUNT, MODEL, energy, horizontalMomentum, sample, simulate,
} from './physics.js';
import { createRig } from './rig.js';

const ACTION_COUNTS = { one: 1, two: 2, three: 3 };
let experiment = simulate();

export default {
  name: "NEWTON'S CRADLE",
  qaGlobal: 'DOSSIER',
  clock: { get duration() { return experiment.period * MODEL.cycles; }, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },

  views: {
    hero: { yaw: 0.30, pitch: 0.16 },
    front: { yaw: 0, pitch: 0.02 },
    side: { yaw: 1.18, pitch: 0.11 },
    top: { yaw: 0, pitch: 1.12 },
  },

  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: {
    clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 },
  },

  callouts: [
    { no: '01', label: 'FIXED RAILS', zh: '固定横梁', side: 'right', dy: -34,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'LEFT END BALL', zh: '左端摆球', side: 'left', dy: -12,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'EQUAL MASSES', zh: '等质量摆球', side: 'right', dy: 16,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'REAR SUPPORT', zh: '后置支架', side: 'right', dy: 40,
      anchor: { kind: 'joint', index: 3 } },
  ],

  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        const scale = Math.sin(experiment.angle * Math.PI / 180);
        for (let i = 0; i <= N; i++) {
          const state = sample(experiment, experiment.period * MODEL.cycles * i / N);
          a.push(0.5 - 0.44 * Math.sin(state.angles[0]) / scale);
          b.push(0.5 - 0.44 * Math.sin(state.angles[MODEL.count - 1]) / scale);
        }
        return { a, b };
      },
    },
    layers: ['SUPPORT', 'RAILS', 'STRINGS', 'BALLS', 'BASE'],
  },

  createRig,

  init({ product, stage, runtime, dom, hud, seek }) {
    const el = (id) => document.getElementById(id);
    const ui = {
      angle: el('nc-angle'),
      angleValue: el('nc-angle-value'),
      reset: el('nc-reset'),
      left: el('nc-left'),
      right: el('nc-right'),
      energy: el('nc-energy'),
      momentum: el('nc-momentum'),
      period: el('nc-period'),
      count: el('nc-count'),
    };
    const buttons = [...dom.actions.querySelectorAll('[data-action]')];
    const state = {
      angles: new Float64Array(MODEL.count),
      velocities: new Float64Array(MODEL.count),
    };
    experiment = simulate();
    stage.ground.position.y = -stage.halfH - 0.01;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(1.64);
    stage.dial.visible = true;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }

    function syncControls() {
      ui.angle.value = String(experiment.angle);
      setText(ui.angleValue, `${experiment.angle}°`);
      setText(ui.period, `${experiment.period.toFixed(2)} s`);
      setText(ui.count, `${experiment.count} / ${MODEL.count}`);
      for (const button of buttons) {
        const active = ACTION_COUNTS[button.dataset.action] === experiment.count;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }

    function setParameters(angle, count) {
      experiment = simulate(angle, count);
      syncControls();
      hud.drawLane();
      seek(0);
    }

    function tick(dt, time) {
      sample(experiment, time, state);
      product.body.setFrame(state);
      const left = MODEL.length * Math.sin(state.angles[0]);
      const right = MODEL.length * Math.sin(state.angles[MODEL.count - 1]);
      setText(ui.left, `${left.toFixed(3)} m`);
      setText(ui.right, `${right.toFixed(3)} m`);
      setText(ui.energy, `${energy(state).toFixed(3)} J`);
      setText(ui.momentum, `${horizontalMomentum(state).toFixed(3)} kg·m/s`);
      const status = dom.status.querySelector('b');
      setText(status, runtime.playing ? 'RUNNING · IDEAL IMPACT' : 'PAUSED · IDEAL IMPACT');
    }

    function act(id) {
      if (!Object.prototype.hasOwnProperty.call(ACTION_COUNTS, id)) {
        throw new RangeError(`Unknown cradle action: ${id}`);
      }
      setParameters(experiment.angle, ACTION_COUNTS[id]);
      return id;
    }

    syncControls();
    tick(0, 0);
    ui.angle.addEventListener('input', () => setParameters(Number(ui.angle.value), experiment.count));
    ui.reset.addEventListener('click', () => setParameters(DEFAULT_ANGLE, DEFAULT_COUNT));

    return {
      tick,
      act,
      setParameters,
      get parameters() { return { angle: experiment.angle, count: experiment.count }; },
      get period() { return experiment.period; },
    };
  },
};
