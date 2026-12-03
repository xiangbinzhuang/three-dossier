import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';

/**
 * 莫比乌斯带的实体不变量。
 *
 * 这个槽的几何**不是**手搭的网格，而是「解析曲面 + 体育场剖面」扫出来的实体。
 * 三条性质必须一直成立，否则屏幕上就会看到裂缝、反面、或者球浮在半空：
 *
 *   ① 闭合无边界 —— 每条边恰好被两个三角形共用。历史上「边」是另外画的管子，
 *      管子在 u = 2π 处会横跨带宽直连一条 0.34 的长弦，也就是那道错接。
 *   ② 法向朝外 —— 每个三角形的面法向与顶点法向同向。
 *   ③ 球坐在顶面上 —— 球心离中面恰好半厚 + 半径。
 *
 * rig.js 建贴图时要用 canvas，Node 里给个够用的假 canvas（不涉及任何 GPU 工作）。
 */
const ctx = new Proxy({}, { get: () => () => {} });
globalThis.document = {
  createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
};

const { createRig, surf, norm, TH, topology, getTwist } = await import('../src/products/mobius-band/rig.js');

const rig = createRig({ renderer: null });
const body = rig.body;

function meshes() {
  const out = { strip: [], rim: [] };
  rig.root.traverse((o) => {
    if (o.name === 'strip') out.strip.push(o);
    if (o.name === 'rim') out.rim.push(o);
  });
  return out;
}

const key = (p, i) => `${Math.round(p[i * 3] * 1e6)},${Math.round(p[i * 3 + 1] * 1e6)},${Math.round(p[i * 3 + 2] * 1e6)}`;

test('实体带是闭合曲面：每条边恰好被两个三角形共用', () => {
  for (const tw of [1, 2, 3])
  for (const cut of ['full', 'half', 'third']) {
    body.setTwist(tw);
    body.setCut(cut);
    const { strip, rim } = meshes();
    assert.ok(strip.length > 0 && rim.length > 0, `${cut}: 应当有带面与倒角面`);

    const count = new Map();
    const bump = (a, b) => {
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      count.set(k, (count.get(k) ?? 0) + 1);
    };
    for (const m of strip.concat(rim)) {
      const p = m.geometry.attributes.position.array;
      const idx = m.geometry.index.array;
      for (let f = 0; f < idx.length; f += 3) {
        const [a, b, c] = [key(p, idx[f]), key(p, idx[f + 1]), key(p, idx[f + 2])];
        bump(a, b); bump(b, c); bump(c, a);
      }
    }
    let open = 0, excess = 0;
    for (const n of count.values()) {
      if (n === 1) open++;
      else if (n !== 2) excess++;
    }
    assert.equal(open, 0, `n=${tw} ${cut}: 有 ${open} 条边只被一个三角形用到（曲面没闭合）`);
    assert.equal(excess, 0, `n=${tw} ${cut}: 有 ${excess} 条边被两个以上三角形共用`);
  }
  body.setTwist(1);
  body.setCut('full');
});

test('剪开的片数由 n 的奇偶决定：莫比乌斯一片剪开还是一条，环带剪开是分离的两条', () => {
  const strips = () => meshes().strip.length;
  const want = {
    1: { full: 1, half: 1, third: 2 },
    2: { full: 1, half: 2, third: 3 },
    3: { full: 1, half: 1, third: 2 },
  };
  for (const tw of [1, 2, 3]) {
    body.setTwist(tw);
    for (const cut of ['full', 'half', 'third']) {
      body.setCut(cut);
      assert.equal(strips(), want[tw][cut], `n=${tw} ${cut}: 片数不对`);
    }
  }
  body.setTwist(1);
  body.setCut('full');
});

test('拓扑事实只由 n 的奇偶决定', () => {
  const odd = topology(1), even = topology(2), odd3 = topology(3);
  assert.deepEqual([odd.boundaries, odd.sides, odd.orientable], [1, 1, false]);
  assert.deepEqual([even.boundaries, even.sides, even.orientable], [2, 2, true]);
  assert.deepEqual([odd3.boundaries, odd3.sides, odd3.orientable], [1, 1, false]);
  for (const T of [odd, even, odd3]) assert.equal(T.chi, 0, '带的 χ 恒为 0');
  assert.equal(even.turns, 1);
  assert.equal(odd3.turns, 1.5);
});

test('沿 u 走一圈：奇 n 法向取反（单侧），偶 n 法向不变（双侧）', () => {
  const v = 0.07;
  for (const tw of [1, 2, 3]) {
    body.setTwist(tw);
    for (const vv of [v, -v]) {
      const a = norm(0, vv, new THREE.Vector3());
      const b = norm(Math.PI * 2, tw % 2 === 1 ? -vv : vv, new THREE.Vector3());
      const dot = a.dot(b);
      if (tw % 2 === 1) {
        assert.ok(dot < -0.999 && dot > -1.001, `n=${tw}: 应当取反，实际 N·N = ${dot.toFixed(6)}`);
      } else {
        assert.ok(dot > 0.999, `n=${tw}: 应当不变，实际 N·N = ${dot.toFixed(6)}`);
      }
    }
  }
  body.setTwist(1);
});

test('法向处处朝外：面法向与解析顶点法向同向', () => {
  /* 逐个 n 都要查：接缝的剖面角是**由奇偶决定**的（奇 n 转 np/2，偶 n 不转），
     那条缝合带的绕向最容易翻，而闭合性检查看不出来。 */
  for (const tw of [1, 2, 3]) {
    body.setTwist(tw);
    assertWindingOutward(tw);
  }
  body.setTwist(1);
});

function assertWindingOutward(tw) {
  const { strip, rim } = meshes();
  let worst = 1;
  for (const m of strip.concat(rim)) {
    const p = m.geometry.attributes.position.array;
    const n = m.geometry.attributes.normal.array;
    const idx = m.geometry.index.array;
    const e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    const fn = new THREE.Vector3(), vn = new THREE.Vector3();
    for (let f = 0; f < idx.length; f += 3) {
      const a = idx[f], b = idx[f + 1], c = idx[f + 2];
      e1.fromArray(p, b * 3).sub(new THREE.Vector3().fromArray(p, a * 3));
      e2.fromArray(p, c * 3).sub(new THREE.Vector3().fromArray(p, a * 3));
      fn.crossVectors(e1, e2);
      if (fn.lengthSq() < 1e-18) continue;
      vn.set(n[a * 3] + n[b * 3] + n[c * 3],
        n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1],
        n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2]);
      worst = Math.min(worst, fn.normalize().dot(vn.normalize()));
    }
  }
  assert.ok(worst > 0.9, `n=${tw}: 最差一个面的法向一致度只有 ${worst.toFixed(3)}（有面翻了）`);
}

test('球坐在实体顶面上：球心离中面 = 半厚 + 半径', () => {
  const s = {};
  for (const tw of [1, 2, 3])
  for (const phase of [0, 0.13, 0.5, 0.77]) {
    body.setTwist(tw);
    body.pathAt(phase, s);
    const mid = surf(s.u, s.v, new THREE.Vector3());
    const off = s.c.clone().sub(mid).dot(s.n);
    assert.ok(Math.abs(off - (TH + body.BALL_R)) < 1e-9,
      `n=${tw} phase ${phase}: 球心偏移 ${off.toFixed(6)}，期望 ${(TH + body.BALL_R).toFixed(6)}`);
    assert.ok(Math.abs(s.p.clone().sub(mid).dot(s.n) - TH) < 1e-9, '接触点应当在顶面上');
  }
  body.setTwist(1);
  assert.equal(getTwist(), 1);
});
