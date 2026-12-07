import { MODEL, TorusKnotCurve, sample } from './curve.js';
import { createRig } from './rig.js';

let curve = new TorusKnotCurve();

export default {
  name: 'TORUS KNOT',
  qaGlobal: 'DOSSIER',
  clock: { duration: MODEL.duration, omega: 0 },
  initial: { env: 'dark', orbit: false, labels: false },
  views: {
    hero: { yaw: 0.38, pitch: 0.22 },
    front: { yaw: 0, pitch: 0 },
    side: { yaw: 1.25, pitch: 0.12 },
    top: { yaw: 0, pitch: 1.25 },
  },
  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0 },
  framing: { auto: true },
  look: { clay: { color: 0xa9a59a, roughness: 0.56, metalness: 0, envMapIntensity: 0.72 } },
  callouts: [
    { no: '01', label: 'METAL PATH', zh: '圆截面闭合金属管', side: 'left', dy: -24,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'MOVING POINT', zh: '等弧长速度的轨迹标记', side: 'right', dy: -16,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'SPATIAL SEPARATION', zh: '空间穿绕，不是自交', side: 'left', dy: 12,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'ONE CLOSED LOOP', zh: '互质绕行形成一个闭合结', side: 'right', dy: 28,
      anchor: { kind: 'joint', index: 3 } },
  ],
  hud: {
    lane: {
      series(N) {
        const a = [], b = [], state = sample(curve, 0);
        const radius = MODEL.majorRadius + MODEL.minorRadius;
        for (let i = 0; i <= N; i++) {
          sample(curve, MODEL.duration * i / N, state);
          a.push(0.5 - 0.44 * state.position.x / radius);
          b.push(0.5 - 0.44 * state.position.y / radius);
        }
        return { a, b };
      },
    },
    layers: ['METAL PATH', 'POINT MARKER', 'MAJOR LOOP', 'MINOR LOOP'],
  },
  createRig,

  init({ product, stage, runtime, look, dom, hud, seek, refreshFraming }) {
    const el = (id) => document.getElementById(id);
    const ui = {
      reference: el('tk-reference'), reset: el('tk-reset'), type: el('tk-type'),
      pair: el('tk-pair'), phase: el('tk-phase'), major: el('tk-major'), minor: el('tk-minor'),
      length: el('tk-length'), speed: el('tk-speed'), crossings: el('tk-crossings'),
    };
    const buttons = [...dom.actions.querySelectorAll('[data-action]')];
    curve = product.body.curve;
    const state = sample(curve, 0);
    let referenceVisible = false;
    // Thin tubes amplify self-shadow acne; retain the cast floor shadow only.
    product.body.tube.receiveShadow = false;
    stage.ground.position.y = -stage.halfH - 0.01;
    stage.dial.position.y = stage.ground.position.y + 0.004;

    function setText(node, value) {
      if (node.textContent !== value) node.textContent = value;
    }

    function syncControls() {
      setText(ui.type, curve.shape.name);
      setText(ui.pair, `${curve.shape.p} / ${curve.shape.q}`);
      setText(ui.length, `${curve.getLength().toFixed(2)} u`);
      setText(ui.speed, `${(curve.getLength() / MODEL.duration).toFixed(2)} u/s`);
      setText(ui.crossings, `${curve.crossings} · MINIMUM`);
      for (const button of buttons) {
        const active = button.dataset.action === curve.shape.id;
        button.classList.toggle('on', active);
        button.setAttribute('aria-pressed', String(active));
      }
    }

    function setShape(id) {
      if (typeof id !== 'string') throw new TypeError('Torus-knot shape must be a string');
      const next = new TorusKnotCurve(id);
      product.body.setCurve(next);
      curve = next;
      look.invalidateEdges();
      look.refresh();
      syncControls();
      hud.drawLane();
      seek(0);
      refreshFraming();
      return id;
    }

    function setReference(visible) {
      product.body.setReference(visible);
      referenceVisible = visible;
      ui.reference.classList.toggle('on', visible);
      ui.reference.setAttribute('aria-pressed', String(visible));
    }

    function tick(dt, time) {
      sample(curve, time, state);
      product.body.setFrame(state);
      const paper = document.body.dataset.env === 'paper';
      product.mat.marker.color.setHex(paper ? 0xdf5a1e : 0xff8248);
      product.mat.surface.color.setHex(paper ? 0x557b91 : 0x7295ad);
      product.mat.major.color.setHex(paper ? 0xa55e27 : 0xe6aa61);
      product.mat.minor.color.setHex(paper ? 0x257b91 : 0x71d9e8);
      setText(ui.phase, `${(state.phase * 100).toFixed(1)}%`);
      setText(ui.major, `${state.majorTurns.toFixed(2)} / ${curve.shape.p}`);
      setText(ui.minor, `${state.minorTurns.toFixed(2)} / ${curve.shape.q}`);
      setText(dom.status.querySelector('b'), runtime.playing ? 'RUNNING · ONE CLOSED PATH' : 'PAUSED · ONE CLOSED PATH');
    }

    syncControls();
    setReference(false);
    tick(0, 0);
    ui.reference.addEventListener('click', () => setReference(!referenceVisible));
    ui.reset.addEventListener('click', () => setShape('trefoil'));
    return {
      tick, act: setShape, setShape, setReference,
      get parameters() { return { shape: curve.shape.id, p: curve.shape.p, q: curve.shape.q }; },
      get referenceVisible() { return referenceVisible; },
      get state() {
        return {
          phase: state.phase, parameter: state.parameter,
          majorTurns: state.majorTurns, minorTurns: state.minorTurns,
          position: state.position.toArray(),
        };
      },
    };
  },
};
