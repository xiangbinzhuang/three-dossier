import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, access, mkdir, symlink, cp, copyFile, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(ROOT, 'tools', 'build.mjs');
const REFUSED = '拒绝构建';

/**
 * 跑一次构建，返回 { refused }。
 *
 * 用「不存在的产品槽」来短路：错误信息能区分「被护栏拦下」和「护栏放行后
 * 才发现槽不存在」，两种都是非零退出，但只有前者算拦住了。
 */
async function build(tmp, extra, product = 'nope') {
  try {
    await run(process.execPath, [SCRIPT, '--slots', join(tmp, 'slots'), '--product', product, ...extra]);
    return { refused: false, stderr: '' };
  } catch (e) {
    const stderr = e.stderr || '';
    return { refused: stderr.includes(REFUSED), stderr };
  }
}

test('护栏：仓库外槽 + 仓库内产物 → 拒绝，且不写文件', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  const out = join(ROOT, 'examples', 'guard-should-not-exist.html');
  try {
    const r = await build(tmp, ['--out', out]);
    assert.equal(r.refused, true, r.stderr);
    await assert.rejects(access(out), /ENOENT/, '被拒绝的构建不该留下产物');
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('护栏：仓库外槽 + 仓库外产物 → 放行（错误变成「槽不存在」）', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  try {
    const r = await build(tmp, ['--out', join(tmp, 'out.html')]);
    assert.equal(r.refused, false, r.stderr);
    assert.match(r.stderr, /nope|resolve|error/i);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('护栏：--allow-in-repo 显式放行', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  try {
    const r = await build(tmp, ['--out', join(ROOT, 'examples', 'guard-should-not-exist.html'), '--allow-in-repo']);
    assert.equal(r.refused, false, r.stderr);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('护栏：默认槽目录在仓库内，产物位置不受限制', async () => {
  try {
    await run(process.execPath, [SCRIPT, '--product', 'nope', '--out', join(ROOT, 'examples', 'guard-should-not-exist.html')]);
    assert.fail('产品槽不存在时应当失败');
  } catch (e) {
    assert.equal((e.stderr || '').includes(REFUSED), false, e.stderr);
  }
});

test('护栏：产品名不能通过路径穿越离开槽目录', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  const out = join(tmp, 'out.html');
  try {
    const r = await build(tmp, ['--out', out], '../outside');
    assert.equal(r.refused, true, r.stderr);
    assert.match(r.stderr, /产品名/);
    await assert.rejects(access(out), /ENOENT/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('护栏：产品槽符号链接不能逃出 --slots 目录', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  const slots = join(tmp, 'slots');
  const outsideSlot = join(tmp, 'outside-slot');
  const out = join(tmp, 'out.html');
  try {
    await mkdir(slots);
    await mkdir(outsideSlot);
    await symlink(outsideSlot, join(slots, 'nope'), process.platform === 'win32' ? 'junction' : 'dir');
    const r = await build(tmp, ['--out', out]);
    assert.equal(r.refused, true, r.stderr);
    assert.match(r.stderr, /产品槽/);
    await assert.rejects(access(out), /ENOENT/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('护栏：仓库内的槽根符号链接仍按真实位置判断', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  const externalSlots = join(tmp, 'slots');
  const slotsLink = join(ROOT, `.build-guard-slots-${process.pid}-${Date.now()}`);
  const out = join(ROOT, 'examples', `guard-slots-link-${process.pid}-${Date.now()}.html`);
  try {
    await mkdir(join(externalSlots, 'nope'), { recursive: true });
    await symlink(externalSlots, slotsLink, process.platform === 'win32' ? 'junction' : 'dir');
    const r = await (async () => {
      try {
        await run(process.execPath, [SCRIPT, '--slots', slotsLink, '--product', 'nope', '--out', out]);
        return { refused: false, stderr: '' };
      } catch (e) {
        const stderr = e.stderr || '';
        return { refused: stderr.includes(REFUSED), stderr };
      }
    })();
    assert.equal(r.refused, true, r.stderr);
    await assert.rejects(access(out), /ENOENT/);
  } finally {
    await rm(slotsLink, { force: true });
    await rm(out, { force: true });
    await rm(tmp, { recursive: true, force: true });
  }
});

test('护栏：仓库外的输出符号链接不能指回仓库内', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-guard-'));
  const slots = join(tmp, 'slots');
  const outDir = join(tmp, 'out-dir');
  const file = `guard-output-link-${process.pid}-${Date.now()}.html`;
  const outLink = join(outDir, file);
  const outTarget = join(ROOT, 'examples', file);
  try {
    await mkdir(join(slots, 'nope'), { recursive: true });
    await symlink(join(ROOT, 'examples'), outDir, process.platform === 'win32' ? 'junction' : 'dir');
    const r = await build(tmp, ['--out', outLink]);
    assert.equal(r.refused, true, r.stderr);
    await assert.rejects(access(outTarget), /ENOENT/);
  } finally {
    await rm(outLink, { force: true });
    await rm(outTarget, { force: true });
    await rm(tmp, { recursive: true, force: true });
  }
});

test('默认产物按槽名输出，非样张槽不覆盖样张', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-build-'));
  try {
    await mkdir(join(tmp, 'src', 'products'), { recursive: true });
    for (const dir of ['app', 'kit', 'products/sample', 'products/klein']) {
      await cp(join(ROOT, 'src', dir), join(tmp, 'src', dir), { recursive: true });
    }
    await mkdir(join(tmp, 'tools'));
    await copyFile(SCRIPT, join(tmp, 'tools', 'build.mjs'));
    await copyFile(join(ROOT, 'LICENSE'), join(tmp, 'LICENSE'));
    await copyFile(join(ROOT, 'package.json'), join(tmp, 'package.json'));
    await symlink(join(ROOT, 'node_modules'), join(tmp, 'node_modules'),
      process.platform === 'win32' ? 'junction' : 'dir');

    const sample = join(tmp, 'examples', 'sample', 'dossier.html');
    await mkdir(dirname(sample), { recursive: true });
    await writeFile(sample, 'existing sample');
    const script = join(tmp, 'tools', 'build.mjs');
    await run(process.execPath, [script, '--product', 'klein']);
    assert.equal(await readFile(sample, 'utf8'), 'existing sample', '非样张产品覆盖了样张');
    const klein = await readFile(join(tmp, 'examples', 'klein', 'dossier.html'), 'utf8');
    assert.match(klein, /<title>KLEIN BOTTLE/);

    await run(process.execPath, [script]);
    assert.match(await readFile(sample, 'utf8'), /<title>SAMPLE/);
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});

test('只有槽模板不存在时才回退，模板读取错误应使构建失败', async () => {
  const tmp = await mkdtemp(join(tmpdir(), 'dossier-template-'));
  const slots = join(tmp, 'slots');
  const slot = join(slots, 'demo');
  const template = join(slot, 'index.html');
  const out = join(tmp, 'result.html');
  const args = ['--slots', slots, '--product', 'demo', '--out', out];
  try {
    await mkdir(slot, { recursive: true });
    await copyFile(join(ROOT, 'src', 'products', 'sample', 'config.js'), join(slot, 'config.js'));
    await copyFile(join(ROOT, 'src', 'products', 'sample', 'rig.js'), join(slot, 'rig.js'));
    await run(process.execPath, [SCRIPT, ...args]);
    assert.match(await readFile(out, 'utf8'), /<title>SAMPLE/);

    await rm(out);
    await mkdir(template);
    await assert.rejects(run(process.execPath, [SCRIPT, ...args]), /EISDIR/);
    await assert.rejects(access(out), /ENOENT/);

    if (process.platform !== 'win32') {
      await rm(template, { recursive: true });
      await symlink('missing.html', template);
      await assert.rejects(run(process.execPath, [SCRIPT, ...args]), /ENOENT/);
      await assert.rejects(access(out), /ENOENT/);
    }
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
});
