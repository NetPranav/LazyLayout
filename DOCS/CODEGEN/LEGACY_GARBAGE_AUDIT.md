# Legacy & Dead Codegen Audit

> **Branch context:** Audited from `main` (`e781faf3`) on 2026-12-17.
> **Purpose:** Classify every file in `src/compiler/`, `src/editor/panels/code-view/`, `src/editor/shell/export-dialog/`, `src/core/export/`, and `src/core/nodescript/` so dead stubs, hardcoded prototypes, and broken legacy emitters are cleanly retired without breaking `/editor/legacy`, unit tests, or CI reachability gates.

---

## Executive Summary

The codebase currently carries **three disconnected code-generation pipelines** and **three incompatible Blueprint/logic schemas**:

1. **Prototype P generator (`codeGenerator.ts`)** — 1,411 lines of hardcoded demo data (`hero`, `features`, `footer`, `home`) still imported by `CodeInspector.tsx` and `CodePanel.tsx`.
2. **Legacy `src/compiler/` (`ReactComponentEmitter`, `StyleEmitter`, `GitExporter`, `CrossFrameworkExporter`, `VueComponentEmitter`, `VanillaHtmlEmitter`)** — incomplete AST emitters that drop `paint.fills`, `paint.shadows`, `paint.strokes`, `shape.*`, and 21 of 27 archetypes, emit broken CSS imports and undefined handlers, yet still power `CodePanel`, `useCompiledFiles`, `codeExport`, and the new `ExportDialog`.
3. **Stage-accurate exporter (`src/core/export/site/`)** — renders through the real `RenderTree` (`renderToStaticMarkup`), preserves gradients, shadows, shapes, SVGs, fonts, assets, breakpoints, token modes, component variants, and `drivers.ts` / `scrollClips.ts` / `smoothScroll.ts`—currently wired **only** to the legacy `ExportDialog` in `src/legacy-editor/shell/ExportDialog.tsx`.

Meanwhile, `src/core/nodescript/blueprintCompiler.ts` and `src/core/export/motion/` are completely unwired from `buildSiteExport`, and `document.graphs` (`InteractionGraph`) has **zero** code-generation callers.

---

## Tier 1 — Immediate Dead Garbage (0 Production & 0 Legacy Callers)

These files have **zero callers in `src/` outside unit tests** (or only a placeholder/lab mount) and can be removed after removing/updating their unit tests and regenerating `scripts/reachability-baseline.json`.

| File | Lines | Callers (Prod / Legacy / Test) | Why It Is Garbage / Safe to Remove | When to Delete |
|---|---|---|---|---|
| `src/compiler/ast-to-react/index.ts` | 2 | `prod:0` / `legacy:0` / `test:0` | Empty re-export barrel; already baselined as unwired in `scripts/reachability-baseline.json`. | Item 7 (or immediately) |
| `src/compiler/blueprint-to-js/index.ts` | 2 | `prod:0` / `legacy:0` / `test:0` | Empty re-export barrel; baselined as unwired. | Item 7 (or immediately) |
| `src/compiler/motion-to-gsap/index.ts` | 1 | `prod:0` / `legacy:0` / `test:0` | Empty re-export barrel; baselined as unwired. | Item 7 (or immediately) |
| `src/compiler/schema-to-prisma/index.ts` | 1 | `prod:0` / `legacy:0` / `test:0` | Empty re-export barrel; baselined as unwired. | Item 7 (or immediately) |
| `src/compiler/emitters/index.ts` | 20 | `prod:0` (direct) / `test:0` (baselined) | Unused aggregate barrel (`scripts/reachability-baseline.json`). | Item 7 |
| `src/compiler/export/index.ts` | 10 | `prod:0` (direct) / `test:0` (baselined) | Unused aggregate barrel (`scripts/reachability-baseline.json`). | Item 7 |
| `src/compiler/bundler/.gitkeep` | 0 | — | Empty placeholder folder from initial scaffolding. | Item 7 |
| `src/compiler/validator/.gitkeep` | 0 | — | Empty placeholder folder from initial scaffolding. | Item 7 |
| `src/compiler/emitters/ThreeSceneEmitter.ts` | 293 | `prod:0` / `legacy:0` / `test:1` | Predates MDM v7 `scene3d` data blocks (`src/core/document/scene3d.ts`); unreachable from product (`ThreeSceneEmitter.test.ts` only). | Item 7 (with `ThreeSceneEmitter.test.ts`) |
| `src/editor/panels/code-view/index.ts` | 9 | `prod:0` / `legacy:0` / `test:0` | Unused barrel; baselined in `scripts/reachability-baseline.json`. | Item 1 or Item 7 |
| `src/editor/panels/blueprint/BlueprintCanvas.tsx` | 89 | `prod:0` (lab-only: `CodeViewLabView.tsx`) | Placeholder `"Logic is coming soon"` / `"Data is coming soon"` screen. Replace with real NodeScript/Blueprint workspace rather than leaving a dead stub. | Item 3 (replace) |
| `src/core/export/interactiveExportRuntime.ts` | 261 | `prod:0` (lab-only: `src/editor/interactive-lab/InteractiveLab.tsx`) | Explicitly documents `readonly runsEffect: false` ("mounts a placeholder and idles; it does not run the effect yet"). Not real codegen. | Keep lab-only until real effect export is built, or retire in Item 7 |

---

## Tier 2 — Legacy Codegen & Stubs to Retire After Items 1 and 2

These files are currently imported by active UI or test harnesses, **must remain intact during Item 1's transition until their replacement is wired**, and should be deleted once Items 1 and 2 land and `tests/export-harness/build.mts` is migrated.

| File | Lines | Current Callers | Why It Is Broken / Redundant | Exact Retirement Gate |
|---|---|---|---|---|
| `src/editor/panels/code-view/codeGenerator.ts` | 1,411 | `CodePanel.tsx`, `CodeInspector.tsx`, `useCodeModels.ts`, `SyntaxHighlighter.tsx` (type `EmittedLine`) | Hardcoded prototype P generator (`DEFAULT_DATA`, `heroTree`, `featuresTree`, `footerTree`, `homeTree`). Only `EmittedLine` (~3L) and `cxDiff` (~35L) are useful; the remaining ~1,370L is demo-only garbage. | Extract `EmittedLine` + `cxDiff` to `codeDiff.ts` in Item 1.1; delete `codeGenerator.ts` after Item 1.3 |
| `src/editor/panels/code-view/useCodeModels.ts` | 82 | `CodePanel.tsx`, `CodeInspector.tsx` | Exists solely to map live layers onto `codeGenerator.ts`'s hardcoded `DEFAULT_DATA` / `DEFAULT_TYPE` / `DEFAULT_TXT`. | Delete after Item 1.3 |
| `src/editor/panels/code-view/useExportSamples.ts` | 15 | `useCompiledFiles.ts`, `LiveCodeInspector.tsx`, `exportFiles.ts` | Converts `doc.clips` into legacy `AnimationSample` for `GSAPAnimationEmitter`. Obsolete once `useCompiledFiles` / `exportFiles` call `buildSiteExport` and Item 5 wires `src/core/export/motion/`. | Delete after Item 1.4 / Item 5 |
| `src/editor/panels/code-view/LiveCodeInspector.tsx` | 497 | `CodeViewLabView.tsx` (and exports `compileProjectFiles` used by `useCompiledFiles.ts` & `codeExport.ts`) | Hosts legacy `compileProjectFiles()` (`ReactComponentEmitter` + `StyleEmitter` + `GSAPAnimationEmitter` + `LogicFlowEmitter` + editor `--ll-*` token leakage + `"Design it once. Ship it lazily."` fallback). | Move `CodeViewLabView.tsx` to `CodePanel` / `siteExportAdapter` in Item 1; delete `LiveCodeInspector.tsx` in Item 7 |
| `src/compiler/emitters/ReactComponentEmitter.ts` | 342 | `LiveCodeInspector.tsx`, `GitExporter.ts`, unit tests | Supports only 6 of 27 archetypes; ignores `visible === false`; emits `onClick={handleClick}` in `emitPage()` without declaring `handleClick`; emits broken `./page.css` and `./styles.css` imports. | Delete in Item 7 (after `GitExporter` / `LiveCodeInspector` migration) |
| `src/compiler/emitters/StyleEmitter.ts` | 332 | `LiveCodeInspector.tsx`, `GitExporter.ts`, `ReactComponentEmitter.ts`, unit tests | Drops `paint.fills`, `paint.shadows`, `paint.strokes`, `shape.*`, `style.custom`. Superseded by `src/core/export/site/css.ts` + `render.tsx`. | Delete in Item 7 |
| `src/compiler/emitters/GSAPAnimationEmitter.ts` | 312 | `LiveCodeInspector.tsx`, `GitExporter.ts`, unit tests | Emits `animations/use*Animation.ts` hooks nothing ever imports; superseded by `src/core/export/motion/gsap.ts`. | Delete in Item 7 |
| `src/compiler/export/GitExporter.ts` | 709 | `codeExport.ts`, `LiveCodeInspector.tsx`, unit tests | Packages broken `ReactComponentEmitter` + `StyleEmitter` + `GSAPAnimationEmitter` output into a Next.js ZIP. Superseded by `src/core/export/site/`. | Retire in Item 1.2 / delete in Item 7 (move any needed Next.js config/CI helpers to `site/targets.ts` in Item 6) |
| `src/compiler/export/CrossFrameworkExporter.ts` | 131 | `tests/export-harness/build.mts`, `CrossFrameworkExporter.test.ts` | 0 production callers. Dispatches to non-recursive single-element stub emitters. | Migrate `tests/export-harness/build.mts` in Item 2, then delete in Item 7 |
| `src/compiler/emitters/vue/VueComponentEmitter.ts` | 180 | `CrossFrameworkExporter.ts`, unit tests | Flat single-element stub (no `children` traversal), hardcoded `#059669` / `bg-emerald-600` styles, hardcoded `y: 16` tween. | Replace with `SitePlan` Vue target in Item 2, then delete in Item 7 |
| `src/compiler/emitters/vanilla/VanillaHtmlEmitter.ts` | 268 | `CrossFrameworkExporter.ts`, `tests/export-harness/build.mts`, unit tests | Flat single-element stub (no `children` traversal), hardcoded `#059669` styles. Superseded by `src/core/export/site/targets.ts` (`html`). | Migrate `build.mts` to `buildSiteExport({ target: "html" })` in Item 2, then delete in Item 7 |
| `src/compiler/emitters/react/InteractiveEmitter.ts` | 521 | `CrossFrameworkExporter.ts`, `src/legacy-editor/panels/code/CodeInspector.tsx`, unit tests | Single-element template stub with hardcoded Tailwind emerald colors. Keep only if `src/legacy-editor/panels/code/CodeInspector.tsx` still imports it (per `UI_RULES.md`, `src/legacy-editor/**` is read-only). | Leave only if `legacy-editor` needs it, OR check whether `legacy-editor/panels/code/CodeInspector.tsx` is baselined unwired (it IS in `reachability-baseline.json` line 131!) |
| `src/compiler/emitters/react/MediaEmitter.ts` | 245 | `CrossFrameworkExporter.ts`, `src/legacy-editor/panels/code/CodeInspector.tsx`, unit tests | Same as above — single-element template stub. | Same as above |
| `src/compiler/emitters/react/StructuralEmitter.ts` | 290 | `CrossFrameworkExporter.ts`, `src/legacy-editor/panels/code/CodeInspector.tsx`, unit tests | Same as above — single-element template stub. | Same as above |
| `src/compiler/emitters/react/TextEmitter.ts` | 143 | `CrossFrameworkExporter.ts`, `src/legacy-editor/panels/code/CodeInspector.tsx`, unit tests | Same as above — single-element template stub. | Same as above |
| `src/compiler/emitters/react/index.ts` | 4 | Re-exports the 4 stub emitters above | Barrel for legacy stub emitters; baselined in `reachability-baseline.json`. | Same as above |
| Duplicate `<ExportDialog />` mount in `src/editor/shell/EditorShell.tsx` | lines 24, 412 | `EditorShell.tsx` (`useExportUiStore`) | `EditorShell.tsx` mounts **both** `src/legacy-editor/shell/ExportDialog.tsx` and `src/editor/shell/export-dialog/ExportDialog.tsx`, and `TopBar.onExport` + `Ctrl+E` open the unstyled legacy dialog while Code mode opens `RepoExportDialog`. | Unwire from `EditorShell.tsx` & `useEditorActions.ts` in Item 1.4 (keep `src/legacy-editor/shell/ExportDialog.tsx` intact for `/editor/legacy`!) |

---

## Tier 3 — NOT Garbage (Keep, Unify & Wire Up)

These modules implement the real deterministic design/motion/logic engine and must be **preserved and connected**, not deleted:

- **Stage-accurate site exporter (`src/core/export/site/`):** `index.ts`, `plan.ts`, `targets.ts`, `render.tsx`, `css.ts`, `markup.ts`, `serialize.ts`, `components.ts`, `designDepth.ts`, `dotGrid.ts`, `editorExport.ts`, `exportCommands.ts` — renders via real `RenderTree`, builds responsive `@media` + `[data-mode]` CSS, component props/variants, fonts, and binary assets.
- **Exported browser runtime (`src/core/export/runtime/`):** `drivers.ts`, `scrollClips.ts`, `smoothScroll.ts`, `expressionRuntimeSource.ts`, `textFxSource.ts` — zero-dependency runtime scripts for signal bindings, expressions, layer links, effectors, scroll clips, and smooth scroll.
- **Motion lowering compiler (`src/core/export/motion/`):** `plan.ts`, `css.ts`, `framer.ts`, `gsap.ts`, `names.ts`, `types.ts` — lowers clips to CSS `@keyframes`, `motion`, or GSAP; needs to be wired into `buildSiteExport` in Item 5.
- **NodeScript DSL & Blueprint compiler (`src/core/nodescript/`):** `grammar.peg`, `Lexer.ts`, `Parser.ts`, `Serializer.ts`, `LanguageServer.ts`, `stdlib.ts`, `interactionLibrary.ts`, `interactionBridge.ts`, `blueprintCompiler.ts`, `blueprintRuntime.ts`, `blueprintDebugger.ts`, `simpleRulesEditor.ts` — needs schema unification with `document.graphs` (`src/core/document/graph.ts`) in Item 3 and wiring into `buildSiteExport` in Item 4.
- **ZIP packager (`src/compiler/export/ZipPacker.ts`):** 214 lines, zero external dependencies, supports `addFile` and `addBinary`, already used by `src/core/export/site/editorExport.ts`. (Keep; optionally move to `src/core/export/` later if `src/compiler/` is retired.)
- **Full-stack Next.js emitters (`src/compiler/emitters/PrismaSchemaEmitter.ts`, `ApiRouteEmitter.ts`, `LogicFlowEmitter.ts`):** Keep for optional full-stack Next.js export when `databaseSchemas` or server logic flows are present (Item 6).
- **Style code parser (`src/core/style/styleCode.ts`):** Real CSS declaration parser/composer used by the canvas and Details inspector.

---

## Tier 4 — Protected by Existing Routes & CI Gates (Do Not Break)

1. **`src/legacy-editor/**`** — Read-only per `DOCS/UI/UI_RULES.md`. Serves `/editor/legacy` (`src/app/editor/legacy/page.tsx`) and is exercised by `tests/e2e/export.spec.ts` (Phase 49 pixel parity + Export Site dialog tests) and multiple `compositingScenes.ts` E2E specs. Never edit or delete `src/legacy-editor/**`.
2. **`scripts/reachability-baseline.json`** — Enforced by `npm run check:reachable` in `.github/workflows/ci.yml`. Any PR that wires a baselined file (`blueprintCompiler.ts`, `export/motion/plan.ts`, etc.) or deletes a baselined file **must** update the baseline via `npm run check:reachable -- --update` (or fail CI if a brand-new file is unwired).
3. **`tests/export-harness/build.mts`** — Enforced by `.github/workflows/export-harness.yml` whenever `src/compiler/**` or `src/core/export/**` changes. Imports `CrossFrameworkExporter` and `VanillaHtmlEmitter` directly — **do not delete those Tier 2 emitters until `build.mts` is migrated in Item 2.**
