import { DEFAULT_ANGLE, DEFAULT_INDEX, MAX_ANGLE, solveOptics } from './physics.js';
import { createRig } from './rig.js';

const DURATION = 12;
let solution = solveOptics();

export default {
  name: 'REFRACTION · LIGHT STUDY',
  qaGlobal: 'DOSSIER',
  clock: { duration: DURATION, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },

  views: {
    hero: { yaw: 0.3, pitch: 0.15 },
    front: { yaw: 0, pitch: 0 },
    side: { yaw: 1.12, pitch: 0.1 },
    top: { yaw: 0, pitch: 1.12 },
  },

  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: {
    clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 },
  },

  callouts: [
    { no: '01', label: 'LIGHT SOURCE', zh: '沿圆弧移动的光源', side: 'left', dy: -34,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'FLAT INTERFACE', zh: '玻璃与空气的分界面', side: 'right', dy: -18,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'OPTICAL BLOCK', zh: '弧面垂直入射', side: 'left', dy: 28,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'ANGLE GUIDE', zh: '调节平面入射角', side: 'right', dy: 38,
      anchor: { kind: 'joint', index: 3 } },
  ],

  hud: {
    lane: {
      series(N) {
        return {
          a: Array(N + 1).fill(1 - solution.reflectance),
          b: Array(N + 1).fill(1 - solution.transmittance),
        };
      },
    },
    layers: ['LIGHT SOURCE', 'GUIDE RAIL', 'OPTICAL BLOCK', 'INTERFACE', 'RAYS'],
  },

  createRig,

  init({ product, stage, runtime, dom, hud }) {
    const body = product.body;
    let lastEnvironment = '';
    const el = (id) => document.getElementById(id);
    const ui = {
      angle: el('opt-angle'),
      index: el('opt-index'),
      angleValue: el('opt-angle-value'),
      indexValue: el('opt-index-value'),
      reset: el('opt-reset'),
      state: el('opt-state'),
      critical: el('opt-critical'),
      topTransmission: el('opt-top-transmission'),
      topRefracted: el('opt-top-refracted'),
      incident: el('opt-incident'),
      refracted: el('opt-refracted'),
      criticalReadout: el('opt-critical-readout'),
      indexReadout: el('opt-index-readout'),
      reflectance: el('opt-reflectance'),
      transmittance: el('opt-transmittance'),
      readout: el('opt-readout'),
    };

    stage.ground.position.y = -stage.halfH - 0.01;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(1.48);
    stage.dial.visible = true;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }

    function setParameters(angle, index) {
      solution = solveOptics(angle, index);
      body.setSolution(solution);
      ui.angle.value = String(angle);
      ui.index.value = String(index);
      setText(ui.angleValue, `${angle.toFixed(1)}°`);
      setText(ui.indexValue, index.toFixed(2));
      setText(ui.state, solution.totalInternalReflection ? 'TOTAL REFLECTION' : 'REFRACTION');
      setText(ui.critical, `${solution.criticalAngle.toFixed(4)}°`);
      setText(ui.topTransmission, `${(solution.transmittance * 100).toFixed(1)}%`);
      setText(ui.topRefracted, solution.refractedAngle === null ? '—' : `${solution.refractedAngle.toFixed(1)}°`);
      setText(ui.incident, `${angle.toFixed(1)}°`);
      setText(ui.refracted, solution.refractedAngle === null ? '—' : `${solution.refractedAngle.toFixed(1)}°`);
      setText(ui.criticalReadout, `${solution.criticalAngle.toFixed(4)}°`);
      setText(ui.indexReadout, index.toFixed(2));
      setText(ui.reflectance, `${(solution.reflectance * 100).toFixed(1)}%`);
      setText(ui.transmittance, `${(solution.transmittance * 100).toFixed(1)}%`);
      setText(ui.readout, solution.totalInternalReflection ? 'TOTAL REFLECTION' : 'REFRACTION');
      for (const button of dom.actions.querySelectorAll('[data-action]')) {
        const selected = button.dataset.action === (solution.totalInternalReflection ? 'total' : 'refract');
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
      hud.drawLane();
    }

    function act(id) {
      if (id === 'refract') {
        setParameters(Math.max(0, Math.floor(solution.criticalAngle - 12)), solution.index);
      } else if (id === 'total') {
        setParameters(Math.min(MAX_ANGLE, Math.ceil(solution.criticalAngle + 8)), solution.index);
      } else {
        throw new RangeError(`Unknown refraction action: ${id}`);
      }
      return id;
    }

    ui.angle.addEventListener('input', () => setParameters(Number(ui.angle.value), Number(ui.index.value)));
    ui.index.addEventListener('input', () => setParameters(Number(ui.angle.value), Number(ui.index.value)));
    ui.reset.addEventListener('click', () => setParameters(DEFAULT_ANGLE, DEFAULT_INDEX));
    setParameters(DEFAULT_ANGLE, DEFAULT_INDEX);

    return {
      act,
      tick(dt, time) {
        if (document.body.dataset.env !== lastEnvironment) {
          lastEnvironment = document.body.dataset.env;
          body.setEnvironment(lastEnvironment);
        }
        body.setFrame(time);
        const state = solution.totalInternalReflection ? 'TOTAL REFLECTION' : 'REFRACTION';
        setText(dom.status.querySelector('b'), `${state} · ${runtime.playing ? 'RUNNING' : 'PAUSED'}`);
      },
      setParameters,
      get parameters() { return { angle: solution.angle, index: solution.index }; },
      get solution() { return { ...solution }; },
    };
  },
};
