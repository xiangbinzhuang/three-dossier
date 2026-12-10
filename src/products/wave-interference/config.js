import {
  DEFAULTS, MODEL, createExperiment, nodePairCount, waveHeight, wavePeriod,
} from './physics.js';
import { createWaveInteraction } from './interaction.js';
import { FLOOR_SCALE, createRig } from './rig.js';

let experiment = createExperiment();

export default {
  name: 'WAVE INTERFERENCE · DOUBLE SLIT',
  qaGlobal: 'DOSSIER',
  clock: { get duration() { return MODEL.cycles * wavePeriod(experiment); }, omega: 0 },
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
    { no: '01', label: 'PLANE WAVES', zh: '入射平面波', side: 'left', dy: -22, anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'TWO SLITS', zh: '同相次级波源', side: 'left', dy: 28, anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'SUPERPOSITION', zh: '两列圆波叠加', side: 'right', dy: -26, anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'SLIT HANDLES', zh: '拖动手柄调整缝距', side: 'right', dy: 30, anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        const a = [], b = [], duration = MODEL.cycles * wavePeriod(experiment);
        for (let i = 0; i <= N; i++) {
          const time = duration * i / N;
          a.push(0.5 - 0.44 * waveHeight(experiment, 0.32, 0, time));
          b.push(0.5 - 0.44 * waveHeight(experiment, 0.32, 0.13, time));
        }
        return { a, b };
      },
    },
    layers: ['PADDLE', 'PLANE WAVE', 'TWO SLITS', 'INTERFERENCE', 'TANK'],
  },
  createRig,

  init({ product, stage, runtime, dom, hud, seek }) {
    const body = product.body;
    experiment = body.experiment;
    body.surface.receiveShadow = false;
    body.waterSides.receiveShadow = false;
    body.waterBed.receiveShadow = false;
    let nodesVisible = false;
    const el = id => document.getElementById(`ww-${id}`);
    const ui = Object.fromEntries([
      'wavelength', 'wavelength-value', 'separation', 'separation-value', 'reset',
      'lambda', 'gap', 'frequency', 'period', 'nodes', 'state', 'readout',
      'wavelength-readout', 'gap-readout', 'frequency-readout', 'nodes-readout',
    ].map(key => [key, el(key)]));
    const actions = [...dom.actions.querySelectorAll('[data-action]')];
    stage.ground.position.y = -stage.halfH - 0.012;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(FLOOR_SCALE);
    stage.dial.visible = true;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    function syncControls() {
      const wavelength = `${(experiment.wavelength * 100).toFixed(1)} cm`;
      const separation = `${(experiment.separation * 100).toFixed(1)} cm`;
      const frequency = `${(MODEL.speed / experiment.wavelength).toFixed(2)} Hz`;
      const nodes = String(nodePairCount(experiment));
      ui.wavelength.value = String(experiment.wavelength * 100);
      ui.separation.value = String(experiment.separation * 100);
      for (const id of ['wavelength-value', 'lambda', 'wavelength-readout']) setText(ui[id], wavelength);
      for (const id of ['separation-value', 'gap', 'gap-readout']) setText(ui[id], separation);
      for (const id of ['frequency', 'frequency-readout']) setText(ui[id], frequency);
      for (const id of ['nodes', 'nodes-readout']) setText(ui[id], nodes);
      setText(ui.period, `${wavePeriod(experiment).toFixed(2)} s`);
      setText(ui.readout, nodesVisible ? 'NODAL LINES · EQUAL SOURCES' : 'EQUAL SOURCES · NO WALL REFLECTION');
      for (const button of actions) {
        const selected = button.dataset.action === (nodesVisible ? 'nodes' : 'waves');
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
    }
    function setParameters(changes) {
      const cycles = runtime.t / wavePeriod(experiment);
      experiment = createExperiment({ ...experiment, ...changes });
      body.setExperiment(experiment);
      syncControls();
      hud.drawLane();
      seek(cycles * wavePeriod(experiment));
      return { ...experiment };
    }
    function act(id) {
      if (id !== 'waves' && id !== 'nodes') throw new RangeError(`Unknown wave display: ${id}`);
      nodesVisible = id === 'nodes';
      body.setNodesVisible(nodesVisible);
      syncControls();
      return id;
    }
    ui.wavelength.addEventListener('input', () => setParameters({ wavelength: Number(ui.wavelength.value) / 100 }));
    ui.separation.addEventListener('input', () => setParameters({ separation: Number(ui.separation.value) / 100 }));
    ui.reset.addEventListener('click', () => setParameters(DEFAULTS));
    const pointerInteraction = createWaveInteraction({
      canvas: dom.canvas, camera: stage.camera, root: product.root, body, setParameters,
    });
    syncControls();
    return {
      act, setParameters, pointerInteraction,
      tick(_dt, time) {
        if (time !== body.time) body.setFrame(time);
        setText(ui.state, runtime.playing ? 'RUNNING · IDEAL WAVES' : 'PAUSED · IDEAL WAVES');
      },
      get parameters() { return { ...experiment }; },
      get state() {
        return {
          frequency: MODEL.speed / experiment.wavelength, period: wavePeriod(experiment),
          nodePairs: nodePairCount(experiment), nodesVisible, playing: runtime.playing,
        };
      },
    };
  },
};
