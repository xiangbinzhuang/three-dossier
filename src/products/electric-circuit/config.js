import { MODEL, createExperiment, solveCircuit } from './physics.js';
import { createCircuitInteraction } from './interaction.js';
import { FLOOR_SCALE, createRig } from './rig.js';

let experiment = createExperiment();
let solution = solveCircuit(experiment);
const presetNames = { series: 'SERIES', parallel: 'PARALLEL', dimmer: 'DIMMER' };

export default {
  name: 'ELECTRIC CIRCUIT · DC WORKBENCH',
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
    { no: '01', label: 'DC SUPPLY', zh: '理想 6 V 电源', side: 'left', dy: -22, anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'MAIN SWITCH', zh: '点击开关 · 通断全电路', side: 'left', dy: 28, anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'RHEOSTAT', zh: '拖动滑片 · 改变接入电阻', side: 'right', dy: -32, anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'TWO LAMPS', zh: '灯泡视作定值电阻', side: 'right', dy: 24, anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        return {
          a: Array(N + 1).fill(0.9 - 0.8 * solution.current),
          b: Array(N + 1).fill(0.9 - 0.8 * solution.lampPowers[0] / 3),
        };
      },
    },
    layers: ['6 V SUPPLY', 'MAIN SWITCH', 'TWO LAMPS', 'RHEOSTAT', 'BRANCH SWITCHES'],
  },
  createRig,

  init({ product, stage, runtime, dom, hud }) {
    const body = product.body;
    experiment = body.experiment;
    solution = body.solution;
    let lastEnvironment = '';
    const el = id => document.getElementById(`ec-${id}`);
    const ui = Object.fromEntries([
      'setups', 'preset', 'current', 'lamp-powers', 'resistance', 'rheostat',
      'slider', 'slider-value', 'reset', 'state', 'readout', 'lamp-a', 'lamp-b',
      'voltage-a', 'voltage-b', 'source-power', 'resistor-power', 'diagram',
      'diagram-main', 'diagram-a', 'diagram-b', 'diagram-wiper',
    ].map(key => [key, el(key)]));
    const setups = [...ui.setups.querySelectorAll('[data-setup]')];
    const actions = [...dom.actions.querySelectorAll('[data-action]')];
    const diagrams = [...ui.diagram.querySelectorAll('[data-diagram]')];
    stage.ground.position.y = -stage.halfH - 0.012;
    stage.dial.position.y = stage.ground.position.y + 0.004;
    stage.dial.scale.setScalar(FLOOR_SCALE);
    stage.dial.visible = true;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }
    function syncControls() {
      setText(ui.preset, presetNames[experiment.preset]);
      setText(ui.current, `${solution.current.toFixed(3)} A`);
      setText(ui['lamp-powers'], `${solution.lampPowers[0].toFixed(2)} / ${solution.lampPowers[1].toFixed(2)} W`);
      setText(ui.resistance, solution.totalResistance === null ? 'OPEN' : `${solution.totalResistance.toFixed(1)} Ω`);
      setText(ui.rheostat, solution.rheostatResistance === null ? 'NOT CONNECTED' : `${solution.rheostatResistance.toFixed(1)} Ω`);
      ui.slider.value = String(experiment.slider);
      ui.slider.disabled = experiment.preset !== 'dimmer';
      setText(ui['slider-value'], ui.slider.disabled ? 'DIMMER ONLY' : `${solution.rheostatResistance.toFixed(1)} Ω`);
      setText(ui.state, solution.current ? 'CLOSED CIRCUIT' : 'OPEN CIRCUIT');
      setText(ui.readout, `A ${solution.lampPowers[0] ? 'ON' : 'OFF'} · B ${solution.lampPowers[1] ? 'ON' : 'OFF'} · IDEAL DC`);
      setText(ui['lamp-a'], `${solution.lampCurrents[0].toFixed(3)} A`);
      setText(ui['lamp-b'], `${solution.lampCurrents[1].toFixed(3)} A`);
      setText(ui['voltage-a'], `${solution.lampVoltages[0].toFixed(2)} V`);
      setText(ui['voltage-b'], `${solution.lampVoltages[1].toFixed(2)} V`);
      setText(ui['source-power'], `${solution.sourcePower.toFixed(2)} W`);
      setText(ui['resistor-power'], `${solution.rheostatPower.toFixed(2)} W`);
      dom.status.querySelector('.led').classList.toggle('neg', !solution.current);

      for (const button of setups) {
        const selected = button.dataset.setup === experiment.preset;
        button.classList.toggle('on', selected);
        button.setAttribute('aria-pressed', String(selected));
      }
      for (const button of actions) {
        const id = button.dataset.action;
        const closed = id === 'main' ? experiment.mainClosed : id === 'branchA' ? experiment.branchAClosed : experiment.branchBClosed;
        button.disabled = id !== 'main' && experiment.preset !== 'parallel';
        button.classList.toggle('on', closed && !button.disabled);
        button.setAttribute('aria-pressed', String(closed));
        const label = id === 'main' ? 'MAIN' : id === 'branchA' ? 'A' : 'B';
        button.querySelector('.tx').textContent = `${label} ${button.disabled ? 'N/A' : closed ? 'ON' : 'OFF'}`;
      }
      for (const diagram of diagrams) diagram.setAttribute('display', diagram.dataset.diagram === experiment.preset ? 'inline' : 'none');
      ui['diagram-main'].setAttribute('x2', experiment.mainClosed ? '62' : '60');
      ui['diagram-main'].setAttribute('y2', experiment.mainClosed ? '16' : '8');
      for (const [node, closed, y] of [[ui['diagram-a'], experiment.branchAClosed, 33], [ui['diagram-b'], experiment.branchBClosed, 61]]) {
        node.setAttribute('x2', closed ? '142' : '140');
        node.setAttribute('y2', String(closed ? y : y - 7));
      }
      const x = 120 + experiment.slider * 48;
      const heights = [20, 16, 24, 16, 24, 16, 24, 16, 24, 16, 24, 16, 20];
      const segment = Math.min(11, Math.floor((x - 120) / 4));
      const y = heights[segment] + (heights[segment + 1] - heights[segment]) * (x - 120 - segment * 4) / 4;
      ui['diagram-wiper'].setAttribute('d',
        `M104 16 H108 V5 H${x} V${y} M${x - 3} ${y - 4} L${x} ${y} L${x + 3} ${y - 4}`);
      const labels = { series: '串联', parallel: '并联', dimmer: '滑动调光' };
      ui.diagram.setAttribute('aria-label',
        `${labels[experiment.preset]}电路图；总开关${experiment.mainClosed ? '闭合' : '断开'}；` +
        `灯 A ${solution.lampPowers[0] ? '亮' : '灭'}，灯 B ${solution.lampPowers[1] ? '亮' : '灭'}`);
    }
    function setParameters(changes) {
      experiment = createExperiment({ ...experiment, ...changes });
      solution = body.setExperiment(experiment);
      syncControls();
      hud.drawLane();
      return solution;
    }
    function act(id) {
      if (id === 'main') setParameters({ mainClosed: !experiment.mainClosed });
      else if (id === 'branchA' || id === 'branchB') {
        if (experiment.preset !== 'parallel') throw new RangeError('Branch switches are only connected in parallel mode');
        const key = `${id}Closed`;
        setParameters({ [key]: !experiment[key] });
      } else throw new RangeError(`Unknown circuit action: ${id}`);
      return id;
    }
    for (const button of setups) button.addEventListener('click', () => setParameters({ preset: button.dataset.setup }));
    ui.slider.addEventListener('input', () => setParameters({ slider: Number(ui.slider.value) }));
    ui.reset.addEventListener('click', () => setParameters(createExperiment()));
    const pointerInteraction = createCircuitInteraction({
      canvas: dom.canvas, camera: stage.camera, root: product.root, body, setParameters, act,
    });
    syncControls();
    return {
      act, setParameters, pointerInteraction,
      tick(_dt, time) {
        body.setTime(time);
        setText(ui.state, solution.current ? 'CLOSED CIRCUIT' : 'OPEN CIRCUIT');
        if (document.body.dataset.env !== lastEnvironment) {
          lastEnvironment = document.body.dataset.env;
          body.setEnvironment(lastEnvironment);
        }
      },
      get parameters() { return { ...experiment }; },
      get state() { return { ...solution, playing: runtime.playing }; },
    };
  },
};
