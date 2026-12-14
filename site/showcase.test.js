import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
      'aura-one/index.html',
      'boy-surface/index.html',
      'chladni/index.html',
      'double-pendulum/index.html',
      'electric-circuit/index.html',
      'foucault-pendulum/index.html',
      'gyroscope/index.html',
      'index.html',
      'klein/index.html',
      'magnetic-field/index.html',
      'media/previews/aura-one-scene.jpg',
      'media/previews/boy-surface-scene.jpg',
      'media/previews/boy-surface.jpg',
      'media/previews/chladni-scene.jpg',
      'media/previews/chladni.jpg',
      'media/previews/double-pendulum-scene.jpg',
      'media/previews/double-pendulum.jpg',
      'media/previews/electric-circuit-scene.jpg',
      'media/previews/electric-circuit.jpg',
      'media/previews/foucault-pendulum-scene.jpg',
      'media/previews/foucault-pendulum.jpg',
      'media/previews/gyroscope-scene.jpg',
      'media/previews/gyroscope.jpg',
      'media/previews/klein-bottle-scene.jpg',
      'media/previews/klein-bottle.jpg',
      'media/previews/magnetic-field-scene.jpg',
      'media/previews/magnetic-field.jpg',
      'media/previews/mobius-band-scene.jpg',
      'media/previews/mobius-band.jpg',
      'media/previews/newton-cradle-scene.jpg',
      'media/previews/newton-cradle.jpg',
      'media/previews/refraction-scene.jpg',
      'media/previews/refraction.jpg',
      'media/previews/sample-exploded.jpg',
      'media/previews/sample-scene.jpg',
      'media/previews/sample.jpg',
      'media/previews/torus-knot-scene.jpg',
      'media/previews/torus-knot.jpg',
      'media/previews/wave-interference-scene.jpg',
      'media/previews/wave-interference.jpg',
      'media/three-dossier-demo.mp4',
      'mobius-band/index.html',
      'newton-cradle/index.html',
      'refraction/index.html',
      'sample/index.html',
      'torus-knot/index.html',
      'wave-interference/index.html',
    ]);

    const homePath = join(out, 'index.html');
    const home = await readFile(homePath, 'utf8');
    const homeURL = pathToFileURL(homePath);
    for (const [product, title, preview, category] of [
      ['sample', 'SAMPLE · TECHNICAL DOSSIER', 'sample', 'Product'],
      ['aura-one', 'AURA ONE · TECHNICAL DOSSIER', 'aura-one', 'Product'],
      ['mobius-band', 'MÖBIUS BAND · PARAMETRIC DOSSIER', 'mobius-band', 'Topology'],
      ['klein', 'KLEIN BOTTLE · FIGURE-8 IMMERSION', 'klein-bottle', 'Topology'],
      ['boy-surface', "BOY'S SURFACE · PARAMETRIC DOSSIER", 'boy-surface', 'Topology'],
      ['double-pendulum', 'DOUBLE PENDULUM · CHAOS STUDY', 'double-pendulum', 'Physics'],
      ['chladni', 'CHLADNI PLATE · SOUND MADE VISIBLE', 'chladni', 'Physics'],
      ['refraction', 'REFRACTION · LIGHT STUDY', 'refraction', 'Physics'],
      ['newton-cradle', "NEWTON'S CRADLE · COLLISION STUDY", 'newton-cradle', 'Physics'],
      ['foucault-pendulum', 'FOUCAULT PENDULUM · EARTH ROTATION', 'foucault-pendulum', 'Physics'],
      ['gyroscope', 'GYROSCOPE · PRECESSION &amp; NUTATION', 'gyroscope', 'Physics'],
      ['torus-knot', 'TORUS KNOT · WINDING STUDY', 'torus-knot', 'Topology'],
      ['magnetic-field', 'MAGNETIC FIELD · FIELD WORKBENCH', 'magnetic-field', 'Physics'],
      ['electric-circuit', 'ELECTRIC CIRCUIT · DC WORKBENCH', 'electric-circuit', 'Physics'],
      ['wave-interference', 'WAVE INTERFERENCE · DOUBLE SLIT', 'wave-interference', 'Physics'],
    ]) {
      const link = `${product}/index.html`;
      assert.ok(home.includes(`<a class="card" href="${link}">`), `missing gallery link for ${product}`);
      const card = home.split(`<a class="card" href="${link}">`)[1].split('</a>')[0];
      assert.ok(card.includes(`src="media/previews/${preview}-scene.jpg"`), `wrong thumbnail for ${product}`);
      assert.match(card, new RegExp(`<div class="card-heading"><h3>[^<]+</h3><span class="card-category">${category}</span></div>`));
      const html = await readFile(fileURLToPath(new URL(link, homeURL)), 'utf8');
      assert.ok(html.includes(`<title>${title}</title>`), `incorrect product at ${product}/`);
      assert.doesNotMatch(html, /\b(?:src|href)\s*=\s*["'](?:https?:)?\/\//i);
    }
    assert.ok(home.includes('Fifteen interactive studies'));
    assert.ok(home.includes('<strong>15</strong>'));
    assert.equal([...home.matchAll(/<a class="card" href="/g)].length, 15);
    const groups = [
      ['product-design', ['sample', 'aura-one']],
      ['mathematics', ['mobius-band', 'klein', 'boy-surface', 'torus-knot']],
      ['physics', ['double-pendulum', 'chladni', 'refraction', 'newton-cradle',
        'foucault-pendulum', 'gyroscope', 'magnetic-field', 'electric-circuit', 'wave-interference']],
    ];
    for (const [id, products] of groups) {
      assert.ok(home.includes(`href="#${id}"`), `missing navigation for ${id}`);
      const section = home.split(`id="${id}"`)[1].split('</div>\n        <h2 class="category-heading"')[0]
        .split('</section>')[0];
      const links = [...section.matchAll(/<a class="card" href="([^/]+)\/index\.html">/g)]
        .map(match => match[1]);
      assert.deepEqual(links, products, `incorrect exhibits in ${id}`);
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
