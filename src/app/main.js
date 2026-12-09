/* ══════════════════════════════════════════════════════════════════════
   three-dossier · 应用装配
   ──────────────────────────────────────────────────────────────────────
   这个文件只做「接线」，不含产品知识：把 kit 按依赖顺序装起来，
   把 DOM 按钮连到 kit 的 setter 上。

   换产品 = 换掉 src/products/<name>/ 那一层（config.js + rig.js），本文件不动。

   想换产品时改下面这一行（也可以用 `npm run build -- --product <name>`，
   见 README「Swap in your own product」）：
   ────────────────────────────────────────────────────────────────────── */
import * as THREE from 'three';
import { one, all, clamp } from '../kit/util.js';
import { createRenderer, createStage } from '../kit/stage.js';
import { createAutoFraming, createFraming, getFrameArea } from '../kit/framing.js';
import { createOrbit } from '../kit/orbit.js';
import { createLook } from '../kit/look.js';
import { createExplode } from '../kit/explode.js';
import { createTheme } from '../kit/theme.js';
import { createCallouts } from '../kit/callouts.js';
import { createHud } from '../kit/hud.js';
import { createLoop } from '../kit/loop.js';
import { mountControlIcons, mountInterfaceToggle, mountPlayback } from './controls.js';

/* 产品槽。构建期由 tools/build.mjs 的 --product 选项决定（见 build.mjs）。
   下面这行 import 里的 `slot` 是**占位路径** —— 构建脚本会把它重定向到
   实际选中的产品目录（src/products/<name>/config.js）。

   为什么用重定向而不是在代码里写死：
     · 换产品不改源码 —— git diff 里不会出现与产品无关的改动
     · 只有被选中的那一个产品模块进 bundle —— 别的产品的模型文件整块丢掉，
       产物不会因为「多了一个产品槽」而白白变大
   换产品的三种方式：
     npm run build -- --product obj-demo
     npm run build -- --product obj-demo --out examples/obj-demo/dossier.html
     改 tools/build.mjs 里的 DEFAULT_PRODUCT */
import product from '../products/slot/config.js';

const productCfg = product;
const initial = productCfg.initial ?? {};
if (initial.env !== undefined && initial.env !== 'paper' && initial.env !== 'dark') {
  throw new RangeError(`Unknown initial environment: ${initial.env}`);
}
for (const key of ['orbit', 'labels']) {
  if (initial[key] !== undefined && typeof initial[key] !== 'boolean') {
    throw new TypeError(`Initial ${key} must be a boolean`);
  }
}

/* ── DOM ─────────────────────────────────────────────────────────────── */
const dom = {
  canvas: one('#gl'),
  mast: one('#mast'),
  controls: one('#controls'),
  section: one('#section'),
  bottom: one('#bottom'),
  views: one('#views'),
  modes: one('#modes'),
  envsw: one('#envsw'),
  actions: one('#actions'),
  btnExplode: one('#btn-explode'),
  btnCallouts: one('#btn-callouts'),
  play: one('#play'),
  status: one('#status'),
  lane: one('#lane'),
  labels: one('#labels'),
  leaders: one('#leaders'),
  waveA: one('#waveA'),
  waveB: one('#waveB'),
  ticks: one('#ticks'),
  stackRow: one('#stackRow'),
  timeText: one('#tn'),
  head: one('#head'),
  headDot: one('#headDot'),
  loading: one('#loading'),
};
mountControlIcons(dom.controls);

/* ── 运行时状态（唯一可变真源）─────────────────────────────────────── */
const rt = {
  t: 0, playing: true, orbit: initial.orbit ?? true, spinA: 0,
  mode: 'shaded', explode: false, labels: initial.labels ?? true,
};

/* ── 布局开关：JS 判一次，CSS 全挂 body.m ─────────────────────────────
   不要在 CSS 里另写媒体查询。两套判据一定会互相打脸 —— 曾出现 JS 认为是
   手机、CSS 认为是桌面，底部三栏与控制簇同时显示，纵向挤成一团。 */
const layout = { m: false, head: 0, dock: 0, w: 0, h: 0 };
const isNarrow = () => window.innerWidth < 760 || window.innerHeight < 520;

/* ── 渲染器 → 产品 → 舞台 ──────────────────────────────────────────────
   顺序有讲究：产品 rig 建纹理时要问 renderer 的最大各向异性，而舞台建地面要
   产品的包围盒。所以 renderer 单独先建，产品随后，舞台最后。 */
const renderer = createRenderer(dom.canvas);
const rig = productCfg.createRig({ renderer });
const B = rig.bounds;

const stage = createStage({ renderer, bounds: B });

/* 产品挂到转台上并居中：root 原点是产品自身的原点，包围盒中心才是转台中心。 */
const CY = (B.top + B.bottom) / 2;
rig.root.position.y = -CY;
rig.root.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
stage.spin.add(rig.root);

/* ── kit 实例 ────────────────────────────────────────────────────────── */
const look = createLook({ root: rig.root, opts: productCfg.look });
const framing = productCfg.framing?.auto
  ? createAutoFraming({
    product: rig, spin: stage.spin, camera: stage.camera, layout,
    cfg: productCfg.framing, explode: productCfg.explode,
    rotating: productCfg.clock.omega !== 0,
  })
  : createFraming({ bounds: B, camera: stage.camera, layout, cfg: productCfg.framing });

/* orbit 与 explode 互相引用（缩放上限要看拆解进度、拆解要改相机目标），
   用一个延后的 getter 打破循环。 */
let ex, extra;
const orbit = createOrbit({
  camera: stage.camera,
  canvas: dom.canvas,
  framing,
  presets: productCfg.views,
  initial: framing.auto ? productCfg.views.hero : undefined,
  onFreeze: () => {
    rt.orbit = false;
    dom.modes.querySelector('[data-mode="orbit"]')?.classList.remove('on');
  },
  getExK: () => (ex ? ex.k : 0),
  getExTarget: () => (ex ? ex.target : 0),
  getSpinA: () => rt.spinA,
  getInteraction: () => extra?.pointerInteraction,
});

ex = createExplode({
  product: rig,
  framing,
  orbit,
  cfg: productCfg.explode,
  getSpinA: () => rt.spinA,
  onState: (on) => {
    rt.explode = on;
    dom.btnExplode.classList.toggle('on', on);
    /* 拆解必须冻结转台：镜头刚才转到「正对产品」，转盘再自己转起来，
       说好的层序视角几秒后就走样了。收拢时不动 —— 由用户自己决定。 */
    if (on) {
      rt.orbit = false;
      dom.modes.querySelector('[data-mode="orbit"]')?.classList.remove('on');
    }
  },
});

const theme = createTheme({
  stage, look,
  onApply: (kind) => {
    all('[data-env]', dom.envsw).forEach((b) => b.classList.toggle('on', b.dataset.env === kind));
  },
});

const callouts = createCallouts({
  product: rig,
  spin: stage.spin,
  camera: stage.camera,
  layout,
  cfg: productCfg.callouts,
  dom: { labelHost: dom.labels, leaderSvg: dom.leaders },
  getSpinA: () => rt.spinA,
  getExK: () => ex.k,
  getKind: () => theme.kind,
});

const hud = createHud({ cfg: productCfg.hud, dom });

/* 产品专属运行时（面罩波纹、参数曲面上的滚球这类）。
   tick、act 和 resize 都可以不实现。 */
let initializingProduct = true;
const loop = createLoop({
  stage, orbit, explode: ex, callouts, hud,
  clock: productCfg.clock,
  runtime: rt,
  onTick: (dt, t) => extra?.tick?.(dt, t),
  onRender: look.syncEdges,
});
extra = productCfg.init?.({
  product: rig, stage, THREE, runtime: rt, explode: ex, look, dom, hud,
  seek: (time) => {
    if (initializingProduct) throw new Error('Cannot seek during product initialization');
    loop.seek(time);
  },
  setPlaying: (playing) => {
    if (initializingProduct) throw new Error('Cannot change playback during product initialization');
    setPlaying(playing);
  },
  refreshFraming: () => {
    if (initializingProduct) throw new Error('Cannot refresh framing during product initialization');
    if (!framing.auto) return;
    framing.refresh();
    orbit.reframe();
    loop.renderFrame();
  },
});
initializingProduct = false;
const playback = mountPlayback({
  play: dom.play,
  mobileHost: one('[data-transport-host]', dom.controls),
  seek: loop.seek,
});
const interfaceToggle = mountInterfaceToggle(document);

/* 槽可以在 clock.start 指定一个起始相位（0..1）：有些槽的 0 相位恰是最没有说服力
   的那一帧（悬链面像一只灯罩），一打开就该停在半途。 */
if (productCfg.clock?.start) loop.seek(productCfg.clock.start * loop.DUR);
else if (framing.auto) loop.seek(0);
if (framing.auto) framing.refresh();

/* ── 动作 ────────────────────────────────────────────────────────────── */
function setMode(m) {
  rt.mode = look.setMode(m);
  all('[data-mode]', dom.modes).forEach((b) => {
    if (b.dataset.mode === 'orbit') return;
    b.classList.toggle('on', b.dataset.mode === m);
  });
  return m;
}

function setPlaying(v) {
  rt.playing = v;
  dom.play.classList.toggle('paused', !v);
  dom.play.setAttribute('aria-label', v ? '暂停播放' : '继续播放');
  const b = dom.status?.querySelector('b');
  if (b) b.textContent = v ? 'STAND-BY · IDLE ROTATE' : 'STAND-BY · HOLD';
}

function setLabels(on) {
  rt.labels = !!on;
  callouts.setVisible(rt.labels);
  dom.btnCallouts.classList.toggle('on', rt.labels);
}

function setEnv(k) { return theme.set(k); }

/* ── 尺寸 ────────────────────────────────────────────────────────────── */
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  /* 先切类再量尺寸：dock 只在 body.m 下才存在，类没切之前量到的是桌面版控件块 */
  layout.m = isNarrow();
  document.body.classList.toggle('m', layout.m);
  layout.w = w;
  layout.h = h;
  playback.resize(layout);
  extra?.resize?.(layout);
  callouts.invalidate();          // 字号随 body.m 变了，标签宽度缓存必须作废

  renderer.setSize(w, h, false);
  stage.camera.aspect = w / h;

  let ox = w * 0.012, oy = 0;
  if (framing.auto) {
    const area = getFrameArea({
      width: w, height: h, mobile: layout.m,
      mast: dom.mast.getBoundingClientRect(),
      controls: dom.controls.getBoundingClientRect(),
      section: dom.section?.getBoundingClientRect(),
      bottom: dom.bottom?.getBoundingClientRect(),
      toggle: interfaceToggle.getBoundingClientRect(),
    });
    layout.area = area;
    layout.head = area.top;
    layout.dock = area.bottom;
    ox = (area.left + area.right - w) / 2;
    oy = (area.top + area.bottom - h) / 2;
  } else if (layout.m) {
    /* 手机：顶部标题块的下沿 ↔ 底部 dock 的上沿，中间那条才是产品能用的空地。
       把取景窗整体上移，产品才会落在带子里而不是被 dock 压住下半截。
       setViewOffset 的 y 传 −oy ⇒ 画面内容位移 +oy（向下）。 */
    const mast = dom.mast.getBoundingClientRect();
    const dock = dom.controls.getBoundingClientRect();
    layout.head = mast.bottom + 12;
    layout.dock = dock.top - 8;
    oy = (layout.head + layout.dock) / 2 - h / 2;
    ox = 0;                       // 窄屏没有左栏要让位，水平居中
  } else {
    /* 桌面：左侧标题块只占左上角，真正会压住产品的是底部那排仪表卡。
       先量出卡片的上沿，再按 framing.deskLift 把取景窗往「顶边 → 卡片上沿」
       这条带子的中心挪（0 = 不动，1 = 完全居中）。 */
    const bottom = dom.bottom?.getBoundingClientRect();
    layout.head = 0;
    layout.dock = bottom?.height ? Math.min(h, bottom.top) : h;   // 没有卡片 = 不抬
    oy = -(h - layout.dock) * 0.5 * framing.opts.deskLift;
  }
  // 产品居中偏右一点点：左侧留给标题块（桌面）
  stage.camera.setViewOffset(w, h, -ox, -oy, w, h);
  stage.camera.updateProjectionMatrix();

  if (framing.auto) {
    orbit.reframe({ immediate: true });
  } else {
    orbit.goal.dist = framing.fitDist(ex.k) * 1.02;
    if (!orbit.dragging) orbit.view.dist = orbit.goal.dist;
  }
  loop.renderFrame();
}
window.addEventListener('resize', resize);

/* ── 交互绑定 ────────────────────────────────────────────────────────── */
dom.play.addEventListener('click', () => setPlaying(!rt.playing));

dom.views.addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]');
  if (!b) return;
  all('[data-view]', dom.views).forEach((x) => x.classList.toggle('on', x === b));
  orbit.setPreset(b.dataset.view, rt.spinA);
});

dom.modes.addEventListener('click', (e) => {
  const b = e.target.closest('[data-mode]');
  if (!b) return;
  const m = b.dataset.mode;
  if (m === 'orbit') {
    rt.orbit = !rt.orbit;
    b.classList.toggle('on', rt.orbit);
    return;
  }
  setMode(m);
});

/* 槽自带的动作按钮（数学展品才有：剪开、重构这类）。按钮写在 index.html 的
   #actions 里，id 通过 config.actions 声明 —— 文案属于版面，不由 JS 生成。 */
function setAction(id) {
  rt.action = id;
  if (dom.actions) {
    all('[data-action]', dom.actions).forEach((b) => b.classList.toggle('on', b.dataset.action === id));
  }
  extra?.act?.(id);
  return id;
}
dom.actions?.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]');
  if (b) setAction(b.dataset.action);
});

dom.btnExplode.addEventListener('click', () => ex.set(!rt.explode));
dom.btnCallouts.addEventListener('click', () => setLabels(!rt.labels));
dom.envsw.addEventListener('click', (e) => {
  const b = e.target.closest('[data-env]');
  if (b) setEnv(b.dataset.env);
});

/* 时间轴拖拽 */
let scrub = false;
function scrubTo(clientX) {
  const r = dom.lane.getBoundingClientRect();
  loop.seek(clamp((clientX - r.left) / r.width, 0, 1) * loop.DUR);
}
dom.lane.addEventListener('pointerdown', (e) => {
  scrub = true; dom.lane.setPointerCapture(e.pointerId); scrubTo(e.clientX);
});
dom.lane.addEventListener('pointermove', (e) => { if (scrub) scrubTo(e.clientX); });
dom.lane.addEventListener('pointerup', () => { scrub = false; });

window.addEventListener('keydown', (e) => {
  if (e.target.closest?.('button, input, select, textarea, [contenteditable="true"]')) return;
  if (e.code === 'Space' && e.target !== playback.restart && e.target !== interfaceToggle) {
    e.preventDefault();
    setPlaying(!rt.playing);
  }
  const n = { 1: 'hero', 2: 'front', 3: 'side', 4: 'top' }[e.key];
  if (n) dom.views.querySelector(`[data-view="${n}"]`)?.click();
  if (e.key === 'e' || e.key === 'E') ex.set(!rt.explode);
  if (e.key === 'l' || e.key === 'L') setLabels(!rt.labels);
  if (e.key === 'd' || e.key === 'D') setEnv(theme.kind === 'dark' ? 'paper' : 'dark');
});

/* ── 启动 ────────────────────────────────────────────────────────────── */
hud.mount();
callouts.build();
callouts.buildLabels();
setMode('shaded');
setLabels(rt.labels);
dom.modes.querySelector('[data-mode="orbit"]')?.classList.toggle('on', rt.orbit);
/* 默认暗场；展品可指定初始环境，随后仍可随时切换。 */
setEnv(initial.env ?? 'dark');
resize();
setPlaying(true);
loop.start();
setTimeout(() => dom.loading.classList.add('gone'), 260);

/* ── QA 钩子 ───────────────────────────────────────────────────────────
   外部测试与截图脚本靠它把状态贴到确定值。 */
const QA = {
  ready: true,
  seek: (t) => loop.seek(t),
  pause: () => setPlaying(false),
  play: () => setPlaying(true),
  setMode,
  act: setAction,
  setLabels,
  setEnv,
  get env() { return theme.kind; },
  setExplode: (on) => {
    ex.set(!!on);
    orbit.flushTween();
    ex.settle();
    orbit.settle();
    loop.renderFrame();
  },
  /* 把相机 / 拆解缓动一次性贴到目标 —— 软渲染只有十几帧，
     靠 lerp 到位要等好几秒，截图才是确定性的。 */
  settle: () => {
    orbit.flushTween();
    orbit.settle();
    ex.settle();
    loop.renderFrame();
  },
  get exK() { return ex.k; },
  setView: (name) => {
    const p = productCfg.views[name];
    if (!p) return;
    orbit.jumpTo(p.yaw, p.pitch, rt.spinA);
    rt.orbit = false;
    loop.renderFrame();
  },
  /* 调试 */
  THREE, scene: stage.scene, camera: stage.camera, renderer,
  product: rig, anchors: callouts.anchors, camDir: callouts.camDir,
  layout, orbit, explode: ex, theme, look, hud,
  /* init() 交回来的那一份原样挂出来：槽自己的接口（act / twist / …）不必再在
     main.js 里各写一个转发，截图脚本按名字拿就行 */
  extra,
};
window[productCfg.qaGlobal || 'DOSSIER'] = QA;
window.DOSSIER = QA;
