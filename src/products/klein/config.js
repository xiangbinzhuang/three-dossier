import * as THREE from 'three';
import { A, TAU, createRig, pathSample } from './rig.js';

const DUR = 16;
const _n0 = new THREE.Vector3();

export default {
  name: 'KLEIN BOTTLE · FIGURE-8 IMMERSION',
  qaGlobal: 'DOSSIER',
  clock: { duration: DUR, omega: 0.16 },

  views: {
    hero: { yaw: 0.62, pitch: 0.22 },
    front: { yaw: 0, pitch: 0.05 },
    side: { yaw: -0.46, pitch: -0.3 },
    top: { yaw: 0, pitch: 1.2 },
  },

  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0.16 },

  framing: {
    maxPush: 0,
    baseTY: 0,
    deskLift: 0.82,
    fill: { deskH: 0.6, deskHShort: 0.62, deskW: 0.44, mobW: 0.92, mobH: 0.7 },
  },

  look: {
    clay: { color: 0xa9a396, roughness: 0.52, metalness: 0, envMapIntensity: 0.72 },
  },

  callouts: [
    { no: '01', label: 'DOUBLE CURVE', zh: '两张曲面相交于同一圆', side: 'right', dy: -42,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'LEMNISCATE SEAM', zh: 'u = 0 的参数缝', side: 'right', dy: 16,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'FLAT FOLD', zh: '缝合处法向反向', side: 'left', dy: -25,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'ONE LAP', zh: '回到原点，法向翻面', side: 'left', dy: 38,
      anchor: { kind: 'joint', index: 3 } },
  ],

  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        for (let i = 0; i <= N; i++) {
          const s = pathSample(i / N);
          a.push(0.5 + 0.3 * Math.sin(s.u));
          b.push(0.5 + 0.3 * s.nn);
        }
        return { a, b };
      },
    },
    layers: ['SURFACE', 'DOUBLE CURVE', 'SEAM', 'RIDER', 'TRAIL'],
  },

  createRig,

  init({ product, look }) {
    const body = product.body;
    const el = (id) => document.getElementById(id);
    const ui = {
      u: el('kl-u'), v: el('kl-v'), nn: el('kl-nn'),
      s: el('kl-s'), lap: el('kl-lap'), cross: el('kl-cross'),
      uv: el('kl-uv'), led: el('kl-led'), state: el('kl-state'),
      flip: el('kl-flip'), seamPath: el('kl-seamPath'), doublePath: el('kl-doublePath'),
    };

    let lastPhase = -1;
    _n0.copy(body.placeFrame(0).n);

    function setText(node, value) {
      if (node && node.textContent !== value) node.textContent = value;
    }

    if (ui.seamPath) {
      const points = [];
      for (let i = 0; i <= 160; i++) {
        const v = (i / 160) * TAU;
        const x = 33 + 23 * Math.sin(v);
        const y = 31 - 13 * Math.sin(2 * v);
        points.push(`${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`);
      }
      ui.seamPath.setAttribute('d', `${points.join('')}Z`);
    }
    if (ui.doublePath) {
      ui.doublePath.setAttribute('d', 'M92 31m-15 0a15 15 0 1 0 30 0a15 15 0 1 0 -30 0');
    }

    function place(phase) {
      const state = body.placeFrame(phase);
      const sample = pathSample(phase);
      const nn = state.n.dot(_n0);
      if (Math.abs(phase - lastPhase) > 0.0006 || phase < lastPhase) body.setTrail(phase);

      setText(ui.u, (sample.u / TAU).toFixed(3));
      setText(ui.v, '0.000');
      setText(ui.nn, `${nn >= 0 ? '+' : '−'}${Math.abs(nn).toFixed(3)}`);
      setText(ui.flip, nn.toFixed(3));
      setText(ui.state, phase > 0.985 ? 'OPPOSITE' : 'SAME PATCH');
      if (ui.led) ui.led.classList.toggle('neg', phase > 0.985);
      setText(ui.s, body.arcAt(phase).toFixed(3));
      setText(ui.lap, phase.toFixed(2));
      setText(ui.cross, `${(Math.acos(0.6) * 180 / Math.PI).toFixed(2)}°`);

      if (ui.uv) {
        const u = sample.u;
        ui.uv.setAttribute('cx', (92 + 15 * Math.cos(u)).toFixed(2));
        ui.uv.setAttribute('cy', (31 - 15 * Math.sin(u)).toFixed(2));
      }
      lastPhase = phase;
    }

    function act(id) {
      const action = body.setAction(id);
      look.refresh();
      lastPhase = -1;
      return action;
    }

    const tips = {
      full: '只看浸入曲面',
      double: '高亮自交圆，并沿它追踪法向翻转',
      seam: '显示 u = 0 的 Gerono 双纽线接缝',
    };
    const actions = document.getElementById('actions');
    if (actions) {
      const paintTips = () => {
        for (const button of actions.querySelectorAll('[data-action]')) {
          if (tips[button.dataset.action]) button.title = tips[button.dataset.action];
        }
      };
      paintTips();
      actions.addEventListener('click', paintTips);
    }

    return {
      act,
      tick(dt, t) { place((t / DUR) % 1); },
      get phase() { return lastPhase; },
      get radius() { return A; },
    };
  },
};
