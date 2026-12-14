import * as THREE from 'three';

export function createRig(opts = {}) {
  const MAX_ISO = opts.renderer ? opts.renderer.capabilities.getMaxAnisotropy() : 16;
  const V3 = THREE.Vector3;
  const HDR = (hex, k) => new THREE.Color(hex).multiplyScalar(k);
let seed = 20261119; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const se = (c, n) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
const canvasTex = (w, h, draw, srgb = true) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = MAX_ISO; return t; };
const radialTex = stops => canvasTex(256, 256, (g) => { const r = g.createRadialGradient(128, 128, 0, 128, 128, 128); stops.forEach(s => r.addColorStop(...s)); g.fillStyle = r; g.fillRect(0, 0, 256, 256); });
const softDot = radialTex([[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);

const CUP_K = 0.76;
const BAND_R = 0.69;

const CUP_LIFT = 0.036;

const EA = 0.50 * CUP_K, EB = 0.64 * CUP_K, DOME = 0.180 * CUP_K;
const eggX = th => EA * Math.cos(th) * (1 + 0.13 * Math.sin(th)), eggY = th => EB * Math.sin(th);

function eggLathe(profile, closed = false, seg = 144) {
  const n = profile.length, pos = [], uv = [], idx = [];
  for (let i = 0; i < seg; i++) { const th = i / seg * Math.PI * 2, x = eggX(th), y = eggY(th); for (const [r, z] of profile) { pos.push(r * x, r * y, z); uv.push(r * x / (2 * EA) + 0.5, r * y / (2 * EB) + 0.5); } }
  const m = closed ? n : n - 1;
  for (let i = 0; i < seg; i++) { const i2 = (i + 1) % seg; for (let j = 0; j < m; j++) { const j2 = (j + 1) % n, a = i * n + j, b = i2 * n + j, c = i2 * n + j2, d = i * n + j2; idx.push(a, b, d, b, c, d); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const domeZ = (r, D = DOME, R = 1) => D * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, r / R), 2.6)), 1 / 2.6);
const domeProfile = (r0, r1, D = DOME, R = 1, dz = 0, n = 30) => Array.from({ length: n + 1 }, (_, i) => { const u0 = Math.asin(r0 / R), u1 = Math.asin(Math.min(1, r1 / R)), r = R * Math.sin(u0 + (u1 - u0) * i / n); return [r, domeZ(r, D, R) + dz]; });
const plate = (r0, r1, z0, z1) => [[r0, z1], [r1, z1], [r1, z1], [r1, z0], [r1, z0], [r0, z0], [r0, z0], [r0, z1]];
const dotTex = canvasTex(1440, 1844, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2, S = w;

  for (let k = 1; k <= 13; k++) {
    const r = S * (0.055 + k * 0.0165), a = 0.16 - k * 0.008;
    g.strokeStyle = `rgba(150,196,224,${Math.max(0.02, a)})`; g.lineWidth = S * 0.0035;
    g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  }

  for (const [ringR, cnt, rad] of [[0.30, 96, 0.0042], [0.365, 120, 0.0036], [0.425, 144, 0.0032]]) {
    for (let i = 0; i < cnt; i++) {
      const a = i / cnt * Math.PI * 2 + ringR * 7;
      g.fillStyle = `rgba(120,170,205,${0.16 + 0.10 * Math.sin(i * 0.7)})`;
      g.beginPath(); g.arc(cx + Math.cos(a) * S * ringR, cy + Math.sin(a) * S * ringR, S * rad, 0, 7); g.fill();
    }
  }

  const cap = g.createRadialGradient(cx - S * 0.02, cy - S * 0.02, S * 0.005, cx, cy, S * 0.075);
  cap.addColorStop(0, 'rgba(196,224,244,0.85)'); cap.addColorStop(0.7, 'rgba(70,108,138,0.5)'); cap.addColorStop(1, 'rgba(20,36,52,0.9)');
  g.fillStyle = cap; g.beginPath(); g.arc(cx, cy, S * 0.075, 0, 7); g.fill();

  const pitch = 0.0215, nx = Math.round(1 / pitch), ny = Math.round(1.28 / pitch);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const px = (i + 0.5) / nx - 0.5, py = ((j + 0.5) / ny - 0.5) * 1.28, r = Math.hypot(px, py + 0.02);
    let v = Math.exp(-Math.pow((r - 0.205) / 0.026, 2)) * (0.85 + 0.15 * Math.cos(Math.atan2(py, px) * 3));
    v = Math.min(1, v);
    if (v > 0.06) { g.fillStyle = `rgba(${Math.round(120 + 130 * v)},${Math.round(205 + 45 * v)},255,${v})`; g.beginPath(); g.arc((i + 0.5) / nx * w, h - (j + 0.5) / ny * h, w / nx * 0.30, 0, 7); g.fill(); }
  }
});
const circuitTex = canvasTex(1024, 1024, (g, w) => {
  g.fillStyle = '#030814'; g.fillRect(0, 0, w, w); g.lineCap = 'round';
  for (let k = 0; k < 150; k++) {
    let x = Math.round(rnd() * 64) * 16, y = Math.round(rnd() * 64) * 16; const a = 0.25 + rnd() * 0.75;
    g.strokeStyle = `rgba(${80 + rnd() * 60 | 0},${190 + rnd() * 50 | 0},255,${a})`; g.lineWidth = rnd() < 0.2 ? 3 : 1.5; g.beginPath(); g.moveTo(x, y);
    for (let s = 0; s < 4; s++) { const d = (1 + (rnd() * 6 | 0)) * 16; if (s % 2) y += rnd() < 0.5 ? d : -d; else x += rnd() < 0.5 ? d : -d; if (rnd() < 0.3) { x += 16; y += 16; } g.lineTo(x, y); }
    g.stroke(); g.fillStyle = `rgba(190,240,255,${a})`; g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill();
  }
  for (let r = 60; r < 500; r += 74) { g.strokeStyle = 'rgba(120,210,255,0.22)'; g.lineWidth = 1; g.beginPath(); g.arc(512, 512, r, 0, 7); g.stroke(); }
});
const grilleTex = canvasTex(512, 512, (g, w) => { g.fillStyle = '#8f98a3'; g.fillRect(0, 0, w, w); g.fillStyle = '#05070a'; for (let j = 0; j < 46; j++) for (let i = 0; i < 46; i++) { g.beginPath(); g.arc((i + (j % 2) * 0.5) * 11.3, j * 11.3, 3.4, 0, 7); g.fill(); } });
const fineNoise = canvasTex(256, 256, (g) => { const d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = 118 + rnd() * 20; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }, false);
fineNoise.wrapS = fineNoise.wrapT = THREE.RepeatWrapping; fineNoise.repeat.set(6, 6);
const DS = THREE.DoubleSide;
const mat = {

  pearl: new THREE.MeshPhysicalMaterial({ color: 0xdfe6ec, roughness: 0.26, metalness: 0.0, clearcoat: 1, clearcoatRoughness: 0.10, sheen: 0.4, sheenColor: 0xbfd9ff, envMapIntensity: 1.15, side: DS }),
  visor: new THREE.MeshPhysicalMaterial({ color: 0x020308, roughness: 0.04, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5, emissive: 0xffffff, emissiveMap: dotTex, emissiveIntensity: 0, side: DS }),
  oled: new THREE.MeshStandardMaterial({ color: 0x04060c, roughness: 0.3, metalness: 0.4, emissive: 0xffffff, emissiveMap: dotTex, emissiveIntensity: 1.6, side: DS }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xdfe6ee, roughness: 0.12, metalness: 1, envMapIntensity: 1.5, side: DS }),
  graphite: new THREE.MeshStandardMaterial({ color: 0x14181d, roughness: 0.42, metalness: 0.75, envMapIntensity: 1.1, side: DS }),
  soft: new THREE.MeshPhysicalMaterial({ color: 0x3c4149, roughness: 0.82, metalness: 0, sheen: 0.35, sheenRoughness: 0.6, sheenColor: 0x8fa3b8, bumpMap: fineNoise, bumpScale: 0.6, envMapIntensity: 0.5, side: DS }),
  copper: new THREE.MeshStandardMaterial({ color: 0xd08a52, roughness: 0.28, metalness: 1, envMapIntensity: 1.3 }),
  pcb: new THREE.MeshStandardMaterial({ color: 0x0a1226, roughness: 0.4, metalness: 0.5, map: circuitTex, emissive: 0x9fdcff, emissiveMap: circuitTex, emissiveIntensity: 0.5, side: DS }),
  cone: new THREE.MeshPhysicalMaterial({ color: 0x2a3340, roughness: 0.3, metalness: 0.85, clearcoat: 0.6, envMapIntensity: 1.3, side: DS }),
  grille: new THREE.MeshStandardMaterial({ map: grilleTex, color: 0x9aa4af, roughness: 0.35, metalness: 0.9, side: DS }),
  cell: new THREE.MeshPhysicalMaterial({ color: 0xc9d1da, roughness: 0.3, metalness: 0.9, clearcoat: 0.5, envMapIntensity: 1.2 }),
  glow: new THREE.MeshBasicMaterial({ color: HDR(0x66d9ff, 2.4), side: DS }),
  seam: new THREE.MeshBasicMaterial({ color: HDR(0x66d9ff, 0.2), side: DS }),
  iris: new THREE.MeshPhysicalMaterial({ color: 0x8a86ff, roughness: 0.18, metalness: 1, iridescence: 1, iridescenceIOR: 1.8, envMapIntensity: 1.6 }),
  crystal: new THREE.MeshPhysicalMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0, transparent: true, opacity: 0.03, clearcoat: 1, envMapIntensity: 0.5, depthWrite: false, side: DS }),
  obsidian: new THREE.MeshPhysicalMaterial({ color: 0x02040a, roughness: 0.10, metalness: 0.6, clearcoat: 1, envMapIntensity: 0.55, emissive: 0x9fdcff, emissiveMap: circuitTex, emissiveIntensity: 0.9 }),
};

const rig = new THREE.Group();
const parts = [];
function part(name, parent, off, meshes, opt = {}) { const g = new THREE.Group(); g.name = name; parent.add(g); meshes.forEach(m => g.add(m)); const a = Object.assign({ name, g, off: new V3(...off), k: 0, phase: parts.length * 1.7 }, opt); parts.push(a); return a; }
const M = (geo, material) => new THREE.Mesh(geo, material);
const SP = 0.72, CURL = 0.050;

const POD_X = 0.74;

const BAND = { rx: BAND_R, ry: BAND_R, y0: 0.713, a0: -0.07 * Math.PI, a1: 1.07 * Math.PI };

const jointPos = (s) => new V3(
  s * BAND.rx * Math.cos(BAND.a0) * 0.985,
  BAND.y0 + BAND.ry * Math.sin(BAND.a0) - 0.030,
  0
);

const TILT = Math.abs(BAND.a0);

const chip = (() => {
  const g = new THREE.Group(), R = 0.255, oct = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 8).rotateX(Math.PI / 2).rotateZ(Math.PI / 8);
  const base = M(oct(R, R, 0.018), mat.obsidian); base.position.z = 0.009; g.add(base);
  const rim = M(new THREE.TorusGeometry(R * 0.985, 0.011, 10, 8).rotateZ(Math.PI / 8), mat.iris); rim.position.z = 0.018; g.add(rim);
  const rim2 = M(new THREE.TorusGeometry(R * 0.70, 0.004, 8, 8).rotateZ(Math.PI / 8), mat.glow); rim2.position.z = 0.0195; g.add(rim2);
  const dieGlow = M(new THREE.BoxGeometry(0.128, 0.128, 0.004), mat.glow); dieGlow.position.z = 0.021; g.add(dieGlow);
  const die = M(new THREE.BoxGeometry(0.118, 0.118, 0.016), mat.visor.clone()); die.material.emissiveMap = null; die.material.emissive.set(0); die.position.z = 0.028; g.add(die);
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, p = M(new THREE.CylinderGeometry(0.008, 0.008, 0.03, 10).rotateX(Math.PI / 2), mat.chrome); p.position.set(Math.cos(a) * R * 0.84, Math.sin(a) * R * 0.84, 0.033); g.add(p); const t = M(new THREE.SphereGeometry(0.0065, 10, 8), mat.glow); t.position.set(p.position.x, p.position.y, 0.05); g.add(t); }
  const cap = M(oct(R * 0.74, R * 0.80, 0.03), mat.crystal); cap.position.z = 0.037; cap.renderOrder = 3; g.add(cap);
  const gyro = new THREE.Group(); g.add(gyro);
  const orb = M(new THREE.SphereGeometry(0.026, 24, 16), new THREE.MeshBasicMaterial({ color: HDR(0xbff0ff, 3) })); gyro.add(orb);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: HDR(0x55c8ff, 1.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); halo.scale.setScalar(0.24); gyro.add(halo);
  const rings = [0.105, 0.085, 0.066].map((r, i) => { const m = M(new THREE.TorusGeometry(r, 0.0032, 8, 96), i === 1 ? mat.glow : mat.chrome); gyro.add(m); return m; });
  g.position.z = 0.075;
  return { g, gyro, rings, halo, orb };
})();

function makePod(s) {

  const jp = jointPos(s);
  const pivot = new THREE.Group();
  pivot.name = 'podPivot_' + s;
  pivot.position.copy(jp);
  pivot.rotation.z = -s * TILT;
  rig.add(pivot);
  const g = new THREE.Group();
  g.name = 'pod_' + s;
  g.position.set(s * POD_X - jp.x, -jp.y + CUP_LIFT, 0);
  g.rotation.y = s * Math.PI / 2;
  pivot.add(g);
  const P = (n, d, meshes, opt) => part(`${n}_${s}`, g, [0, 0, d * SP], meshes, Object.assign({ pod: true }, opt));

  const cu = []; for (let i = 0; i < 28; i++) { const f = i / 28 * Math.PI * 2; cu.push([0.80 + 0.19 * Math.cos(f), -0.148 + 0.096 * Math.sin(f)]); }
  P('cushion', 0, [M(eggLathe(cu, true), mat.soft)]);

  const gr = M(eggLathe(plate(0, 0.86, -0.156, -0.149), true), mat.grille);

  const grRim = M(eggLathe(plate(0.84, 0.90, -0.158, -0.145), true), mat.chrome);
  P('grille', 0.24, [gr, grRim]);

  const lathe = (pts, m) => M(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 72).rotateX(-Math.PI / 2), m);
  const dMag = lathe([[0, 0.012], [0.10, 0.012], [0.112, 0.004], [0.112, -0.03], [0.14, -0.035]], mat.chrome);
  const dBasket = lathe([[0.14, -0.035], [0.20, -0.06], [0.232, -0.075], [0.232, -0.10], [0.215, -0.10]], mat.graphite);
  const dCone = lathe([[0, -0.085], [0.035, -0.092], [0.06, -0.084], [0.075, -0.10], [0.14, -0.118], [0.19, -0.112], [0.215, -0.10]], mat.cone);
  const dCoil = M(new THREE.TorusGeometry(0.068, 0.006, 10, 64), mat.copper); dCoil.position.z = -0.088;
  P('driver', 0.50, [dMag, dBasket, dCone, dCoil]);

  P('gasket', 0.78, [M(eggLathe(plate(0.915, 0.936, -0.100, -0.082), true), mat.glow)]);

  const fr = M(eggLathe(plate(0.54, 0.930, -0.05, -0.02), true), mat.graphite);
  const frLip = M(eggLathe(plate(0.54, 0.565, -0.02, -0.012), true), mat.chrome);
  P('frame', 0.98, [fr, frLip]);
  const screws = []; for (let i = 0; i < 6; i++) { const th = (i + 0.5) / 6 * Math.PI * 2, sc = M(new THREE.CylinderGeometry(0.017, 0.017, 0.012, 6).rotateX(Math.PI / 2), mat.chrome); sc.position.set(0.90 * eggX(th), 0.90 * eggY(th), -0.012); screws.push(sc); const sh = M(new THREE.CylinderGeometry(0.007, 0.007, 0.05, 8).rotateX(Math.PI / 2), mat.chrome); sh.position.set(sc.position.x, sc.position.y, -0.043); sh.visible = true; screws.push(sh); }
  screws.filter((_, i) => i % 2).forEach(m => { m.position.z = 0.012; m.scale.z = 0.5; });
  P('screws', 1.16, screws);
  const pcb = [M(eggLathe(plate(0, 0.84, 0.02, 0.031), true), mat.pcb)];
  for (let i = 0; i < 12; i++) { const th = rnd() * Math.PI * 2, r = 0.56 + rnd() * 0.2, w = 0.03 + rnd() * 0.05, b = M(new THREE.BoxGeometry(w, 0.025 + rnd() * 0.04, 0.012 + rnd() * 0.012), i % 3 ? mat.graphite : mat.chrome); b.position.set(r * eggX(th), r * eggY(th), 0.031 + b.geometry.parameters.depth / 2); pcb.push(b); }
  P('pcb', 1.34, pcb);
  let core;
  if (s > 0) core = P('core', 1.58, [chip.g], { chip: true });
  else { const sh = new THREE.Shape(), w = 0.17, h = 0.24, r = 0.05; sh.absarc(w - r, h - r, r, 0, Math.PI / 2); sh.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI); sh.absarc(-w + r, -h + r, r, Math.PI, 1.5 * Math.PI); sh.absarc(w - r, -h + r, r, 1.5 * Math.PI, 2 * Math.PI);

    const cell = M(new THREE.ExtrudeGeometry(sh, { depth: 0.045, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01, bevelSegments: 4, curveSegments: 16 }), mat.cell); cell.position.z = 0.042;
    const tab = M(new THREE.BoxGeometry(0.20, 0.012, 0.003), mat.glow); tab.position.set(0, 0.10, 0.0985); core = P('core', 1.58, [cell, tab]); }
  P('antenna', 1.80, [M(eggLathe(plate(0.80, 0.875, 0.075, 0.083), true), mat.copper), M(eggLathe(plate(0.70, 0.712, 0.075, 0.081), true), mat.chrome)]);

  const SHELL_R = 0.978, SKIRT_Z = -0.090;
  const shellP = [
    ...domeProfile(0.70, SHELL_R, DOME, SHELL_R),
    [SHELL_R, -0.040],
    [0.9760, -0.066],
    [0.9700, -0.081],
    [0.9440, SKIRT_Z],
    [0.9200, SKIRT_Z - 0.009],
    ...domeProfile(0.70, 0.912, DOME - 0.018, 0.96).reverse(),
    [0.70, domeZ(0.70)],
  ];
  P('shell', 2.06, [M(eggLathe(shellP), mat.pearl), M(eggLathe([[0.6965, domeZ(0.7) - 0.006], [0.7035, domeZ(0.7) - 0.006]]), mat.seam)]);

  P('oled', 2.44, [M(eggLathe(plate(0, 0.66, 0.074, 0.084), true), mat.oled)]);

  const visP = [...domeProfile(0, 0.697, DOME, SHELL_R, 0.0016), [0.697, domeZ(0.697, DOME, SHELL_R) - 0.0164], ...domeProfile(0, 0.697, DOME, SHELL_R, -0.018).reverse()];
  P('visor', 2.78, [M(eggLathe(visP), mat.visor)]);
  return { g, pivot, s, core };
}
const pods = [makePod(-1), makePod(1)];

function bandGeo(a0, a1, off, wFn, th, seg = 120, sides = 20) {
  const pos = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const u = i / seg, a = a0 + (a1 - a0) * u, e = Math.min(u, 1 - u) / 0.06, f = e >= 1 ? 1 : Math.sqrt(1 - (1 - e) * (1 - e));
    const cx = (BAND.rx + off) * Math.cos(a), cy = BAND.y0 + (BAND.ry + off) * Math.sin(a), w = wFn(u) * f / 2, t = th * f / 2;
    for (let j = 0; j < sides; j++) { const q = j / sides * Math.PI * 2, r = se(Math.cos(q), 3.2) * t, z = se(Math.sin(q), 3.2) * w; pos.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z); }
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < sides; j++) { const j2 = (j + 1) % sides, a = i * sides + j, b = (i + 1) * sides + j, c = (i + 1) * sides + j2, d = i * sides + j2; idx.push(a, b, d, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const bandW = u => 0.15 + 0.17 * Math.pow(Math.sin(u * Math.PI), 0.8);
const bandParts = [
  part('band_shell', rig, [0, 0.66, 0], [M(bandGeo(BAND.a0, BAND.a1, 0, bandW, 0.036), mat.pearl)]),
  part('band_spine', rig, [0, 0.38, 0], [M(bandGeo(BAND.a0 + 0.10, BAND.a1 - 0.10, -0.034, () => 0.07, 0.012), mat.chrome), M(bandGeo(BAND.a0 + 0.16, BAND.a1 - 0.16, -0.041, () => 0.012, 0.004), mat.glow)]),
  part('band_pad', rig, [0, 0.13, 0], [M(bandGeo(0.24 * Math.PI, 0.76 * Math.PI, -0.074, u => 0.20 + 0.06 * Math.sin(u * Math.PI), 0.05), mat.soft)]),
];

const joints = [-1, 1].map(s => { const j = new THREE.Group(); j.position.copy(jointPos(s)); const b = M(new THREE.SphereGeometry(0.02, 20, 14), mat.chrome); const r = M(new THREE.TorusGeometry(0.045, 0.004, 8, 48).rotateX(Math.PI / 2), mat.glow); const h = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot, color: HDR(0x55c8ff, 0.9), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); h.scale.setScalar(0.22); j.add(b, r, h); rig.add(j); return j; });
rig.traverse(o => { if (o.isMesh && o.material !== mat.glow && o.material !== mat.seam && !o.material.transparent) { o.castShadow = true; o.receiveShadow = true; } });

  chip.g.name = 'board.chip';
  rig.name = 'product';
  rig.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(rig);
  const bounds = {
    halfW: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
    top: box.max.y,
    bottom: box.min.y,
  };
  return { root: rig, mat, pods, joints, bounds, chip, parts, tilt: TILT };
}
