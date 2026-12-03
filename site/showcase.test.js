import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'site', 'build.mjs');

async function filesIn(dir, prefix = '') {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await filesIn(join(dir, entry.name), name));
    else files.push(name);
  }
  return files.sort();
}

test('showcase builds only the public exhibits and linked media', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-showcase-'));
  const out = join(tmp, 'site');
  try {
    await run(process.execPath, [SCRIPT, '--out', out], { cwd: ROOT });
    assert.deepEqual(await filesIn(out), [
      'boy-surface/index.html',
      'index.html',
      'klein/index.html',
      'media/previews/boy-surface.jpg',
      'media/previews/klein-bottle.jpg',
      'media/previews/mobius-band.jpg',
      'media/previews/sample-exploded.jpg',
      'media/previews/sample.jpg',
      'media/three-dossier-demo.mp4',
      'mobius-band/index.html',
      'sample/index.html',
    ]);

    const home = await readFile(join(out, 'index.html'), 'utf8');
    for (const [product, title] of [
      ['sample', 'SAMPLE · TECHNICAL DOSSIER'],
      ['mobius-band', 'MÖBIUS BAND · PARAMETRIC DOSSIER'],
      ['klein', 'KLEIN BOTTLE · FIGURE-8 IMMERSION'],
      ['boy-surface', "BOY'S SURFACE · PARAMETRIC DOSSIER"],
    ]) {
      assert.ok(home.includes(`href="${product}/"`), `missing gallery link for ${product}`);
      const html = await readFile(join(out, product, 'index.html'), 'utf8');
      assert.ok(html.includes(`<title>${title}</title>`), `incorrect product at ${product}/`);
      assert.doesNotMatch(html, /\b(?:src|href)\s*=\s*["'](?:https?:)?\/\//i);
    }
    assert.ok(home.includes('src="media/three-dossier-demo.mp4"'));
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('showcase refuses a non-empty output directory', async () => {
  const out = await mkdtemp(join(tmpdir(), 'dossier-showcase-nonempty-'));
  try {
    await writeFile(join(out, 'keep.txt'), 'existing data');
    await assert.rejects(
      run(process.execPath, [SCRIPT, '--out', out], { cwd: ROOT }),
      (error) => {
        assert.match(error.stderr, /output directory must be empty/);
        return true;
      },
    );
    assert.deepEqual(await readdir(out), ['keep.txt']);
    assert.equal(await readFile(join(out, 'keep.txt'), 'utf8'), 'existing data');
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
