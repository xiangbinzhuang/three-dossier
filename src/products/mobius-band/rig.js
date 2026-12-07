import * as THREE from 'three';
import { createGlassMaterial } from '../../kit/materials.js';

/**
 * 扭转带 M(n) —— 参数曲面 + 贴面滚球。n = 1 就是莫比乌斯带。
 *
 * 曲面（未倾斜前位于 XY 平面，环轴沿 Z）：
 *
 *   P(u,v) = ( (R + v·cos(n·u/2))·cos u , (R + v·cos(n·u/2))·sin u , v·sin(n·u/2) )
 *            u ∈ [0, 4π)   v ∈ [−w, w]
 *
 * n 是半扭转数（画面上「Twist ½ / 1 / 1½ 圈」），整个槽只有这一个形状参数。
 *
 * n 奇时这个参数化是**二重覆盖**：P(u+2π, v) = P(u, −v)。两条推论撑起整个展台：
 *
 *   ① 边界只有一条闭曲线 —— { P(u, w) : u ∈ [0, 4π) } 走两圈回到起点：
 *      前半圈在外沿、后半圈在「另一侧」的外沿，而两侧是同一侧。
 *   ② 法向不能全局定 —— N(u+2π, v) = −N(u, −v)。所以让球沿
 *      v(u) = A·cos(u/2) 走：u 到 2π 时回到同一个点，但法向整体取反。
 *      这就是「不可定向」在屏幕上的样子，不需要一句解释。
 *
 * n 偶时 P(u+2π, v) = P(u, v)：走一圈回到同一个点、法向**不变**，两条边界、
 * 两个面、可定向。同一个展台换个 n 就变成反例的对照组。
 *
 * 切线、法向都走解析式（不是逐面平均），球心 C = P + TH·N + r·N 因此处处光滑。
 *
 * 带**不是一张纸**：它是一条有厚度的实体带，两侧是半径 = 半厚的圆弧倒角
 * （见 profileOf）。剖面沿 u 扫成一个闭合曲面，所以「边」不是另外画的管子，
 * 而是实体自己的倒角面 —— 接缝处不可能再出现一段横跨带宽的错接。
 */
const TAU = Math.PI * 2;

const R = 0.52;          // 中心圆半径
export const HW = 0.17;  // 带的半宽（config 里标锚点要用同一个数）
const TILT = 0.40;       // 整带倾角：环立起来一点，默认机位才读得出半扭转
const BALL_R = 0.044;

const NU = 160;          // 每 2π 的 u 采样（4π 的片段自动加倍）

export const TH = 0.012; // 带的半厚：总厚 = 带宽的 7%，倒角半径与它相等

/* 半扭转数 n —— 这个槽唯一的形状参数。
   n 奇：单侧单边（莫比乌斯带）；n 偶：双侧双边（可定向的扭转环带）。
   surf / norm / vdir 三个解析式都读它，扫掠、轨迹、弧长表全在下游，
   所以换 n 只是「改一个数再重算」，没有第二条代码路径。 */
let TW = 1;

export const getTwist = () => TW;

/** 当前 n 的拓扑事实。DOM 读数与单元测试共用这一份，别再手写第二套数字。 */
export function topology(n = TW) {
  const odd = Math.abs(n) % 2 === 1;
  return {
    n,
    odd,
    halfTurns: n,               // 半扭转数
    turns: n / 2,               // 整圈数
    boundaries: odd ? 1 : 2,    // ∂M 的连通分支数
    sides: odd ? 1 : 2,
    orientable: !odd,
    chi: 0,                     // 带就是 [0,1]×[0,1] 粘一对边，χ 恒为 0
    edge: odd ? '1 × S¹' : '2 × S¹',
  };
}

const C = {
  edge: 0x2a2925,
  accent: 0xdf5a1e,
  mute: 0x8d897c,
};

/* ── 纹理 ─────────────────────────────────────────────────────────────── */

function canvasTex(w, h, draw, aniso) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

/** 参数网格：8×2 个单元格，横向可无缝平铺（u 走两圈时 repeat=2）。 */
function makeGridTexture(aniso) {
  return canvasTex(512, 128, (g, W, H) => {
    g.fillStyle = '#e6f2f1';
    g.fillRect(0, 0, W, H);

    /* 极淡的斜向底纹，保留参数面的方向感。 */
    g.strokeStyle = 'rgba(80,120,128,.035)';
    g.lineWidth = 1;
    for (let x = -H; x < W; x += 5) {
      g.beginPath(); g.moveTo(x, H); g.lineTo(x + H, 0); g.stroke();
    }

    const cx = W / 8, cy = H / 2;
    g.strokeStyle = 'rgba(47,86,100,.17)';
    g.lineWidth = 1;
    for (let i = 0; i < 8; i++) {
      const x = i * cx + 0.5;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    for (let j = 0; j <= 2; j++) {
      const y = j * cy + 0.5;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    /* 每 4 格一条主线：数格子就能看出 u 走了多远 */
    g.strokeStyle = 'rgba(47,86,100,.3)';
    g.lineWidth = 1.4;
    g.beginPath(); g.moveTo(0.5, 0); g.lineTo(0.5, H); g.stroke();
    g.beginPath(); g.moveTo(W / 2 + 0.5, 0); g.lineTo(W / 2 + 0.5, H); g.stroke();
  }, aniso);
}

/** 球的贴图：经线 + 一条加重子午线 + 一个箭头，转起来才看得见。 */
function makeBallTexture(aniso) {
  return canvasTex(512, 256, (g, W, H) => {
    /* 深色球：浅球贴在浅色带面上看不见。 */
    g.fillStyle = '#393630';
    g.fillRect(0, 0, W, H);

    g.strokeStyle = 'rgba(240,236,226,.16)';
    g.lineWidth = 1;
    for (let i = 0; i < 24; i++) {
      const x = (i / 24) * W;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
    }
    g.strokeStyle = 'rgba(240,236,226,.18)';
    for (let j = 1; j < 6; j++) {
      const y = (j / 6) * H;
      g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
    }

    /* 加重子午线：滚动累积的角度全靠它读 */
    g.strokeStyle = 'rgba(223,90,30,.95)';
    g.lineWidth = 7;
    g.beginPath(); g.moveTo(W * 0.25, 0); g.lineTo(W * 0.25, H); g.stroke();
    g.strokeStyle = 'rgba(240,236,226,.55)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(W * 0.75, 0); g.lineTo(W * 0.75, H); g.stroke();

    /* 极区箭头：指着「上」，翻面的时候它最先翻过来 */
    g.fillStyle = 'rgba(240,236,226,.95)';
    g.beginPath();
    g.moveTo(W * 0.5, H * 0.30);
    g.lineTo(W * 0.5 - 13, H * 0.40);
    g.lineTo(W * 0.5 + 13, H * 0.40);
    g.closePath();
    g.fill();
  }, aniso);
}

/* ── 曲面 ─────────────────────────────────────────────────────────────── */

const Q = new THREE.Quaternion().setFromEuler(new THREE.Euler(TILT, 0, 0));

/** 曲面点。out 复用，别在外面存引用。 */
export function surf(u, v, out = new THREE.Vector3()) {
  const k = TW * 0.5;
  const c = R + v * Math.cos(k * u);
  return out
    .set(c * Math.cos(u), c * Math.sin(u), v * Math.sin(k * u))
    .applyQuaternion(Q);
}

/**
 * 解析法向 ∂u × ∂v。
 * 它**不能**当「外法向」用：n 奇时沿 u 走 2π 会整体取反，这正是要演示的东西。
 */
export function norm(u, v, out = new THREE.Vector3()) {
  const k = TW * 0.5;
  const c = Math.cos(k * u), s = Math.sin(k * u);
  const rr = R + v * c;
  const vx = c * Math.cos(u), vy = c * Math.sin(u), vz = s;          // ∂v
  const ux = -k * v * s * Math.cos(u) - rr * Math.sin(u);            // ∂u
  const uy = -k * v * s * Math.sin(u) + rr * Math.cos(u);
  const uz = k * v * c;
  return out
    .set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    .normalize()
    .applyQuaternion(Q);
}

/**
 * ∂v 方向（单位向量，解析式）。它和 norm() 的 N 一起张成剖面平面，
 * 剖面的 (dv, dn) 就落在这个基里：(∂v, N) 且 ∂v × N = ∂u。
 */
export function vdir(u, out = new THREE.Vector3()) {
  const k = TW * 0.5;
  const c = Math.cos(k * u), s = Math.sin(k * u);
  return out.set(c * Math.cos(u), c * Math.sin(u), s).applyQuaternion(Q);
}

/* ── 剖面：有厚度的「体育场形」─────────────────────────────────────────
   上下两个平面 + 两端半径 = 半厚的圆弧倒角。C¹ 连续 —— 倒角与平面相切，
   所以磨光金属的边上不会看到折线。

   每个点带三样东西：
     dv / dn  —— 沿 ∂v、沿解析法向的偏移（世界尺度）
     px / py  —— 该点的**外法向**在 (∂v, N) 基里的分量
   绕行方向决定法向朝外：上表面 x0→x1、右倒角 +90°→−90°、下表面 x1→x0、
   左倒角 −90°→−270°。这个顺序配合下面的三角形绕向，法向处处朝外。 */
function profileOf(v0, v1) {
  const t = TH;
  const vc = (v0 + v1) * 0.5;
  /* 剪得极窄时也要留得下两个半圆，否则 x0 / x1 会交叉、剖面自交 */
  const half = Math.max((v1 - v0) * 0.5, t * 1.02);
  const x0 = vc - half + t;      // 左倒角圆心
  const x1 = vc + half - t;      // 右倒角圆心
  const NS = 6;                  // 每个平面的分段
  const NC = 10;                 // 每个倒角的分段（取偶数：要和 j + np/2 对齐）

  const pts = [];
  const add = (dv, dn, px, py) => pts.push({ dv, dn, px, py });

  for (let i = 0; i <= NS; i++) add(x0 + ((x1 - x0) * i) / NS, t, 0, 1);
  for (let m = 1; m < NC; m++) {
    const a = Math.PI / 2 - (Math.PI * m) / NC;
    add(x1 + t * Math.cos(a), t * Math.sin(a), Math.cos(a), Math.sin(a));
  }
  for (let i = 0; i <= NS; i++) add(x1 + ((x0 - x1) * i) / NS, -t, 0, -1);
  for (let m = 1; m < NC; m++) {
    const a = -Math.PI / 2 - (Math.PI * m) / NC;
    add(x0 + t * Math.cos(a), t * Math.sin(a), Math.cos(a), Math.sin(a));
  }

  const np = pts.length;
  /* 段 j = pts[j] → pts[j+1]。两端落在同一个平面上的段贴图纸，其余是金属倒角。
     段的分类只跟剖面形状有关，跟 v 边界无关 —— 剪窄了也不会变。 */
  const segFlat = [];
  for (let j = 0; j < np; j++) {
    const a = pts[j], b = pts[(j + 1) % np];
    segFlat.push(
      (Math.abs(a.dn - t) < 1e-9 && Math.abs(b.dn - t) < 1e-9) ||
      (Math.abs(a.dn + t) < 1e-9 && Math.abs(b.dn + t) < 1e-9),
    );
  }
  return { pts, segFlat, np };
}

/* ── 一片实体带（可含剪开间隙）───────────────────────────────────────────
   u 的范围决定「走几圈」：整带 2π，剪开后留存的片子 4π（多走一圈才回到自己）。
   v 的范围随时可改 —— 剪开动画就是把它往里收，顶点原地重算，拓扑不变。

   顶点铺成 nu × np 的网格，u 方向**首尾焊接**（不复制接缝行）：
     · uMax = 4π：P(u+4π, v) = P(u, v)、N 也回到自己 —— 剖面原样接回（位移 0）；
     · uMax = 2π 且 n 奇：P(u+2π, v) = P(u, −v)、N 取反 —— 剖面绕 v=0 点反射，
       而体育场剖面对点反射对称（j ↔ j + np/2），所以接缝是「剖面角转 π」；
     · uMax = 2π 且 n 偶：P(u+2π, v) = P(u, v) —— 又是原样接回（位移 0）。
   法向是解析式算的，同一个 3D 点两次都算出同一个法向，接缝既没裂缝也没明暗折线。 */
function makeSolid(uMax, mats) {
  const nu = Math.round(NU * (uMax / TAU));
  const proto = profileOf(-HW, HW);
  const np = proto.np;
  const segFlat = proto.segFlat;
  const nVert = nu * np;
  const shift = Math.abs(uMax - TAU) < 1e-6 && TW % 2 === 1 ? np / 2 : 0;

  /* 平面段进「带」，倒角段进「边」。两个网格顶点位置完全相同（各自复制一份），
     拼起来才是闭合实体；分开只是为了给倒角一套金属材质，
     顺带让 X-RAY 的 EdgesGeometry 还能画出这条带的轮廓线。 */
  const idxBand = [];
  const idxRim = [];
  const xrayEdges = [];
  const xrayGrid = [];
  const flatMid = Math.floor(segFlat.indexOf(false) / 2);
  for (let j = 0; j < np; j++) {
    const target = segFlat[j] ? idxBand : idxRim;
    const jn = (j + 1) % np;
    for (let i = 0; i < nu; i++) {
      const w = i === nu - 1 ? shift : 0;
      const i2 = (i + 1) % nu;
      const a = i * np + j;
      const b = i * np + jn;
      const c = i2 * np + ((j + w) % np);
      const d = i2 * np + ((jn + w) % np);
      target.push(a, c, b, b, c, d);
      if (segFlat[j]) {
        // The shared boundaries move with both meshes as the cut opens.
        if (!segFlat[(j + np - 1) % np]) xrayEdges.push(a, c);
        if (!segFlat[jn]) xrayEdges.push(b, d);
        if (i % (NU / 8) === 0) xrayGrid.push(a, b);
        if (j === flatMid || j === flatMid + np / 2) xrayGrid.push(a, c);
      }
    }
  }

  const alloc = (index) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nVert * 3), 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nVert * 3), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(nVert * 2), 2));
    geo.setIndex(index);
    return geo;
  };
  const gBand = alloc(idxBand);
  gBand.userData.xrayEdges = xrayEdges;
  gBand.userData.xrayGrid = xrayGrid;
  const gRim = alloc(idxRim);
  gRim.userData.xrayEdges = xrayEdges;
  const band = new THREE.Mesh(gBand, mats.band);
  const rim = new THREE.Mesh(gRim, mats.edge);
  band.name = 'strip';
  rim.name = 'rim';

  const pa = gBand.attributes.position.array, na = gBand.attributes.normal.array;
  const ua = gBand.attributes.uv.array;
  const pb = gRim.attributes.position.array, nb = gRim.attributes.normal.array;
  const ub = gRim.attributes.uv.array;

  const P = new THREE.Vector3();
  const N = new THREE.Vector3();
  const V = new THREE.Vector3();
  let cur = [0, 0];

  function write(v0, v1) {
    cur = [v0, v1];
    const pr = profileOf(v0, v1);
    let k = 0, t = 0;
    for (let i = 0; i < nu; i++) {
      const u = (uMax * i) / nu;
      vdir(u, V);
      for (let j = 0; j < np; j++) {
        const q = pr.pts[j];
        surf(u, q.dv, P);
        norm(u, q.dv, N);
        const x = P.x + q.dn * N.x, y = P.y + q.dn * N.y, z = P.z + q.dn * N.z;
        const nx = q.px * V.x + q.py * N.x;
        const ny = q.px * V.y + q.py * N.y;
        const nz = q.px * V.z + q.py * N.z;
        pa[k] = pb[k] = x;
        na[k] = nb[k] = nx;
        pa[k + 1] = pb[k + 1] = y;
        na[k + 1] = nb[k + 1] = ny;
        pa[k + 2] = pb[k + 2] = z;
        na[k + 2] = nb[k + 2] = nz;
        k += 3;
        ua[t] = ub[t] = u / TAU;                    // 绝对参数：走两圈就是 0..2
        ua[t + 1] = ub[t + 1] = (q.dv + HW) / (2 * HW);
        t += 2;
      }
    }
    for (const g of [gBand, gRim]) {
      g.attributes.position.needsUpdate = true;
      g.attributes.normal.needsUpdate = true;
      g.attributes.uv.needsUpdate = true;
      g.computeBoundingSphere();
    }
  }

  return {
    band, rim, write, uMax,
    get v0() { return cur[0]; },
    get v1() { return cur[1]; },
  };
}

/** 一串点 → 细管。闭合曲线用管子画才看得见（线宽是压不下去的）。 */
function tube(points, radius, mat, closed = true) {
  const curve = new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const geo = new THREE.TubeGeometry(curve, Math.min(points.length * 2, 720), radius, 6, closed);
  return new THREE.Mesh(geo, mat);
}

/* ── 主装配 ───────────────────────────────────────────────────────────── */

export function createRig({ renderer }) {
  const aniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;

  const root = new THREE.Group();
  root.name = 'mobius';
  const parts = [];

  const gridTex = makeGridTexture(aniso);
  gridTex.wrapS = THREE.RepeatWrapping;
  gridTex.wrapT = THREE.ClampToEdgeWrapping;

  const mat = {
    band: createGlassMaterial({
      map: gridTex,
      opacity: 0.72,
      roughness: 0.1,
      side: THREE.FrontSide,
      emissive: 0x46656b,
      emissiveIntensity: 0.3,
    }),
    /* 倒角就是带的两条侧边本身 —— 磨光金属，靠 stage 的程序化环境贴图出高光。
       metalness 拉满、粗糙度压低：环境里的六条灯带在倒角上变成一道会跟着转的高光，
       这才是「金属」而不是「浅灰塑料」。基色压暗一档，纸面底下的反射才不会糊成白。 */
    edge: new THREE.MeshStandardMaterial({
      color: 0x8b867d,
      roughness: 0.16,
      metalness: 1.0,
      envMapIntensity: 1.25,
    }),
    path: new THREE.MeshStandardMaterial({ color: C.mute, roughness: 0.7, metalness: 0.1 }),
    seam: new THREE.MeshStandardMaterial({ color: C.accent, roughness: 0.5, metalness: 0.15 }),
    ball: new THREE.MeshStandardMaterial({ map: makeBallTexture(aniso), roughness: 0.44, metalness: 0.05 }),
    needle: new THREE.MeshStandardMaterial({ color: C.accent, roughness: 0.4, metalness: 0.2 }),
    frameN: new THREE.MeshStandardMaterial({ color: C.accent, roughness: 0.45, metalness: 0.2 }),
    frameT: new THREE.MeshStandardMaterial({ color: C.edge, roughness: 0.45, metalness: 0.2 }),
  };

  function part(name, off, children) {
    const g = new THREE.Group();
    g.name = name;
    root.add(g);
    for (const c of children) g.add(c);
    parts.push({ name, g, off: new THREE.Vector3(...off) });
    return g;
  }

  /* ── 带（含剪开状态）─────────────────────────────────────────────── */
  const bandGroup = new THREE.Group();
  const rimGroup = new THREE.Group();
  const pathGroup = new THREE.Group();
  const trailGroup = new THREE.Group();
  let solids = [];
  let cut = 'full';       // 'full' | 'half' | 'third'
  let gap = 0;            // 剪开间隙（v 单位）

  /** 当前剪法下，球能滚的那条带的横向中心与半宽。 */
  function laneOf(kind, g) {
    if (kind === 'half') {
      const a = g * 0.5, b = HW;
      return { vc: (a + b) / 2, vh: (b - a) / 2 };
    }
    if (kind === 'third') return { vc: 0, vh: HW / 3 - g };
    return { vc: 0, vh: HW };
  }

  /** 剪法决定 uMax 与 v 边界；间隙只改 v。两处共用这一张表。
      奇 n（莫比乌斯）与偶 n（可定向环带）剪出来的**东西不一样**，这正是要演示的：
        · 奇 n 沿中线剪 → 仍然是**一条**带，长度翻倍、半扭转数翻倍；
        · 偶 n 沿中线剪 → **两条**带，各自还是一圈；三分剪同理得三条。
      uMax = 2π 能不能闭合，取决于该段末端回到自己还是回到「翻过来的自己」：
        · n 偶：P(u+2π, v) = P(u, v)，任何 v 段都在 2π 闭合，走两圈只会把同一张
          面画第二遍（重叠面 → 每条边被四个三角形共用）；
        · n 奇：只有关于 v = 0 对称的那片能在 2π 闭合（接缝处剖面转 π），
          其余必须走 4π。 */
  function specs() {
    const odd = TW % 2 === 1;
    const loop = odd ? TAU * 2 : TAU;
    const h = gap * 0.5;
    if (cut === 'full') return [[TAU, -HW + h, HW]];
    if (cut === 'half') {
      return odd
        ? [[loop, h, HW]]
        : [[TAU, -HW + h, -h], [TAU, h, HW]];
    }
    return odd
      ? [
          [TAU, -HW / 3 + gap, HW / 3 - gap],   // 中间那片：还是一条莫比乌斯带
          [loop, HW / 3 + gap, HW],             // 外侧那片：走两圈，半扭转数翻倍
        ]
      : [
          [TAU, -HW + h, -HW / 3 - h],
          [TAU, -HW / 3 + h, HW / 3 - h],
          [TAU, HW / 3 + h, HW],
        ];
  }

  let pathLine = null;
  function buildPathLine() {
    if (pathLine) { pathLine.removeFromParent(); pathLine.geometry.dispose(); }
    const P = new THREE.Vector3(), N = new THREE.Vector3();
    const pts = [];
    for (let i = 0; i <= 90; i++) {
      const u = (TAU * i) / 90;
      surf(u, 0, P);
      norm(u, 0, N);
      pts.push(P.clone().addScaledVector(N, TH + 0.0032));
    }
    pathLine = tube(pts, 0.0026, mat.path, false);
    pathGroup.add(pathLine);
  }

  /* 球的轨迹（真正跑的那条，随剪法改） */
  const TRAIL_N = 320;
  let trail = null;
  function buildTrail() {
    if (trail) { trail.removeFromParent(); trail.geometry.dispose(); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((TRAIL_N + 1) * 3), 3));
    geo.setDrawRange(0, 0);
    trail = new THREE.Line(geo, new THREE.LineBasicMaterial({
      color: C.accent, transparent: true, opacity: 0.8,
    }));
    trailGroup.add(trail);
  }

  /** 按当前剪法重建几何。剪法是离散动作，只有它会换拓扑。 */
  function rebuildBand() {
    for (const s of solids) {
      s.band.removeFromParent(); s.band.geometry.dispose();
      s.rim.removeFromParent(); s.rim.geometry.dispose();
    }
    solids = [];
    for (const [uMax, v0, v1] of specs()) {
      const s = makeSolid(uMax, mat);
      s.write(v0, v1);
      bandGroup.add(s.band);
      rimGroup.add(s.rim);
      solids.push(s);
    }
    buildPathLine();
    buildTrail();
    placeMarks();
  }

  /* ── 接缝：u=0 处把带粘起来的那条线（走顶面，不跨到倒角上）────────── */
  const P0 = new THREE.Vector3(), N0 = new THREE.Vector3();
  const seamPts = [];
  for (let j = 0; j <= 24; j++) {
    const v = (-HW + TH) + ((2 * HW - 2 * TH) * j) / 24;
    surf(0, v, P0);
    norm(0, v, N0);
    seamPts.push(P0.clone().addScaledVector(N0, TH + 0.0032));
  }
  const seamMesh = tube(seamPts, 0.0024, mat.seam, false);

  /* ── 跟踪点：钉在参数曲面上的几个位置 ────────────────────────────────
     标注（callouts）拿它们当活锚点。换 n 时参数曲面整个变了，这些点在
     重建时重新解析求值；标注每帧读世界坐标，所以自己就跟上了，不用 rebuild。 */
  const MARKS = [[0, HW * 0.72], [1.0, HW], [1.75, 0]];
  const marks = MARKS.map(([u, v]) => {
    const o = new THREE.Object3D();
    o.position.copy(surf(u, v));
    root.add(o);
    return { o, u, v };
  });
  function placeMarks() {
    for (const m of marks) m.o.position.copy(surf(m.u, m.v));
  }

  /* ── 球 + 法向指针 ───────────────────────────────────────────────── */
  const ball = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 40, 28), mat.ball);

  const needleLen = 0.085;
  const needleGeo = new THREE.CylinderGeometry(0.0022, 0.0022, needleLen, 8);
  needleGeo.translate(0, needleLen / 2 + BALL_R, 0);
  const needle = new THREE.Mesh(needleGeo, mat.needle);
  const needleTip = new THREE.Mesh(new THREE.ConeGeometry(0.0082, 0.022, 12), mat.needle);
  needleTip.position.y = needleLen + BALL_R - 0.011;
  const needleGroup = new THREE.Group();
  needleGroup.add(needle, needleTip);

  /* 接触三件套：法向 N（橙）、切向 T（墨） */
  function rod(len, r, m) {
    const g = new THREE.CylinderGeometry(r, r, len, 6);
    g.translate(0, len / 2, 0);
    return new THREE.Mesh(g, m);
  }
  const contactN = rod(0.11, 0.0020, mat.frameN);
  const contactT = rod(0.09, 0.0017, mat.frameT);
  const contactFrame = new THREE.Group();
  contactFrame.add(contactN, contactT);
  contactFrame.visible = false;

  part('band', [0, 0, 0], [bandGroup]);
  part('edge', [0, 0, 0], [rimGroup]);
  part('path', [0, 0, 0], [pathGroup, trailGroup]);
  part('seam', [0, 0, 0], [seamMesh]);
  part('ball', [0, 0, 0], [ball, needleGroup, contactFrame]);

  rebuildBand();

  /* ── 球的轨迹：v(u) = vc + vh·cos(k·u) ───────────────────────────────
     k 取多少由 n 定，目标是「走一圈回到同一个点」：
       · n 奇：P(u+2π, −v) = P(u, v)，所以横向偏移取半个周期 —— u 到 2π 时
         v 从 +vh 换到 −vh，落在同一个点，法向取反；
       · n 偶：P(u+2π, v) = P(u, v)，横向偏移取整周期 —— u 到 2π 时回到
         原点，法向**不变**。
     两种走法在 phase = 0.5 都回到起点，N·N₀ 一个 −1 一个 +1，对照摆在眼前。 */
  const AMB = 1.12 * BALL_R;   // 球心离边沿的余量

  function lane() {
    const L = laneOf(cut, gap);
    const vh = Math.max(L.vh - AMB, L.vh * 0.28);
    return { vc: L.vc, vh };
  }

  /** phase ∈ [0,1) → 轨迹上的一个状态。0.5 就是「回到起点」。
   *  p 是**顶面**上的点（沿法向抬 TH）——球坐在实体带的上表面，不是中面上。 */
  function pathAt(phase, out = {}) {
    const L = lane();
    const u = TAU * 2 * phase;
    const k = TW % 2 === 1 ? 0.5 : 1;
    const v = L.vc + L.vh * Math.cos(k * u);
    const p = out.p || (out.p = new THREE.Vector3());
    const n = out.n || (out.n = new THREE.Vector3());
    const c = out.c || (out.c = new THREE.Vector3());
    surf(u, v, p);
    norm(u, v, n);
    p.addScaledVector(n, TH);
    c.copy(p).addScaledVector(n, BALL_R);
    out.u = u;
    out.v = v;
    return out;
  }

  /* 弧长表：读数用的 s、圈数都由它插值，seek 到任意处都对得上 */
  const ARC_N = 480;
  let arc = [0];
  let arcTotal = 1;
  function buildArc() {
    const A = {}, B = {};
    arc = [0];
    let s = 0;
    pathAt(0, A);
    const prev = A.c.clone();
    for (let i = 1; i <= ARC_N; i++) {
      pathAt(i / ARC_N, B);
      s += prev.distanceTo(B.c);
      arc.push(s);
      prev.copy(B.c);
    }
    arcTotal = s || 1;
  }

  function arcAt(phase) {
    const x = Math.max(0, Math.min(1, phase)) * ARC_N;
    const i = Math.min(ARC_N - 1, Math.floor(x));
    return arc[i] + (arc[i + 1] - arc[i]) * (x - i);
  }

  buildArc();

  /* ── 包围盒 ────────────────────────────────────────────────────────── */
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const bounds = {
    top: box.max.y,
    bottom: box.min.y,
    halfW: Math.max(Math.abs(box.min.x), Math.abs(box.max.x)),
  };

  root.traverse((o) => {
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });

  /* ── 对外接口：config 的 init 只用这些 ───────────────────────────── */
  const body = {
    BALL_R, HW, R, TH,
    get cut() { return cut; },
    get gap() { return gap; },
    /** 剪法：'full' | 'half' | 'third'。换拓扑，调用方负责 refresh look。 */
    setCut(kind) {
      if (kind === cut) return cut;
      cut = kind;
      gap = kind === 'full' ? 0 : 0.0015;
      rebuildBand();
      buildArc();
      return cut;
    },
    get twist() { return TW; },
    /** 换半扭转数：整条几何链重算（扫掠、接缝、轨迹线、弧长表）。
     *  求拓扑事实用 rig 里导出的 topology(n)，这里不返回第二套数字。 */
    setTwist(n) {
      const m = Math.max(1, Math.min(6, Math.round(n) || 1));
      if (m === TW) return TW;
      TW = m;
      rebuildBand();
      buildArc();
      /* 极值只跟 R / HW / TH 有关，换 n 其实几乎不动；重算只是为了不留过期缓存 */
      root.updateMatrixWorld(true);
      const box2 = new THREE.Box3().setFromObject(root);
      bounds.top = box2.max.y;
      bounds.bottom = box2.min.y;
      bounds.halfW = Math.max(Math.abs(box2.min.x), Math.abs(box2.max.x));
      return TW;
    },
    /** 间隙：剪开动画每帧往里收，顶点原地重算（拓扑不变，不用重建）。 */
    setGap(g) {
      gap = Math.max(0, Math.min(g, HW / 3 - 0.012));
      const spec = specs();
      solids.forEach((s, i) => {
        if (!spec[i]) return;
        s.write(spec[i][1], spec[i][2]);
      });
    },
    lane,
    pathAt,
    arcAt,
    get arcTotal() { return arcTotal; },
    ball,
    needle: needleGroup,
    contactFrame,
    contactN,
    contactT,
    trail,
    TRAIL_N,
    /** 轨迹线：跟着 phase 长出来，纯函数式的，拖时间轴能立刻对齐 */
    setTrail(phase) {
      const arr = trail.geometry.attributes.position.array;
      const st = {};
      for (let i = 0; i <= TRAIL_N; i++) {
        pathAt((phase * i) / TRAIL_N, st);
        arr[i * 3] = st.p.x;
        arr[i * 3 + 1] = st.p.y;
        arr[i * 3 + 2] = st.p.z;
      }
      trail.geometry.attributes.position.needsUpdate = true;
      trail.geometry.setDrawRange(0, Math.round(phase * TRAIL_N));
    },
  };

    /* joints 是标注可以追的「活锚点」——callouts 每帧取 world position。
     球一直在动，用零件组的包围盒中心当锚点会永远指在球台上，所以把球本身交出去。
     后三个是钉在参数曲面上的跟踪点（换 n 时由 placeMarks 挪位）。 */
  return { root, bounds, parts, joints: [ball, ...marks.map((m) => m.o)], mat, body };
}
