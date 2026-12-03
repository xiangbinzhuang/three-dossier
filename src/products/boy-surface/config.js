import * as THREE from 'three';
import {
  TAU, SCALE, createRig, normalAt, rimAngleAtPhase, surface,
} from './rig.js';

const DUR = 14;
const _n0 = new THREE.Vector3();
_n0.copy(normalAt(1, 0));

export default {
  name: "BOY'S SURFACE",
  qaGlobal: 'DOSSIER',
  clock: { duration: DUR, omega: 0.18 },

  views: {
    hero: { yaw: 0.55, pitch: 0.35 },
    front: { yaw: 0, pitch: 0.08 },
    side: { yaw: -0.5, pitch: -0.24 },
    top: { yaw: 0, pitch: 1.18 },
  },

  explode: { slideOffsets: {}, tyPush: 0, facePitch: 0.12 },

  framing: {
    maxPush: 0,
    baseTY: 0,
    deskLift: 0.84,
    fill: { deskH: 0.56, deskHShort: 0.58, deskW: 0.33, mobW: 0.82, mobH: 0.66 },
  },

  look: {
    clay: { color: 0xa9a396, roughness: 0.52, metalness: 0, envMapIntensity: 0.72 },
  },

  callouts: [
    { no: '01', label: 'DOUBLE CURVE', zh: '对径点重合', side: 'right', dy: -45,
      anchor: { kind: 'joint', index: 0 } },
    { no: '02', label: 'TRIPLE POINT', zh: '三张片汇于一点', side: 'right', dy: 14,
      anchor: { kind: 'joint', index: 1 } },
    { no: '03', label: 'C₃ SYMMETRY', zh: '每转 120° 重复', side: 'left', dy: -22,
      anchor: { kind: 'joint', index: 2 } },
    { no: '04', label: 'ONE HALF-LAP', zh: '同一点，法向反向', side: 'left', dy: 39,
      anchor: { kind: 'joint', index: 3 } },
  ],

  hud: {
    lane: {
      series(N) {
        const a = [], b = [];
        for (let i = 0; i <= N; i++) {
          const phase = i / N;
          const v = rimAngleAtPhase(phase);
          const p = surface(1, v);
          const n = normalAt(1, v);
          a.push(0.5 + 0.3 * THREE.MathUtils.clamp(p.y / (2 * SCALE), -1, 1));
          b.push(0.5 + 0.3 * n.dot(_n0));
        }
        return { a, b };
      },
    },
    layers: ['SURFACE', 'DOUBLE RIM', '3 MERIDIANS', 'RIDER', 'TRAIL'],
  },

  createRig,

  init({ product, look }) {
    const body = product.body;
    const el = (id) => document.getElementById(id);
    const ui = {
      phase: el('bs-phase'), v: el('bs-v'), nn: el('bs-nn'),
      arc: el('bs-arc'), turn: el('bs-turn'), state: el('bs-state'),
      led: el('bs-led'), domain: el('bs-domain'), flip: el('bs-flip'),
    };

    let lastPhase = -1;
    _n0.copy(body.rimSample(0).n);

    function setText(node, value) {
      if (node && node.textContent !== value) node.textContent = value;
    }

    function place(phase) {
      const state = body.placeFrame(phase);
      const nn = state.n.dot(_n0);
      if (Math.abs(phase - lastPhase) > 0.0006 || phase < lastPhase) body.setTrail(phase);

      setText(ui.phase, phase.toFixed(3));
      setText(ui.v, (state.v / TAU).toFixed(3));
      const signedNormal = `${nn >= 0 ? '+' : '−'}${Math.abs(nn).toFixed(3)}`;
      setText(ui.nn, signedNormal);
      setText(ui.flip, signedNormal);
      setText(ui.arc, body.arcAt(phase).toFixed(3));
      setText(ui.turn, `${(phase * 180).toFixed(1)}°`);
      setText(ui.state, phase > 0.985 ? 'OPPOSITE NORMAL' : 'SAME POINT TRACK');
      if (ui.led) ui.led.classList.toggle('neg', phase > 0.985);

      if (ui.domain) {
        const v = state.v;
        ui.domain.setAttribute('cx', (33 + 19 * Math.cos(v)).toFixed(2));
        ui.domain.setAttribute('cy', (31 - 19 * Math.sin(v)).toFixed(2));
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
      film: '只看光滑的 Boy 曲面',
      double: '沿双重曲线走半圈，观察法向翻转',
      net: '显示三条经线，突出三重对称',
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
      get arcLength() { return body.rimLength; },
    };
  },
};
