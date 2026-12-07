import { DEFAULT_ANGLE, DEFAULT_SPEED, MODEL, axis, energy, precessionRate, sample, simulate } from './physics.js';
import { createRig } from './rig.js';

let experiment = simulate();

export default {
  name: 'GYROSCOPE',
  qaGlobal: 'DOSSIER',
  clock: { duration: MODEL.duration, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },
  views: {
    hero: { yaw: 0.72, pitch: 0.28 },
    front: { yaw: 0, pitch: 0.08 },
    side: { yaw: 1.45, pitch: 0.18 },
    top: { yaw: 0, pitch: 1.38 },
  },
  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: { clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 } },
  callouts: [
    { no: '01', label: 'FIXED PIVOT', zh: '单点球形支承', side: 'left', dy: 12,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'METAL FLYWHEEL', zh: '均匀圆柱飞轮', side: 'right', dy: -28,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'SYMMETRY AXIS', zh: '自旋轴与轴端轨迹', side: 'right', dy: -8,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'AZIMUTH DIAL', zh: '固定方位参考', side: 'left', dy: 32,
      anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        const state = new Float64Array(7), n = new Float64Array(3);
        for (let i = 0; i <= N; i++) {
          axis(sample(experiment, MODEL.duration * i / N, state), n);
          a.push(0.5 - 0.44 * n[0]);
          b.push(0.5 - 0.44 * n[2]);
        }
        return { a, b };
      },
    },
    layers: ['FLYWHEEL', 'SHAFT', 'BALL JOINT', 'POST', 'BASE'],
  },
  createRig,

  init({ product, stage, runtime, look, dom, hud, seek, refreshFraming }) {
    const el = (id) => document.getElementById(id);
    const ui = {
      speed: el('gy-speed'), speedValue: el('gy-speed-value'),
      angle: el('gy-angle'), angleValue: el('gy-angle-value'),
      reset: el('gy-reset'), vectors: el('gy-vectors'),
      launch: el('gy-launch'), tilt: el('gy-tilt'), rate: el('gy-rate'),
      momentum: el('gy-momentum'), drift: el('gy-drift'),
    };
    const buttons = [...dom.actions.querySelectorAll('[data-action]')];
    const state = new Float64Array(7), n = new Float64Array(3);
    const markColor = product.mat.marks.color.clone();
    experiment = simulate();
    let initialEnergy = energy(sample(experiment, 0));
    let vectors = false;
    stage.ground.position.y = -stage.halfH - 0.01;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(1.04);

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }

    function syncControls() {
      ui.speed.value = String(experiment.speed);
      ui.angle.value = String(experiment.angle);
      setText(ui.speedValue, `${experiment.speed} rpm`);
      setText(ui.angleValue, `${experiment.angle}°`);
      setText(ui.launch, experiment.launch === 'release' ? 'RELEASE + NUTATION' : 'STEADY PRECESSION');
      for (const button of buttons) {
        const active = button.dataset.action === experiment.launch;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }

    function setParameters(speed, angle, launch = experiment.launch) {
      experiment = simulate(speed, angle, launch);
      initialEnergy = energy(sample(experiment, 0));
      syncControls();
      product.body.setTrajectory(experiment);
      hud.drawLane();
      seek(0);
      refreshFraming();
    }

    function setVectors(visible) {
      product.body.setVectors(visible);
      vectors = visible;
      ui.vectors.classList.toggle('on', visible);
      ui.vectors.setAttribute('aria-pressed', String(visible));
    }

    function tick(dt, time) {
      sample(experiment, time, state);
      axis(state, n);
      product.body.setFrame(state, time, experiment.spin);
      const paper = document.body.dataset.env === 'paper';
      product.mat.marks.color.copy(look.mode === 'xray' ? look.EDGE_MAT.color : markColor);
      product.body.trail.material.color.setHex(paper ? 0x257b91 : 0x71d9e8);
      product.body.vectors.momentum.setColor(paper ? 0x257b91 : 0x71d9e8);
      product.body.vectors.torque.setColor(paper ? 0xa55e27 : 0xf0a25b);
      setText(ui.tilt, `${(Math.acos(Math.max(-1, Math.min(1, n[1]))) * 180 / Math.PI).toFixed(1)}°`);
      const rate = Math.round(precessionRate(state) * 1000) / 1000;
      setText(ui.rate, `${rate.toFixed(3)} rad/s`);
      setText(ui.momentum, `${experiment.momentum.toFixed(3)} N·m·s`);
      setText(ui.drift, `${(Math.abs(energy(state) / initialEnergy - 1) * 1e6).toFixed(1)} ppm`);
      setText(dom.status.querySelector('b'), runtime.playing ? 'RUNNING · FIXED-PIVOT MODEL' : 'PAUSED · FIXED-PIVOT MODEL');
    }

    function act(id) {
      if (id !== 'release' && id !== 'steady') throw new RangeError(`Unknown gyroscope action: ${id}`);
      setParameters(experiment.speed, experiment.angle, id);
      return id;
    }

    syncControls();
    setVectors(false);
    product.body.setTrajectory(experiment);
    tick(0, 0);
    ui.speed.addEventListener('input', () => setParameters(Number(ui.speed.value), experiment.angle));
    ui.angle.addEventListener('input', () => setParameters(experiment.speed, Number(ui.angle.value)));
    ui.vectors.addEventListener('click', () => setVectors(!vectors));
    ui.reset.addEventListener('click', () => setParameters(DEFAULT_SPEED, DEFAULT_ANGLE, 'release'));
    return {
      tick, act, setParameters, setVectors,
      get parameters() { return { speed: experiment.speed, angle: experiment.angle, launch: experiment.launch }; },
      get state() { return Array.from(state); },
      get vectorsVisible() { return vectors; },
    };
  },
};
