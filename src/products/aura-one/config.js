import * as THREE from 'three';
import { createRig } from './rig.js';

export default {
  name: 'AURA ONE',
  qaGlobal: 'AURA',

  clock: { duration: 12, omega: 0.35 },

  views: {
    hero: { yaw: 0.46, pitch: 0.11 },
    front: { yaw: 0.00, pitch: 0.02 },
    side: { yaw: Math.PI / 2, pitch: 0.05 },
    top: { yaw: 0.40, pitch: 1.02 },
  },

  explode: {
    slideOffsets: { band_shell: 0.085, band_spine: 0.0, band_pad: -0.072 },
  },

  framing: { auto: true },

  callouts: [
    {
      no: '01', label: 'HEADBAND RAIL', zh: '双轨钛带', side: 'left', dy: -108,
      anchor: { kind: 'root', at: [0, 1.30, 0.02] },
    },
    {
      no: '03', label: 'ACOUSTIC MESH', zh: '声学网罩', side: 'right', dy: 70,
      anchor: { kind: 'parts', names: ['grille_-1', 'grille_1'], normals: [-1, 1], facing: -1 },
    },
    {
      no: '04', label: 'CERAMIC SHELL', zh: '陶瓷外壳', side: 'right', dy: -36,

      anchor: { kind: 'parts', names: ['shell_-1', 'shell_1'], normals: [-1, 1], facing: 1, lift: 0.30 },
    },
    {
      no: '02', label: 'MAGLEV JOINT', zh: '磁悬浮关节', side: 'left', dy: 24,
      anchor: { kind: 'joints', joints: [0, 1] },
    },
    {
      no: '05', label: 'DRIVE CORE', zh: '驱动核心', side: 'right', dy: 126,
      anchor: { kind: 'part', name: 'core_1' },
      dashed: true, hidden: true,
    },
  ],

  hud: {
    lane: { samples: 300, width: 600, base: 18 },
    layers: ['SHELL', 'GRILLE', 'DRIVER', 'PCB', 'ANTENNA', 'CUSHION'],
  },

  init({ product }) {
    const W = 384, H = 492;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const vg = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;

    let lastTime = 0, tick = 0;
    function draw(tt) {
      const cx = W / 2, cy = H / 2, rx = W / 2, ry = H / 2;
      const pt = (a, k) => [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
      const talk = 0.55 + 0.45 * Math.sin(tt * 1.35);
      vg.shadowBlur = 0;
      vg.fillStyle = '#02060c'; vg.fillRect(0, 0, W, H);

      vg.strokeStyle = 'rgba(122,190,232,0.14)'; vg.lineWidth = 1.2;
      for (const k of [0.30, 0.46, 0.615]) {
        vg.beginPath();
        for (let i = 0; i <= 96; i++) {
          const [x, y] = pt(i / 96 * Math.PI * 2, k);
          i ? vg.lineTo(x, y) : vg.moveTo(x, y);
        }
        vg.stroke();
      }
      vg.strokeStyle = 'rgba(122,190,232,0.09)';
      vg.beginPath(); vg.moveTo(cx - rx * 0.90, cy); vg.lineTo(cx + rx * 0.90, cy); vg.stroke();
      vg.beginPath(); vg.moveTo(cx, cy - ry * 0.90); vg.lineTo(cx, cy + ry * 0.90); vg.stroke();

      for (let i = 0; i < 64; i++) {
        const a = i / 64 * Math.PI * 2 - Math.PI / 2;
        const env = Math.abs(Math.sin(tt * 3.2 + i * 0.47)) * Math.abs(Math.sin(tt * 1.21 + i * 0.19));
        const len = (0.014 + 0.150 * env * talk) * (0.55 + 0.45 * Math.abs(Math.cos(a * 3)));
        const [x0, y0] = pt(a, 0.500);
        const [x1, y1] = pt(a, 0.500 + len);
        vg.beginPath(); vg.moveTo(x0, y0); vg.lineTo(x1, y1);
        vg.strokeStyle = `rgba(${130 + 100 * env | 0},${226 - 26 * env | 0},255,${0.40 + 0.58 * env})`;
        vg.lineWidth = 2.8; vg.stroke();
      }

      const wave = (amp, k1, k2, col, lw, blur) => {
        vg.beginPath();
        for (let i = 0; i <= 140; i++) {
          const u = i / 140;
          const x = cx + (u - 0.5) * rx * 1.02;
          const taper = Math.pow(Math.sin(u * Math.PI), 0.65);
          const y = cy + taper * (Math.sin(u * k1 + tt * 6.4) * 0.66 + Math.sin(u * k2 - tt * 2.7) * 0.34) * ry * amp * talk;
          i ? vg.lineTo(x, y) : vg.moveTo(x, y);
        }
        vg.strokeStyle = col; vg.lineWidth = lw;
        vg.shadowColor = 'rgba(104,212,255,0.9)'; vg.shadowBlur = blur;
        vg.stroke(); vg.shadowBlur = 0;
      };
      wave(0.36, 27, 11, 'rgba(146,232,255,0.55)', 2.4, 12);
      wave(0.26, 18, 7, 'rgba(220,250,255,1)', 3.6, 18);

      const pr = (0.026 + 0.009 * Math.sin(tt * 3.6)) * rx;
      vg.beginPath(); vg.arc(cx, cy, pr, 0, 7);
      vg.fillStyle = 'rgba(198,247,255,0.96)';
      vg.shadowColor = 'rgba(120,222,255,0.95)'; vg.shadowBlur = 24;
      vg.fill(); vg.shadowBlur = 0;
    }

    draw(0);
    tex.needsUpdate = true;
    product.mat.visor.emissiveMap = tex;
    product.mat.visor.emissive.set(0xffffff);
    product.mat.visor.emissiveIntensity = 1.10;
    product.mat.visor.needsUpdate = true;

    return {

      tick(dt, time) {
        if (time !== lastTime && (dt === 0 || (tick++ & 1) === 0)) {
          draw(time);
          tex.needsUpdate = true;
          product.mat.visor.emissiveIntensity = 1.10 + 0.45 * Math.abs(Math.sin(time * 1.55));
          lastTime = time;
        }
      },
      dispose() { tex.dispose(); },
    };
  },

  createRig,
};
