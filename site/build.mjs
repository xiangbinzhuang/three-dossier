#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== '--out' || !args[1]) {
  console.error('Usage: node site/build.mjs --out <empty-directory>');
  process.exit(1);
}

const out = resolve(ROOT, args[1]);
await mkdir(out, { recursive: true });
if ((await readdir(out)).length) {
  throw new Error(`Showcase output directory must be empty: ${out}`);
}

for (const product of ['sample', 'mobius-band', 'klein', 'boy-surface']) {
  execFileSync(process.execPath, [
    join(ROOT, 'tools/build.mjs'),
    '--product', product,
    '--out', join(out, product, 'index.html'),
  ], { cwd: ROOT, stdio: 'inherit' });
}

for (const asset of [
  'media/three-dossier-demo.mp4',
  'media/previews/sample.jpg',
  'media/previews/sample-exploded.jpg',
  'media/previews/mobius-band.jpg',
  'media/previews/klein-bottle.jpg',
  'media/previews/boy-surface.jpg',
]) {
  const destination = join(out, asset);
  await mkdir(dirname(destination), { recursive: true });
  await copyFile(join(ROOT, asset), destination);
}

await copyFile(join(ROOT, 'site/index.html'), join(out, 'index.html'));
console.log(`Built showcase in ${out}`);
