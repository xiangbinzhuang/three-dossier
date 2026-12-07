---
name: three-dossier
description: 把产品或数学曲面做成可交互的 3D 技术档案页——转台、显示模式、拆解或实验操作、投影标注、纸面/暗场双主题、桌面与手机两套排版，最后打包成单个 HTML。要做产品规格页、可拆解展示页、线上产品手册或数学可视化展品时用这个，也用于换产品、换版式和排查渲染问题。
---

# 3D 技术档案页

**一句话**：一个产品或数学展品，可以旋转、交互和查看标注，手机上单手能操作，最后是一个 HTML 文件。

## §0 先判断是不是这个技能

| 你要的东西 | 用这个 | 不用这个 |
|---|---|---|
| 一张静态产品图 / 爆炸图 | 不用，出图就行 | ✓ |
| 一段产品宣传视频 | 视频技能 | ✓ |
| **能自己旋转、操作、查看标注的产品或数学展品网页** | **本技能** | |
| 只是想看某个 three.js 效果怎么实现 | 读 `src/kit/` 对应模块 | |

判据很简单：成品需不需要**用户自己动**。需要就用这个，不需要就别过度工程。

## §1 三层结构，别混着改

```
src/kit/                引擎。不认识任何产品。
src/products/<产品>/     插槽。config.js（行为）+ rig.js（几何）+ 可选 index.html（文案）
src/app/                装配。main.js 接线 + index.html 骨架 + dossier.css 版式
```

改渲染行为 → `kit/`。改某个产品的视角、标注、拆解或文案 → 对应的 `products/` 槽。
改所有产品共用的装配和版式 → `app/`。

**换产品时 kit 一行都不该动。**如果发现必须改 kit 才能接新产品，说明契约缺字段，
补 `docs/契约.md` 和 kit，而不是在产品层写特例。

## §2 接一个新产品的顺序

**仅在依赖尚未安装时**（例如干净 clone）安装：

```bash
npm install
```

之后每一步都在这个仓库根目录执行。

**路线 A：代码搭几何**（无现成模型，或制作数学展品时）

1. `cp -r src/products/sample src/products/<name>`
2. `rig.js`：`createRig()` 返回 `{ root, bounds, parts, joints, mat }`。
   `bounds` 要**量出来**（`new THREE.Box3().setFromObject(root)`），不是估的。
3. `config.js`：`views` 四档机位、`callouts` 五条（先少写几条跑通再加）、
   `explode.slideOffsets`、`hud.layers`。
4. 复制 `src/app/index.html` 到 `src/products/<name>/index.html`，改槽内文案。
5. `npm run build -- --product <name> --out examples/<name>/dossier.html`，双击产物，逐个按钮点一遍。

**路线 B：拿模型文件**（有可公开的 CAD / 3D 导出时，推荐）

```bash
# 生成槽（会自动算好拆解方向、行程、标注锚点）
npm run make-slot -- path/to/model.obj <name>
# 改 src/products/<name>/rig.js 里的 materials（配色）
# 改 src/products/<name>/config.js 里的 callouts 文案
cp src/app/index.html src/products/<name>/index.html
# 改槽内 index.html 的刊头和规格文案
npm run build -- --product <name> --out examples/<name>/dossier.html
```

生成器输出 `src/products/<name>/`（模型 + rig.js + config.js），再改配色和文案。

**文案放槽内的 `index.html`，不要改共享的 `src/app/index.html`**。生成器不生成
模板；槽没有自己的模板时会回退到共享样张，页面标题仍是 `SAMPLE`。

**手写也行** —— `src/products/obj-demo/` 是手写例子：

1. `cp -r src/products/obj-demo src/products/<name>`，把模型换成自己的
2. `rig.js` 里改 `buildObjRig(modelText, {...})` 的参数：
   `layers`（哪些 `o`/`g` 分组参与拆解）、`explode`（每层往哪推多远）、
   `materials`（颜色/粗糙度/金属度）、`size`（归一化后的最长边目标长度）、
   `up`（模型的上轴）
3. `config.js` 按模型改 `callouts` 的 `anchor.name`（要用模型里的分组名）和 `views`
4. 添加槽内 `index.html`，然后 `npm run build -- --product <name> --out examples/<name>/dossier.html`

**两条路线都不用改 `src/app/main.js`** —— 它里面写的是占位路径
`../products/slot/config.js`，构建时重定向到选中的槽。改源码会产生与产品
无关的 diff；未选中的产品模块不会进入 bundle，避免产物白白变大。

模型文件在**构建期内联**进产物，运行时零网络请求。但 MTL 引用的**贴图不会内联** ——
不要依赖 MTL 贴图；可在 `rig.js` 的 `materials` 参数里设置颜色等材质属性。

**私有模型不要用上面的生成器**：它会把 OBJ 复制到仓库内，且目前不能通过
`--slots` 改输出位置。把私有槽、模型和产物都放在仓库外，手写槽时按实际路径
调整对项目 `kit/` 的相对导入：

```bash
npm run build -- --slots ../product-slots --product <name> --out ../product-slots/out/<name>.html
```

仓库外的槽若把产物写回仓库，构建默认会拒绝；不要为省事加 `--allow-in-repo`。
也不要用 `git push --mirror`，本地其他引用可能保留旧快照。

**两个坑**：

1. **模型必须按部件分组**（`o` / `g`），否则爆炸图没有层可拆。
2. **标注按分组名索引** —— 分组名对不上，标注会**静默消失**（不报错、只是看不见）。
   用生成器能避开。

**另一个坑**：归一化只能烘焙进 geometry，不能动 `root` 的 position / scale。
app 层要按 bounds 居中、拆解位移是世界单位，两处都碰 root 会打架 ——
模型会撑出画面。`buildObjRig` 已经处理好了，别自己再挪 root。

`index.html` 里的文案（型号、规格、面板标题）是设计出来的版式，逐字改那一段 HTML。
不要把文案搬进 config 用 JS 拼字符串。

`src/products/sample/` 只是个通用占位产品（基本体拼的立柱 + 滑环 + 同轴模块），
拿来跑通流程没问题；上真产品时整个目录换掉。

数学及物理展品参考 `src/products/mobius-band/`、`src/products/klein/`、
`src/products/boy-surface/`、`src/products/double-pendulum/` 和 `src/products/refraction/`。
槽的 `init()` 可返回 `tick(dt, t)` 和 `act(id)`
等接口；仿真按 `t` 确定状态，使 `seek()` 可复现。运行期重建几何后调用
`look.invalidateEdges(); look.refresh()`，详见 `docs/契约.md`。

## §3 验收门禁

**截图对比法**，别靠肉眼说「差不多」：

```js
// 每换一个状态就重开页面，避免状态互相污染
DOSSIER.pause(); DOSSIER.seek(0); DOSSIER.settle()
DOSSIER.setMode('clay'); DOSSIER.settle()
```

判据：改动前后同状态截图的 **平均绝对误差 ≤ 1.0**（抗锯齿和贴图动画的噪声级别）。
> 3 就是画面真的变了。

必须过的五态 —— 注意这五态分属**四条独立的轴**，不是一套互斥的模式：

| 轴 | 钩子 | 取值 |
|---|---|---|
| 显示模式 | `setMode(m)` | `shaded` / `clay` / `xray` |
| 环境 | `setEnv(k)` | `paper` / `dark` |
| 机位 | `setView(name)` | `hero` / `front` / `side` / `top` |
| 拆解、标注 | `setExplode(b)` / `setLabels(b)` | 布尔 |

所以截图组合是 `setView('hero')`、`setMode('clay')`、`setMode('xray')`、
`setEnv('dark')`、`setExplode(true)`。

⚠️ 这四条轴不是同一个模式，必须传各自的有效值。例如 `setMode('explode')`
不会触发拆解，还可能把材质切回原始状态；拆解要用 `setExplode(true)`。

把「图没变化」先怀疑成渲染 bug 之前，先确认每个钩子收到的是自己那条轴的值。
`setMode()` 只认三个值，实现在 `src/kit/look.js`；四个轴可以叠加，
暗场 + 拆解 + X 光是成立的组合。
再加手机四档：`360×780 / 390×844 / 430×932 / 844×390`，每档看三条：

- `document.documentElement.scrollWidth === window.innerWidth`（无横向溢出）
- 每颗按钮的 `.tx`：`scrollWidth <= clientWidth`（标签没被截断）
- 同一行按钮宽度一致

**判截断不能读按钮**：`.tx` 在里层被裁，按钮自己的 `scrollWidth` 永远不溢出。

手机上还有三条交互门禁（都是「看着能用、实际是死区」的坑）：

- 双指张开 ⇒ `dist` 变小并停在 `zoomLimit()` 的上下限之内
- 双指平移（间距不变）⇒ `dist` **一点都不变**
- 双指松回单指再拖 ⇒ `goal.yaw` 连续，不许跳

转台会一直转，所以标注锚点要覆盖**完整一圈**：
产品左右各有一层同名零件时，标注必须跟着「当前朝向观众的那一层」走。
先暂停并 `seek(0); settle()`，打开 `ORBIT` 再播放，让转台实际旋转一圈；逐帧比对
「标注当前挂的那一层」和「旋转后法线朝向相机的那一层」。可用
`DOSSIER.product.root.parent.rotation.y` 观察转台角度；只转相机无法验证层法线是否
跟着转台旋转。不要假定时间轴的 12 s 是一圈：周期和角速度由各槽分别配置。

## §4 最容易踩的几个坑

全文见 `docs/坑.md`，这里是最高频的：

1. **边线必须是 mesh 的子对象**。预烘成静态几何挂在转台下，一拆解就是两套错位轮廓。
2. **关实体用 layers，不用 `visible=false`**。后者会让整棵子树（含边线）一起消失。
3. **`1fr` 是 `minmax(auto,1fr)`**，不是等宽。要等宽写 `minmax(0,1fr)`。
4. **`viewport-fit=cover` 漏了，`env(safe-area-inset-*)` 恒为 0**，底部安全区白写。
5. **esbuild 打包时 `$` 和 `$$` 会撞名**，`$('#gl')` 拿到数组，报错信息还指向别处。
6. **手机上的双指缩放要自己写**，`touch-action:none` 还得写在根上 ——
   只写 canvas 的话，一根手指落在 dock 上就变成整页缩放（退不回去）。

## §5 调试钩子

`window.DOSSIER`（名字由 `config.qaGlobal` 定，默认就是 `DOSSIER`）：
`seek(t) / pause() / play() / setMode() / setEnv() / setExplode() / setLabels() / setView() / settle()`

有槽专属操作时用 `DOSSIER.act(id)`；槽的其他接口在 `DOSSIER.extra`，
例如莫比乌斯展品的 `DOSSIER.extra.twist(2)`。

`settle()` 是截图的前提：无头浏览器只有十几帧，靠插值到位要等好几秒，
不贴住截到的是半路状态。

## §6 产物

默认产物是 `examples/<产品>/dossier.html`，双击即开。样张约 780 KB
（gzip 205 KB）；带模型的产物大小取决于模型。
交付前跑一遍：

```bash
npm test
npm run build -- --product <name> --out examples/<name>/dossier.html
```

改了共享源码时还要运行 `npm run build`，同步仓库中的样张。
改了展厅且仓库中有 `site/` 时，再运行 `node --test site/showcase.test.js`。

体积突增通常是 three 被打了两遍（检查是否有人在代码里又 import 了一份 CDN 版本）。

产物末尾带着本项目与 three.js 的完整 MIT 声明（HTML 注释），随包分发时必须保留。
</content>