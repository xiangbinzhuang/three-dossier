import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { createLook } from '../src/kit/look.js';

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
