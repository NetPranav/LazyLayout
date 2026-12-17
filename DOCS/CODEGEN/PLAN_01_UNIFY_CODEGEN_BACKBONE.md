# Item 1 Implementation Plan: Unify Code Mode & Export Dialog onto `src/core/export/site/`

> **Parent Integration Branch:** `feat/codegen-01-unify-backbone` (branched from `main`)
> **Parent Roadmap:** [ROADMAP.md](./ROADMAP.md) — Item 1
> **Legacy Audit Reference:** [LEGACY_GARBAGE_AUDIT.md](./LEGACY_GARBAGE_AUDIT.md)

---

## Scope & Hard Constraints

1. **What Item 1 accomplishes:**
   - Every code viewer, file tree, quick export, inspector, and Export dialog in the new editor (`/editor`) uses **one** real compiler: `src/core/export/site/` (`buildSiteExport`, `exportCurrentSite`, `exportLayerCode`).
   - Selecting Target (`Next.js`, `Vite + React`, `HTML & CSS`) or Styling (`Plain CSS`, `CSS Modules`, `Tailwind`) in either `CodeInspector` or `ExportDialog` updates **all** code views and ZIP exports live through a single shared config store.
   - Real canvas designs (`paint.fills` gradients, `paint.shadows`, `paint.strokes`, `shape.*`, SVG icons, fonts, binary assets, breakpoints, token modes, hidden layers) export cleanly with zero editor `--ll-*` CSS variable leakage and zero hardcoded `"Hero"` / `"Design it once"` prototype fallback.
2. **What Item 1 does NOT do yet (deferred to Items 2–7):**
   - Vue / Svelte targets (Item 2), `document.graphs` / NodeScript compilation (Items 3–4), timed motion clip export (Item 5), and deleting `src/compiler/**` files still used by `tests/export-harness/build.mts` (Item 7).
3. **Mandatory Guardrails:**
   - **UI Rules (`DOCS/UI/UI_RULES.md`):** All Tailwind classes in `src/editor/**` MUST use the `ll:` prefix; colors/spacing/radii MUST use `--ll-*` tokens; no arbitrary values (`ll:w-[37px]`); no restyling of existing layout/visuals outside functional wiring.
   - **Read-only legacy:** Do **NOT** edit anything under `src/legacy-editor/**`. Keep `/editor/legacy` and `tests/e2e/export.spec.ts` passing unchanged.
   - **CI Gates:** Must pass `npm run typecheck`, `npm run lint` (`--max-warnings=463`), `npm run test:unit`, `npm run test:unit:full-edition`, `npm run build`, `npm run check:reachable`, `npm run check:no-adhoc-compat`, `npm run check:bundle-scope`, and Playwright E2E.

---

## Phase 1.1 — Shared Export Config Store & `SiteExport` Adapter

- **Sub-branch:** `feat/codegen-01a-config-store-and-adapter` (branched from `feat/codegen-01-unify-backbone`)
- **PR Target:** `feat/codegen-01-unify-backbone`

### Sub-Phase 1.1.1 — Extract `EmittedLine` and `cxDiff` from `codeGenerator.ts`
- **Problem:** `SyntaxHighlighter.tsx` (line 6) and `CodePanel.tsx` (line 36) import `EmittedLine` and `cxDiff` from the 1,411-line prototype `codeGenerator.ts`.
- **Action:**
  - Create `src/editor/panels/code-view/codeDiff.ts` containing `EmittedLine` and `cxDiff(oldLines, newLines)` (plus `DiffResult` interface).
  - Update `src/editor/panels/code-view/SyntaxHighlighter.tsx` to import `type { EmittedLine }` from `./codeDiff`.
  - Leave `codeGenerator.ts` temporarily until Phase 1.3 finishes replacing `CodeInspector.tsx`'s last `cxGen` reference.

### Sub-Phase 1.1.2 — Create `useCodeExportConfigStore`
- **File:** `src/editor/panels/code-view/codeExportConfigStore.ts`
- **State & Actions:**
  - `target: Target` (`"next" | "vite" | "html"`, default `"next"`)
  - `styling: Styling` (`"css" | "modules" | "tailwind"`, default `"css"`)
  - `setTarget(target: Target): void`
  - `setStyling(styling: Styling): void`
  - Pure helper `effectiveStyling(target: Target, styling: Styling): Styling` -> returns `"css"` when `target === "html"`, otherwise `styling`.
- **Design check:** No persistence side-effects needed yet; synchronous Zustand store so React hooks and imperative `codeExport.ts` functions always read identical state.

### Sub-Phase 1.1.3 — Create `siteExportAdapter.ts`
- **File:** `src/editor/panels/code-view/siteExportAdapter.ts`
- **Responsibilities:**
  1. **Synchronous preview compilation (`compileSitePreview`):**
     - Accepts `{ doc: MotionDocument, target: Target, styling: Styling, projectName: string, pages?: Record<string, PageDefinition>, assetMetaOnly?: boolean }`.
     - Note: `buildSiteExport()` in `src/core/export/site/index.ts` is `async` only because of `options.readAsset(id)` reading blobs from IndexedDB (`AssetStore`). When called with an async wrapper OR without `readAsset` (for synchronous live preview of text files), check whether `buildSiteExport` can be called asynchronously in `useCompiledFiles` / `exportFiles` with a monotonic request counter, OR provide `compileSiteSnapshot()` calling `buildSiteExport(doc, { target, styling, projectName, loading })`.
     - Let's verify in code: `compileNow()` in `codeExport.ts` is called synchronously by `logCompileRun()` and `exportCurrentFile()`, while `exportCurrentSite()` in `src/core/export/site/editorExport.ts` is `async`.
     - Therefore:
       - Provide **synchronous** `buildSitePreviewSync(doc, { target, styling, projectName, pages })` (using `buildPlan` + `writeTarget` + `buildDriversExport` + `buildScrollClipsSource` + `buildSmoothScrollSource` + `photoCredits`, or extracting a shared sync helper in `src/core/export/site/index.ts` if appropriate—note `buildSiteExport` itself only `await`s `options.readAsset` in lines 51–55! Factoring a pure synchronous `assembleSiteExport(doc, options, assets)` in `src/core/export/site/index.ts` that both `buildSiteExport` and sync preview call avoids duplicating a single line of logic!).
       - Provide **async** `compileSiteWithAssets()` via `exportCurrentSite({ target, styling, projectName })` for full ZIP downloads (`exportRepoZip`) and `ExportDialog` so real uploaded images/fonts from `AssetStore` are always packed as binary files.
  2. **File Mapping (`toCompiledFiles`):**
     - Extend `CompiledLang` in `useCompiledFiles.ts` (or shared `types.ts`) to `"tsx" | "ts" | "js" | "css" | "html" | "json" | "md"`.
     - Map `SiteFile` -> `CompiledFile`:
       - `path` -> `id`, `name`, `dir`
       - `lang`: `.tsx` -> `"tsx"`, `.ts`/`.mts` -> `"ts"`, `.js`/`.mjs` -> `"js"`, `.css` -> `"css"`, `.html` -> `"html"`, `.json` -> `"json"`, `.md` -> `"md"`
       - `cat`: `"Pages"` (`app/**/page.tsx`, `app/**/loading.tsx`, `src/pages/*.tsx`, `*.html`), `"Components"` (`components/**`, `src/components/**`), `"Styles"` (`*.css`), `"Config"` (all other text/asset files)
       - `type`: map cleanly for compatibility with `FileItem["cat"]` and `CompiledFile`.
       - Skip binary `Uint8Array` asset bytes from text editor tabs or represent them safely as `isBinary: true` with a non-editable summary string (`"(Binary asset: N bytes)"`).
  3. **Metadata extraction:**
     - Parse `package.json` (when present, i.e., `next` / `vite`) to return `deps: string[]` (`["next@^16.0.0", "react@^19.0.0", ...]`), empty array for `html`.
     - Compute `totalBytes`, `warnings: string[]`, and `durationMs`.
  4. **Binary-safe ZIP export (`downloadSiteArchive`):**
     - Calls `exportCurrentSite({ target, styling })`, filters by optional `include?: ReadonlySet<string>`, packs `string` entries via `ZipPacker.addFile` and `Uint8Array` entries via `ZipPacker.addBinary`, and triggers browser download `<slug>-<target>.zip`.

### Sub-Phase 1.1.4 — Unit Tests for Adapter
- **File:** `src/editor/panels/code-view/__tests__/siteExportAdapter.test.ts`
- **Test cases:**
  - Builds a realistic `MotionDocument` modeled after `test-videos/glassborder.gen.mts` (container with `paint.fills` linear gradient, `paint.shadows` drop+inner shadow, `icon` with `svg.path` + `svg.stroke`, text layer, and a `visible: false` hidden container).
  - Runs adapter across `next`, `vite`, and `html` with `css`, `modules`, and `tailwind` styling.
  - Asserts:
    1. Generated CSS contains `linear-gradient`, `box-shadow`, and does **not** contain `var(--ll-surface-canvas)`.
    2. Generated markup contains `<svg` and the text content, and omits the `visible: false` layer.
    3. No `"Design it once. Ship it lazily."` fallback appears.
    4. `package.json` parses cleanly for `next` and `vite`; `index.html` + `styles.css` appear for `html`.
    5. `effectiveStyling("html", "tailwind") === "css"`.
- **Verification before PR 1.1:** `npm run typecheck && npm run test:unit && npm run test:unit:full-edition && npm run lint`.

---

## Phase 1.2 — Rewire `useCompiledFiles`, `codeExport`, `CodePanel`, and `FilesTree`

- **Sub-branch:** `feat/codegen-01b-wire-code-panel-and-files-tree` (branched from `feat/codegen-01-unify-backbone`)
- **PR Target:** `feat/codegen-01-unify-backbone`

### Sub-Phase 1.2.1 — Rewrite `src/editor/panels/code-view/useCompiledFiles.ts`
- Subscribe to `useDocument((d) => d)` (or relevant slices: `layers`, `breakpoints`, `tokens`, `variables`, `styles`, `bindings`, `clips`, `assets`, `effects`, `fonts`, `dataBlocks`), `useProjectStore((s) => s.pages)`, `useProjectMetaStore((s) => s.projectName)`, and `useCodeExportConfigStore((s) => [s.target, s.styling])`.
- Debounce rapid canvas drag updates (~120ms) while applying `target`/`styling` switches immediately so UI switches feel instantaneous without lagging canvas drags.
- Return `{ files: CompiledFile[], warnings: string[], deps: string[], totalBytes: number, durationMs: number }`.
- Ensure `compiledFilesToTree(files)` still builds clean sorted folder hierarchy (`app/`, `components/`, `src/`, `public/`, root configs).

### Sub-Phase 1.2.2 — Rewrite `src/editor/panels/code-view/codeExport.ts`
- Update every exported function to use `useCodeExportConfigStore.getState()` + `siteExportAdapter` / `exportCurrentSite`:
  - `compileNow()` -> synchronous `compileSitePreview(...)`
  - `repoSummary()` -> `{ files, bytes, deps, name, warnings }` from current target/styling output
  - `repoFiles()` -> async `exportCurrentSite({ target, styling })` (or sync preview for non-binary)
  - `exportRepoZip(include?: ReadonlySet<string>)` -> async `downloadSiteArchive(include)` (preserving binary images/fonts)
  - `exportCurrentFile(path?: string)` -> downloads the active file (handles both string and binary)
  - `npmInstallCommand()` / `copyNpmInstall()` -> reads `deps` from generated `package.json` (handles `html` cleanly with `"No npm dependencies (static HTML)"` or `"npm install"`)
  - `logCompileRun()` -> runs `compileNow()`, logs file count, duration (ms), and any `warnings` to `consoleStore`.

### Sub-Phase 1.2.3 — Update `src/editor/panels/code-view/CodePanel.tsx`
- **Remove prototype fallback:**
  - Remove `cxGen`, `cxFiles`, `FILE_OF`, `DEFAULT_CODE_STATE`, `fName`, `fPath`, `fLang`, `fIcon`, and `useCodeModels` imports.
  - Import `cxDiff` from `./codeDiff`.
  - When `compiled.files.length === 0` (truly empty document with no frames and no `propFiles`), render a clean empty state (`"Add a frame on the canvas to generate code."`) instead of fake `Hero.tsx`.
- **Language & icon support:**
  - Update `langOf`, `iconKeyOf`, `langLabelMap`, and `SyntaxHighlighter` prop types to support `"tsx"`, `"ts"`, `"js"`, `"css"`, `"html"`, `"json"`, `"md"` (`markdown`).
  - Verify `SyntaxHighlighter.tsx` handles `"html"` and `"javascript"` tokens cleanly (it already declares `"html"` and `"javascript"` in `SyntaxHighlighterProps["language"]` at line 11!).
- **Tab & selection sync:**
  - When `realActiveId` changes because `target` switched (e.g. `app/page.tsx` -> `index.html`), automatically fall back to the first matching page file (`index.html`, `src/App.tsx`, `app/page.tsx`, or `compiled.files[0]`) instead of showing a blank/stale tab.
  - Update `handleExportZip` to call `void exportRepoZip()` from `./codeExport` so binary assets and `target`/`styling` match everywhere.
  - Keep existing `ll:` classes, icons, and toolbar layout untouched per `UI_RULES.md`.

### Sub-Phase 1.2.4 — Update `src/editor/shell/left-panel/FilesTree.tsx`
- Ensure `getFileIcon(name, isFolder)` renders appropriate `lucide-react` icons for `.html`, `.md`, `.js`, `.css`, `.json`, `.tsx`, `.ts` (using existing `Code`, `Hash`, `Braces`, `File` icons).
- Verify category filter (`All`, `Pages`, `Components`, `Styles`, `Config`) works with the new `CompiledFile["cat"]` values.
- **Verification before PR 1.2:** `npm run typecheck && npm run lint && npm run test:unit && npm run test:unit:full-edition`.

---

## Phase 1.3 — Rewire `CodeInspector` to Shared Config & Real `exportLayerCode`

- **Sub-branch:** `feat/codegen-01c-wire-code-inspector` (branched from `feat/codegen-01-unify-backbone`)
- **PR Target:** `feat/codegen-01-unify-backbone`

### Sub-Phase 1.3.1 — Project Mode in `src/editor/panels/code-view/CodeInspector.tsx`
- Delete local `fw`, `sty`, `anim`, `ts`, `compNames`, `expTypes`, `compProps`, `depsList` fake generator state.
- Connect directly to `useCodeExportConfigStore`:
  - **Output / Target selector:** `Next.js`, `React (Vite)`, `HTML` (mapped to `"next"`, `"vite"`, `"html"`). Keep the `SegmentedControl` / `Select` layout matching existing tokens & `ll:` classes.
  - **Styling selector:** `Plain CSS` (`"css"`), `CSS Modules` (`"modules"`), `Tailwind` (`"tailwind"`). Disable when `target === "html"` with hint `"HTML uses Plain CSS"`.
  - **Project header:** Display real `useProjectMetaStore((s) => s.projectName) || "MyProject"` instead of hardcoded `"MyProject"`.
  - **Output stats:** Read `files`, `totalBytes`, `deps` from `useCompiledFiles()` (eliminates redundant re-packaging on every render).

### Sub-Phase 1.3.2 — Layer Mode in `CodeInspector.tsx`
- Replace `cxGen(fileId, ...)` in Layer state (`inspectorKind === "layer"`) with `exportLayerCode(doc, selectedElementId)` from `@/core/export/site`:
  - Show selected layer's real `name` and archetype icon.
  - Extract root tag (`<button>`, `<h1>`, `<div>`, `<svg>`, etc.) from `layerCode.html`.
  - Show real CSS class / Tailwind utility classes (from `layerCode.jsx` / `layerCode.tailwind` depending on active `styling`).
  - Parse real CSS declarations from `layerCode.css` to render in the `"Declarations"` list.
  - Display any `layerCode.warnings` clearly if present.
  - Wire `"Open in Motion"` button to `useEditorStore` / mode setter (`"motion"`) and `"Jump to code"` button to select the layer's page file in `useCodeFilesStore` and find its `data-ll` / class selector line.

### Sub-Phase 1.3.3 — File Mode & Cleanup
- Update File state (`inspectorKind === "file"`) to read the selected `CompiledFile` from `useCompiledFiles()` / `useCodeFilesStore` (displaying real file name, path, line count, KB size, copy path, download file) instead of `cxGen`.
- Remove unused imports of `codeGenerator.ts` and `useCodeModels.ts` from `CodeInspector.tsx` and `CodePanel.tsx`.
- Update `src/editor/panels/code-view/CodeViewLabView.tsx` if any props/imports changed (replace `LiveCodeInspector` usage or ensure `CodeViewLabView` compiles cleanly).
- Verify `/design-system/code-view` renders cleanly without errors.
- **Verification before PR 1.3:** `npm run typecheck && npm run lint && npm run test:unit && npm run build`.

---

## Phase 1.4 — Enable Framework/Styling Controls in `ExportDialog` & Unify Dialog Mounts

- **Sub-branch:** `feat/codegen-01d-unify-export-dialog` (branched from `feat/codegen-01-unify-backbone`)
- **PR Target:** `feat/codegen-01-unify-backbone`

### Sub-Phase 1.4.1 — Update `src/editor/shell/export-dialog/exportFiles.ts`
- Subscribe to `useCodeExportConfigStore` (`target`, `styling`), `useDocument`, and `useProjectStore((s) => s.pages)`.
- When `active` is `true`, call `exportCurrentSite({ target, styling })` (async, with cancellation flag `live` so rapid target/styling switches never race).
- Return `{ files: ExportFile[], tree: FileItem[], warnings: string[], busy: boolean }`.
- Handle binary `Uint8Array` asset entries safely (store `bytes` length and preview placeholder text `"(Binary asset: <N> bytes)"` without crashing `SyntaxHighlighter`).
- Extend `languageOf(path)` to recognize `.html` -> `"html"` and `.js`/`.mjs` -> `"javascript"`.

### Sub-Phase 1.4.2 — Update `src/editor/shell/export-dialog/ExportDialog.tsx`
- Replace the hardcoded `disabled` `"Soon"` `SETUP_OPTIONS` / `STYLING_OPTIONS` with real controls bound to `useCodeExportConfigStore`:
  - **Framework (`Select`):** `Next.js (App Router)` (`"next"`), `Vite + React` (`"vite"`), `HTML & CSS` (`"html"`).
  - **Styling (`Select`):** `Plain CSS` (`"css"`), `CSS Modules` (`"modules"`), `Tailwind utilities` (`"tailwind"`), disabled automatically when `target === "html"`.
- Show a compact warnings list if `warnings.length > 0` (using existing `--ll-*` semantic warning/muted tokens).
- Ensure `"Download"` (`format === "zip"`) calls `await exportRepoZip(includedSet)` (with binary asset support) and `"Download file"` handles single file download cleanly.
- Ensure `"Copy command"` handles `html` cleanly when `deps.length === 0`.

### Sub-Phase 1.4.3 — Unify Dialog Triggers in `/editor` Without Breaking `/editor/legacy`
- Confirm `src/legacy-editor/shell/EditorShell.tsx` mounts its own legacy `<ExportDialog />` independently for `/editor/legacy` (`src/app/editor/legacy/page.tsx`).
- In `src/editor/shell/EditorShell.tsx`:
  - Remove the duplicate legacy `<ExportDialog />` import & JSX mount (lines 24 and 412), leaving only `<RepoExportDialog />`.
  - Change `TopBar`'s `onExport` (line 406) from `useExportUiStore.getState().open()` to `openExportDialog()`.
- In `src/editor/shell/useEditorActions.ts`:
  - Update `case "file.exportCode":` (line 592) to call `openExportDialog()` instead of `useExportUiStore.getState().open()`.
  - Keep `file.exportSite` command (`src/core/export/site/exportCommands.ts`) intact so `/editor/legacy` and `tests/e2e/export.spec.ts` continue to pass 100%.
- **Verification before PR 1.4:** `npm run typecheck && npm run lint && npm run test:unit && npm run build`.

---

## Phase 1.5 — Real-Design E2E Parity Tests, Reachability Check & Merge to `main`

- **Sub-branch:** `feat/codegen-01e-tests-and-e2e-gate` (branched from `feat/codegen-01-unify-backbone`)
- **PR Target:** `feat/codegen-01-unify-backbone` -> then `feat/codegen-01-unify-backbone` -> `main`

### Sub-Phase 1.5.1 — Add E2E Test Suite `tests/e2e/code-mode-export.spec.ts`
- Open `/editor` (the real new editor, **not** `/editor/legacy`).
- Insert a realistic multi-layer design fixture (linear gradient `paint.fills`, `paint.shadows`, `icon` with `svg.path`, `text` label, and a `visible: false` hidden layer).
- **Test 1 — Live Code Mode Fidelity:**
  - Switch to Code mode (`Mode = Code`).
  - Assert `FilesTree` lists `app/page.tsx` and `app/globals.css`.
  - Assert `CodePanel` shows `linear-gradient`, `box-shadow`, `<svg`, and does **not** include the hidden layer or `var(--ll-surface-canvas)`.
- **Test 2 — Live Framework & Styling Switching:**
  - In `CodeInspector`, switch `Vite + React` -> `FilesTree` & `CodePanel` update to `src/App.tsx` / `src/pages/*.tsx`.
  - Switch Styling to `Tailwind` -> `CodePanel` updates to Tailwind utility classes.
  - Switch Target to `HTML` -> `FilesTree` updates to `index.html` and `styles.css`, and Styling control disables cleanly.
- **Test 3 — Real Layer Inspection:**
  - Select the styled pill/container layer on canvas -> verify `CodeInspector` shows its real CSS classes & declarations (and not hardcoded `Hero` / `Design it once`).
- **Test 4 — Unified Export Dialog ZIP Verification:**
  - Click Export in `TopBar` -> verify the styled `Export` dialog opens (not the legacy dialog).
  - Switch target/styling inside the dialog -> download `.zip` -> unzip with `fflate` and verify `index.html` / `styles.css` (or Next.js `app/page.tsx` / `app/globals.css`) contain the real design markup & styles.

### Sub-Phase 1.5.2 — Full Local Verification Gate
Run all checks before opening the final PR to `main`:
1. `npm run typecheck`
2. `npm run lint`
3. `npm run test:unit`
4. `npm run test:unit:full-edition`
5. `npm run build`
6. `npm run check:bundle-scope`
7. `npm run check:no-adhoc-compat`
8. `npm run check:doc-links`
9. `npm run check:reachable` (run `npm run check:reachable -- --update` if any baselined files became wired or were retired)
10. `npx playwright test tests/e2e/code-mode-export.spec.ts tests/e2e/export.spec.ts --project=chromium`
11. `npx graphify update .`

### Sub-Phase 1.5.3 — PR & Merge Gate
1. Merge sub-branch PRs into `feat/codegen-01-unify-backbone` as each phase passes CI.
2. Open final PR from `feat/codegen-01-unify-backbone` -> `main` with `gh pr create`.
3. Wait for all CI checks (`verify`, `E2E`, `Export Build Harness`) to report green, then merge `feat/codegen-01-unify-backbone` into `main` cleanly.
