#!/usr/bin/env node
/**
 * 把 src/ 打成一个**自包含 HTML**：three.js、CSS、JS 全部内联，file:// 双击就能开。
 *
 * 为什么用 esbuild 而不是手写拼接：three 的构建产物是 ESM（core + module 两三个文件，
 * 彼此 import/re-export）。手写正则把它们包成 IIFE 也能跑，但那是**自己实现打包器** ——
 * 每次 three 升版都要重新验证一遍，而且没法 minify（产物 2.2 MB）。
 *
 * 产物结构：
 *   <style>  全部 CSS
 *   <script> three + 应用代码（一个 IIFE）
 *   <!-- 第三方许可声明 -->
 *
 * 用法：
 *   node tools/build.mjs                 压缩 + 输出 examples/sample/dossier.html
 *   node tools/build.mjs --no-min        不压缩（调试用，报错行号可读）
 *   node tools/build.mjs --sourcemap     追加内联 sourcemap（调试用，产物会变大）
 *   node tools/build.mjs --watch         监听改文件重建（配合任意静态服务器预览）
 *   node tools/build.mjs --out path.html 指定输出
 *   node tools/build.mjs --product <name> 选产品槽（默认 sample，默认产物随槽名变化）
 *   node tools/build.mjs --slots <dir>   到别的目录找产品槽（默认 src/products）
 *   node tools/build.mjs --allow-in-repo 允许把仓库外槽的产物写回仓库（默认拒绝）
 *
 * 模型资源（.obj/.mtl/.gltf/.glb/.stl）也在构建期内联进产物，运行时零网络请求。
 */
import { build } from 'esbuild';
import { readFile, writeFile, mkdir, realpath, lstat, readlink } from 'node:fs/promises';
import { watch } from 'node:fs';
import { dirname, resolve, join, extname, relative, isAbsolute, sep, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const argOf = (f, d) => {
  const i = args.indexOf(f);
  return i >= 0 && args[i + 1] ? args[i + 1] : d;
};

/* 默认产品槽。改这一行就能换掉默认产物。
   可用的槽见 src/products/ 下的目录。 */
const DEFAULT_PRODUCT = 'sample';

/* 产品槽的占位路径。main.js 里写的是
   `import product from '../products/slot/config.js'`，
   构建脚本把它重定向到 `<slots>/<选中>/config.js`。
   用重定向而不是在源码里写死产品名 ——
   换产品不改源码，而且只有被选中的那一个产品模块进 bundle。

   槽目录可以放在仓库外（--slots）：内部的、不能进版本库的产品资产
   就该住在仓库外，git 连它们的存在都不知道，比 .gitignore 更彻底。 */
const SLOT_SPECIFIER = '../products/slot/config.js';
const SLOTS = resolve(ROOT, argOf('--slots', 'src/products'));

const MIN = !has('--no-min');
const PRODUCT = argOf('--product', DEFAULT_PRODUCT);

if (!/^[a-z0-9][a-z0-9-]*$/.test(PRODUCT)) {
  console.error('拒绝构建：产品名只能用小写字母、数字和连字符，且必须是单段槽名');
  process.exit(1);
}

const OUT = resolve(ROOT, argOf('--out', join('examples', PRODUCT, 'dossier.html')));

/** child 是否在 parent 目录之内（含 parent 本身）。 */
function inside(child, parent) {
  const rel = relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/** 把现存路径段解析到真实位置，并保留尚不存在的尾部路径段。 */
async function canonicalPath(target) {
  let current = resolve(target);
  let missing = [];
  let symlinks = 0;

  while (true) {
    try {
      const stat = await lstat(current);
      if (stat.isSymbolicLink()) {
        if (++symlinks > 40) throw new Error(`路径符号链接层级过深：${target}`);
        current = resolve(dirname(current), await readlink(current), ...missing);
        missing = [];
        continue;
      }
      return resolve(await realpath(current), ...missing);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      const parent = dirname(current);
      if (parent === current) throw error;
      missing.unshift(basename(current));
      current = parent;
    }
  }
}

const REAL_ROOT = await canonicalPath(ROOT);
const REAL_SLOTS = await canonicalPath(SLOTS);
const REAL_OUT = await canonicalPath(OUT);

/* 内部槽（--slots 指向仓库外）的产物不许落回仓库：
   examples 下的 html 是被忽略的，落到那儿 git status 根本看不见 ——
   产物会静悄悄躺在工作树里，直到某次 `git add -f` 或者打包整个目录才漏出去。
   边界按真实路径判断，符号链接不能改变槽或产物的归属。 */
if (!inside(REAL_SLOTS, REAL_ROOT) && inside(REAL_OUT, REAL_ROOT) && !has('--allow-in-repo')) {
  console.error(
    `拒绝构建：槽目录在仓库外（${REAL_SLOTS}），产物却指向仓库内\n` +
    `  ${REAL_OUT}\n` +
    `内部产物请用 --out 指到仓库外（例如 ${join(REAL_SLOTS, 'out')}）。\n` +
    `确实要写进仓库加 --allow-in-repo。`
  );
  process.exit(1);
}

const PRODUCT_DIR = await canonicalPath(join(REAL_SLOTS, PRODUCT));
if (!inside(PRODUCT_DIR, REAL_SLOTS)) {
  console.error(`拒绝构建：产品槽 ${PRODUCT} 的真实路径超出槽目录（${REAL_SLOTS}）：${PRODUCT_DIR}`);
  process.exit(1);
}

/* ── 模型资源内联 ───────────────────────────────────────────────────────
   产品槽可以 import 一个模型文件（`import model from './model.obj'`）。产物必须
   保持零网络请求，所以这些文件在**构建期**读进来、转成字符串常量，
   由 three 的 loader 在运行时同步解析 —— 而不是让页面去 fetch 一个 .obj。

   解析发生在运行时而不是构建期，是因为几何要经过 loader 的三角化与分组逻辑；
   构建期只负责把字节搬进产物。OBJ/MTL 是文本，直接内联；GLB 是二进制，
   转成 base64。 */
const MODEL_EXT = new Set(['.obj', '.mtl', '.gltf', '.glb', '.stl', '.ply']);

/** esbuild 插件：把模型文件变成「导出默认字符串」的虚拟模块。 */
function modelAssetsPlugin() {
  return {
    name: 'model-assets',
    setup(build) {
      build.onResolve({ filter: /\.(obj|mtl|gltf|glb|stl|ply)$/ }, (args) => {
        /* 只处理产品目录下的模型；node_modules 里的同名文件（three 自带的一些
           .ply 测试资源）不该被劫持。 */
        if (args.path.includes('node_modules')) return null;
        return { path: resolve(args.resolveDir, args.path), namespace: 'model-asset' };
      });

      build.onLoad({ filter: /.*/, namespace: 'model-asset' }, async (args) => {
        const buf = await readFile(args.path);
        const ext = extname(args.path).toLowerCase();
        /* GLB 是二进制，转 base64；其余是文本，直接内联。
           文本走 JSON.stringify 转义，换行和引号都不会破坏产物。 */
        const isBinary = ext === '.glb';
        const payload = isBinary
          ? `data:application/octet-stream;base64,${buf.toString('base64')}`
          : buf.toString('utf8');
        return {
          contents: `export default ${JSON.stringify(payload)};`,
          loader: 'js',
        };
      });
    },
  };
}

/** esbuild 插件：把产品槽的占位路径重定向到选中的产品目录。 */
function productSlotPlugin(productDir) {
  return {
    name: 'product-slot',
    setup(build) {
      build.onResolve({ filter: /products\/slot\/config\.js$/ }, (args) => ({
        path: join(productDir, 'config.js'),
      }));
    },
  };
}

/** 打包 JS（three 走 npm 依赖，esbuild 自己解析） */
async function bundleJs() {
  const res = await build({
    entryPoints: [join(ROOT, 'src/app/main.js')],
    bundle: true,
    format: 'iife',            // 单文件里不能有 ESM 顶层 import
    target: ['es2020'],
    minify: MIN,
    sourcemap: has('--sourcemap') ? 'inline' : false,
    /* 保留依赖里的许可声明（three 的 @license 横幅），追加到 bundle 末尾。
       产物是自包含单文件，随包分发时必须带着 third-party 的版权声明。 */
    legalComments: 'eof',
    write: false,
    logLevel: 'warning',
    plugins: [productSlotPlugin(PRODUCT_DIR), modelAssetsPlugin()],
    /* 槽目录默认在 src/products/ 下，此时 esbuild 从入口一路往上就能找到
       node_modules。槽在仓库外（--slots）时那条链断了，直接告诉它去哪儿找。 */
    nodePaths: [join(ROOT, 'node_modules')],
  });
  return res.outputFiles[0].text;
}

/** 读取第三方依赖的许可全文，作为 HTML 注释注入产物 */
async function thirdPartyNotices() {
  const files = [
    ['three.js', join(ROOT, 'node_modules/three/LICENSE')],
  ];
  const parts = [];
  for (const [name, p] of files) {
    let text;
    try {
      text = await readFile(p, 'utf8');
    } catch {
      continue;               // 依赖没装就跳过，不阻塞构建
    }
    parts.push(`${name}\n${text.trim()}`);
  }
  if (!parts.length) return '';
  return '\n<!--\n' + parts.join('\n\n') + '\n-->\n';
}

/** 本项目自己的许可声明（产物是本代码的实质副本，必须带着） */
async function projectNotice() {
  try {
    const text = await readFile(join(ROOT, 'LICENSE'), 'utf8');
    return `\n<!--\n${text.trim()}\n-->\n`;
  } catch {
    return '';
  }
}

/* 槽可以自带一份 index.html 覆盖 app 层的文案/版式；
   没有就退回 src/app/index.html（样张槽走这条路）。 */
async function readHtml(productDir) {
  const template = join(productDir, 'index.html');
  try {
    /* lstat 能区分缺失的模板和指向不存在文件的符号链接。 */
    await lstat(template);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return readFile(join(ROOT, 'src/app/index.html'), 'utf8');
  }
  return readFile(template, 'utf8');
}

async function run() {
  const [js, css, html, notices, own] = await Promise.all([
    bundleJs(),
    readFile(join(ROOT, 'src/app/dossier.css'), 'utf8'),
    readHtml(PRODUCT_DIR),
    thirdPartyNotices(),
    projectNotice(),
  ]);

  // `</script` 必须转义：JS 里任何字符串只要含有它就提前结束 script 标签
  const safeJs = js.replace(/<\/script/gi, '<\\/script');

  let out = html;
  /* 替换串必须用**函数**形式，不能用字符串。
     String.prototype.replace 会把替换串里的 $& / $` / $' / $$ 当成模式：
     压缩后的 JS 里只要出现一次 `$'`，整个文档尾部的 HTML 就会被注进 <script> 里，
     script 提前结束，剩下的代码被当成 HTML 解析 —— 表现是
     「Unexpected token '<'」外加一堆「<circle> attribute r: Expected length, \"${d}\"」。
     用函数返回就没有任何模式解释。 */
  const linkTag = '<link rel="stylesheet" href="./dossier.css">';
  if (!out.includes(linkTag)) throw new Error('index.html 里找不到 css 占位 <link>');
  out = out.replace(linkTag, () => `<style>\n${css}\n</style>`);

  const scriptTag = '<script type="module" src="main.js"></script>';
  if (!out.includes(scriptTag)) throw new Error('index.html 里找不到 js 占位 <script>');
  out = out.replace(scriptTag, () => `<script>\n${safeJs}\n</script>`);

  /* 许可声明挂在 </body> 之前，作为 HTML 注释 —— 自包含产物随包分发时
     必须带着本项目与 three.js 的版权与许可全文。 */
  if (own || notices) out = out.replace('</body>', () => `${own}${notices}</body>`);

  await mkdir(dirname(OUT), { recursive: true });
  await writeFile(OUT, out, 'utf8');
  const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
  console.log(`built ${OUT.replace(ROOT + '/', '')}  ${kb} KB${MIN ? '' : '  (unminified)'}`);
}

await run();

if (has('--watch')) {
  const targets = [join(REAL_ROOT, 'src'), REAL_SLOTS];
  console.log(`watching ${targets.map((p) => p.replace(REAL_ROOT + '/', '')).join(' + ')} …`);
  let timer = null;
  const rebuild = () => {
    clearTimeout(timer);
    timer = setTimeout(() => run().catch((e) => console.error(e.message)), 120);
  };
  for (const dir of targets) watch(dir, { recursive: true }, rebuild);
}
