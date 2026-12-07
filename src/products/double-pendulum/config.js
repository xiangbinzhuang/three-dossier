import { DEFAULT_ANGLE, DEFAULT_DIFFERENCE, MODEL, positions, sample, simulate } from './physics.js';
import { createRig } from './rig.js';

let experiment;

export default {
  name: 'DOUBLE PENDULUM',
  qaGlobal: 'DOSSIER',
  clock: { duration: MODEL.duration, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },

  views: {
    hero: { yaw: 0.35, pitch: 0.18 },
    front: { yaw: 0, pitch: 0.04 },
    side: { yaw: 1.18, pitch: 0.12 },
    top: { yaw: 0, pitch: 1.12 },
  },

  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: {
    clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 },
  },

  callouts: [
    { no: '01', label: 'FIXED PIVOT', zh: '固定转轴', side: 'right', dy: -34,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'FIRST MASS', zh: '第一质点', side: 'right', dy: 8,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'SECOND MASS', zh: '第二质点', side: 'left', dy: 18,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'SUPPORT', zh: '独立支架', side: 'left', dy: 38,
      anchor: { kind: 'joint', index: 3 } },
  ],

  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        const reach = MODEL.length1 + MODEL.length2;
        for (let i = 0; i <= N; i++) {
          const time = MODEL.duration * i / N;
          a.push(0.5 - 0.44 * positions(sample(experiment.primary, time)).x2 / reach);
          b.push(0.5 - 0.44 * positions(sample(experiment.comparison, time)).x2 / reach);
        }
        return { a, b };
      },
    },
    layers: ['SUPPORT', 'PIVOT', 'FIRST ROD', 'SECOND ROD', 'MASSES'],
  },

  createRig,

  init({ product, stage, runtime, dom, hud, seek, refreshFraming }) {
    const body = product.body;
    const el = (id) => document.getElementById(id);
    const ui = {
      angle: el('dp-angle'),
      difference: el('dp-difference'),
      angleValue: el('dp-angle-value'),
      differenceValue: el('dp-difference-value'),
      reset: el('dp-reset'),
      first: el('dp-first'),
      second: el('dp-second'),
      separation: el('dp-separation'),
      readout: el('dp-readout'),
    };
    const a = new Float64Array(4);
    const b = new Float64Array(4);
    let angle = DEFAULT_ANGLE;
    let difference = DEFAULT_DIFFERENCE;
    let separation = 0;
    let comparing = true;

    experiment = simulate(angle, difference);
    ui.angle.value = String(angle);
    ui.difference.value = String(difference);
    setText(ui.angleValue, `${angle}°`);
    setText(ui.differenceValue, `${difference}°`);
    stage.ground.position.y = -stage.halfH - 0.01;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(1.42);
    stage.dial.visible = true;
    body.setTrajectories(experiment);
    body.setAction('compare');

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }

    function setParameters(nextAngle, nextDifference) {
      const next = simulate(nextAngle, nextDifference);
      angle = nextAngle;
      difference = nextDifference;
      experiment = next;
      ui.angle.value = String(angle);
      ui.difference.value = String(difference);
      setText(ui.angleValue, `${angle}°`);
      setText(ui.differenceValue, `${difference}°`);
      body.setTrajectories(experiment);
      hud.drawLane();
      seek(0);
      refreshFraming?.();
    }

    function degrees(radians) {
      return Math.atan2(Math.sin(radians), Math.cos(radians)) * 180 / Math.PI;
    }

    function tick(dt, time) {
      sample(experiment.primary, time, a);
      sample(experiment.comparison, time, b);
      body.setFrame(a, b, time);
      const p = positions(a);
      const q = positions(b);
      separation = Math.hypot(p.x2 - q.x2, p.y2 - q.y2);
      setText(ui.first, `${degrees(a[0]).toFixed(1)}°`);
      setText(ui.second, `${degrees(a[2]).toFixed(1)}°`);
      const readout = comparing ? `${separation.toFixed(3)} m` : '—';
      setText(ui.separation, readout);
      setText(ui.readout, readout);
      const status = dom.status.querySelector('b');
      setText(status, runtime.playing ? 'RUNNING · IDEAL MODEL' : 'PAUSED · IDEAL MODEL');
    }

    function act(id) {
      const action = body.setAction(id);
      comparing = action === 'compare';
      dom.waveB.style.display = comparing ? '' : 'none';
      return action;
    }

    ui.angle.addEventListener('input', () => setParameters(Number(ui.angle.value), Number(ui.difference.value)));
    ui.difference.addEventListener('input', () => setParameters(Number(ui.angle.value), Number(ui.difference.value)));
    ui.reset.addEventListener('click', () => setParameters(DEFAULT_ANGLE, DEFAULT_DIFFERENCE));

    return {
      tick,
      act,
      setParameters,
      get parameters() { return { angle, difference }; },
      get separation() { return separation; },
    };
  },
};
