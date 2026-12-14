# three-dossier

A single-file, interactive 3D product dossier page: a turntable stage, an exploded
assembly view, projected callouts, paper/dark themes, and separate desktop and mobile
layouts — built down to one self-contained HTML file.
Dark is the default environment; the LIGHT button switches to the paper theme.
Use HIDE UI (the eye icon on mobile) to view the scene without panels, and SHOW UI
to restore them.

Open `examples/sample/dossier.html` in a browser. No server, no network access, no
install step.

| | |
|---|---|
| Interaction | Drag to orbit · wheel / **two-finger pinch** to zoom · three display modes (shaded / clay / x-ray) · explode and reset · callout toggle · paper and dark field · four camera presets |
| Output | One HTML file with three.js, CSS and JS inlined (about 820 KB, 218 KB gzipped) |
| Requirements | To view: nothing — open the HTML. To build: Node ≥ 18. The output itself has zero runtime dependencies |
| Engine | three.js r186 (MIT) |

[Explore the interactive gallery](https://xiangbinzhuang.github.io/three-dossier/) ·
[▶ Watch the 23-second demo](https://xiangbinzhuang.github.io/three-dossier/#film) ·
[Download the silent MP4](media/three-dossier-demo.mp4)

## Product design

<table>
<tr>
<td width="33.33%" align="center"><b>Sample · assembled</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/sample/"><img src="media/previews/sample.jpg" alt="Sample dossier in dark field" width="100%"></a></td>
<td width="33.33%" align="center"><b>Sample · exploded</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/sample/"><img src="media/previews/sample-exploded.jpg" alt="Sample dossier, dark exploded view" width="100%"></a></td>
<td width="33.33%" align="center"><b>AURA ONE headphones</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/aura-one/"><img src="media/previews/aura-one.jpg" alt="AURA ONE headphones in dark field" width="100%"></a></td>
</tr>
</table>

## Mathematics

<table>
<tr>
<td width="33.33%" align="center"><b>Möbius band</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/mobius-band/"><img src="media/previews/mobius-band.jpg" alt="Möbius band in dark field" width="100%"></a></td>
<td width="33.33%" align="center"><b>Klein bottle</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/klein/"><img src="media/previews/klein-bottle.jpg" alt="Klein bottle in dark field" width="100%"></a></td>
<td width="33.33%" align="center"><b>Boy's surface</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/boy-surface/"><img src="media/previews/boy-surface.jpg" alt="Boy's surface in dark field" width="100%"></a></td>
</tr>
<tr>
<td align="center"><b>Torus knot</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/torus-knot/"><img src="media/previews/torus-knot.jpg" alt="Torus knot in dark field" width="100%"></a></td>
<td></td><td></td>
</tr>
</table>

## Physics

<table>
<tr>
<td width="33.33%" align="center"><b>Double pendulum</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/double-pendulum/"><img src="media/previews/double-pendulum.jpg" alt="Double pendulum in dark field" width="100%"></a></td>
<td width="33.33%" align="center"><b>Refraction</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/refraction/"><img src="media/previews/refraction.jpg" alt="Refraction experiment in dark field" width="100%"></a></td>
<td width="33.33%" align="center"><b>Newton's cradle</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/newton-cradle/"><img src="media/previews/newton-cradle.jpg" alt="Newton's cradle in dark field" width="100%"></a></td>
</tr>
<tr>
<td align="center"><b>Foucault pendulum</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/foucault-pendulum/"><img src="media/previews/foucault-pendulum.jpg" alt="Foucault pendulum in dark field" width="100%"></a></td>
<td align="center"><b>Gyroscope</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/gyroscope/"><img src="media/previews/gyroscope.jpg" alt="Gyroscope in dark field" width="100%"></a></td>
<td align="center"><b>Chladni plate</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/chladni/"><img src="media/previews/chladni.jpg" alt="Chladni plate in dark field" width="100%"></a></td>
</tr>
<tr>
<td align="center"><b>Magnetic field</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/magnetic-field/"><img src="media/previews/magnetic-field.jpg" alt="Magnetic field workbench in dark field" width="100%"></a></td>
<td align="center"><b>Electric circuit</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/electric-circuit/"><img src="media/previews/electric-circuit.jpg" alt="Electric circuit workbench in dark field" width="100%"></a></td>
<td align="center"><b>Water-wave interference</b><br><a href="https://xiangbinzhuang.github.io/three-dossier/wave-interference/"><img src="media/previews/wave-interference.jpg" alt="Water-wave double-slit experiment in dark field" width="100%"></a></td>
</tr>
</table>

## Run it in 30 seconds

**To just look at it** — no install, no build, no server:

```bash
open examples/sample/dossier.html
```

The artifact is one self-contained HTML file: three.js, the styles and the
application code are all inlined. Copy that one file anywhere and it still works,
including straight off a `file://` path.

**To change the code** — this needs Node ≥ 18:

```bash
npm install
npm run build          # → examples/sample/dossier.html
open examples/sample/dossier.html
```

While working on it:

```bash
npm run dev            # watch src/, rebuild on change
npm run build:debug    # unminified + inline sourcemap, for readable stack traces
```

`npm run dev` and `npm run build:debug` write to `examples/sample/dossier.dev.html`,
which is gitignored — they never overwrite the committed artifact.

A fresh build reproduces the committed artifact byte for byte, so a clone that has
not been built yet is already usable.

### Publish the showcase

The GitHub Pages workflow builds only the fifteen public exhibits and copies the
selected preview images and video; it does not publish the repository or other
product slots. Set **Settings → Pages → Build and deployment → Source** to
**GitHub Actions**, then push to `main` to build and deploy the gallery.
The gallery player uses `media/three-dossier-demo.mp4` from the same commit, so
updating that file and pushing updates the gallery video. The README links to that
player and the same MP4 rather than a separate, potentially outdated attachment.

To build the same gallery locally, provide an empty output directory:

```bash
node site/build.mjs --out examples/showcase
open examples/showcase/index.html
```

The generated gallery opens directly from disk; its scene-only thumbnails link to all fifteen exhibits.
Those thumbnails are separate from the README previews, under `media/previews/*-scene.jpg`.
Scene covers use a 1200 × 600 dark, shaded frame with the turntable paused at zero
rotation. Every cover uses the same camera direction and lens: yaw -0.65 rad,
elevation 0.52 rad, a 22-degree vertical field of view, and zero roll.
Anchor the projected floor-ring ellipse at 50% across and 70% down, rather than
centering each subject's silhouette; the electric-circuit cover sits slightly higher,
at 67% down. Fit the camera distance to the current
visible pose and all three floor rings, not the full motion envelope; do not
tweak angles per exhibit or stretch the images. Cover-only camera and staging
adjustments must not change the interactive page's presets.
Each exhibit remains a self-contained HTML file. The generated `examples/showcase/`
directory is ignored by Git; choose an empty output directory when rebuilding.
Run its integration tests with `node --test site/showcase.test.js`.

### Foucault pendulum

The single-wire pendulum swings above an Earth-fixed compass dial. Change latitude
to compare clockwise northern precession, counter-clockwise southern precession,
and no precession at the equator. The true rate and period use the sidereal day.
PRECESSION GAIN amplifies only the Coriolis term, not the entire physical clock;
the demo is not a uniform time-lapse. Use **1×** for the real small-angle model.
The cyan trail is the bob's ground projection. Each 48-second loop re-releases
the pendulum rather than pretending the motion is seamless.

### Gyroscope

A metal flywheel turns about a single fixed ball joint. Adjust the initial spin
(600–2400 rpm) and tilt from the upward vertical (15°–70°). **RELEASE** starts with
spin alone and produces nutation; **STEADY** supplies the exact slow-precession
initial velocity to keep the tilt constant. **VECTORS** shows the directions of
angular momentum and gravitational torque, not comparable magnitudes.

The model is a frictionless heavy symmetric top with a uniform cylindrical
flywheel; the shaft and trim are massless decoration. Only the visible spin
marker is slowed to **1/20** to avoid aliasing; precession and nutation use real
model time. The cyan trail follows the axis tip for eight seconds. Parameter
changes restart the experiment without changing pause state; the 24-second
timeline restarts the initial condition rather than claiming a seamless cycle.
See the [model contract](docs/契约.md) and
[UT Austin's gyroscopic precession derivation](https://farside.ph.utexas.edu/teaching/336k/lectures/node70.html).

### Electric circuit

Choose **SERIES**, **PARALLEL**, or **DIMMER** to switch between fixed wiring
layouts. Click the main switch or, in parallel, either branch switch; drag the
rheostat wiper in dimmer mode. The buttons and slider provide touch and keyboard
alternatives. The schematic, lamps, ammeter and readings follow the same state.

The ideal supply is 6 V, each lamp is a constant 12 Ω resistor, and the rheostat
connects 0–24 Ω from its fixed end to the wiper. The filament, warm glass tint, and
soft local glow are qualitative power cues, not a simulation of a filament's
temperature-dependent resistance or full optical light transport.
The insulated holder shows two cells and their series contacts as an illustration
of the ideal source, not battery chemistry. The ammeter, lamp, and rheostat fixed-end
connections are enclosed in insulating mounts, and the rheostat wiper has an insulated grip.
Moving arrows indicate conventional current direction, not electron drift speed;
the cyan coil section marks the connected wire even when the circuit is open. See the
[model contract](docs/契约.md).

### Water-wave interference

Plane waves reach a barrier with two openings. Adjust wavelength (5.5–16 cm) and
center-to-center slit spacing (8–32 cm), or drag either brass slit handle.
**NODAL LINES** shows the calculated destructive-interference loci; their count
is the theoretical number of pairs before clipping to the tank.

The teaching model superposes two equal-amplitude, in-phase point sources at the
openings. Wave speed is fixed at 0.20 m/s, so frequency follows `f = v / λ`.
The water surface is a deforming three-dimensional mesh, with a transparent body
that extends to the tank floor. Its height and the two probe graphs use the summed
wave; the displayed wave height is exaggerated for visibility. The rounded waterline
and wavelength-dependent fading of motion below it are visual approximations.
The floor and water body use qualitative refracted-light cues derived from the
surface curvature and water depth, not a full caustics simulation. Fine reflection
detail is cosmetic and does not change the wave displacement or nodal lines.
The steady-state approximation omits slit-width
diffraction envelopes, distance attenuation, wall reflections, viscosity and
water-wave dispersion; it is not a fluid simulation.

The timeline loops after 20 complete wave periods without a phase jump. Changing
parameters preserves the current cycle position and play/pause state. See the
[model contract](docs/契约.md) and
[ripple-tank interference reference](https://www.physicsclassroom.com/tutorial/light-waves-and-colors/two-point-source-interference-youngs-equations/anatomy-of-a-two-point-source-interference-pattern).

### Magnetic field

A clamped bar magnet sits over a slotted clear observation plate, surrounded by
eight supported compasses. **SINGLE / UNLIKE / LIKE** compares one magnet with two
opposite- or like-facing poles. **FLIP** reverses the single magnet or the right
magnet of a pair; **FACE GAP** changes the pair's end-face separation.
**COMPASS PROBE** selects the gold-ringed instrument without restarting time.

The static external field is a finite-bar approximation: each uniformly
magnetized rectangular end face is integrated analytically, avoiding
point-source artifacts near the poles.
The surface sources are a mathematical equivalent, not real magnetic monopoles.
Field values use relative units **a.u.**, not calibrated tesla; the model rejects
queries inside a magnet. Cyan lines follow the calculated external field from
N to S, with axial pole lines and observation seeds just above all eight compass
faces. Lines that leave the observation volume are clipped, not bent artificially
to close over the platform; return paths inside the magnets are not shown.
Drawn line count is not a flux measurement. The geometry stays fixed while
arrows move along it as direction cues, not particles or a field propagation speed.
Their four-second illustrative cycle follows playback, pause, and deterministic seek.

**RELEASE** restarts nonlinear, damped compass alignment with the horizontal
component of the local field. The inertia/torque/damping scale is illustrative,
not calibrated to a real instrument. Motion is precomputed with RK4 at 240 Hz
and deterministically sampled; each 12-second loop explicitly re-releases the
needles. Changing magnetic parameters restarts alignment but preserves pause.
The magnets remain clamped: magnet-to-magnet forces, needle back-reaction,
Earth's field, hardware magnetization, and induction are not simulated.
See the [model contract](docs/契约.md) and
[UT Austin's equivalent-source formulation](https://farside.ph.utexas.edu/teaching/jk1/Electromagnetism/node60.html).

### Torus knot

A smooth closed metal tube forms a trefoil (2 / 3), cinquefoil (2 / 5), or
3 / 4 torus knot. Here **p** counts turns around the main ring and **q** around
its tube cross-section; the two counts are coprime, so there is one closed path.
The minimum crossing counts are 3, 5, and 8. Crossings in a flat projection
remain separated in three-dimensional space.

The orange point follows the curve at approximately constant arc speed over a
24-second closed loop; it is a kinematic marker, not a rolling or gravity
simulation. Lengths use normalized units **u**. **TORUS** shows a translucent
reference surface with amber major and cyan minor loops without moving the
camera. Changing the winding pair restarts the timeline while preserving pause
state. See the [model contract](docs/契约.md) and
[MathWorld's torus-knot reference](https://mathworld.wolfram.com/TorusKnot.html).

### Chladni plate

A brushed steel plate sits on a four-edge support frame above a brass pedestal.
Choose mode pairs **1 / 3**, **2 / 4**, or **3 / 5**, and mix the two degenerate
same-frequency modes to change their nodal pattern. The default **3 / 5** pair
resonates at about **796.7 Hz** for the ideal 320 × 320 × 1 mm steel plate.
Changing modal scale changes transport strength, not the resonance frequency.

The plate uses the analytic Kirchhoff–Love solution for **four simply supported
edges**, not the free-edged, centrally clamped plate often used in experiments.
The pedestal supports the surrounding frame; it does not clamp the plate center.
Two off-center voice-coil mechanisms illustrate the alternating inputs, with
their contact pads following the plate at the actual excitation points.
The input-force ratio targets the selected degenerate modal mixture; the display
does not solve the electromagnetic circuit or transient forced response.

Each 24-second experiment starts with **2 seconds of stationary, evenly spread
sand**, then ramps excitation over **3 seconds**. Watch grains hop away from
large-amplitude regions and settle near quiet nodal lines. Reference contours
fade in only at **17–19 seconds**, so they do not look like preset grain tracks.
The 4,800 grains use deterministic drift only during illustrative hops, not a
full collision, friction, or fluid–grain simulation. Sand mass loading is ignored;
weak excitation may not finish forming a pattern within one cycle.

**MODE** is on by default, magnifying deflection **60×** without changing grain
trajectories. **INSIDE** makes the steel plate transparent for teaching and omits
the four fixed support arms, leaving the two moving excitation rods visible.
Turning it off, or choosing **CLAY / X-RAY**, restores the complete support
structure. This changes the display, not the physical steel-plate model.
Plate oscillation and input waveforms are displayed at **1 Hz**, separately
from the true resonance readout; no audio plays. Parameter changes restart the
same initial sand distribution while preserving pause state. The timeline
repeats the spreading experiment rather than claiming seamless motion.
The brushed finishes, soft shadows, and contact-occlusion textures are local to
this exhibit. The shared floor rings clear the base and participate in automatic
framing. See the [model contract](docs/契约.md) and
[thin-plate vibration reference](https://endaq.com/pages/thin-plate-vibration).

## Swap in your own product

The page has two layers. **kit** is the engine and knows nothing about any particular
product; **product** is a slot, one directory per product.

```
src/kit/                engine: stage, camera, materials, explode, callouts,
                        theme, layout, HUD, main loop
src/products/sample/    slot: config.js (behaviour) + rig.js (geometry)
                        + optional index.html (per-product copy/layout)
src/app/                assembly: main.js wiring + index.html shell + dossier.css
```

Four things change when you add a product:

1. Copy `src/products/sample/` to `src/products/<your-product>/`
2. `rig.js` — `createRig()` returns `{ root, bounds, parts, joints, mat }`
3. `config.js` — camera presets, callout anchors, explode offsets, HUD layer names
4. `index.html` *(optional)* — the masthead copy and panel layout for this product

Then build it, passing the slot name:

```bash
npm run build -- --product <your-product>
```

Without `--out`, the selected slot is written to
`examples/<your-product>/dossier.html`. The default `npm run build` still writes
the committed sample.

**Do not edit the import in `src/app/main.js`.** That file imports the placeholder
path `../products/slot/config.js`, which does not exist in the source tree — the
build rewrites it to whichever slot you pass with `--product`. Because of that,
only the selected product is bundled; the others never reach the artifact.

The kit does not change. The full field-by-field contract is in
[docs/契约.md](docs/契约.md) — read that page first.

#### Slots do not have to live in this repository

A slot is just a directory with `config.js`, `rig.js` and whatever model files it
imports. Nothing in it has to be reachable from `src/products/`, and for confidential
work it should not be: a slot inside the repo can be added to git, and even an ignore
rule can be defeated by `git add -f` or a fresh clone. A slot outside the work tree is
invisible to git entirely. Avoid `git push --mirror`: local refs can contain old
snapshots even when the current branch does not.

```bash
npm run build -- --slots ../product-slots --product <name> --out ../product-slots/out/<name>.html
```

`--slots` is resolved against the repository root and defaults to `src/products`,
so the public path behaves exactly as before. Point `--out` wherever you like too;
the artifact is self-contained and opens from `file://`. `--watch` follows both
`src/` and the slots directory, so editing a slot outside the repo rebuilds just as
it does inside.

Because the slot lives outside the repo, **no ignore rule names it** — keep it that
way: put machine-specific paths and private slot names in `.git/info/exclude`, which
is local to your clone and never distributed, and leave `.gitignore` for rules every
contributor needs.

The build enforces the other half of this. When `--slots` points outside the work tree
and `--out` points inside it, the build **refuses to run** rather than writing an
internal artifact into the repository, where an ignored output may not show up in
`git status`:

```
拒绝构建：槽目录在仓库外（…/product-slots），产物却指向仓库内
  …/dossier/examples/my-product/dossier.html
内部产物请用 --out 指到仓库外（例如 …/product-slots/out）。
确实要写进仓库加 --allow-in-repo。
```

`--allow-in-repo` is the explicit override. Slots inside `src/products/` are
unaffected. The guard checks resolved paths (following symlinks), requires
`--product` to be a single lowercase alphanumeric/hyphen name, and rejects a
selected slot whose real directory escapes the `--slots` root.

Copy (model numbers, specifications, panel headings) lives in `index.html`, not in
`config.js`. That copy is a designed layout; it does not belong in strings assembled
by JavaScript. Without an `index.html` of its own a slot inherits `src/app/index.html`,
so **the page still says `SAMPLE` in the masthead** however good the model looks. This
is the step people miss most often.

Drop an `index.html` into the slot directory and the build uses it instead — same
shell, same `<link>` / `<script>` placeholders, different words. `src/app/index.html`
stays the neutral fallback that `sample` ships.

### When the product does not fit the defaults

Its own `index.html` is the layout knob. The other is `look` in `config.js`: the kit's
default materials are tuned for pale, matte geometry, so a dark casting, a mirror or a
translucent shell overrides the clay colour and side-ness there rather than in the kit.

### The other end: a Möbius band that is actually computed

`src/products/mobius-band/` is the same dossier format pointed at something that is
not a product at all. There is no CAD file and no product data — the exhibit *is*
the parameterisation:

$$P(u,v) = \big((R + v\cos\tfrac{nu}{2})\cos u,\ (R + v\cos\tfrac{nu}{2})\sin u,\ v\sin\tfrac{nu}{2}\big),\quad n \in \{1,2,3\}$$

`n` is the only shape parameter in the slot: half-twists. `n = 1` is the Möbius band,
`n = 2` is a full twist (topologically an annulus), `n = 3` twists one and a half
times. The `TWIST` row in the spec table is itself the control.

```bash
npm run build -- --product mobius-band --out examples/mobius-band/dossier.html
open examples/mobius-band/dossier.html
```

`n = 2`: same camera, same code path, different topology — two boundaries, two sides,
orientable; and the ball's `N·N₀` readout stays at `+1.00` where `n = 1` swings to
`−1.00`.

Everything on the page is derived from that formula, not modelled by hand:

- **One edge.** For odd `n` the boundary is `{P(u,w) : u ∈ [0,4π)}` — a single closed
  curve that goes round twice. Sweep the outer edge once more on the "other side" and
  you retrace the same curve, which is what you see. For even `n` the same sweep closes
  in `2π` and there are two of them.
- **It is a solid, not a sheet.** The band is extruded from a stadium profile: two flat
  faces plus a fillet of radius = half-thickness on each long edge. The profile is C¹,
  so the polished-metal rim is one continuous specular band with no crease — and because
  the profile is swept and welded in `u`, there is no seam to join, which is where a
  hand-drawn edge tube goes wrong at `u = 2π`.
- **Glass-like face, metal rim.** A translucent, lightly gridded face shares the Klein
  glass finish while keeping the solid band's polished-metal edges.
- **The ball flips — or does not.** It rolls along `v(u) = v_c + v_h·cos(k u)` with
  `k = ½` for odd `n` and `k = 1` for even `n`. Either way `u = 2π` brings it back to
  the point it started from (ball centres at `u = 0` and `u = 2π` differ by exactly
  `2r`); after that the two cases part company. Odd `n`: the analytic normal
  `∂u × ∂v` has reversed, the ball is now on the *other face*, and `N·N₀` swings to
  `−1.00`. Even `n`: the normal is unchanged, `N·N₀` stays `+1.00`, and the readout
  that was the proof of non-orientability becomes the control group.
- **Roll without slipping.** `ω = (n × V)/r`; multiplied by `dt` the `dt` cancels, so
  the total rotation is `(n × ΔC)/r` — a pure function of the phase, integrated from
  0 each time. Scrubbing the timeline is exact, and the ball's printed meridians show
  the accumulated spin.
- **The cut experiments are recomputed, not swapped.** `CUT ½` rebuilds the same
  surface with `u ∈ [0,4π)`, which for odd `n` is a band twice as long with four
  half-twists (for even `n` the surface is `2π`-periodic, so it closes in one lap and
  the extra lap would only paint the same faces twice). `CUT ⅓` gives a narrow Möbius
  band *plus* a double-length band that is interlocked with it — the outer third only
  closes up after two laps, and the double cover `P(u+2π,v) = P(u,−v)` is exactly what
  lets that be animated continuously instead of faked with a model swap. On `n = 2` the
  same two buttons split the strip into two and three *separate* bands: the magic is the
  parity of `n`, not the button.
- **Framing is measured, not guessed.** A ring this large runs into the bottom card row
  on every desktop viewport, and the row's height depends on its content — so the slot
  asks the engine to sit the product in the space *above* it (`framing.deskLift`)
  rather than nudging a world-space look-at and re-tuning it per screen.

Three things this slot exercises that the others do not, all now part of the contract
(see [docs/契约.md](docs/契约.md)): `init()` gets `{runtime, explode, look, dom}` and
returns `{tick(dt, t), act(id), twist(n)}` — `act` for the `#actions` buttons, `twist`
for the `.chips` selector in the spec table; `tick` must be a pure function of `t` so
`seek()` can place any frame (`tick(0, t)` means "recompute, do not integrate"); and
derived topology numbers (`boundaries`, `sides`, `orientable`, `χ`) are computed from
`n` by an exported `topology(n)` rather than written twice — once in the geometry and
once in the HTML.

### Klein bottle: the classical figure-8 immersion

`src/products/klein/` models the Klein bottle as a smooth immersion in ℝ³. It has no
embedding in three dimensions: the surface must pass through itself. The mesh uses the
standard figure-8 parametrisation, not a pair of swept tubes:

```text
R = a + cos(u/2) sin(v) − sin(u/2) sin(2v)
Z =     sin(u/2) sin(v) + cos(u/2) sin(2v)
P(u,v) = (R cos u, R sin u, Z),  a = 2.6
```

```bash
npm run build -- --product klein --out examples/klein/dossier.html
open examples/klein/dossier.html
```

- **The topology is in the seam.** The identification is
  `P(u + 2π, 2π − v) = P(u,v)`. The mesh duplicates the `u` seam, reverses the `v`
  ordering at the join, and retains the analytic normals on both sides; those normals
  are opposite at the same 3D points.
- **Two exact features make the immersion legible.** `v = 0` and `v = π` trace the same
  circle of radius `a`, where the two sheets intersect at a constant 53.13° angle.
  At `u = 0`, the seam is the Gerono lemniscate `(a + sin v, 0, sin 2v)`.
- **The rider is a topological test.** It travels once around the double curve, returns
  to its starting point, and arrives with `N·N₀ = −1`. The loop is evaluated from its
  phase, so seeking and pausing always produce the same state.
- **No thickness or false refraction.** The surface is shaded as a layered, double-sided
  glass-like film. It uses alpha blending rather than `transmission`, which would sample
  the paper background and wash out the immersion. Clay mode also renders both sides,
  so the non-orientable surface does not develop apparent gaps from backface culling.

### Boy's surface: the projective plane immersed in ℝ³

`src/products/boy-surface/` replaces the catenoid/helicoid animation with another
classical non-orientable surface: Boy's surface, an immersion of the real projective
plane in ℝ³. The Bryant–Kusner map takes the unit disk to the surface:

```text
g₁ = −3/2 Im[ w(1−w⁴) / (w⁶ + √5 w³ − 1) ]
g₂ = −3/2 Re[ w(1+w⁴) / (w⁶ + √5 w³ − 1) ]
g₃ =    Im[ (1+w⁶) / (w⁶ + √5 w³ − 1) ] − 1/2
P(w) = (g₁,g₂,g₃) / (g₁² + g₂² + g₃²),  |w| ≤ 1
```

Boy's surface is a classic immersion of the real projective plane, discovered by Werner
Boy in 1901 while investigating Hilbert's question about immersing it in 3D. It is useful
as a visual example of non-orientability, self-intersection, and the difference between
an immersion and an embedding; it is also used as a halfway model for sphere eversion.
The compact Boy surface itself is **not** minimal in ℝ³. Inverting the Bryant–Kusner
parametrisation at its triple point instead produces a complete minimal surface with
three ends. See [Wolfram MathWorld](https://mathworld.wolfram.com/BoySurface.html) and
[Boy's surface](https://en.wikipedia.org/wiki/Boy%27s_surface).

```bash
npm run build -- --product boy-surface --out examples/boy-surface/dossier.html
open examples/boy-surface/dossier.html
```

- **The disk boundary is identified antipodally.** `P(e^{iv}) = P(e^{i(v+π)})`, while
  the analytic normals reverse. The boundary vertices therefore remain separate in the
  polar mesh; welding them would erase the non-orientable seam.
- **The rider makes the reversal visible.** It travels half the parameter rim, closes at
  the same 3D point, and reaches the opposite normal. The surface also has three-fold
  rotational symmetry and a triple point where three parameter preimages coincide.
- **Normals and lighting are explicit.** Vertex normals come from analytic derivatives.
  The double-sided material uses an absolute diffuse-light dot product, patched through
  Three.js's physical-lighting shader chunk; a missing chunk target throws instead of
  silently changing the exhibit. Its Klein-inspired glass finish is tuned for both
  light and dark backgrounds.

### Double pendulum: sensitive dependence

`src/products/double-pendulum/` simulates two point masses on massless rigid rods,
released from rest under gravity. It uses fourth-order Runge–Kutta integration
at 240 steps per second and stores 60 samples per second for reproducible seeking;
fractional frames are integrated from the preceding sample rather than interpolated.
There is no friction or collision model.

```bash
npm run build -- --product double-pendulum
open examples/double-pendulum/dossier.html
```

Adjust the first release angle and the small angular difference between the two
simulations, or pause and restart them. The amber and cyan traces show the actual
lower-bob paths; their separation is measured in the pendulum plane. The translucent
cyan model represents an independent comparison run, not a second pendulum that
collides with the metallic primary run. The two rods use a shared, offset pivot so
they can rotate past each other and the fixed pivot without intersecting; the model
and comparison are also separated in depth for display. All motion and distance
calculations remain planar. A cyan dashed guide connects the comparison to the
same pivot axis; it is a visual aid, not a physical part. Playback restarts from
the initial conditions after 24 seconds rather than pretending the motion is periodic.

### Refraction: a critical-angle experiment

`src/products/refraction/` uses a semicircular optical block. The light source moves
along a circular guide, entering the curved face normally and striking the flat
glass–air interface at the selected angle. Arms attached to the guide post hold the
block from behind, clear of the ray plane. Change the angle or the block's refractive
index to follow the reflected and refracted paths; the presets choose angles on either
side of the critical angle.

```bash
npm run build -- --product refraction
open examples/refraction/dossier.html
```

Snell's law determines the outgoing direction; above `asin(1/n₁)` there is no
transmitted ray. At the critical angle the transmitted direction is grazing.
The reflected and transmitted percentages are unpolarized Fresnel power ratios at
the flat interface, assuming no absorption and ignoring reflection at the entry face.
The visible rays and slowed pulses are illustrative; pulse motion preserves the
relative speed `v ∝ 1/n` but is not shown at real light speed.

### Newton's cradle: idealized impact transfer

`src/products/newton-cradle/` models five equal masses on massless, taut strings.
Release one, two, or three together and adjust the initial angle from 10° to 45°.
The nonlinear pendulum motion is integrated with RK4; its angle-dependent period
determines the timeline, so four complete cycles loop without a discontinuity.
The amber and cyan curves show the horizontal displacements of the left and right
end balls; the balls themselves are all metallic. Rear supports and cantilevered
rails hold the two strings per ball without uprights blocking the front. Under the
point-mass approximation, symmetric string tensions cancel out of the swing plane
and their resultant points toward the midpoint of the anchors; ball spin and
attachment torques are not simulated.

```bash
npm run build -- --product newton-cradle
open examples/newton-cradle/dossier.html
```

Impacts follow a **prescribed ideal rule**: the same number of balls immediately
leave the other side, preserving horizontal momentum and energy at the impact.
For three balls, the middle ball continues through the transfer. Real contacts
take time and involve deformation and compression waves; the exhibit does not
simulate those effects, friction, or energy loss. Momentum and energy conservation
alone do not uniquely determine a real simultaneous multi-ball collision.

### The bundled product is a placeholder

`src/products/sample/` is a deliberately generic assembly — a base, a column, a
sleeve, a cross rail, two pivot balls, and a coaxial shell/core/cap module on each
side. It exists so the engine has something to drive: every anchor type
(`root` / `part` / `parts` / `joints`), every explode layer, every display mode has
something to point at. It is built from primitives only — no textures, no proprietary
geometry, no product data. Replace the whole directory with your own.

### Using an OBJ model

Yes — an OBJ file works, and it is the fastest way to get a real product on the
page. Model files are **inlined into the artifact at build time**, so the output
stays self-contained: the page still makes zero network requests and still opens
from a `file://` path.

#### The short version

The generator copies the OBJ into `src/products/`, so use it only for models that
may live in the repository. For confidential models, create a slot outside the work
tree and use the external `--slots` and `--out` paths described above.

```bash
# 1. 生成产品槽（把你的 OBJ 指给它）
npm run make-slot -- ~/Desktop/my-part.obj my-part

# 2. 构建预览
npm run build -- --product my-part --out examples/my-part/dossier.html
open examples/my-part/dossier.html
```

That is it. The generator reads your OBJ, works out which groups can be pulled
apart, and writes a ready-to-build slot:

```
src/products/my-part/
  my-part.obj   ← 你的模型（自动拷进来）
  rig.js        ← 几何装配：哪些层可拆、各往哪推
  config.js     ← 行为数据：机位、标注、拆解行程
```

Then you edit two things: the colours in `rig.js`, and the label copy in
`config.js`. The generator fills them with placeholders.

#### What the generator works out for you

- **Which groups are assemblies** — each `o` / `g` group in the OBJ is one part.
- **Which one is the body** — the group closest to the model's centre stays put.
  In an explosion view the body drifting off is unreadable.
- **Which way each part pulls out** — a part offset from the centre slides along
  that direction; parts sharing a centre are stacked along the model's longest
  axis instead.
- **How far** — from the model's overall size, so the framing room matches.
- **Where the callouts go** — one per layer, anchored to it, so they follow the
  part when it moves.

The generator prints what it decided, and the values are all editable afterwards.

#### Your model must be split into groups

The explosion view needs a layer per assembly. An OBJ with one big group can be
shown but not taken apart. In your CAD tool, name the groups and export:

```
o housing
v ...
f ...
o core
v ...
f ...
```

#### Writing the slot by hand instead

The generator is a convenience. `src/products/obj-demo/` is a hand-written slot,
and this is the whole of it:

```js
import modelText from './demo.obj';
import { buildObjRig } from '../../kit/objrig.js';

export function createRig() {
  return buildObjRig(modelText, {
    size: 2.0,                               // longest edge, in world units
    fit: 'longest',                          // or 'height'
    up: 'y',                                 // the model's own up-axis
    layers: ['housing', 'core', 'cap'],      // assemblies that may explode
    explode: { cap: [0, 1.35, 0], housing: [0, 0.68, 0] },
    materials: { housing: { color: 0xb9b4aa, roughness: 0.58, metalness: 0.16 } },
  });
}
```

`buildObjRig` handles the three things every CAD export needs:

- **Normalisation** — CAD files come in millimetres, centimetres or inches. The
  model is scaled to a fixed size and centred on the origin so the camera framing
  works regardless of the source units. The transform is baked into the geometry,
  so the root keeps `position = 0` and `scale = 1` — the app layer centres the
  product, and explode offsets stay in world units.
- **Assembly → layer mapping** — each `o` / `g` group in the OBJ becomes one
  explode layer. The loader's group is wrapped in its own `THREE.Group` so moving a
  layer does not disturb the mesh's local coordinates.
- **Material unification** — OBJ carries `MeshPhongMaterial`, which has no
  metalness or roughness, so the studio lighting flattens it. Materials are
  converted to `MeshStandardMaterial`, and `materials` overrides them.

Two caveats:

- **GLB / glTF is not supported.** Parsing is asynchronous, but `createRig()` must
  return synchronously. Convert the model to OBJ, or pre-convert it to OBJ at build
  time.
- **Textures are not inlined.** The OBJ itself is inlined, but an MTL file's
  `map_Kd` points at an image that the browser would have to fetch — which breaks
  the zero-request rule. If the OBJ has no MTL, a `usemtl` reference simply yields a
  plain white material and no request is made. For real surfaces, pass the look
  through the `materials` option instead.

## Why a single file

The way a dossier page gets used is "send it to someone and let them look". A version
that ships as a folder of assets asks the recipient to start a server, deal with
cross-origin rules, and worry about paths. A single file opens on double-click and
survives being passed around.

The cost is the first-paint payload: the whole of three.js ships inline. 788 KB
uncompressed is fine for a page like this; gzipped it is 208 KB, comparable to one
large image.

## Using it as a skill

`SKILL.md` is written in the agent-skill format: when it applies, the order to
integrate a new product, acceptance gates, and the five most common pitfalls. Every
path inside it is relative to the repository root.

To let an agent pick it up, place this directory in whatever skill directory your
agent reads — the layout convention differs between agents, so follow yours rather
than a path given here. A symlink into that directory works and avoids duplicating
the checkout:

```bash
ln -s "$PWD" <your-agent's-skill-directory>/three-dossier
```

The agent then reads `SKILL.md` and works from `src/` directly. It does not need the
committed artifact, and it does not need a build until it has changed something.

## Known trade-offs

- **WebGL 2 only.** three.js dropped WebGL 1 in r163; older devices get a blank page.
- **Callouts are DOM, not 3D text.** Readability and typesetting come at the cost of
  a projection every frame plus label collision avoidance (see `kit/callouts.js`).
- **Explode moves along one axis per layer.** The `off` vector of each part decides
  the direction; a product with many layers has to lay those out itself.
- **No physics or collision.** Parts interpolate between positions and never check
  for interpenetration, so leave clearance between layers.
- **The stage is lit for a light product.** Dark and metallic materials need the
  `stage.lights` and `stage.env` overrides in `kit/stage.js`.

## Pitfalls

[docs/坑.md](docs/坑.md) collects the traps this code has already fallen into: why
edges must be children of their mesh, why hiding a solid cannot use `visible=false`,
why `1fr` is not equal-width, what happens when `viewport-fit=cover` is missing, and
how esbuild's `$` and `$$` handling collides with jQuery-style helpers.

Read it before you copy any of this code — each of those cost hours to track down.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: change `src/`, never the committed
artifact by hand, and run `npm run build` so `examples/sample/dossier.html` stays in
sync — CI fails if it does not.

Security reports go through GitHub's private advisory channel rather than a public
issue; see [SECURITY.md](SECURITY.md).

## License

MIT — see [LICENSE](LICENSE).

The bundled artifact also carries the full text of the three.js MIT license as an
HTML comment at the end of the file, since it contains three.js code.
</content>