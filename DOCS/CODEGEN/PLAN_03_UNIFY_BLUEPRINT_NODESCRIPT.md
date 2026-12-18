# Item 3 Implementation Plan: Unify Blueprint / NodeScript (`document.graphs` <-> `.nls` IR <-> Preview Runtime) & Real Logic Workspace

> **Parent Integration Branch:** `feat/codegen-03-unify-blueprint-nodescript` (branched from `main`)
> **Parent Roadmap:** [ROADMAP.md](./ROADMAP.md) — Item 3
> **Prerequisites Completed:** [PLAN_01_UNIFY_CODEGEN_BACKBONE.md](./PLAN_01_UNIFY_CODEGEN_BACKBONE.md) (merged via PR #221), [PLAN_02_MULTI_FRAMEWORK_TARGETS.md](./PLAN_02_MULTI_FRAMEWORK_TARGETS.md) (merged via PR #229)

---

## Scope & Hard Constraints

1. **What Item 3 accomplishes:**
   - Unifies the canonical `doc.graphs` model (`InteractionGraph` in `src/core/document/graph.ts`) with NodeScript `.nls` (`src/core/nodescript/`) so `.nls` becomes the lossless, deterministic textual IR for every `InteractionGraph` in `doc.graphs` (supporting `Event.*`, `Action.*`, `Flow.*`, `Pure.*`, variables, custom events, params, pin signatures, and `@pos(x, y)`), plus undoable document commands for creating, editing, duplicating, and removing graphs.
   - Builds a unified `InteractionGraph` runtime (`src/core/nodescript/interactionRuntime.ts`) and wires it into `StageEngine` via a new `GraphDriver` (`src/core/engine/stage/GraphDriver.ts`), ephemeral `useGraphRuntimeStore` (`src/core/engine/stage/graphRuntimeStore.ts`), and `RenderContext.visibilityOverrides` in `selectRenderable`, so real interactive designs with `doc.graphs` (such as `test-videos/glassborder.gen.mts` with `Click -> Hide -> Show`) execute interactively in Preview without mutating persisted `documentStore` state or undo history.
   - Replaces the `"Logic is coming soon"` stub in `src/editor/panels/blueprint/BlueprintCanvas.tsx` with a real, lazy-loaded Logic Workspace bound to `doc.graphs` (Visual node/wire editor, synchronized live `.nls` code editor with diagnostics, starter graph presets, and live Preview trace badge), enables `Window -> Logic` in `TopBar.tsx`, and rewires `LogicSection.tsx` off fake local `useState` onto real `doc.graphs`.

2. **Codebase Findings & Follow-Ups Folded Into Item 3 (Observed on Current `main`):**
   - **`selectRenderable` filters out hidden layers at render time (`src/core/render/RenderLayer.tsx`):** Initially hidden rows toggled by `Show(layer)` actions (such as `gb_payopen` and `gb_reqopen` in `glassborder`) are currently excluded whenever `layer.visible === false`. Phase 3.3 adds an optional `visibilityOverrides?: Readonly<Record<string, boolean>>` parameter to `selectRenderable` and `RenderContext`, supplied by `Artboard.tsx` from `useGraphRuntimeStore` only while Preview is live, leaving Design/Motion/Code zero-overhead and untouched.
   - **Canvas pointer hit-testing uses `InputSource` (`src/editor/stage/Artboard.tsx` + `src/editor/stage/useCanvasEngine.ts`):** `[data-testid="stage-page"]` sets `pointerEvents: "none"`, so `GraphDriver` must read `InputSource` (`pointer()`, `presses()`, `layerRect(id)`) just like `StateDriver` and `VariantDriver`, hit-testing currently visible rendered targets in depth/paint order so overlapping hidden/shown groups (like stacked pill rows) never intercept clicks while hidden.
   - **Standalone undoable `doc.graphs` mutations missing (`src/core/store/useDocumentStore.ts`):** `useDocumentStore` currently only writes graphs inside `insertLayers(..., extras.graphs)`. Phase 3.1 adds dedicated `graphCommands.ts` backed by undoable `documentStore` commits and validated with `InteractionGraphSchema.parse()`.
   - **Disconnected Logic UI entries (`src/editor/panels/details/sections/LogicSection.tsx` & `src/editor/components/TopBar.tsx`):** `LogicSection` keeps fake `LogicItem[]` in ephemeral React `useState` instead of `doc.graphs`, and `TopBar.tsx` (`window.logic`) is disabled with `"Logic blueprint coming in Phase 42"`. Phase 3.4 rewires both onto real `doc.graphs` and the real `BlueprintCanvas` Logic Workspace.
   - **Bundle scope check (`scripts/check-bundle-scope.mts`):** Explicitly gates `src/legacy-editor/panels/blueprint/BlueprintCanvas.tsx` and `src/after/store/blueprintActions.ts` out of `/editor` chunks. Building the new Logic Workspace inside `src/editor/panels/blueprint/` and lazy-loading it via `src/editor/shell/lazyPanels.tsx` — with zero imports from `src/legacy-editor/**` or `src/after/store/blueprintActions.ts` — keeps `npm run check:bundle-scope` 100% green.

3. **Deferred / Out of Scope for Item 3 (Tracked in Later Roadmap Items):**
   - Compiling `doc.graphs` / `.nls` into idiomatic React, Next.js, Vue 3, Svelte 5, and HTML/JS code inside `buildSiteExport` (tracked in **Item 4**).
   - Copy/Paste animations across elements, interactive `Press`/`Hover` keyframe composition playback, and timed motion clip export across all 5 frameworks (tracked in **Item 5**).
   - Data binding workspace (`BlueprintCanvas mode="Data"` retains its clean coming-soon view until Data binding work; only `mode="Logic"` becomes the live Logic Workspace).
   - **Zero file deletions:** Do **not** delete `blueprintRuntime.ts`, `interactionBridge.ts`, `simpleRulesEditor.ts`, `src/after/store/blueprintActions.ts`, or any legacy file (all deletions remain deferred until **Item 7**).

4. **Mandatory Guardrails:**
   - **UI Rules (`DOCS/UI/UI_RULES.md`):** Every Tailwind utility in `src/editor/**` MUST use the `ll:` prefix and `--ll-*` semantic tokens; zero arbitrary bracket values, no glass/blur, no pills, rectangular shapes with modest radii, hairline borders, keyboard navigation with visible focus rings, >= 4.5:1 text contrast; preserve `/design-system` demos (`CodeModeDemos.tsx`).
   - **Read-only legacy & untracked files:** Never edit `src/legacy-editor/**` and never modify untracked local files (`.agents/rules/`, `.agents/workflows/`, `DOCS/ROADMAP_GESTALT_CAPABILITIES.md`, `reports/*`, `scripts/manual_test_runners/*`, `test-videos/*`).
   - **Local Verification Gate per Phase:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npm run test:unit`, `NEXT_PUBLIC_EDITION=full npm run test:unit`, `npm run build`, `npm run check:reachable`, `npm run check:bundle-scope`, `npm run check:no-adhoc-compat`, `npm run check:doc-links`, relevant Playwright Chromium E2E specs, `npm run export-harness -- --self-test` (when touching exporters), and `graphify update .` after code changes.

---

## Phase 3.1 — Canonical `InteractionGraph` (`doc.graphs`) <-> `.nls` Lossless IR & Undoable Graph Commands

- **Sub-branch:** `feat/codegen-03a-graph-nls-ir` (branched from `feat/codegen-03-unify-blueprint-nodescript`)
- **PR Target:** `feat/codegen-03-unify-blueprint-nodescript`

### Sub-Phase 3.1.1 — Create `src/core/nodescript/graphSchemaAdapter.ts`
- Define a canonical pin signature table `defaultPinsForNode(kind: NodeKind, type: string)` covering every node type in `GRAPH_EVENTS`, `GRAPH_ACTIONS`, `GRAPH_FLOW`, and `GRAPH_PURE` from `src/core/document/graph.ts` (`Click`, `HoverStart`, `PointerDown`, `Mount`, `VarChanged`, `Custom`, `Show`, `Hide`, `Set`, `SpringTo`, `SetVar`, `Emit`, `Wait`, `SetState`, `Play`, `Pause`, `Resume`, `Reverse`, `Branch`, `Sequence`, `FlipFlop`, `DoOnce`, `Gate`, `ForEach`, `Literal`, `GetVar`, `Compare`, `Add`, etc.).
- Implement deterministic, lossless `serializeInteractionGraphToNls(graph: InteractionGraph, options?: { includePositions?: boolean; includeHeader?: boolean }): string`:
  - Emits `#nls-version: 2.0`, `#id: <graph.id>`, `#owner: <ownerLayerId|null>`, `graph "<name>" { ... }`.
  - Emits sorted `variable <name> : <DATA_TYPE> = <literal>` and `event <name>`.
  - Emits sorted `node <id> : <Kind>.<Type>(params...) @pos(x, y)` (for instance `Event.Click`, `Action.Hide`, `Action.Show`, `Flow.Branch`, `Pure.Compare`). Emits compact `@pins(...)` metadata **only** when a node's pin IDs/types/defaults differ from `defaultPinsForNode(kind, type)` so both terse authored `.nls` and graphs with custom pin names (such as `glassborder`'s `in`/`out`) round-trip losslessly.
  - Emits sorted `wire <from.node>.<from.pin> -> <to.node>.<to.pin>`.
- Implement `parseNlsToInteractionGraph(source: string, options?: { graphId?: string; ownerLayerId?: string | null }): InteractionGraph`:
  - Parses header metadata (`#id`, `#owner`), `graph`, `variable`, `event`, `node` (params, `@pos`, optional `@pins`), and `wire` declarations.
  - Reconstructs full `InteractionGraph` and validates with `InteractionGraphSchema.parse()` so invalid pin directions, kind mismatches, undeclared variables/custom events, or data cycles fail deterministically.
- Implement `validateInteractionGraphNls(source: string, doc?: MotionDocument): readonly LanguageDiagnostic[]`:
  - Returns 1-indexed line/column spans for syntax errors, `InteractionGraphSchema` errors, and (when `doc` is provided) unresolved layer/clip/composition/tape references matching `src/core/document/references.ts`.
- Add interop helpers `interactionGraphToBlueprintGraph(graph)` and `blueprintGraphToInteractionGraph(bp, ownerLayerId?)` so legacy callers bridge cleanly until Item 4 & Item 7.

### Sub-Phase 3.1.2 — Extend `LanguageServer.ts` & Exports (`src/core/nodescript/index.ts`)
- Add `NodeScriptLanguageServer.getInteractionCompletions(source, pos, doc?)` and `NodeScriptLanguageServer.validateInteractionSource(source, doc?)` autocompleting `Event.*`, `Action.*`, `Flow.*`, `Pure.*`, node pins, declared variables, custom events, and document layer IDs/names.
- Export `graphSchemaAdapter.ts` and `graphCommands.ts` symbols cleanly from `src/core/nodescript/index.ts`.

### Sub-Phase 3.1.3 — Undoable Graph Commands (`src/core/nodescript/graphCommands.ts`)
- Create `src/core/nodescript/graphCommands.ts` built on `documentStore` (`commit` / `transact`) in `src/core/store/useDocumentStore.ts`:
  - `addGraph(graph: InteractionGraph, label?: string): string`
  - `upsertGraph(graph: InteractionGraph, label?: string): void`
  - `updateGraph(graphId: string, updater: (prev: InteractionGraph) => InteractionGraph, label?: string): void`
  - `removeGraph(graphId: string, label?: string): void`
  - `duplicateGraph(graphId: string, label?: string): string | null`
  - `createStarterGraphForLayer(layerId: string | null, preset: "click-show-hide" | "click-toggle" | "hover-opacity" | "empty", name?: string): InteractionGraph`
- Validate every mutation through `InteractionGraphSchema.parse()` inside the commit callback before updating `draft.graphs`, guaranteeing Undo (`Cmd/Ctrl+Z`) and Redo work cleanly in a single history step.

### Sub-Phase 3.1.4 — Unit Tests (`src/core/nodescript/__tests__/interactionGraphNls.test.ts`)
- Verify lossless `InteractionGraph -> .nls -> InteractionGraph` round-trip for:
  - `glassborder`'s 4-flow `Click -> Hide -> Show` graph (using custom `in`/`out` exec pins).
  - Graphs with typed variables, custom events, `Flow.Branch` / `Flow.FlipFlop`, `Pure.Compare` / `Pure.Add`, and data wires.
- Verify `validateInteractionGraphNls` reports accurate line/column diagnostics on syntax errors, missing variables/events, missing layers in `doc`, and cyclic data wires.
- Verify `addGraph` / `upsertGraph` / `removeGraph` / Undo / Redo on `documentStore`.
- **Verification before PR 3.1:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npx tsx --test src/core/nodescript/__tests__/*.test.ts`.

---

## Phase 3.2 — Unified `InteractionGraph` Runtime Engine

- **Sub-branch:** `feat/codegen-03b-interaction-graph-runtime` (branched from `feat/codegen-03-unify-blueprint-nodescript`)
- **PR Target:** `feat/codegen-03-unify-blueprint-nodescript`

### Sub-Phase 3.2.1 — Create `src/core/nodescript/interactionRuntime.ts`
- Implement `createInteractionGraphRuntime(graphs: readonly InteractionGraph[], options?: InteractionRuntimeOptions): InteractionGraphRuntime` executing canonical `InteractionGraph` objects directly (without converting to `BlueprintGraph`):
  - **Pure evaluator (demand-driven, per-frame memoized, cycle-safe):** evaluates `Literal`, `GetVar`, `GetProperty`, `GetAttribute`, `GetContact`, `Add`, `Subtract`, `Multiply`, `Divide`, `Min`, `Max`, `Clamp`, `RandomRange`, `Compare`, `And`, `Or`, `Not`.
  - **Event nodes (`GRAPH_EVENTS`):** `Mount`, `Click`, `DoubleClick`, `PointerDown`, `PointerUp`, `PointerEnter`, `HoverStart`, `PointerLeave`, `HoverEnd`, `Focus`, `Blur`, `Key`, `VarChanged`, `Custom`, `Timer`. Resolves `"self"` or omitted target/layer params against `graph.ownerLayerId`, and accepts either `params.target` or `params.layer`.
  - **Flow nodes (`GRAPH_FLOW`):** `Branch` (`then`/`else` or `true`/`false`), `Sequence` (all exec output pins in pin order), `FlipFlop` (`a`/`b` toggle + `isA` data output), `DoOnce` (including `reset` exec input), `Gate` (`open`/`close`/`toggle`/`enter` -> `exit`), and `ForEach` (capped at `maxLoopIterations`).
  - **Action nodes (`GRAPH_ACTIONS`):** `Show` (`visibility[layer] = true`), `Hide` (`visibility[layer] = false`), `Set` (`properties[layer][path] = value`), `SpringTo` (latent smooth interpolation queued across frames), `SetVar` (updates variable and triggers matching `VarChanged` listeners within the per-frame budget), `Emit` (enqueues matching `Custom` event), `Wait` (latent continuation resolved in future `stepFrame(dt)`), `SetState`, `Play`/`Pause`/`Resume`/`Reverse`/`Seek` (emits transport command records), `ScrollTo`, `FocusLayer`, and `OpenURL`.
  - **Safety & Observability:** Enforces `maxNodesPerFrame` (default `1000`), keeps a bounded ring-buffered trace log (`maxTraceEntries = 200`), and exposes `enqueueEvent`, `stepFrame(dtSec)`, `syncGraphs(graphs)`, `snapshot()`, and `reset()`.

### Sub-Phase 3.2.2 — Unit Tests (`src/core/nodescript/__tests__/interactionRuntime.test.ts`)
- Cover:
  - Exact `glassborder` graph (`gb_pay` click hides `gb_main` & shows `gb_payopen`; `gb_p_x` click hides `gb_payopen` & shows `gb_main`; `gb_req` click hides `gb_main` & shows `gb_reqopen`).
  - `Mount` firing once at startup, `HoverStart`/`HoverEnd`, `PointerDown`/`PointerUp`.
  - Variables + logic (`SetVar` -> `VarChanged` -> `GetVar` -> `Compare` -> `Branch`), `FlipFlop`, `DoOnce` + reset, `Gate`, `Sequence`.
  - Latent `Wait` and `SpringTo` advancing across multiple `stepFrame` calls.
  - `Set`, `SetState`, `Emit` -> `Custom`, and infinite-loop protection via `maxNodesPerFrame`.
- **Verification before PR 3.2:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npx tsx --test src/core/nodescript/__tests__/*.test.ts`.

---

## Phase 3.3 — Wire `GraphDriver` Into `StageEngine` & Live Preview Overrides

- **Sub-branch:** `feat/codegen-03c-preview-graph-driver` (branched from `feat/codegen-03-unify-blueprint-nodescript`)
- **PR Target:** `feat/codegen-03-unify-blueprint-nodescript`

### Sub-Phase 3.3.1 — Ephemeral Runtime Store (`src/core/engine/stage/graphRuntimeStore.ts`)
- Create `useGraphRuntimeStore` holding `active`, `visibility: Record<string, boolean>`, `variables: Record<string, Record<string, unknown>>`, `trace: readonly InteractionTraceEntry[]`, and `resetToken`, with `setRuntimeState` and `resetGraphRuntime` actions (never touching `documentStore` or undo history).

### Sub-Phase 3.3.2 — Preview Visibility Overrides in `RenderLayer.tsx` & `Artboard.tsx`
- Add optional `visibilityOverrides?: Readonly<Record<string, boolean>>` to `RenderContext` (`src/core/render/types.ts`).
- Extend `selectRenderable(layers, rootIds, previewOrExport = false, visibilityOverrides?: Readonly<Record<string, boolean>>)` in `src/core/render/RenderLayer.tsx` so an explicit override `true` / `false` overrides `layer.visible === false` when selecting renderable layers during Preview, while omitting `visibilityOverrides` preserves 100% existing behavior everywhere else.
- In `src/editor/stage/Artboard.tsx`, subscribe to `useGraphRuntimeStore((s) => s.visibility)` only when Preview is active (`useCanvasViewStore` preview mode or frame previewing) and pass `visibilityOverrides` inside `engineCtx` so `Show`/`Hide` actions show and hide rows immediately on screen without touching Design state.

### Sub-Phase 3.3.3 — Create `src/core/engine/stage/GraphDriver.ts`
- Implement `GraphDriver` following the exact architecture of `StateDriver` and `VariantDriver`:
  - Subscribes to `InputSource` (`pointer()`, `presses()`, `layerRect(id)`) plus optional window `keydown` when `live()`.
  - Hit-tests currently rendered visible layers in depth/paint order so hidden layers (whose `layerRect(id)` is `null`) never block or swallow pointer events meant for overlapping siblings.
  - Emits `Mount` once when transitioning into `live()`, tracks pointer hover transitions (`HoverStart`/`PointerEnter` and `HoverEnd`/`PointerLeave`), press transitions (`PointerDown`, `PointerUp`, `Click`, `DoubleClick`), and key events (`Key`).
  - Steps `InteractionGraphRuntime`, writes changed visibility flags to `useGraphRuntimeStore`, computes per-layer property overrides (`Set`, `SpringTo`) and state overrides (`SetState`) to feed into `StageEngine` -> `StageAdapters`/`KernelAdapter` (without triggering React re-renders), and forwards transport actions (`Play`, `Pause`, `Resume`, `Seek`) to `transport`.
  - Resets runtime state and clears all visibility/property/state overrides cleanly on `dispose()` or when exiting Preview.

### Sub-Phase 3.3.4 — Wire `GraphDriver` Into `StageEngine.ts` & `useCanvasEngine.ts`
- Add `graphs?: GraphDriverHost` to `StageEngineOptions` in `src/core/engine/stage/StageEngine.ts`, instantiate `GraphDriver`, step it inside `applyFrame` (before `stateDriver`/`kernelAdapter` seek), merge its active layer property overrides / state overrides into `StageAdapters`/`KernelAdapter` cleanly, and expose `graphLayerIds` alongside `boundLayerIds` / `stateLayerIds` so WAAPI layers affected by runtime actions route through `KernelAdapter`.
- Wire `graphs` in `src/editor/stage/useCanvasEngine.ts` (`live: () => useCanvasViewStore.getState().mode === "preview" || usePlaygroundStore.getState().open || Object.keys(useFramePreviewStore.getState().previewing).length > 0`) and expose `window.__LL_ENGINE__.graphSnapshot()` under `__LL_TEST__`.

### Sub-Phase 3.3.5 — Unit Tests (`src/core/engine/stage/__tests__/GraphDriver.test.ts`)
- Test `GraphDriver` pointer hit-testing (`Click -> Hide -> Show`, non-hit when hidden, re-hit once shown, hover enter/leave, `Mount`, and full state reset on Preview exit / `dispose()`).
- **Verification before PR 3.3:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npx tsx --test src/core/nodescript/__tests__/*.test.ts src/core/engine/stage/__tests__/*.test.ts src/core/timeline/__tests__/timeline.test.ts`.

---

## Phase 3.4 — Real Logic Workspace (`BlueprintCanvas`) & `/editor` Entry Points

- **Sub-branch:** `feat/codegen-03d-real-logic-workspace` (branched from `feat/codegen-03-unify-blueprint-nodescript`)
- **PR Target:** `feat/codegen-03-unify-blueprint-nodescript`

### Sub-Phase 3.4.1 — Workspace Store (`src/editor/panels/blueprint/useLogicWorkspaceStore.ts`)
- Create `useLogicWorkspaceStore` holding `open: boolean`, `activeGraphId: string | null`, `activeView: "visual" | "nls" | "split"`, `targetLayerId: string | null`, and actions (`openLogic(graphId?, layerId?)`, `closeLogic()`, `setActiveGraph(id)`, `setActiveView(view)`).

### Sub-Phase 3.4.2 — Build Real Logic Workspace Components Under `src/editor/panels/blueprint/`
Strictly follow `DOCS/UI/UI_RULES.md` (`ll:` prefix, `--ll-*` semantic tokens only, zero arbitrary values, no glass/blur/pills, rectangular geometry, hairline borders, keyboard accessible buttons/inputs, >= 4.5:1 contrast) and **zero imports** from `src/legacy-editor/**` or `src/after/store/blueprintActions.ts`:
- **`src/editor/panels/blueprint/BlueprintCanvas.tsx`:**
  - Preserves exported `BlueprintCanvasProps` (`mode?: "Logic" | "Data"`, `onBack?: () => void`, `className?: string`) so `CodeViewLabView.tsx` and `CodeModeDemos.tsx` continue to render cleanly.
  - When `mode === "Data"`, keeps the clean coming-soon view.
  - When `mode === "Logic"`, renders the real full Logic Workspace:
    - Top header: `Back` button (`Esc`), active graph title input (undoable rename), `Visual | Split | .nls` view segmented toggle, live `Preview Trace` indicator (reading `useGraphRuntimeStore`), `"Test in Preview"` button (closes Logic overlay and switches canvas mode to `"preview"`), and `"Undo"` / `"Redo"`.
    - Left sidebar: list of all `doc.graphs` entries (showing owner layer badge, node/wire counts, duplicate & delete buttons) + `+ New Graph` preset menu (`Click -> Show / Hide`, `Click Toggle`, `Hover Opacity`, `Empty Graph`).
    - Main workspace body: Visual Flow (`BlueprintFlowView`) and/or Live `.nls` Editor (`NodeScriptEditor`).
- **`src/editor/panels/blueprint/BlueprintFlowView.tsx`:**
  - Interactive node-and-wire canvas backed directly by the selected `InteractionGraph` in `doc.graphs`:
    - Nodes grouped and color-tokenized by kind (`event`, `flow`, `action`, `pure`) with typed exec (`in`/`out`/`then`/`else`) and data pins.
    - Pointer-draggable node cards committing updated `position: [x, y]` cleanly via `graphCommands.updateGraph`.
    - SVG cubic bezier wires with click-to-connect pin linking (enforcing `InteractionGraphSchema` direction/kind/type compatibility) and click-to-delete wire/node.
    - `+ Add Node` categorized toolbar/menu (`Event`, `Flow`, `Action`, `Pure`).
    - Right inspector sub-pane for editing the selected node's `params` (with live `doc.layers` picker for `target`/`layer`), declaring/editing graph `variables` (`number`, `bool`, `string`, `color`, `layer`), and declaring `customEvents`.
- **`src/editor/panels/blueprint/NodeScriptEditor.tsx`:**
  - Synchronized textual `.nls` editor displaying `serializeInteractionGraphToNls(activeGraph)`.
  - Runs `validateInteractionGraphNls(draftSource, doc)` live on edits, showing inline line:column diagnostics with clear error descriptions.
  - Provides `Apply (.nls -> Graph)` (disabled while errors exist, `Ctrl/Cmd+Enter`), `Format` (canonicalizes via parse + re-serialize), and `Copy .nls` actions.

### Sub-Phase 3.4.3 — Lazy-Load & Enable Logic Entry Points in `/editor`
- **`src/editor/shell/lazyPanels.tsx`:** Export `LazyBlueprintCanvas = preloadablePanel("blueprint", () => import("@/editor/panels/blueprint/BlueprintCanvas").then((m) => m.BlueprintCanvas))` (keeping initial `/editor` Design bundle lean and satisfying `check:bundle-scope`).
- **`src/editor/components/TopBar.tsx`:** Enable `Window -> Logic` (`window.logic`, removing `disabled: true` / `"coming in Phase 42"`).
- **`src/editor/shell/useEditorActions.ts` & `src/editor/shell/EditorShell.tsx`:** Handle `window.logic` and `dockFullPage("logic" | "blueprint")` to open `useLogicWorkspaceStore.getState().openLogic(...)`, and mount `<LazyBlueprintCanvas mode="Logic" onBack={() => closeLogic()} />` overlay in `EditorShell.tsx` when open.
- **`src/editor/panels/details/sections/LogicSection.tsx` & `DetailsInspector.tsx`:**
  - Replace local `useState<LogicItem[]>` with live `useDocument` subscription to `doc.graphs` filtered to graphs referencing or owned by `selectedId`.
  - `+` creates a real starter `InteractionGraph` on the selected layer via `createStarterGraphForLayer` + `addGraph` (and optionally opens the Logic Workspace); clicking `Open` opens that exact graph in `BlueprintCanvas`; clicking `-` removes it undoably via `removeGraph`.
  - Pass `onOpenBlueprint` cleanly inside `DetailsInspector.tsx` (`InspectorExtras` for `data-logic` in Code mode too!).
- **Verification before PR 3.4:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npm run build`, `npm run check:reachable`, `npm run check:bundle-scope`, `npm run check:no-adhoc-compat`.

---

## Phase 3.5 — E2E Parity Gate (`glassborder` Interactive Preview & Round-Trip) & Final Merge

- **Sub-branch:** `feat/codegen-03e-e2e-and-merge` (branched from `feat/codegen-03-unify-blueprint-nodescript`)
- **PR Target:** `feat/codegen-03-unify-blueprint-nodescript` -> then `feat/codegen-03-unify-blueprint-nodescript` -> `main`

### Sub-Phase 3.5.1 — Add `tests/e2e/blueprint-logic-preview.spec.ts`
Add end-to-end Chromium tests on `/editor`:
1. **Logic Workspace Lifecycle & `.nls` Round-Trip:**
   - Open `Window -> Logic`, create a `Click -> Show / Hide` graph (or load `glassborder`-style rows), inspect it in both Visual Flow and `.nls` view, edit a node param or add a comment/variable in `.nls`, verify live diagnostic validation catches an invalid node and clears when fixed, click Apply, verify Undo/Redo (`Cmd/Ctrl+Z`, `Cmd/Ctrl+Shift+Z`) preserves graph consistency, and verify Code Mode's right-panel `Logic` section lists the real graph (`Open` jumps right to it).
2. **`glassborder`-Style Interactive Preview Parity:**
   - Seed a page with a main row (visible) and two detail rows (initially hidden: `"Pay Open"`, `"Request Open"`) plus a canonical `InteractionGraph` wiring `Click(Pay) -> Hide(Main) -> Show(Pay Open)` and `Click(Pay Close) -> Hide(Pay Open) -> Show(Main)`.
   - Enter **Preview** mode: assert `"Main"` is visible and `"Pay Open"` is hidden.
   - Click the `"Pay"` pill on canvas -> assert `"Main"` hides and `"Pay Open"` appears on stage!
   - Click `"Pay Close"` on `"Pay Open"` -> assert `"Pay Open"` hides and `"Main"` reappears!
   - Exit Preview back to Design -> assert document design visibility (`visible` flags) returned to its original pre-Preview state untouched.

### Sub-Phase 3.5.2 — Full Local Verification Gate & Merge to `main`
Run every check before merging `feat/codegen-03-unify-blueprint-nodescript` into `main`:
1. `npm run typecheck`
2. `npx eslint src tests --max-warnings=463`
3. `npm run test:unit`
4. `NEXT_PUBLIC_EDITION=full npm run test:unit`
5. `npm run build`
6. `npm run check:reachable`
7. `npm run check:bundle-scope`
8. `npm run check:no-adhoc-compat`
9. `npm run check:doc-links`
10. `npm run export-harness -- --self-test`
11. `npx playwright test tests/e2e/blueprint-logic-preview.spec.ts tests/e2e/code-mode-export.spec.ts tests/e2e/export.spec.ts --project=chromium`
12. `npx playwright test tests/e2e/wire-64-71.spec.ts --project=chromium --workers=1`
13. Verify `git diff --stat main...HEAD` contains **0 deleted files** and **0 edits to `src/legacy-editor/**`**
14. `graphify update .`

---

## Verification & User-Impact Summary

| Phase | Branch | Key User-Visible Result After Merge | Verification Command |
| :--- | :--- | :--- | :--- |
| **3.1** | `feat/codegen-03a-graph-nls-ir` | Lossless `doc.graphs` <-> `.nls` IR, autocomplete/diagnostics, and undoable graph commands | `interactionGraphNls.test.ts` + `typecheck` + `eslint` |
| **3.2** | `feat/codegen-03b-interaction-graph-runtime` | Unified deterministic runtime executing `Click`, `Hover`, `Show`/`Hide`, variables, flow & latent actions | `interactionRuntime.test.ts` + `typecheck` |
| **3.3** | `feat/codegen-03c-preview-graph-driver` | **Preview mode runs interactive logic live on canvas** (e.g. clicking Pay opens hidden pill row) without altering Design | `GraphDriver.test.ts` + `timeline.test.ts` + `typecheck` |
| **3.4** | `feat/codegen-03d-real-logic-workspace` | **Users open & edit real Blueprints + `.nls` inside `/editor`** (`Window -> Logic` & Inspector `Logic` section) | `next build` + `check:bundle-scope` + `check:reachable` |
| **3.5** | `feat/codegen-03e-e2e-and-merge` | Full Chromium E2E proof for Logic Workspace `.nls` editing and interactive `glassborder` Preview clicks; Item 3 merged into `main` | Full local gate + `blueprint-logic-preview.spec.ts` -> PR to `main` |
