# Code Generation & Blueprint Logic Roadmap

> **Goal:** Make LazyLayout's core USP actually work end-to-end: visually designed pages (fills, gradients, shadows, shapes, SVGs, responsive breakpoints, token modes, motion clips, and Blueprint/NodeScript logic) compile deterministically into clean, runnable multi-framework repositories (`Next.js`, `React Vite`, `Vue 3 / Nuxt`, `Svelte`, `HTML/CSS/JS`) with far fewer LLM tokens than raw code generation.

---

## Root Causes Identified

1. **Active UI calls the wrong compiler:** Code mode (`CodePanel.tsx`, `useCompiledFiles.ts`, `codeExport.ts`) and the new `ExportDialog.tsx` call the incomplete legacy `src/compiler/` (`ReactComponentEmitter`, `StyleEmitter`, `GitExporter`) and even fall back to hardcoded prototype demo code (`codeGenerator.ts`), instead of calling the stage-accurate `src/core/export/site/` (`buildSiteExport`).
2. **Legacy emitters drop modern design fidelity:** `StyleEmitter` ignores `paint.fills`, `paint.shadows`, `paint.strokes`, `shape.*`, and `style.custom`; `ReactComponentEmitter` only handles 6 of 27 archetypes, emits hidden layers, leaves `handleClick` undeclared in `emitPage()`, and emits broken CSS import paths.
3. **Multi-framework controls are disconnected UI:** `CodeInspector`'s framework/styling/animation selectors are local component `useState`; `ExportDialog`'s setup/styling dropdowns are `disabled` (`"Soon"`); `CrossFrameworkExporter`, `VueComponentEmitter`, and `VanillaHtmlEmitter` are unused single-element stubs; and `src/core/export/site/targets.ts` only supports `html`, `vite`, and `next` (no Vue or Svelte).
4. **Blueprint / NodeScript logic is split across 3 incompatible formats and unwired from export:**
   - `document.graphs` (`InteractionGraph` in `src/core/document/graph.ts`, used by real designs like `test-videos/glassborder.gen.mts`) has **0** codegen callers.
   - `useProjectStore.blueprintGraphs` (`BlueprintGraph` in `src/core/ast/ASTManager.ts`) only feeds `LogicFlowEmitter` (`server/logic/*.ts`, disconnected from UI).
   - `src/core/nodescript/blueprintCompiler.ts` (`compileBlueprintToTarget`) has **0** production callers, expects `BlueprintGraph` instead of `InteractionGraph`, and only supports flat linear action chains.
5. **Motion clips & states are not wired into exported sites:** `core/export/motion/` (`plan.ts`, `css.ts`, `framer.ts`, `gsap.ts`) is unwired from `buildSiteExport`, and `GSAPAnimationEmitter` emits orphaned hook files.

---

## Branch, Sub-Branch & PR Workflow

Every item below will be executed incrementally so nothing regresses:

1. **One parent integration branch per Master Item:** `feat/codegen-0N-<slug>` branched from `main`.
2. **Small sub-branches per Phase / Sub-Phase:** `feat/codegen-0Na-<slug>`, `feat/codegen-0Nb-<slug>`, etc., branched from the item's parent branch (or stacked cleanly).
3. **PR & Merge Gate per Sub-Phase / Item:**
   - Run local checks (`npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run test:unit:full-edition`, `npm run build`, `npm run check:reachable`, `npm run check:no-adhoc-compat`, `npm run check:doc-links`, relevant Playwright E2E specs, and `npm run export-harness` when touching exporters).
   - Open a PR via `gh pr create`, wait for GitHub Actions (`verify`, `E2E`, and `Export Build Harness` when triggered) to pass green, then merge.
   - Run `graphify update .` after code edits to keep `graphify-out/` current.
   - **Never** edit `src/legacy-editor/**` or break `/editor/legacy` E2E parity (`tests/e2e/export.spec.ts`).

---

## Master Ordered Task List

### Item 1 — Unify Code Mode & Export Dialog onto `src/core/export/site/` + Shared Export Config Store
- **Status:** Completed (`PR #221` merged into `main`)
- **Detailed Plan:** [PLAN_01_UNIFY_CODEGEN_BACKBONE.md](./PLAN_01_UNIFY_CODEGEN_BACKBONE.md)
- **Goal:** Replace the broken `src/compiler/` + `codeGenerator.ts` wiring in Code mode and `ExportDialog` with `buildSiteExport()` / `exportLayerCode()` backed by a shared `useCodeExportConfigStore`.
- **Dependencies:** None (must land first so every later item flows directly into the live UI and exports).
- **Deliverables:**
  - Shared `useCodeExportConfigStore` (`target`, `styling`) driving `CodePanel`, `FilesTree`, `CodeInspector`, `codeExport.ts`, and `ExportDialog`.
  - `siteExportAdapter.ts` mapping `SiteExport` (`buildSiteExport` / `exportCurrentSite`) to `CompiledFile[]` and binary-safe ZIP download.
  - Real `exportLayerCode()` inspection in `CodeInspector` (replacing hardcoded `cxGen` / `hero` prototype).
  - Enabled Target & Styling selectors in `ExportDialog`; removal of duplicate legacy `<ExportDialog />` from `EditorShell.tsx`.
- **Exit Gate:** Real designs (`paint.fills`, `paint.shadows`, SVGs, hidden layers) render identically in Code mode & exported Next.js / Vite / HTML ZIPs; switching Target/Styling updates files live; `tests/e2e/code-mode-export.spec.ts`, `tests/e2e/export.spec.ts`, and CI pass green.

### Item 2 — Add Multi-Framework Targets (Vue 3 / Nuxt & Svelte 5) onto `SitePlan` + Migrate `export-harness`
- **Status:** Completed (`PR #229` merged into `main`)
- **Detailed Plan:** [PLAN_02_MULTI_FRAMEWORK_TARGETS.md](./PLAN_02_MULTI_FRAMEWORK_TARGETS.md)
- **Goal:** Make multi-framework export real on top of `SitePlan` (`src/core/export/site/plan.ts`) instead of single-element stubs.
- **Dependencies:** Item 1.
- **Deliverables:**
  - `toVueSfc` / Vue 3 Vite (and optional Nuxt) target in `src/core/export/site/targets.ts`, supporting CSS, Scoped CSS, and Tailwind utilities plus component props/variants and assets.
  - `toSvelte` / Svelte 5 Vite target in `src/core/export/site/targets.ts`.
  - Update `useCodeExportConfigStore`, `CodeInspector`, `CodePanel`, `SyntaxHighlighter`, and `ExportDialog` to expose Vue 3 and Svelte alongside Next.js, Vite + React, and HTML.
  - Add Vue and Svelte fixture builds to `tests/export-harness/build.mts` and migrate `build.mts` off `CrossFrameworkExporter`, `VueComponentEmitter`, and `VanillaHtmlEmitter`.
- **Exit Gate:** `npm run export-harness -- --self-test` builds and typechecks real multi-layer `SiteExport` output for Next.js, Vite+React, Vue 3, Svelte 5, and HTML.

### Item 3 — Unify Blueprint / NodeScript (`document.graphs` <-> `.nls` IR <-> Preview Runtime) & Real Logic Workspace
- **Detailed Plan:** [PLAN_03_UNIFY_BLUEPRINT_NODESCRIPT.md](./PLAN_03_UNIFY_BLUEPRINT_NODESCRIPT.md)
- **Goal:** Eliminate the 3-way split between `document.graphs` (`InteractionGraph`), `useProjectStore.blueprintGraphs` (`BlueprintGraph`), and NodeScript `.nls`.
- **Dependencies:** None strictly, best done after Item 1/2.
- **Deliverables:**
  - Bidirectional adapter/canonicalization between `InteractionGraph` (`doc.graphs`) and NodeScript `.nls` (`Parser.ts` / `Serializer.ts` / `LanguageServer.ts`) so `.nls` is the lossless textual IR for every `doc.graphs` entry.
  - Wire `blueprintRuntime.ts` (or unified graph runtime) to execute `doc.graphs` during Preview (`Click`, `Hover`, `Show`, `Hide`, `Set`, `SetVar`, `Branch`, `FlipFlop`, `Play`, `SetState`, etc.) so interactive designs like `test-videos/glassborder.gen.mts` work identically in Preview and `.nls`.
  - Replace the `"Logic is coming soon"` stub in `src/editor/panels/blueprint/BlueprintCanvas.tsx` with a real interactive graph + `.nls` inspector/editor bound to `doc.graphs` (following `DOCS/UI/UI_RULES.md`).
- **Exit Gate:** Creating or pasting a design with `doc.graphs` (e.g., `glassborder`) round-trips cleanly `InteractionGraph <-> .nls <-> InteractionGraph` and executes in Preview.

### Item 4 — Compile Blueprint / NodeScript Graphs Into Idiomatic Framework Code Inside `buildSiteExport`
- **Goal:** Turn `doc.graphs` / `.nls` into clean, dependency-free interactive logic inside every framework exported by `buildSiteExport`.
- **Dependencies:** Item 2 + Item 3.
- **Deliverables:**
  - Upgrade `src/core/nodescript/blueprintCompiler.ts` to accept canonical `InteractionGraph` / `.nls` AST and support `Branch`, `Sequence`, `FlipFlop`, `DoOnce`, variables (`GetVar`/`SetVar`), `Compare`/math, `Show`/`Hide`, `Set` style/property, `SetState`, and `Play`/`Pause`/`Reverse` clips.
  - CSS fast-path (`isGraphCssExpressible`) emits zero-JS `:hover` / `:focus-visible` / `:active` CSS rules when pure.
  - React / Next.js emitter wires `"use client"` + `useState` / event handlers (`onClick`, `onPointerEnter`, etc.) or generated `use<Graph>.ts` hook directly onto the rendered components/pages (using `data-ll` / refs).
  - Vue 3 emitter wires `ref()` + `@click` / `<script setup>` composable; Svelte emitter wires `$state` + `onclick`; HTML emitter attaches clean `<script>` DOM listeners.
  - Zero-silent-drop contract: any unsupported node type emits an explicit `buildSiteExport` warning instead of silent failure.
- **Exit Gate:** Exporting `glassborder` (with its `Click -> Hide -> Show` graph) to Next.js, Vite+React, Vue 3, Svelte 5, and HTML produces working interactive buttons when clicked in Playwright.

### Item 5 — Wire Timed Motion Clips (`core/export/motion/`), Interactive Triggers, Copy/Paste Animation & Layer States/Transitions Into `buildSiteExport`
- **Goal:** Ensure timeline animations (`doc.clips`, including `Press` / `Hover` interaction compositions), layer states (`doc.states`), and transitions (`doc.transitions`) execute interactively in Preview, can be copied/pasted across similar elements, and compile into exported sites across **all 5 targets** (`Next.js`, `React Vite`, `Vue 3`, `Svelte 5`, and `HTML & CSS`).
- **Dependencies:** Item 2 (for Vue/Svelte) + Item 1.
- **Deliverables:**
  - **Copy & Paste Animations across elements (`doc.clips` / `doc.compositions`):** Rewire `Copy animation` / `Paste animation` in `TimelineMenus.tsx` off legacy `useMotionModel` onto the real document (`doc.clips` + tracks/keyframes/triggers) AND expose `Copy animation` / `Paste animation` in Layers/canvas context menus + command palette (`motion.copyAnimation`, `motion.pasteAnimation`) with one-step Undo/Redo so multi-property keyframe animations copy cleanly onto another element.
  - **Interactive Preview playback for `Press on <Layer>` & `Hover on <Layer>` compositions:** Add an `InteractionCompositionDriver` in `StageEngine` so `kind === "interaction"` compositions actually trigger and animate when pressing or hovering the target layer on the canvas in Preview (not only when scrubbing their composition tab).
  - Call `planMotionExport(doc)` inside `buildSiteExport()` across **all 5 targets** (including static **HTML & CSS**, Vue 3, Svelte 5, Vite, Next.js) and emit:
    - CSS `@keyframes` (`core/export/motion/css.ts`) into the generated stylesheet for plain timed clips (zero JS) plus lightweight trigger listeners/CSS rules for `hover` and `press`/`click` clips.
    - `motion` (`core/export/motion/framer.ts`) or GSAP (`core/export/motion/gsap.ts`, behind explicit opt-in toggle in `useCodeExportConfigStore`) hooks/directives wired to the target layers in React, Vue, Svelte, and HTML.
  - Emit `doc.states` / `doc.transitions` CSS/state-class bindings.
  - Surface `MotionExportPlan.skipped` reasons in `buildSiteExport` warnings.
- **Exit Gate:** Copying an animation from one element pastes cleanly onto another; `Press on Group` and `Hover on Group` keyframe compositions play when clicking/hovering in Preview; and exported sites (including `HTML & CSS`) include working user-authored animations across all 5 targets.

### Item 6 — AI Token-Efficiency Loop & Optional Full-Stack Next.js Integration
- **Goal:** Deliver the full AI token-efficiency USP (`Prompt -> MDM Patch + .nls -> Deterministic Multi-Framework Code`) and optional full-stack Next.js backend scaffolding.
- **Dependencies:** Items 3, 4, 5.
- **Deliverables:**
  - Ensure AI assistant tools (`propose_mdm_patches`, `propose_nodescript_graph` in `src/ai/llm/`) produce `doc.layers`, `doc.clips`, `doc.bindings`, and `doc.graphs` (`.nls`) that immediately compile via `buildSiteExport` with zero manual fixes.
  - Add a token-efficiency benchmark script comparing `(MDM JSON + .nls IR) -> deterministic compiler` token count vs generating full multi-framework JSX/Vue/Svelte/CSS directly via LLM.
  - Wire optional full-stack Next.js generation (`PrismaSchemaEmitter`, `ApiRouteEmitter`, `LogicFlowEmitter`) into `buildSiteExport({ target: "next" })` when `databaseSchemas` or server flows exist.
- **Exit Gate:** AI-authored designs + `.nls` logic compile immediately into buildable Next.js / React / Vue / Svelte / HTML projects with measured token savings.

### Item 7 — Legacy Garbage Deletion, Reachability Baseline Cleanup & Full Real-Design Parity Gate
- **Goal:** Remove all retired Tier 1 & Tier 2 garbage documented in [LEGACY_GARBAGE_AUDIT.md](./LEGACY_GARBAGE_AUDIT.md) and lock in a permanent real-design parity CI gate.
- **Dependencies:** Items 1–6 complete and green.
- **Deliverables:**
  - Delete all Tier 1 & Tier 2 dead emitters, prototype `codeGenerator.ts`, `useCodeModels.ts`, `useExportSamples.ts`, `LiveCodeInspector.tsx`, and unused unit tests.
  - Run `npm run check:reachable -- --update` and verify 0 unexpected unwired files.
  - Add a full real-design E2E + `export-harness` parity test (e.g., `glassborder` with gradients, layered shadows, SVG icons, hidden rows, and click-toggle Blueprint graph) asserting pixel parity AND interactive click parity across Next.js, Vite+React, Vue 3, Svelte 5, and HTML.
- **Exit Gate:** Clean codebase with single unified codegen pipeline, zero dead emitters, and all CI + E2E + `export-harness` gates green on `main`.
