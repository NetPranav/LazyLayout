# Decision 0026: Behaviour code, SVG code and models on a layer

**Status:** Accepted (owner request, 2026-12-26: rebuild `kaapi.magnm.in` in LazyLayout)
**Owner:** Lane A
**Scope:** `src/core/export/runtime/behaviour.ts`, `src/core/render/svgCode.tsx`, the `"model"` asset kind, `public/runtime/scene3d.js`

## Context
Some pages need rules no panel can hold: a line whose tip triggers scenes, a sticker that folds, a till in 3D that shares one state with the whole page. Panels for each would be the breadth Law 26 holds back.

## Decision
1. **Behaviour code** (`code.js`): any layer may carry a script, the body of `async function (layer, ll)`. `ll` is a small runtime: one frame loop that sleeps when nothing needs it, in-view checks, tweens, shared values, style rules, files, and `ll.three()`.
2. **It never runs in the editor.** It runs in the export preview (an opaque-origin sandbox) and in the exported page (records 0008 R1–R10 and 0012). The editor parses it with acorn to show errors with a line number; nothing is evaluated.
3. **SVG code** (`svg.code`) is markup drawn through `sanitizeSvg`: no scripts, no outside links.
4. **Models** (`.glb`) are ordinary assets. The 3D runtime ships only in pages whose code calls `ll.three()`.
5. **Schema:** `AssetEntry.kind` gains `"model"`. Additive, so `SCHEMA_VERSION` stays 7. A build older than this one refuses a file that holds a model.

## Consequences
- An exception to "no new inspector sections" (Law 26): two boxes, listed under **Add more**, shown only on layers that use them.
- The canvas shows a layer at rest; what its code does is seen in the preview.
- When the newcomer test is done, what this code did by hand (peel, draw by scroll, trigger from a path, a page-wide switch) becomes looks in the Animate card, one at a time.
