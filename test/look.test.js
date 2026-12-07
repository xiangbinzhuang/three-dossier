import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createLook } from '../src/kit/look.js';
import { createTheme } from '../src/kit/theme.js';
import { createRig as createKlein } from '../src/products/klein/rig.js';
import { createRig as createBoySurface } from '../src/products/boy-surface/rig.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const run = promisify(execFile);

test('移除的网格不被材质缓存持有', async () => {
  const script = `
    import * as THREE from 'three';
    import { createLook } from './src/kit/look.js';
    const root = new THREE.Group();
    let mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    root.add(mesh);
    const look = createLook({ root });
    const reference = new WeakRef(mesh);
    root.remove(mesh);
    mesh = null;
    look.refresh();
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setImmediate(resolve));
      globalThis.gc();
      if (!reference.deref()) process.exit(0);
    }
    throw new Error('detached mesh was kept alive by the material cache');
  `;
  await run(process.execPath, ['--expose-gc', '--input-type=module', '-e', script], {
    cwd: ROOT,
    timeout: 10000,
  });
});

test('网格移除再加回后仍能恢复原材质', () => {
  const root = new THREE.Group();
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  root.add(mesh);
  const look = createLook({ root });

  look.setMode('clay');
  root.remove(mesh);
  look.refresh();
  root.add(mesh);
  look.refresh();
  assert.equal(mesh.material, look.CLAY);

  look.setMode('shaded');
  assert.equal(mesh.material, material);
});

test('X-RAY retains sparse, transformed outlines of smooth primitive meshes', () => {
  const root = new THREE.Group();
  const geometries = [
    new THREE.SphereGeometry(0.5, 32, 20),
    new THREE.CylinderGeometry(0.3, 0.3, 4, 32).rotateZ(Math.PI / 2),
    new RoundedBoxGeometry(3, 0.4, 1, 4, 0.08).rotateY(Math.PI / 4),
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-1, 0, -0.5), new THREE.Vector3(1, 0, -0.5),
      new THREE.Vector3(1, 0, 0.5), new THREE.Vector3(-1, 0, 0.5),
    ], true), 80, 0.04, 8, true),
  ];
  const meshes = geometries.map((geometry) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  root.add(...meshes);
  const preserved = new THREE.Mesh(new THREE.SphereGeometry(), new THREE.MeshBasicMaterial());
  preserved.userData.preserveAppearance = true;
  root.add(preserved);
  const original = meshes.map((mesh) => mesh.material);
  const look = createLook({ root });

  look.setMode('xray');
  for (const mesh of meshes) {
    const lines = look.edgeLines.filter((line) => line.parent === mesh);
    assert.equal(lines.length, 1);
    const positions = lines[0].geometry.getAttribute('position');
    const limit = mesh.geometry.index?.count * 2 || mesh.geometry.attributes.position.count;
    assert.ok(positions.count > 0 && positions.count < limit);
    assert.equal(mesh.layers.mask, 2);
    assert.equal(lines[0].layers.mask, 1);
    const vertices = new Set();
    const source = mesh.geometry.getAttribute('position');
    for (let i = 0; i < source.count; i++) {
      vertices.add([source.getX(i), source.getY(i), source.getZ(i)].join(','));
    }
    for (let i = 0; i < positions.count; i++) {
      assert.ok(vertices.has([positions.getX(i), positions.getY(i), positions.getZ(i)].join(',')));
    }
  }
  assert.equal(look.edgeLines.some((line) => line.parent === preserved), false);
  assert.equal(preserved.layers.mask, 1);
  const cylinderLine = look.edgeLines.find((line) => line.parent === meshes[1]);
  cylinderLine.geometry.computeBoundingBox();
  const cylinderBounds = cylinderLine.geometry.boundingBox;
  assert.ok(cylinderBounds.max.x > 1.99 && cylinderBounds.max.y < 0.31);
  const tube = meshes[3].geometry;
  const tubeLine = look.edgeLines.find((line) => line.parent === meshes[3]);
  const ring = new Set();
  for (let i = 0; i <= tube.parameters.radialSegments; i++) {
    const p = tube.attributes.position;
    ring.add([p.getX(i), p.getY(i), p.getZ(i)].join(','));
  }
  const tubePoints = tubeLine.geometry.attributes.position;
  for (let i = 0; i < tubePoints.count; i += 2) {
    const a = [tubePoints.getX(i), tubePoints.getY(i), tubePoints.getZ(i)].join(',');
    const b = [tubePoints.getX(i + 1), tubePoints.getY(i + 1), tubePoints.getZ(i + 1)].join(',');
    assert.ok(!(ring.has(a) && ring.has(b)), 'closed tube must not gain an artificial end ring');
  }

  meshes[0].position.set(2, 1, -3);
  root.updateMatrixWorld(true);
  const ballLine = look.edgeLines.find((line) => line.parent === meshes[0]);
  assert.deepEqual(ballLine.getWorldPosition(new THREE.Vector3()).toArray(), [2, 1, -3]);
  look.setMode('clay');
  assert.ok(meshes.every((mesh) => mesh.material === look.CLAY && mesh.layers.mask === 1));
  assert.ok(look.edgeLines.every((line) => !line.visible));
  look.setMode('shaded');
  assert.deepEqual(meshes.map((mesh) => mesh.material), original);
  assert.equal(preserved.layers.mask, 1);
});

test('partial spheres, cylinders and open tubes keep their actual boundary edges', () => {
  const root = new THREE.Group();
  const geometries = [
    new THREE.SphereGeometry(1, 16, 12, 0, Math.PI, 0.2, 2),
    new THREE.CylinderGeometry(0.5, 0.5, 2, 16, 1, true, 0, Math.PI),
    new THREE.TubeGeometry(new THREE.LineCurve3(
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 2, 0),
    ), 20, 0.1, 8, false),
  ];
  const meshes = geometries.map((geometry) => new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  root.add(...meshes);
  const look = createLook({ root });
  look.setMode('xray');
  const edgeKey = (p, a, b) => {
    const point = (i) => [p.getX(i), p.getY(i), p.getZ(i)].join(',');
    const x = point(a), y = point(b);
    return x < y ? `${x}|${y}` : `${y}|${x}`;
  };
  const expected = [
    [[0, 1], [12 * 17, 12 * 17 + 1], [16, 33]],
    [[0, 1], [17, 18], [16, 33]],
    [[0, 1], [20 * 9, 20 * 9 + 1]],
  ];
  meshes.forEach((mesh, i) => {
    const line = look.edgeLines.find((item) => item.parent === mesh);
    const points = line.geometry.attributes.position;
    const edges = new Set();
    for (let j = 0; j < points.count; j += 2) edges.add(edgeKey(points, j, j + 1));
    for (const [a, b] of expected[i]) assert.ok(edges.has(edgeKey(mesh.geometry.attributes.position, a, b)));
  });
});

test('parameter-grid lines track changed vertices and are rebuilt with their mesh', () => {
  const root = new THREE.Group();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, 0, 1, 0, 0, 0, 1, 0,
  ], 3));
  geometry.setIndex([0, 1, 2]);
  geometry.userData.xrayGrid = [0, 1, 1, 2];
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  root.add(mesh);
  const look = createLook({ root });

  look.setMode('xray');
  const grid = look.edgeLines.find((line) => line.material === look.GRID_MAT);
  assert.ok(grid && grid.parent === mesh);
  const points = grid.geometry.getAttribute('position');
  assert.deepEqual(Array.from(points.array), [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0]);

  geometry.attributes.position.setXYZ(1, 2, 0, 0);
  geometry.attributes.position.needsUpdate = true;
  look.syncEdges();
  assert.equal(points.getX(1), 2);
  assert.equal(points.getX(2), 2);
  assert.equal(grid.geometry.boundingSphere.center.x, 1);

  let disposed = false;
  grid.geometry.addEventListener('dispose', () => { disposed = true; });
  look.invalidateEdges();
  assert.equal(disposed, true);
  assert.equal(grid.parent, null);
  look.refresh();
  const rebuilt = look.edgeLines.find((line) => line.material === look.GRID_MAT);
  assert.notEqual(rebuilt, grid);
  assert.equal(rebuilt.geometry.attributes.position.getX(1), 2);
});

test('parameter-grid lines also follow interleaved position updates', () => {
  const data = new THREE.InterleavedBuffer(new Float32Array([
    0, 0, 0, 7, 1, 0, 0, 7, 0, 1, 0, 7,
  ]), 4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.InterleavedBufferAttribute(data, 3, 0));
  geometry.setIndex([0, 1, 2]);
  geometry.userData.xrayGrid = [0, 1];
  const root = new THREE.Group();
  root.add(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial()));
  const look = createLook({ root });
  look.setMode('xray');
  const line = look.edgeLines.find((item) => item.material === look.GRID_MAT);
  geometry.attributes.position.setXYZ(1, 3, 0, 0);
  geometry.attributes.position.needsUpdate = true;
  look.syncEdges();
  assert.equal(line.geometry.attributes.position.getX(1), 3);
});

test('invalid surface line indices fail without retaining partial X-RAY geometry', () => {
  const root = new THREE.Group();
  const geometry = new THREE.PlaneGeometry();
  geometry.userData.xrayGrid = [0, geometry.attributes.position.count];
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  root.add(mesh);
  const look = createLook({ root });
  assert.throws(() => look.setMode('xray'), /must reference pairs/);
  assert.equal(look.mode, 'shaded');
  assert.equal(look.edgeLines, null);
  assert.equal(mesh.children.length, 0);
  geometry.userData.xrayGrid = [0, 1];
  look.setMode('xray');
  assert.ok(look.edgeLines.some((line) => line.material === look.GRID_MAT));
});

test('Klein and Boy surface grids use sparse edges from the actual triangulated surfaces', () => {
  for (const [create, key] of [[createKlein, 'shell'], [createBoySurface, 'film']]) {
    const rig = create();
    const mesh = rig.body[key];
    const geometry = mesh.geometry;
    const grid = geometry.userData.xrayGrid;
    assert.ok(grid.length > 1000 && grid.length < geometry.index.count / 10);
    const vertexCount = geometry.attributes.position.count;
    const edgeKey = (a, b) => Math.min(a, b) * vertexCount + Math.max(a, b);
    const remaining = new Set();
    for (const indices of [geometry.userData.xrayEdges, grid]) {
      assert.ok(indices.length > 0);
      for (let i = 0; i < indices.length; i += 2) {
        assert.ok(indices[i] >= 0 && indices[i] < vertexCount &&
          indices[i + 1] >= 0 && indices[i + 1] < vertexCount && indices[i] !== indices[i + 1]);
        remaining.add(edgeKey(indices[i], indices[i + 1]));
      }
    }
    const triangles = geometry.index.array;
    for (let i = 0; i < triangles.length && remaining.size; i += 3) {
      const a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
      remaining.delete(edgeKey(a, b));
      remaining.delete(edgeKey(b, c));
      remaining.delete(edgeKey(c, a));
    }
    assert.equal(remaining.size, 0, 'surface grid must not invent diagonal or seam connections');
    const look = createLook({ root: rig.root });
    look.setMode('xray');
    const lines = look.edgeLines.find((line) => line.parent === mesh && line.material === look.GRID_MAT);
    assert.equal(lines.geometry.attributes.position.count, grid.length);
  }
});

test('X-RAY surface grids follow the light and dark edge palette', () => {
  const root = new THREE.Group();
  const look = createLook({ root });
  const light = () => ({ color: new THREE.Color(), intensity: 0 });
  const stage = {
    renderer: {},
    scene: {},
    lights: { hemi: { ...light(), groundColor: new THREE.Color() }, key: light(), fill: light(), rim: light(), bottom: light() },
    ground: { material: { color: new THREE.Color(), opacity: 0 } },
    dialMats: [],
    env: { dark: {}, paper: {} },
  };
  const previousDocument = globalThis.document;
  globalThis.document = { body: { dataset: {} } };
  try {
    const theme = createTheme({ stage, look });
    for (const kind of ['dark', 'paper']) {
      theme.set(kind);
      assert.equal(look.GRID_MAT.color.getHex(), look.EDGE_MAT.color.getHex());
      assert.ok(look.GRID_MAT.opacity > 0 && look.GRID_MAT.opacity < look.EDGE_MAT.opacity);
    }
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
