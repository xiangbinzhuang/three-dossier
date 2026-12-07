import * as THREE from 'three';
import { merge } from './util.js';

function primitiveEdges(geometry) {
  const p = geometry.parameters;
  const position = geometry.getAttribute('position');
  const indices = [];
  const add = (a, b) => {
    const dx = position.getX(a) - position.getX(b);
    const dy = position.getY(a) - position.getY(b);
    const dz = position.getZ(a) - position.getZ(b);
    if (dx * dx + dy * dy + dz * dz > 1e-20) indices.push(a, b);
  };
  const columns = (segments, count, includeEnd) => {
    const selected = new Set();
    const n = Math.min(segments, count);
    for (let i = 0; i < n; i++) selected.add(Math.round(i * segments / n));
    if (includeEnd) selected.add(segments);
    return selected;
  };

  if (geometry.type === 'SphereGeometry') {
    const width = Math.max(3, Math.floor(p.widthSegments));
    const height = Math.max(2, Math.floor(p.heightSegments));
    const stride = width + 1;
    for (const x of columns(width, 6, p.phiLength < Math.PI * 2 - 1e-6)) {
      for (let y = 0; y < height; y++) add(y * stride + x, (y + 1) * stride + x);
    }
    const rows = new Set([1, 2, 3].map((i) => Math.round(i * height / 4)));
    if (p.thetaStart > 0) rows.add(0);
    if (p.thetaStart + p.thetaLength < Math.PI - 1e-6) rows.add(height);
    for (const y of rows) {
      for (let x = 0; x < width; x++) add(y * stride + x, y * stride + x + 1);
    }
    return indices;
  }

  if (geometry.type === 'CylinderGeometry' || geometry.type === 'ConeGeometry') {
    const radial = Math.floor(p.radialSegments);
    const height = Math.floor(p.heightSegments);
    const stride = radial + 1;
    for (const x of columns(radial, 8, p.thetaLength < Math.PI * 2 - 1e-6)) {
      for (let y = 0; y < height; y++) add(y * stride + x, (y + 1) * stride + x);
    }
    for (const y of [0, height]) {
      for (let x = 0; x < radial; x++) add(y * stride + x, y * stride + x + 1);
    }
    return indices;
  }

  if (geometry.type === 'TubeGeometry') {
    const radial = p.radialSegments;
    const length = p.tubularSegments;
    const stride = radial + 1;
    for (const x of columns(radial, 4, false)) {
      for (let y = 0; y < length; y++) add(y * stride + x, (y + 1) * stride + x);
    }
    if (!p.closed) {
      for (const y of [0, length]) {
        for (let x = 0; x < radial; x++) add(y * stride + x, y * stride + x + 1);
      }
    }
    return indices;
  }

  if (geometry.type === 'RoundedBoxGeometry' && !geometry.index) {
    // Each face cell is stored as two non-indexed triangles: a,b,d and b,c,d.
    const steps = p.segments * 2 + 1;
    const seen = new Set();
    const key = (i) => [position.getX(i), position.getY(i), position.getZ(i)]
      .map((value) => Math.round(value * 1e6)).join(',');
    const boundary = (a, b) => {
      const ka = key(a), kb = key(b);
      const edge = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      if (!seen.has(edge)) { seen.add(edge); add(a, b); }
    };
    for (let face = 0; face < 6; face++) {
      for (let y = 0; y < steps; y++) {
        for (let x = 0; x < steps; x++) {
          const i = (face * steps * steps + y * steps + x) * 6;
          if (y === 0) boundary(i, i + 2);
          if (y === steps - 1) boundary(i + 1, i + 4);
          if (x === 0) boundary(i, i + 1);
          if (x === steps - 1) boundary(i + 2, i + 4);
        }
      }
    }
    return indices;
  }

  return null;
}

function indexedLines(source, indices) {
  const position = source.getAttribute('position');
  if (!position || indices.length % 2 !== 0 ||
      indices.some((i) => !Number.isInteger(i) || i < 0 || i >= position.count)) {
    throw new RangeError('X-RAY line indices must reference pairs of geometry vertices');
  }
  const geometry = new THREE.BufferGeometry();
  // An independent buffer can be disposed without invalidating the mesh's GPU buffer.
  const points = new THREE.BufferAttribute(new Float32Array(indices.length * 3), 3);
  geometry.setAttribute('position', points);
  let version = -1;
  function sync() {
    const sourceVersion = position.isInterleavedBufferAttribute ? position.data.version : position.version;
    if (version === sourceVersion) return;
    for (let i = 0; i < indices.length; i++) {
      const vertex = indices[i];
      points.setXYZ(i, position.getX(vertex), position.getY(vertex), position.getZ(vertex));
    }
    points.needsUpdate = true;
    geometry.computeBoundingSphere();
    version = sourceVersion;
  }
  sync();
  return { geometry, sync };
}

/**
 * 显示模式：SHADED / CLAY / X-RAY。
 *
 * 普通网格保留硬边，光滑基本体和指定的参数曲面改用稀疏结构线，避免密集三角网格。
 */
export function createLook({ root, opts = {} }) {
  const O = merge({
    edge: { color: 0x2e2d29, opacity: 0.62, threshold: 26 },
    clay: { color: 0xe7e2d9, roughness: 0.62, metalness: 0.0, envMapIntensity: 0.75 },
  }, opts);

  const EDGE_MAT = new THREE.LineBasicMaterial({
    color: O.edge.color, transparent: true, opacity: O.edge.opacity,
  });
  const GRID_MAT = new THREE.LineBasicMaterial({
    color: O.edge.color, transparent: true, opacity: O.edge.opacity * 0.55,
  });
  let edgeLines = null;
  let edgeUpdates = [];

  function buildEdges() {
    if (edgeLines) return edgeLines;
    edgeLines = [];
    /* 边线必须是**那个 mesh 的子对象**，不能把 matrixWorld 预烘成静态几何挂到
       转台下：那套做法一拆解就露馅 —— 实体在飞、线不动，画面里出现两套错位的轮廓；
       收拢之后拆解位置的「幽灵零件」还留在原处。挂成子对象就天然跟随旋转与拆解。 */
    const meshes = [];
    root.traverse((o) => { if (o.isMesh) meshes.push(o); });   // 先收集再挂子对象
    function attach(o, geometry, material, sync) {
      const ls = new THREE.LineSegments(geometry, material);
      ls.layers.set(0);
      ls.visible = false;
      o.add(ls);
      edgeLines.push(ls);
      if (sync) edgeUpdates.push(sync);
    }
    try {
      for (const o of meshes) {
        if (o.userData.preserveAppearance) continue;
        const customEdges = o.geometry.userData.xrayEdges;
        if (customEdges !== undefined && !Array.isArray(customEdges)) {
          throw new TypeError('X-RAY edges must be an array of vertex indices');
        }
        const indices = customEdges ?? primitiveEdges(o.geometry);
        if (indices === null) {
          const geometry = new THREE.EdgesGeometry(o.geometry, O.edge.threshold);
          if (geometry.getAttribute('position').count) attach(o, geometry, EDGE_MAT);
          else geometry.dispose();
        } else if (indices.length) {
          const lines = indexedLines(o.geometry, indices);
          attach(o, lines.geometry, EDGE_MAT, lines.sync);
        }
        const grid = o.geometry.userData.xrayGrid;
        if (grid !== undefined) {
          if (!Array.isArray(grid)) throw new TypeError('X-RAY surface grid must be an array of vertex indices');
          if (grid.length) {
            const lines = indexedLines(o.geometry, grid);
            attach(o, lines.geometry, GRID_MAT, lines.sync);
          }
        }
      }
    } catch (error) {
      invalidateEdges();
      throw error;
    }
    return edgeLines;
  }
  function setEdges(v) { if (edgeLines) for (const l of edgeLines) l.visible = v; }
  function syncEdges() { if (mode === 'xray') for (const sync of edgeUpdates) sync(); }
  function setEdgeStyle(color, opacity) {
    EDGE_MAT.color.setHex(color); EDGE_MAT.opacity = opacity;
    GRID_MAT.color.setHex(color); GRID_MAT.opacity = opacity * 0.55;
  }

  const CLAY = new THREE.MeshStandardMaterial({ ...O.clay });
  /* 换拓扑时旧网格应能回收，缓存不能持有它们的强引用。 */
  const orig = new WeakMap();
  root.traverse((o) => { if (o.isMesh) orig.set(o, o.material); });
  let mode = 'shaded';

  /** @param {'shaded'|'clay'|'xray'} m */
  function setMode(m) {
    const xray = m === 'xray';
    if (xray) buildEdges();
    mode = m;
    if (xray) { syncEdges(); setEdges(true); } else setEdges(false);
    root.traverse((o) => {
      if (!o.isMesh) return;
      /* 运行期新建的网格（参数曲面剪开后会整批换掉）还没进 orig ——
         不补登就会在 SHADED 下拿到 undefined 材质，整块消失。 */
      if (!orig.has(o)) orig.set(o, o.material);
      /* 关实体不能用 `visible = false`：three 的 projectObject 遇到 visible=false
         直接 return，整棵子树（含刚挂上去的边线）一起消失。改用 layers：
         实体扔到 layer 1（相机只看 0），边线留 0。 */
      const preserve = o.userData.preserveAppearance;
      o.layers.set(xray && !preserve ? 1 : 0);
      if (!xray || preserve) o.material = m === 'clay' && !preserve ? CLAY : orig.get(o);
    });
    return m;
  }

  /** 几何在运行期被换掉时（参数曲面剪开、重构），缓存的边线全是旧模型的坐标。
   *  丢掉重建即可 —— 当前模式由 refresh() 重新贴一遍。 */
  function invalidateEdges() {
    if (!edgeLines) return;
    for (const l of edgeLines) { l.geometry.dispose(); l.removeFromParent(); }
    edgeLines = null;
    edgeUpdates = [];
  }

  /** 重新贴一遍当前模式：新网格、新 layer、新边线都靠它归位。 */
  function refresh() { return setMode(mode); }

  return {
    setMode, setEdges, syncEdges, setEdgeStyle, invalidateEdges, refresh,
    EDGE_MAT, GRID_MAT, CLAY, orig,
    get mode() { return mode; },
    get edgeLines() { return edgeLines; },
  };
}
