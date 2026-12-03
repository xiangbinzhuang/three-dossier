import * as THREE from 'three';
import { createRig, surf, topology, getTwist, HW as RIG_HW } from './rig.js';

/**
 * 扭转带 M(n) —— 行为数据。n = 1 就是莫比乌斯带。
 *
 * 这个槽把「档案页」当成一台仪器面板用：
 *   · 球沿 v(u) = vc + vh·cos(k·u) 滚，u 走到 2π 时回到同一个点；
 *     n 奇时法向取反（单侧），n 偶时法向不变（双侧）—— 对照就在同一个展台上；
 *   · 剪开实验（中线 / 三分之一）用同一套参数曲面重算，不换模型；
 *   · 底部波形喂的是真实函数（带的半扭转剖面 + 球的横向位置），不是合成正弦。
 *
 * n 是**唯一的形状参数**，规格表里边界数 / 侧数 / 可定向全部由 rig 的
 * topology(n) 推出来，不在这里手写第二套数字。
 *
 * 仿真写成 phase 的纯函数：拖时间轴、暂停、截图脚本都能贴到确定状态。
 */
const TAU = Math.PI * 2;
const DUR = 16;          // 一个完整周期：翻过去（8 s）+ 翻回来（8 s）

const GAP_OPEN = 0.010;  // 剪开后两片之间的间隙（≤ HW/3 − 球半径，球才放得下）

const TWISTS = [1, 2, 3];  // 可选的半扭转数（规格表里换算成 ½ / 1 / 1½ 圈）

/** 横向偏移的角频率：奇 n 取半周期（走一圈翻到 −v，同一点反法向），
    偶 n 取整周期（走一圈回原点，法向不变）。rig 的 pathAt 用的是同一个规则。 */
const kOf = (n) => (n % 2 === 1 ? 0.5 : 1);

/** 底部波形是**真函数**：A = 扭转剖面 z(u)/w = sin(k·u)，B = 球的横向位置 cos(k·u)。
    换 n 就换函数本身 —— 这张图不是装饰。 */
function laneSeries(n, N) {
  const k = kOf(n);
  const a = [], b = [];
  for (let i = 0; i <= N; i++) {
    const u = (TAU * 2 * i) / N;
    a.push(0.5 + 0.42 * Math.sin(k * u));
    b.push(0.5 + 0.42 * Math.cos(k * u));
  }
  return { a, b };
}

/** 半扭转数 → 「½ / 1 / 1½」 */
function turnLabel(n) {
  const w = n >> 1, h = n % 2;
  return (w ? String(w) : '') + (h ? '½' : '') || '0';
}

/* 一帧里要用到的临时量。模块级复用，别在循环里 new。 */
const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _qRoll = new THREE.Quaternion();
const _qAcc = new THREE.Quaternion();
const _s = {};
const _s2 = {};

export default {
  name: 'MÖBIUS BAND',

  qaGlobal: 'DOSSIER',

  clock: { duration: DUR, omega: 0.16 },

  views: {
    hero: { yaw: 0.58, pitch: 0.30 },
    front: { yaw: 0.0, pitch: 0.08 },
    side: { yaw: 0.34, pitch: -0.30 },   // 仰视：莫比乌斯带没有「背面」，从下面看是同一个洞
    top: { yaw: 0.0, pitch: 1.28 },
  },

  /* 全部层都不位移：这个展品的「拆解」是接触点抬升，由 init 自己算。 */
  explode: {
    slideOffsets: {},
    tyPush: 0,
    facePitch: 0.16,
  },

  framing: {
    maxPush: 0,
    baseTY: 0,
    /* 带是个大圆环，底部卡片会吃进它的下半个弧，按卡片高度抬 0.8。 */
    deskLift: 0.8,
    fill: { deskH: 0.72, deskHShort: 0.74, deskW: 0.47, mobW: 0.90, mobH: 0.74 },
  },

  /* 带现在是一条闭合实体（见 rig 的 profileOf），单面渲染就够；
     默认的米白 clay 反而会和纸底糊在一起，所以换一档中性灰。 */
  look: {
    clay: {
      color: 0x9c968a,
      roughness: 0.58,
      metalness: 0.0,
      envMapIntensity: 0.66,
    },
  },

  /* 锚点直接用参数曲面的解析点，拿到「就是这一个位置」而不是某个层的包围盒中心。
     at 是 root 局部坐标 —— surf() 已经把整带倾角算进去了。
     三点都落在默认机位朝向观众的那半圈上：这一版是「面向观众的那面」的标注，
     转到背面会按 kit 的规矩淡到 0.26。
     前四个走 kind:'joint' —— 锚点由 rig 的跟踪点给出，换扭转数时跟着曲面挪；
     只有 u = 0 的两个点（缝合线）在所有 n 下是同一个位置，用静态 at 就行。 */
  callouts: [
    { no: '01', label: 'TWIST', zh: '扭转', side: 'right', dy: -76,
      anchor: { kind: 'joint', index: 1 } },
    { no: '02', label: 'CLOSED EDGE', zh: '闭合边界', side: 'right', dy: -26,
      anchor: { kind: 'joint', index: 2 } },
    { no: '03', label: 'ROLLING BALL', zh: '贴面滚球', side: 'right', dy: 30,
      anchor: { kind: 'joint', index: 0 } },
    { no: '04', label: 'CENTER CIRCLE', zh: '中心圆', side: 'left', dy: 0,
      anchor: { kind: 'joint', index: 3 } },
    { no: '05', label: 'PARAMETER SEAM', zh: '参数缝合线', side: 'right', dy: 76,
      anchor: { kind: 'root', at: surf(0, -RIG_HW * 0.60).toArray() } },
  ],

  hud: {
    lane: {
      /* 真数据：A 是扭转剖面 z(u) = v·sin(k·u)，B 是球的横向位置 cos(k·u)。
         series 是函数不是常量 —— 换扭转数后重建时它读的是当时的 n。 */
      series(N) {
        return laneSeries(getTwist(), N);
      },
    },
    layers: ['PARAM DOMAIN', 'STRIP', 'EDGE', 'PATH', 'BALL'],
  },

  createRig,

  /* ── 运行时 ─────────────────────────────────────────────────────────── */
  init({ product, look, explode }) {
    const body = product.body;

    /* 读数面板的元素。缺哪个都不崩 —— 换一份 index.html 还能跑。 */
    const el = (id) => document.getElementById(id);
    const ui = {
      u: el('mo-u'), v: el('mo-v'), w: el('mo-w'), flip: el('mo-flip'),
      s: el('mo-s'), turns: el('mo-turns'), phi: el('mo-phi'),
      nn: el('mo-nn'), dot: el('mo-uv'),
      led: el('mo-led'), state: el('mo-state'),
    };

    let gap = 0;           // 当前间隙
    let gapTo = 0;         // 目标间隙
    let lastPhase = -1;    // 已算过滚动的相位，省得每帧重算

    /* ── M(n)：扭转数 ────────────────────────────────────────────────────
       规格表里 TWIST 那一行的值本身就是控件。这不是装饰：换 n 之后同一张
       表里的边界数 / 侧数 / 可定向会一起变，n 的奇偶分界不用一句话解释。
       所有文字都由 topology(n) 推出来 —— 这个槽里没有第二份手写的拓扑数字。 */
    const tw = {
      sel: el('twistSel'), title: el('tw-title'), kick: el('tw-kick'),
      sub: el('tw-sub'), surface: el('tw-surface'), turn: el('tw-turn'),
      edge: el('tw-edge'), sides: el('tw-sides'), genus: el('tw-genus'),
      s1: el('tw-s1'), s2: el('tw-s2'), s3: el('tw-s3'),
      mEdge: el('tw-medge'), mTurn: el('tw-mturn'),
      cover: el('tw-cover'), coverh: el('tw-coverh'), foot: el('tw-foot'),
      dom: el('tw-dom'),
      tip: { full: el('tw-tip-full'), half: el('tw-tip-half'), third: el('tw-tip-third') },
    };

    /* 剪开按钮的说明也随 n 变：莫比乌斯「剪完还是一条」，环带「剪开就是两条」——
       同一句 tooltip 说不了两种情况，写死就等于在偶数 n 上说谎。 */
    function paintTips(n) {
      const odd = n % 2 === 1;
      const tip = {
        full: odd ? '不剪：一条带、一条边、一个面' : '不剪：一条带、两条边、两个面',
        half: odd
          ? '沿中线剪：仍是一条带，长度为二、半扭转数翻倍'
          : '沿中线剪：分成两条独立的带，各自还是一圈',
        third: odd
          ? '沿三分之一剪：一条窄莫比乌斯带 + 一条两倍长的带，两者互锁'
          : '沿三分之一剪：分成三条独立的带',
      };
      for (const k of ['full', 'half', 'third']) {
        if (tw.tip[k]) tw.tip[k].title = tip[k];
      }
    }

    /** 把 n 的拓扑事实刷到页面上。 */
    function paint(n) {
      const T = topology(n);
      const one = T.odd;
      const title = one ? 'MÖBIUS BAND' : 'TWISTED ANNULUS';
      const turns = turnLabel(n);
      const turnUnit = n === 3 ? 'TURNS' : 'TURN';
      setText(tw.title, title);
      setText(tw.kick, one ? 'TOPOLOGY · NON-ORIENTABLE' : 'TOPOLOGY · ORIENTABLE');
      setText(tw.sub, `${turns} ${turnUnit} · ∂M ≅ ${one ? 'S¹' : 'S¹ ⊔ S¹'}`);
      setText(tw.surface, `${title} · M(${n})`);
      setText(tw.turn, `${turns} ${turnUnit}`);
      setText(tw.edge, T.edge);
      setText(tw.sides, one ? 'ONE' : 'TWO');
      setText(tw.genus, one ? '1 (NON-OR.)' : '0 (OR.)');
      setText(tw.s1, one ? 'ONE BOUNDARY' : 'TWO BOUNDARIES');
      setText(tw.s2, one ? 'ONE SIDE' : 'TWO SIDES');
      setText(tw.s3, one ? 'NON-ORIENTABLE' : 'ORIENTABLE');
      setText(tw.mEdge, one ? '∂M ≅ S¹' : '∂M ≅ S¹ ⊔ S¹');
      setText(tw.mTurn, `TWIST ${turnLabel(n)}`);
      setText(tw.cover, one ? 'P(u+2π,v) = P(u,−v)' : 'P(u+2π,v) = P(u,v)');
      setText(tw.coverh, one ? 'DOUBLE COVER' : 'SINGLE COVER');
      setText(tw.foot, `SHEET 01 / 01 · ${title} · M(${n}) DOSSIER`);
      document.title = `${title} · PARAMETRIC DOSSIER`;

      /* 参数域小图：v(u) = cos(k·u) 那条曲线本身就是球的横向偏移。
         映射规则与图上的框一致（x 8…168 对应 u 0…4π，y 30 ± 18）。 */
      if (tw.dom) {
        const k = kOf(n);
        let d = '';
        for (let i = 0; i <= 40; i++) {
          const u = (TAU * 2 * i) / 40;
          d += `${i ? 'L' : 'M'}${(8 + i * 4).toFixed(1)} ${(30 - 18 * Math.cos(k * u)).toFixed(1)}`;
        }
        tw.dom.setAttribute('d', d);
      }
      paintLane(n);
      paintTips(n);

      for (const b of tw.sel ? tw.sel.querySelectorAll('[data-twist]') : []) {
        b.classList.toggle('on', Number(b.dataset.twist) === n);
      }
    }

    function paintLane(n) {
      const N = 300, W = 600;
      const ser = laneSeries(n, N);
      const A = [], B = [];
      for (let i = 0; i <= N; i++) {
        const x = ((i / N) * W).toFixed(1);
        A.push(`${i ? 'L' : 'M'}${x} ${(4 + ser.a[i] * 18).toFixed(1)}`);
        B.push(`${i ? 'L' : 'M'}${x} ${(4 + ser.b[i] * 18).toFixed(1)}`);
      }
      el('waveA')?.setAttribute('d', A.join(' '));
      el('waveB')?.setAttribute('d', B.join(' '));
    }

    /* 起点法向：判「有没有翻面」全靠它 */
    const n0 = new THREE.Vector3();
    body.pathAt(0, _s);
    n0.copy(_s.n);

    /* ── 球的姿态：纯函数，从相位 0 一路积分到给定相位 ──────────────────
       滚而不滑的约束是 ω = (n × V)/r，乘上 dt 后 dt 约掉：
       转角向量 = (n × ΔC)/r —— 只跟位移有关，所以不需要逐帧累积，
       拖时间轴到任何位置都能直接算出正确的姿态。 */
    const _c1 = new THREE.Vector3();
    const _c2 = new THREE.Vector3();
    const _n1 = new THREE.Vector3();

    function rollQuat(phase) {
      const STEPS = 200;
      _qAcc.identity();
      body.pathAt(0, _s);
      _c1.copy(_s.c);
      _n1.copy(_s.n);
      for (let i = 1; i <= STEPS; i++) {
        body.pathAt((phase * i) / STEPS, _s2);
        _c2.copy(_s2.c);
        _a.copy(_c2).sub(_c1);          // ΔC
        _b.copy(_n1).cross(_a);         // 转轴 = n × ΔC
        const len = _b.length();
        if (len > 1e-9) {
          _qRoll.setFromAxisAngle(_b.divideScalar(len), len / body.BALL_R);
          _qAcc.premultiply(_qRoll);
        }
        _c1.copy(_c2);
        _n1.copy(_s2.n);
      }
      return _qAcc;
    }

    /* ── 把一帧的所有东西摆到 phase 上 ───────────────────────────────── */
    let lastTrail = -1;

    function place(phase) {
      /* 姿态先算：它和下面共用 _s/_s2 这几个临时向量 */
      if (phase !== lastPhase) {
        lastPhase = phase;
        body.ball.quaternion.copy(rollQuat(phase));
      }

      body.pathAt(phase, _s);
      const p = _s.p;
      const n = _s.n;
      const c = _s.c;

      /* 抬升（CONTACT 轴）：沿法向把球拎起来，露出接触点 */
      const lift = 0.18 * explode.k;   // 抬到约 3 倍球半径：露接触点，又不飞出取景
      body.ball.position.copy(c).addScaledVector(n, lift);

      /* 球上的「上」指针跟随法向 —— 翻面那一刻它会整体倒过来 */
      _q.setFromUnitVectors(UP, n);
      body.needle.position.copy(body.ball.position);
      body.needle.quaternion.copy(_q);

      /* 接触三件套：法向 N 与切向 T，挂在曲面上的那个点 */
      body.pathAt(phase + 0.0015, _s2);
      _t.copy(_s2.c).sub(c);
      if (_t.lengthSq() < 1e-12) _t.set(1, 0, 0);
      _t.normalize();

      body.contactFrame.position.copy(p);
      body.contactN.quaternion.setFromUnitVectors(UP, n);
      body.contactT.quaternion.setFromUnitVectors(UP, _t);
      body.contactFrame.visible = explode.k > 0.02;

      if (Math.abs(phase - lastTrail) > 0.0006 || phase < lastTrail) {
        lastTrail = phase;
        body.setTrail(phase);
      }

      /* ── 读数 ── */
      const nn = n.dot(n0);
      const flipped = nn < 0;
      const arc = body.arcAt(phase);

      /* |ω| = |V|/r，V = dC/dt */
      body.pathAt(phase + 0.002, _s2);
      _a.copy(_s2.c).sub(c).divideScalar(0.002 * DUR);
      const omega = _a.length() / body.BALL_R;

      setText(ui.u, (phase * 4).toFixed(2));
      setText(ui.v, (_s.v / body.HW).toFixed(2));
      setText(ui.w, omega.toFixed(1));
      setText(ui.flip, flipped ? '−1' : '+1');
      setText(ui.s, (arc * 100).toFixed(0));
      setText(ui.turns, (arc / (TAU * body.BALL_R)).toFixed(1));
      setText(ui.phi, (phase * 2).toFixed(2));
      setText(ui.state, flipped ? 'REVERSED' : 'SAME');
      setText(ui.nn, (nn >= 0 ? '+' : '−') + Math.abs(nn).toFixed(2));

      if (ui.led) ui.led.classList.toggle('neg', flipped);

      /* 参数域里的小圆点：横轴 u/4π（那张图的绘图区是 x 8…168、y 12…48） */
      if (ui.dot) {
        ui.dot.setAttribute('cx', (8 + phase * 160).toFixed(2));
        ui.dot.setAttribute('cy', (30 - (_s.v / body.HW) * 18).toFixed(2));
      }
    }

    function setText(node, v) {
      if (node && node.textContent !== v) node.textContent = v;
    }

    /* ── 剪开：换拓扑 → 间隙动画（顶点原地重算）→ 收住后重建边线缓存 ──── */
    let edgeDirty = false;

    function act(id) {
      if (id !== 'full' && id !== 'half' && id !== 'third') return body.cut;
      if (body.cut === id) return id;

      body.setCut(id);
      gap = body.gap;
      gapTo = id === 'full' ? 0 : GAP_OPEN;

      /* 换了几何，边线缓存全废。动画期间每帧都在挪顶点，等收住再建一次。 */
      look.invalidateEdges();
      look.refresh();
      edgeDirty = true;
      lastPhase = -1;
      lastTrail = -1;
      return id;
    }

    /* ── 换扭转数：整条几何重算，读数重贴 ─────────────────────────────── */
    function twist(n) {
      if (n === body.twist) return body.twist;
      body.setTwist(n);

      /* 几何全换了：起始法向、滚动态缓存、边线缓存都作废 */
      body.pathAt(0, _s);
      n0.copy(_s.n);
      lastPhase = -1;
      lastTrail = -1;
      gap = body.gap;
      look.invalidateEdges();
      look.refresh();
      paint(body.twist);
      return body.twist;
    }

    if (tw.sel) {
      tw.sel.addEventListener('click', (e) => {
        const b = e.target.closest?.('[data-twist]');
        if (b) twist(Number(b.dataset.twist));
      });
    }
    paint(body.twist);

    return {
      act,
      twist,

      /** dt = 0 表示「只重算、别积分」—— seek 走这条路 */
      tick(dt, t) {
        const phase = (t / DUR) % 1;

        /* 剪开动画。dt === 0 是「拖时间轴」，直接落到终态 —— 让 seek 之后
           的每一帧都可复现，不会被上一帧的缓动进度影响。 */
        if (Math.abs(gap - gapTo) > 2e-4) {
          gap = dt > 0 ? gap + (gapTo - gap) * (1 - Math.exp(-dt * 7)) : gapTo;
          body.setGap(gap);
          edgeDirty = true;
        } else if (edgeDirty) {
          edgeDirty = false;
          look.invalidateEdges();
          look.refresh();
        }

        place(phase);
      },
    };
  },
};
