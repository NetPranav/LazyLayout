# Research: building very complex animation software, start to end

**Date:** 2026-12-26. **Asked by:** the owner. **Status:** research, plus the plan it led to (section 9).
**Test case:** the front page of kaapi.magnm.in, which mixes 3D, scroll, SVG, paper physics and pointer effects on one page.

How to read it: each part says what it is, the mathematics, how to build it, what LazyLayout already has, and what is missing.
"Has" means the code is in the repo. It does not mean a designer can reach it and it exports; section 8 checks that for one real page.

---

## 1. The shape of the whole system

Every serious motion tool is the same seven stages. Bugs and slowness come from mixing them.

```
 document ──► evaluate ──► simulate ──► lay out ──► paint ──► composite ──► screen
 (what it is) (time,       (springs,    (boxes,     (paths,   (layers,
               signals)     bodies)      text)       pixels)   blending, 3D)
      └────────────────────► compile ──► small standalone page
```

Rules that keep it sane:

1. **The document is data.** No functions in it, so it can be undone, diffed, validated and exported.
2. **Evaluation is pure.** The same document, time and inputs give the same values. This is what makes scrubbing, tests and frame comparison possible.
3. **Simulation is the exception, so fence it.** A spring depends on its past. Give it a fixed step and a seed so it can be replayed.
4. **One clock.** One frame loop reads inputs, evaluates, then writes. Ten loops each reading and writing the page cause layout thrash.
5. **The compiler ships only what is used.**

Figma shows how far stage separation goes: its renderer is C++ compiled to WebAssembly, and it later moved from WebGL to WebGPU behind an interface layer ([Figma][figma]). LazyLayout draws with the browser's own engine instead. That is right for a tool whose output is a web page: what you edit is what ships.

## 2. Mathematics you cannot avoid

### 2.1 Vectors and matrices
- A 2D transform is a 3×3 matrix (6 useful numbers). CSS applies `translate`, `rotate`, `scale`, then `transform`, about `transform-origin`.
- Nested layers multiply: `world = parentWorld × local`. To drag a rotated child, convert the pointer with the inverse of the parent's world matrix.
- 3D uses 4×4 matrices and a perspective divide. Store rotation as **quaternions** and blend with slerp; Euler angles lock up and take odd paths.
- **Has:** `core/geometry/affine.ts`, `transforms.ts`, `cornerPin.ts`, `core/3d/math.ts`.

### 2.2 Reflection, for folding paper
Kaapi's stickers peel along a straight fold. With unit normal `n = (a, b)` and the line `a·x + b·y = d`, a point reflects to `p − 2(p·n − d)n`. As a CSS matrix:

```
matrix(1−2a², −2ab, −2ab, 1−2b², 2da, 2db)
```

Clip the sheet to one side of the line, draw the reflected back clipped to the other, shade it with a gradient across the fold. That is a convincing peel with no mesh and no WebGL. **Missing** as a simple DOM effect; `core/gpu/deformationWarpPeel.ts` is the heavier GPU way.

### 2.3 Curves
- Cubic Bézier: `B(t) = (1−t)³P₀ + 3(1−t)²tP₁ + 3(1−t)t²P₂ + t³P₃`.
- **`t` is not distance.** Equal steps of `t` give uneven speed. Build a table of length against `t` and search it.
- To draw a smooth line through points, use Catmull-Rom and convert: control points are `P₁ + (P₂−P₀)/6` and `P₂ − (P₃−P₁)/6`.
- Offsetting a curve (thick strokes, outlines) has no simple exact answer: the parallel of a cubic is a tenth-order algebraic curve. Current work converts to Euler spirals first ([Levien and Uguray][stroke]).
- **Has:** `paths/pathFollow.ts`, `strokeDraw.ts`, `strokes.ts`, `booleans.ts`, `geometry/bezpath.ts`.

### 2.4 Easing and springs
- `cubic-bezier(x1,y1,x2,y2)`: solve `x(s) = time` for `s` (Newton, then bisection), return `y(s)`.
- Damped spring: `m·x″ + c·x′ + k·x = 0`. With `ω = √(k/m)` and `ζ = c / (2√(km))`, for ζ < 1:
  `x(t) = e^(−ζωt)·(A cos ω_d t + B sin ω_d t)`, `ω_d = ω√(1−ζ²)`. Exact at any time, so it scrubs.
- Springs export to CSS as `linear(...)` samples. They suit one-shot moves; interrupted ones still need script, because CSS needs a fixed duration ([Chrome][linear]).
- **Following something:** never write `x += (target − x) * 0.1` per frame: it runs twice as fast at 120 Hz. Use `x += (target − x)·(1 − e^(−dt/τ))`.
- **Has:** `kernel/easing.ts`, `kernel/springs.ts`.

### 2.5 Noise and randomness
Seed everything. An unseeded `Math.random()` cannot be replayed, compared or tested. **Has:** `expressions/noise.ts`.

## 3. Physics

| Need | Method | Notes |
|---|---|---|
| One thing settling | closed-form spring | scrubs; no simulation |
| Boxes that fall and stack | rigid bodies, impulses or position-based | broad phase, narrow phase, solver, sleep |
| Rope, cloth, jelly | **XPBD** (position-based, with compliance) | stable and simple |
| Fluid, smoke | grid or particle solvers on the GPU | expensive; bake if possible |

- XPBD fixes the main flaw of position-based dynamics: stiffness that changed with step size and iteration count ([Macklin et al. 2016][xpbd]).
- Many **small substeps with one iteration** beat one big step with many iterations ([Small Steps, 2019][small]).
- **Fixed step with an accumulator**, always. Draw between the last two states:

```
acc += min(dt, 0.1)
while acc >= h: step(h); acc -= h
draw(lerp(prev, cur, acc / h))
```

- **Most "physics" on beautiful sites is choreography.** Kaapi's falling coins and peeling stickers are timed curves, not a solver: cheaper, always lands right, can be replayed. Offer choreography first and a solver only when things must collide.
- **Has:** `physics2d/` (core, joints, ropes, soft bodies, fracture), `surface/cloth.ts`.

## 4. SVG and vector graphics

- Drawing a line on: set `pathLength="1"`, `stroke-dasharray: 1`, animate `stroke-dashoffset`. For long paths driven by scroll, split into chunks and rewrite only the changing chunk, so the browser repaints a small area.
- Morphing: match point counts and starting points, then interpolate.
- Booleans are where vector tools break: near-tangent and overlapping edges defeat simple intersection code. Robust versions use a sweep line ([linesweeper][sweep]); flattening curves first is easier but gives approximate results.
- GPU vector rendering is moving to sparse strips (Vello), whose own README calls it not ready for production ([Vello][vello]). **Do not adopt it.** The browser's renderer is the right one here.
- SVG filters (`feTurbulence`, `feDisplacementMap`) give ink and pencil texture, but they rasterise on the CPU in some browsers. Never animate their parameters over a large area.

## 5. 3D

- A scene is meshes, materials, lights and a camera. Cost is mostly **draw calls and pixels**, then triangles.
- Ship glTF binary with **meshopt** geometry (fast to decode, safe for animation) and compressed textures. WebP textures are small to download but unpacked in GPU memory; KTX2 stays packed ([Needle][needle]).
- **Bake light into textures** when it does not move. Kaapi's models are unlit with baked colour, which is why they look rendered and still run on a phone.
- Cap device pixel ratio (1.5 is hard to tell from 3 on moving objects), stop rendering off screen or in a hidden tab, and give weak devices a picture.
- Load the 3D library only when a page has 3D, after the first paint.
- **Has:** scenes, primitives, looks, a viewport. **Missing:** textured or compressed models on import, and *any* 3D in the export.

## 6. Scroll, pointer and state

- **Scrub** (progress follows scroll) and **trigger** (scroll starts a timed animation) are different tools. Kaapi uses both: the line scrubs, the stickers trigger when the *line's length* reaches them.
- CSS scroll-driven animations can run off the main thread for `transform` and `opacity` ([Chrome][sda], [WebKit][wk]). One report says Firefox 159 completes the set ([InfoQ][ff]); older Firefox still needs a fallback.
- Smooth scrolling: ease the real scroll position, never fake it with a transformed wrapper. That keeps `position: sticky`, find-in-page and anchors working.
- **State** is what most tools lack. One switch on Kaapi recolours five sections, swaps the 3D and rewrites the handwriting. Rive's answer is a state machine with data binding, now preferred to its old inputs ([Rive][rive]).
- Proximity is the distance to a *rectangle*: `hypot(max(l−x, 0, x−r), max(t−y, 0, y−b))`, not to its centre.
- **Has:** `signals/`, `bindings/`, `scroll/`, variants. **Missing:** triggers based on anything but coming into view, and reveals that reverse, in the export.

## 7. The compiler, and running well everywhere

1. **Emit CSS when CSS can say it.** Script only for what depends on the past, the pointer or measured geometry.
2. **One scheduler** for all script: read, then write; stop when idle; nothing off screen.
3. **Animate `transform`, `opacity`, `clip-path`.** Avoid animating layout properties and large filters.
4. **Never look elements up every frame.** Cache, and refresh only when the page changes.
5. **Load in order of what is seen:** text and its fonts first, pictures lazily with sizes reserved, 3D last.
6. `content-visibility: auto` with `contain-intrinsic-size` skips off-screen sections; web.dev measured 7× in one demo, not a promise ([web.dev][cv]). It clips paint, so not on sections whose art overhangs.
7. **Tiers:** full, lite, still. Choose from hardware hints, *then demote when real frames are slow*.
8. No task over 50 ms; interactions answered in under 200 ms ([web.dev][inp]).
9. Respect `prefers-reduced-motion`: show the final state.
10. Minify; the readable version belongs in the framework targets, where a developer edits it.

## 8. What one real page needs, checked against the app

| Kaapi mechanism | In the editor before this work | In the export before this work |
|---|---|---|
| Sizes such as `min(25.5vw, 53svh)`, `cqw`, `clamp()` | yes, Style code | yes, as written |
| Masks, blend modes, text outlines, clip paths | yes, Style code | yes |
| 27 floating 3D objects, till, drawer, coins | **no**: textured and compressed GLB refused | **no**: 3D never written |
| One switch that changes every section | partly (variants, one component) | partly |
| Line drawn by scroll; stickers start from its *length* | line only | **no** |
| Reveals that reverse | yes | **no**: play once |
| Peeling stickers, corner nearest the pointer | GPU surface, not a DOM sheet | **no** |
| Handwriting wiped on by `clip-path` | Style code, still only | **no** |
| Lunchbox tiers lift, one-time hint | hover on the layer itself | hover on the layer itself |
| Printer that stays at the bottom, then drops away | sticky by Style code | **no** script |
| Envelope opens by distance to the button | proximity signal | partly |
| Smooth scrolling | yes | yes |

**The pattern:** CSS has an escape hatch (Style code); behaviour has none. Framer and Webflow both close this gap by letting a page carry code ([Framer][framer], [Webflow][webflow]).

## 9. What to build, in order

1. **Behaviour code**: a small script on a layer, beside Style code, using one shared scheduler, layers by name and shared state. It runs only in the sandboxed preview and the exported page, never in the editor, because a project file can come from someone else.
2. **3D models that ship**: accept textured and meshopt GLB as project files; export a small, lazily loaded 3D runtime only for pages that use it.
3. **Compiler pass**: one scheduler, cached lookups, sleeping when idle, minified output, lazy pictures, preloaded fonts, device tiers.
4. *Then turn what the code did into buttons*, one at a time and only after the newcomer test: peel, draw by scroll, trigger from a path, a page-wide switch. Each belongs in the Animate card (Law 26), not a new panel.
5. **Do not build:** an own vector renderer, fluid simulation, a WebGPU rewrite. High cost, and no page in reach needs them.

## 10. Honest limits

- Two separately built pages can match in layout, timing and pixels to within a browser's own noise. "Not one frame different" can be *measured* with a controlled clock; it cannot be promised for real scrolling on a real device, where even the original differs from itself between two visits.
- The searches gave no current figure for the smallest three.js build and none for Safari or Firefox compositor speed. Measure those rather than quote them.

[figma]: https://www.figma.com/blog/figma-rendering-powered-by-webgpu/
[stroke]: https://arxiv.org/html/2405.00127v2
[linear]: https://developer.chrome.com/docs/modern-web-guidance/guides/ui-behaviors/physics-based-easing
[xpbd]: https://matthias-research.github.io/pages/publications/XPBD.pdf
[small]: https://diglib.eg.org/handle/10.1145/3309486-3340247
[sweep]: https://docs.rs/crate/linesweeper/0.4.0/source/README.md
[vello]: https://skia.googlesource.com/external/github.com/linebender/vello/+show/de2b7514d80964598a2ebc99ff209b1fbb291d92/sparse_strips/README.md
[needle]: https://engine.needle.tools/docs/how-to-guides/optimization/
[sda]: https://developer.chrome.com/docs/css-ui/scroll-driven-animations?hl=en
[wk]: https://www.webkit.org/blog/17101/a-guide-to-scroll-driven-animations-with-just-css/
[ff]: https://infoq.com/news/2026/12/firefox-159-scroll-animations
[rive]: https://rive.app/docs/editor/data-binding/migration-guide
[cv]: https://web.dev/articles/content-visibility
[inp]: https://web.dev/articles/optimize-inp
[framer]: https://framer.com/docs/components
[webflow]: https://help.webflow.com/hc/en-us/articles/40538857574419-Use-GSAP-in-Webflow
