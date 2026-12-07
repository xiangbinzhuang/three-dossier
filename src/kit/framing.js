import * as THREE from 'three';
import { merge } from './util.js';

/**
 * 取景：算出「让产品刚好落在那块空地里」的相机距离。
 *
 * 档案页的调性靠留白，所以不按「塞满视口」取景，而是按「塞满中间那块空地」。
 * 桌面上两侧有面板、手机上上下有标题和 dock，可用区域都不是整个窗口。
 */
export function createFraming({ bounds, camera, layout, cfg = {} }) {
  const F = merge({
    /* 拆解态：零件沿轴向朝两侧铺开，宽度填充比同时从 0.44 放到 0.60 ——
       正常态那点留白是给两侧面板的，拆开之后横向本来就该占满。 */
    exK: 0.68,
    maxPush: 2.0,
    /* BASE_TY = 相机看向的 y。调小等于把镜头往产品下方压，产品在画面里就上浮。
       注意它是世界坐标：换一个尺寸差很多的产品就失准了。整幅画面上抬请优先用
       deskLift（像素口径，见 main.js 的 resize）。 */
    baseTY: -0.165,
    /* 桌面端底部仪表栏会压住产品。取景窗按「顶边 → 面板上沿」这条带子算，
       deskLift 是往上抬多少：0 = 不动，1 = 完全居中在那条带子里。 */
    deskLift: 0,
    fill: {
      mobH: 0.60, mobW: 0.86,
      deskH: 0.52, deskHShort: 0.48, deskW: 0.44, deskWWide: 0.50,
      exH: 0.10, exW: 0.10, exWWide: 0.16, shortH: 720, wideW: 1200,
    },
  }, cfg);

  const halfH = (bounds.top - bounds.bottom) / 2;
  const halfW = bounds.halfW;
  const exPush = F.maxPush * F.exK;

  /** ex = 拆解进度 0..1；返回相机距离 */
  function fitDist(ex = 0) {
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
    /* 手机上两侧没有面板了，产品可以占满宽度（拆开时收一点，零件会往外铺）。
       高度方向不能直接按窗口算：顶部标题和底部 dock 吃掉不少，真正给产品的
       只有中间那条带子，所以 fillH 乘上「带子占全高的比例」。 */
    const f = F.fill;
    const fillH = layout.m
      ? f.mobH * (layout.h > 0 ? (layout.dock - layout.head) / layout.h : 1) * (1 - f.exH * ex)
      : (window.innerHeight < f.shortH ? f.deskHShort : f.deskH) * (1 - f.exH * ex);
    const fillW = layout.m
      ? f.mobW - f.exW * ex
      : (window.innerWidth < f.wideW ? f.deskWWide : f.deskW) + f.exWWide * ex;
    const dv = halfH / (Math.tan(vFov / 2) * fillH);
    const dh = (halfW + exPush * ex) / (Math.tan(hFov / 2) * fillW);
    return Math.max(dv, dh);
  }

  return { fitDist, halfH, halfW, exK: F.exK, baseTY: F.baseTY, opts: F };
}

export function getFrameArea({ width, height, mobile, mast, controls, section, bottom, toggle }) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Framing requires a positive viewport size');
  }
  const visible = (rect) => rect && rect.width > 0 && rect.height > 0;
  const left = mobile ? 12 : mast.right + 16;
  const right = mobile ? width - 12 : Math.min(
    controls.left, visible(section) ? section.left : width,
  ) - 16;
  const top = mobile ? mast.bottom + 12 : (visible(toggle) ? toggle.bottom + 12 : 12);
  const lower = mobile ? controls.top - 8 : (visible(bottom) ? bottom.top - 12 : height - 12);

  function interval(start, end, size) {
    const minSize = Math.min(48, size * 0.5);
    const a = THREE.MathUtils.clamp(start, 0, size);
    const b = THREE.MathUtils.clamp(end, 0, size);
    if (b - a >= minSize) return [a, b, false];
    const middle = THREE.MathUtils.clamp((a + b) / 2, minSize / 2, size - minSize / 2);
    return [middle - minSize / 2, middle + minSize / 2, true];
  }

  const [x0, x1, narrow] = interval(left, right, width);
  const [y0, y1, short] = interval(top, lower, height);
  return {
    left: x0, right: x1, top: y0, bottom: y1,
    width: x1 - x0, height: y1 - y0, constrained: narrow || short,
  };
}

/**
 * 按可见网格和布局安全区取景。运动范围由槽提供采样点，拆解位移来自 parts；
 * 只在布局或模型改变时重算，不让相机逐帧追随动画。
 */
export function createAutoFraming({ product, spin, camera, layout, cfg = {}, explode = {}, rotating = false }) {
  const F = merge({
    auto: true, exK: 0.68, visualFill: 0.80, safetyFill: 0.97,
    padding: 0.06, detachPush: 0,
  }, cfg);
  for (const key of ['visualFill', 'safetyFill']) {
    if (!Number.isFinite(F[key]) || F[key] <= 0 || F[key] > 1) {
      throw new RangeError(`Invalid automatic framing ${key}`);
    }
  }
  if (!Number.isFinite(F.exK) || F.exK < 0) throw new RangeError('Invalid automatic framing exK');
  for (const key of ['padding', 'detachPush']) {
    if (!Number.isFinite(F[key]) || F[key] < 0) {
      throw new RangeError(`Invalid automatic framing ${key}`);
    }
  }

  const center = new THREE.Vector3();
  let records = [], safety = null, size = 0, ready = false;
  const parts = new Map((product.parts || []).map((part) => [part.g, part]));
  const slides = explode.slideOffsets || {};
  const explodeScale = explode.k ?? F.exK;
  const tilt = Math.sin(product.tilt || 0);
  const tyPush = explode.tyPush ?? -0.115;
  if (!Number.isFinite(explodeScale) || !Number.isFinite(tyPush)) {
    throw new RangeError('Invalid automatic framing explode settings');
  }

  function refresh() {
    spin.updateWorldMatrix(true, true);
    const inverseSpin = new THREE.Matrix4().copy(spin.matrixWorld).invert();
    const next = [];
    const box = new THREE.Box3();
    const vertex = new THREE.Vector3();

    function collect(object, current, displaced) {
      if (!object.visible || object.userData.framingIgnore) return;
      const part = parts.get(object);
      if (part) {
        if (!object.parent) throw new Error(`Framing part ${part.name} has no parent`);
        const toStage = new THREE.Matrix4().multiplyMatrices(inverseSpin, object.parent.matrixWorld);
        const linear = new THREE.Matrix3().setFromMatrix4(toStage);
        current = current.clone().add(object.position.clone().applyMatrix3(linear));
        const slide = slides[part.name];
        const offset = slide === undefined
          ? part.off.clone().multiplyScalar(explodeScale)
          : new THREE.Vector3(0, slide, 0);
        if (slide === undefined) offset.y += part.off.z * explodeScale * tilt;
        displaced = displaced.clone().add(offset.applyMatrix3(linear));
      }

      if (object.isMesh) {
        if (object.isInstancedMesh) throw new Error('Automatic framing does not support instanced meshes');
        const position = object.geometry.getAttribute('position');
        if (position?.count) {
          const toStage = new THREE.Matrix4().multiplyMatrices(inverseSpin, object.matrixWorld);
          const points = new Float32Array(position.count * 3);
          for (let i = 0; i < position.count; i++) {
            object.getVertexPosition(i, vertex).applyMatrix4(toStage).sub(current);
            if (!Number.isFinite(vertex.x) || !Number.isFinite(vertex.y) || !Number.isFinite(vertex.z)) {
              throw new RangeError(`Non-finite vertex in ${object.name || 'framing mesh'}`);
            }
            points[i * 3] = vertex.x;
            points[i * 3 + 1] = vertex.y;
            points[i * 3 + 2] = vertex.z;
            box.expandByPoint(vertex);
          }
          next.push({ points, offset: displaced });
        }
      }
      for (const child of object.children) collect(child, current, displaced);
    }

    collect(product.root, new THREE.Vector3(), new THREE.Vector3());
    if (box.isEmpty()) throw new Error('Automatic framing requires visible mesh geometry');
    const extent = box.getSize(new THREE.Vector3());
    const nextSize = Math.max(extent.x, extent.y, extent.z);
    if (!(nextSize > 0)) throw new RangeError('Automatic framing requires nonzero geometry');

    let nextSafety = null;
    if (product.framingSafety) {
      const { points, radius = 0 } = product.framingSafety;
      if (!points || !points.length || points.length % 3 || !Number.isFinite(radius) || radius < 0) {
        throw new RangeError('Invalid automatic framing safety points');
      }
      const toStage = new THREE.Matrix4().multiplyMatrices(inverseSpin, product.root.matrixWorld);
      const scale = new THREE.Vector3().setFromMatrixScale(toStage);
      const mapped = new Float32Array(points.length);
      for (let i = 0; i < points.length; i += 3) {
        vertex.fromArray(points, i).applyMatrix4(toStage);
        if (!Number.isFinite(vertex.x) || !Number.isFinite(vertex.y) || !Number.isFinite(vertex.z)) {
          throw new RangeError('Non-finite automatic framing safety point');
        }
        mapped[i] = vertex.x; mapped[i + 1] = vertex.y; mapped[i + 2] = vertex.z;
      }
      nextSafety = { points: mapped, radius: radius * Math.max(scale.x, scale.y, scale.z) };
    }

    box.getCenter(center);
    if (rotating) { center.x = 0; center.z = 0; }
    records = next;
    safety = nextSafety;
    size = nextSize;
    ready = true;
  }

  function fitDist(ex = 0, { yaw = 0, pitch = 0, spinA = 0 } = {}) {
    if (!ready || !layout.area) throw new Error('Automatic framing has not been measured');
    if (!Number.isFinite(ex) || !Number.isFinite(yaw) || !Number.isFinite(pitch) || !Number.isFinite(spinA)) {
      throw new RangeError('Invalid automatic framing state');
    }
    const area = layout.area;
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2);
    const tanH = tanV * camera.aspect;
    const visualH = tanH * area.width / layout.w * F.visualFill;
    const visualV = tanV * area.height / layout.h * F.visualFill;
    const safeH = tanH * area.width / layout.w * F.safetyFill;
    const safeV = tanV * area.height / layout.h * F.safetyFill;
    const sy = Math.sin(yaw - spinA), cy = Math.cos(yaw - spinA);
    const sp = Math.sin(pitch), cp = Math.cos(pitch);
    const targetY = center.y + tyPush * ex;
    const padding = size * F.padding + F.detachPush * ex;
    let distance = camera.near;

    // Perspective limits are d >= depth + |screen axis| / tan(limit).
    // For rotating exhibits, maximize each limit over a full turn.
    function include(x, y, z, radius, visual) {
      const dx = x - center.x, dy = y - targetY, dz = z - center.z;
      const depth = dx * sy * cp + dy * sp + dz * cy * cp;
      const horizontal = dx * cy - dz * sy;
      const vertical = -dx * sy * sp + dy * cp - dz * cy * sp;
      if (visual) {
        distance = Math.max(distance,
          depth + Math.abs(horizontal) / visualH,
          depth + Math.abs(vertical) / visualV);
      }
      if (rotating) {
        const r = Math.hypot(x, z) + radius;
        distance = Math.max(distance,
          dy * sp + radius * Math.abs(sp) + r * Math.hypot(cp, 1 / safeH),
          dy * (sp + cp / safeV) + radius * Math.abs(sp + cp / safeV)
            + r * Math.abs(cp - sp / safeV),
          dy * (sp - cp / safeV) + radius * Math.abs(sp - cp / safeV)
            + r * Math.abs(cp + sp / safeV),
          dy * sp + radius * Math.abs(sp) + r * Math.abs(cp) + camera.near);
      } else {
        distance = Math.max(distance,
          depth + Math.abs(horizontal) / safeH + radius * Math.hypot(1, 1 / safeH),
          depth + Math.abs(vertical) / safeV + radius * Math.hypot(1, 1 / safeV),
          depth + radius + camera.near);
      }
    }

    for (const record of records) {
      const { points, offset } = record;
      const ox = offset.x * ex, oy = offset.y * ex, oz = offset.z * ex;
      for (let i = 0; i < points.length; i += 3) {
        include(points[i] + ox, points[i + 1] + oy, points[i + 2] + oz, padding, true);
      }
    }
    if (safety) {
      const radius = safety.radius + size * F.padding * 0.25;
      for (let i = 0; i < safety.points.length; i += 3) {
        include(safety.points[i], safety.points[i + 1], safety.points[i + 2], radius, false);
      }
    }
    if (!Number.isFinite(distance) || distance <= 0) throw new RangeError('Invalid automatic camera distance');
    return distance * 1.02;
  }

  return {
    auto: true, refresh, fitDist, center, exK: F.exK, tyPush, opts: F,
    get baseTY() { return center.y; },
    get ready() { return ready; },
  };
}
