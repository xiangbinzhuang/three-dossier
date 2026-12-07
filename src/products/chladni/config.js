import { VSMShadowMap } from 'three';
import {
  DEFAULT_DRIVE, DEFAULT_MIX, DEFAULT_MODE, MODEL, createExperiment, demonstration, driveForces, measure, sample,
} from './physics.js';
import { createRig } from './rig.js';

let experiment = createExperiment();
const STEPS = [
  { title: '01 均匀铺砂 · 钢板尚未振动', status: 'SPREAD SAND', copy: '先观察均匀分布的砂粒，激振尚未启动' },
  { title: '02 激振启动 · 钢板开始起伏', status: 'START EXCITATION', copy: '两路激振杆施加交变力，板面开始起伏' },
  { title: '03 弹跳聚线 · 波腹弹跳，节线留砂', status: 'HOP & MIGRATE', copy: '振幅大的地方反复弹跳，节线附近逐渐留下砂' },
  { title: '04 对照节线 · 青线仅为参考', status: 'COMPARE NODES', copy: '节线不是吸引轨道；砂粒弹跳与迁移为定性近似' },
];

export default {
  name: 'CHLADNI PLATE',
  qaGlobal: 'DOSSIER',
  clock: { duration: MODEL.duration, omega: 0, start: 0 },
  initial: { env: 'dark', orbit: false, labels: false },
  views: {
    hero: { yaw: 0.45, pitch: 0.52 },
    front: { yaw: 0, pitch: 0.18 },
    side: { yaw: 1.5, pitch: 0.35 },
    top: { yaw: 0, pitch: 1.48 },
  },
  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: { clay: { color: 0x596167, roughness: 0.58, metalness: 0, envMapIntensity: 0.7 } },
  callouts: [
    { no: '01', label: 'ANTINODE · HOPPING', zh: '波腹：振幅大的地方把砂粒反复抛起', side: 'left', dy: -28,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'NODE · QUIET', zh: '节线：位移接近零，砂粒逐渐停留', side: 'right', dy: -18,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'TWO-POINT EXCITATION', zh: '外壳支承边框，两路音圈激振杆在非中心位置施力', side: 'left', dy: 16,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'SUPPORTED EDGES', zh: '四边简支；激振不等于中心夹持', side: 'right', dy: 24,
      anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        for (let i = 0; i <= N; i++) {
          const time = MODEL.duration * i / N;
          const [first, second] = driveForces(experiment, time);
          a.push(0.25 - 0.18 * first);
          b.push(0.75 - 0.18 * second);
        }
        return { a, b };
      },
    },
    layers: ['STEEL PLATE', 'SAND GRAINS', 'EDGE FRAME', 'PEDESTAL', 'BASE'],
  },
  createRig,

  init({ product, stage, runtime, look, dom, hud, seek, refreshFraming }) {
    const el = (id) => document.getElementById(id);
    const ui = {
      mix: el('ch-mix'), mixValue: el('ch-mix-value'), drive: el('ch-drive'), driveValue: el('ch-drive-value'),
      mode: el('ch-mode'), reset: el('ch-reset'), pair: el('ch-pair'), frequency: el('ch-frequency'),
      settled: el('ch-settled'), energy: el('ch-energy'), phase: el('ch-phase'), gain: el('ch-gain'),
      inside: el('ch-inside'), caption: el('ch-step-caption'), explanation: el('ch-explanation'),
      driveA: el('ch-force-a'), driveB: el('ch-force-b'),
    };
    const buttons = [...dom.actions.querySelectorAll('[data-action]')];
    const steps = [...dom.section.querySelectorAll('[data-ch-step]')];
    experiment = product.body.experiment;
    const sand = new Float32Array(MODEL.grainCount * 2);
    let readoutFrame = -1;
    let step = -1;
    stage.ground.position.y = -stage.halfH - 0.004;
    stage.dial.visible = true;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    const rings = stage.dial.children.filter((object) => object.isMesh && object.geometry.type === 'RingGeometry');
    if (!rings.length) throw new Error('The shared stage floor rings are missing');
    product.body.base.geometry.computeBoundingBox();
    const baseBox = product.body.base.geometry.boundingBox;
    const footprint = Math.hypot(baseBox.max.x - baseBox.min.x, baseBox.max.z - baseBox.min.z) / 2;
    stage.dial.scale.setScalar((footprint + 0.12) / rings[0].geometry.parameters.innerRadius);
    const outerRing = Math.max(...rings.map((ring) => ring.geometry.parameters.outerRadius)) * stage.dial.scale.x;
    // Fit the complete shared floor rings rather than shrinking the apparatus by hand.
    for (let i = 0; i < 16; i++) {
      const angle = Math.PI * 2 * i / 16;
      product.framingSafety.points.push(outerRing * Math.cos(angle),
        stage.dial.position.y - product.root.position.y, outerRing * Math.sin(angle));
    }
    stage.lights.key.position.set(-2.8, 4.5, 2.2);
    stage.lights.fill.position.set(3.4, 1.1, 2.8);
    stage.lights.rim.position.set(0.4, 3.2, -3.4);
    stage.lights.key.shadow.bias = -0.0001;
    stage.lights.key.shadow.normalBias = 0.0015;
    stage.renderer.shadowMap.type = VSMShadowMap;
    stage.lights.key.shadow.mapSize.set(1024, 1024);
    stage.lights.key.shadow.radius = 8;
    stage.lights.key.shadow.blurSamples = 8;
    stage.scene.environmentRotation.y = 0.35;
    product.body.grains.receiveShadow = false;
    for (const actuator of product.body.actuators) actuator.coil.receiveShadow = false;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    function syncControls() {
      const { mode, mix, drive } = experiment;
      ui.mix.value = String(mix);
      ui.drive.value = String(drive);
      setText(ui.mixValue, `${mix >= 0 ? '+' : ''}${mix.toFixed(2)}`);
      setText(ui.driveValue, `${drive} µm`);
      setText(ui.pair, `${mode.m} / ${mode.n}`);
      setText(ui.frequency, `${experiment.frequency.toFixed(1)} Hz`);
      for (const button of buttons) {
        const active = button.dataset.action === mode.id;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }
    function setParameters(id, mix = experiment.mix, drive = experiment.drive) {
      const next = createExperiment(id, mix, drive);
      product.body.setExperiment(next);
      experiment = next;
      readoutFrame = -1;
      syncControls();
      hud.drawLane();
      seek(0);
      refreshFraming();
    }
    function setModeShape(visible) {
      product.body.setModeShape(visible);
      ui.mode.classList.toggle('on', visible);
      ui.mode.setAttribute('aria-pressed', String(visible));
      setText(ui.gain, visible ? '60× · 1 Hz' : '1× · 1 Hz');
    }
    function setCutaway(visible) {
      if (typeof visible !== 'boolean') throw new TypeError('Teaching cutaway visibility must be a boolean');
      if (visible && look.mode !== 'shaded') dom.modes.querySelector('[data-mode="shaded"]').click();
      product.body.setCutaway(visible);
      ui.inside.classList.toggle('on', visible);
      ui.inside.setAttribute('aria-pressed', String(visible));
    }
    function tick(dt, time) {
      const state = demonstration(time);
      if (look.mode !== 'shaded' && product.body.cutaway) setCutaway(false);
      sample(experiment, time, sand);
      product.body.setFrame(sand, time);
      const paper = document.body.dataset.env === 'paper';
      stage.lights.key.intensity = paper ? 2.3 : 2.1;
      stage.lights.fill.intensity = paper ? 0.9 : 0.75;
      stage.lights.rim.intensity = paper ? 1.6 : 2.1;
      stage.lights.hemi.intensity = paper ? 0.6 : 0.38;
      stage.scene.environmentIntensity = paper ? 0.85 : 0.9;
      stage.renderer.toneMappingExposure = paper ? 1.0 : 1.08;
      stage.ground.material.opacity = paper ? 0.14 : 0.10;
      product.mat.nodes.color.setHex(paper ? 0x257b91 : 0x8bc4ce);
      product.body.contact.visible = look.mode !== 'xray';
      if (step !== state.step) {
        for (const item of steps) item.classList.toggle('on', Number(item.dataset.chStep) === state.step);
        setText(ui.caption, STEPS[state.step].title);
        setText(ui.explanation, STEPS[state.step].copy);
        step = state.step;
      }
      if (dt === 0 || readoutFrame !== Math.floor(time * 6)) {
        const metrics = measure(experiment, sand);
        setText(ui.settled, `${(metrics.nearNodes * 100).toFixed(1)}%`);
        setText(ui.energy, metrics.energy.toFixed(4));
        setText(ui.phase, `${time.toFixed(1)} s`);
        const [firstForce, secondForce] = driveForces(experiment, time);
        setText(ui.driveA, `${firstForce >= 0 ? '+' : ''}${firstForce.toFixed(2)}`);
        setText(ui.driveB, `${secondForce >= 0 ? '+' : ''}${secondForce.toFixed(2)}`);
        if (state.step === 3) {
          setText(ui.explanation, metrics.nearNodes < 0.94
            ? '这轮砂纹尚未收敛；青线只是参考，砂粒仍在迁移'
            : STEPS[state.step].copy);
        }
        readoutFrame = Math.floor(time * 6);
      }
      setText(dom.status.querySelector('b'), `${runtime.playing ? 'RUNNING' : 'PAUSED'} · ${STEPS[state.step].status}`);
    }
    function act(id) {
      setParameters(id);
      return id;
    }
    syncControls();
    setModeShape(true);
    setCutaway(false);
    tick(0, 0);
    ui.mix.addEventListener('input', () => setParameters(experiment.mode.id, Number(ui.mix.value)));
    ui.drive.addEventListener('input', () => setParameters(experiment.mode.id, experiment.mix, Number(ui.drive.value)));
    ui.mode.addEventListener('click', () => setModeShape(!product.body.modeVisible));
    ui.inside.addEventListener('click', () => setCutaway(!product.body.cutaway));
    ui.reset.addEventListener('click', () => setParameters(DEFAULT_MODE, DEFAULT_MIX, DEFAULT_DRIVE));
    return {
      tick, act, setParameters, setModeShape, setCutaway,
      get parameters() { return { mode: experiment.mode.id, mix: experiment.mix, drive: experiment.drive }; },
      get modeVisible() { return product.body.modeVisible; },
      get cutaway() { return product.body.cutaway; },
      get step() { return step; },
      get metrics() { return measure(experiment, sand); },
      get positions() { return sand.slice(); },
    };
  },
};
