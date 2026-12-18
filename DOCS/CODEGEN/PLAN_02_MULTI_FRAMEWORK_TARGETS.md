# Item 2 Implementation Plan: Add Vue 3 & Svelte 5 Multi-Framework Targets onto `SitePlan` + Migrate `export-harness`

> **Parent Integration Branch:** `feat/codegen-02-multi-framework-targets` (branched from `main`)
> **Parent Roadmap:** [ROADMAP.md](./ROADMAP.md) — Item 2
> **Prerequisite Completed:** [PLAN_01_UNIFY_CODEGEN_BACKBONE.md](./PLAN_01_UNIFY_CODEGEN_BACKBONE.md) (merged via PR #221)

---

## Scope & Hard Constraints

1. **What Item 2 accomplishes:**
   - Adds two real, production-grade framework targets directly onto the `SitePlan` pipeline (`src/core/export/site/`):
     - **`vue` — Vue 3 (Vite + TypeScript SFC `.vue`)**: `<script setup lang="ts">`, typed `defineProps`, single-root attributes & class fallthrough, history router in `src/App.vue`, global CSS / `<style scoped>` / Tailwind utilities, design components & variants, color modes, responsive media queries, assets, and runtime driver/scroll/smooth scripts.
     - **`svelte` — Svelte 5 (Vite + TypeScript Runes `.svelte`)**: `<script lang="ts">` with `$props()`, `$state`, `$derived`, `$effect`, `{#if}`/`{:else if}` variants, CSS-variable/mode-safe `:global([data-mode=...])` scoping in `<style>`, global CSS / scoped `<style>` / Tailwind utilities, routing, components, assets, and runtime scripts.
   - Exposes `Vue 3 (Vite)` and `Svelte 5 (Vite)` across the entire `/editor` Code Mode UI (`CodeInspector`, `CodePanel`, `FilesTree`, `SyntaxHighlighter`, `codeExport.ts`), the unified `ExportDialog` (`exportFiles.ts`, `ExportFileTree.tsx`), and the typed `export.site` command.
   - Migrates `tests/export-harness/build.mts` (`npm run export-harness`) off legacy `CrossFrameworkExporter`, `VueComponentEmitter`, and `VanillaHtmlEmitter` onto `buildSiteExport` across Next.js, Vite + React, Vue 3 (`vue-tsc` + `vite build`), Svelte 5 (`svelte-check` + `vite build`), and plain HTML.

2. **Item 1 Follow-Ups Folded Into Item 2 (Observed in Current `main`):**
   - **Narrow Phase 1.5 React GSAP hook bridge (`src/editor/panels/code-view/siteExportAdapter.ts`):** Currently `compileSitePreview` emits `GSAPAnimationEmitter.emitHook(sample)` whenever `input.target !== "html"`. Until Item 5 compiles motion clips per framework inside `buildSiteExport`, restrict that React hook bridge strictly to `input.target === "next" || input.target === "vite"` so Vue 3 and Svelte 5 repos never receive stray React `"use client"` / `useEffect` files.
   - **Unified entry-file selection (`primaryEntryFile`):** During Item 1 E2E verification, switching to `Vite + React` landed on `index.html` instead of `src/pages/*.tsx` because `defaultEntryId` in `CodePanel.tsx`, `primaryPageFile` in `CodeInspector.tsx`, and `current` in `ExportDialog.tsx` only matched `app/page.tsx`, `index.html`, and `src/App.tsx`. Factor a shared `primaryEntryFile(files)` helper preferring `app/page.tsx` -> first `src/pages/*.{tsx,vue,svelte}` -> `src/App.{tsx,vue,svelte}` -> `index.html` -> `files[0]`.
   - **Direct 5-target Framework dropdown in `CodeInspector.tsx`:** Replace the 2-way `React | HTML` `SegmentedControl` + `TARGETS_BY_OUTPUT` filter with a single 5-target `Framework` `<Select>` (`Next.js (App Router)`, `React (Vite)`, `Vue 3 (Vite)`, `Svelte 5 (Vite)`, `HTML & CSS`), matching `ExportDialog.tsx` 1-to-1 and displaying contextual styling labels (`Scoped CSS` when `target` is `"vue"` or `"svelte"`, `CSS Modules` when `"next"` or `"vite"`).
   - **First-class `.vue` & `.svelte` editor support:** Extend `SyntaxHighlighter.tsx` (add `"svelte"` + Vue/Svelte keywords/directives), `CodePanel.tsx` (`langLabelMap`, `iconKeyOf`), `FilesTree.tsx`, `ExportFileTree.tsx`, `exportFiles.ts`, and `exportLayerCode()` (`LayerCode` gains additive `vue` and `svelte` fields).
   - **Code Panel `•••` ("More code options") menu (`src/editor/panels/code-view/CodePanel.tsx`):** Currently clicking `•••` (`aria-label="More code options"`) immediately invokes `handleExportZip` and downloads the ZIP file instead of showing options. Replace it with a real design-system `<Menu>` (`DOCS/UI/UI_RULES.md`) offering: `Find in code`, `Toggle word wrap`, `Copy current file`, `Download current file`, `Copy npm install`, `Open Export dialog…`, and `Download Repo .zip`.
   - **`KeyframeInspector` React render-phase `setState` fix (`src/editor/panels/inspectors/KeyframeInspector.tsx`):** Move `motionActions.ensureLayer(targetId)` out of `useMemo` into `useEffect` so Motion mode no longer throws `Cannot update a component ('OnionSkinOverlay') while rendering a different component ('KeyframeInspector')`.
   - **Preview button activates live States & Variants (`src/editor/stage/useCanvasEngine.ts`):** Include `useCanvasViewStore.getState().mode === "preview"` in `states.live` and `variants.live` (matching `LayerStatesSection.tsx`'s contract `"Preview always does"`) so clicking the top-bar Preview button makes Hover/Pressed states and Variants interactive without requiring `Playground`.

3. **Deferred / Out of Scope for Item 2 (Tracked in Later Roadmap Items):**
   - Full Nuxt SSR/server routing scaffolding (Item 2 exports clean client-routed Vite + Vue 3 SFCs; Nuxt can be layered on `vue` if desired later).
   - Compiling `document.graphs` / `.nls` into Vue/Svelte/React/HTML event handlers (Items 3 & 4).
   - **Copy/Paste Animation across elements (`doc.clips` / `doc.compositions`), interactive `Press`/`Hover` keyframe composition playback in Preview (`StageEngine`), and compiling all user-authored motion clips across all 5 targets including HTML & CSS** inside `buildSiteExport` (all tracked in **Item 5** of [ROADMAP.md](./ROADMAP.md)).
   - **Zero file deletions:** Do **not** delete `CrossFrameworkExporter.ts`, `VueComponentEmitter.ts`, `VanillaHtmlEmitter.ts`, `reference-elements.ts`, or `codeGenerator.ts` (all deletions remain deferred until Item 7 per user constraint).

4. **Mandatory Guardrails:**
   - **UI Rules (`DOCS/UI/UI_RULES.md`):** Every Tailwind utility in `src/editor/**` MUST use `ll:` and `--ll-*` tokens; zero arbitrary bracket values; preserve existing `/design-system` demos (`CodeModeDemos.tsx`).
   - **Read-only legacy:** Do **NOT** edit `src/legacy-editor/**`. (`src/legacy-editor/shell/ExportDialog.tsx` renders an array of `TARGETS` rather than an exhaustive `Record<Target, ...>`, so widening `Target` keeps `/editor/legacy` and `tests/e2e/export.spec.ts` untouched and passing).
   - **CI / Merge Rule:** Verify every phase locally (`typecheck`, `eslint`, unit tests in default + full edition, `next build`, `check:reachable`, `check:bundle-scope`, `check:no-adhoc-compat`, `export-harness --self-test`, Playwright Chromium E2E) and merge PRs once green or directly after local verification if CI stalls.

---

## Phase 2.1 — Vue 3 SFC Serializer & `vue` Site Target

- **Sub-branch:** `feat/codegen-02a-vue-serializer-and-target` (branched from `feat/codegen-02-multi-framework-targets`)
- **PR Target:** `feat/codegen-02-multi-framework-targets`

### Sub-Phase 2.1.1 — Create `src/core/export/site/serializeVue.ts`
- Implement `toVueTemplate(nodes: readonly ENode[], indent = "  "): string`:
  - Keep standard HTML & SVG attribute names (`class`, `for`, `tabindex`, `stroke-width`, `viewBox`, `data-*`, `aria-*`).
  - Escape static `#text` containing `{{` or `}}` safely (using `&#123;` / `&#125;` or `v-pre` / text interpolation guard) while emitting `n.expr` (`props.<name> ?? <fallback>`) as `{{ <expr> }}` inside `<template>`.
  - Emit `n.attrExprs` as `:attr="expr"` (e.g., `:src="props.image ?? '...'"`) and `n.showIf` as `v-if="expr"`.
  - Handle `mergeClass`: Vue 3 automatically merges a caller's `class="..."` onto a single root element, so avoid duplicate attribute bindings on component roots when the single-root attribute fallthrough suffices (wrap multi-root templates if needed so attributes fall through cleanly).
  - Emit `#component` calls as `<ComponentName ... />`, emitting string props as `prop="val"`, boolean/numeric props as `:prop="true"` / `:prop="2"`, and static placement class as `class="..."`.
  - Add pure helper `vueScriptProps` / expression helper formatting `props.<x>` cleanly inside `<template>` vs `<script setup lang="ts">` (`const props = withDefaults(defineProps<Props>(), { ... })`).

### Sub-Phase 2.1.2 — Add `vueTarget` to `src/core/export/site/targets.ts`
- Extend `export type Target = "html" | "vite" | "next" | "vue";`
- Implement `vueTarget(input: TargetInput): SiteFile[]` reusing `assetFiles`, `fontFaceRules`, `fontLinks`, `globalCss`, `moduleCss`, `componentCss`, `componentsUsed`, and `TAILWIND_FILES` (extended to scan `./src/**/*.{ts,tsx,vue}` when Tailwind is active):
  - `package.json`: `vue: "^3.5.0"`, devDependencies `@vitejs/plugin-vue: "^6.0.0"`, `vue-tsc: "^3.3.0"`, `typescript: "^5.6.0"`, `vite: "^7.0.0"`, plus Tailwind/PostCSS/Autoprefixer when `styling === "tailwind"`.
  - `index.html`: mounts `<div id="app"></div>` and loads `<script type="module" src="/src/main.ts"></script>`, plus Google Font links when present.
  - `vite.config.ts`: uses `@vitejs/plugin-vue`.
  - `tsconfig.json` & `src/env.d.ts`: Vite + Vue client types (`/// <reference types="vite/client" />`) + `allowImportingTsExtensions`, `noEmit: true`, `strict: true` so `vue-tsc --noEmit` passes cleanly on generated SFCs.
  - `src/main.ts`: `import { createApp } from "vue"; import App from "./App.vue"; import "./styles.css"; createApp(App).mount("#app");`
  - `src/styles.css`: global reset, `@font-face`, Tailwind directives (when `tailwind`), and component/page rules (when `css`).
  - `src/App.vue`: lightweight history/anchor router using `ref`, `computed`, `onMounted`, `onBeforeUnmount`, dynamic `<component :is="route.component" />`, `document.title` sync, and intercepted internal `<a href="/">` navigation (matching `viteTarget` parity).
  - `src/pages/<Page>.vue`: `<script setup lang="ts">` importing used components + `<template>` wrapping single root node (so layouts stay faithful) + `<style scoped>` when `styling === "modules"`.
  - `src/components/<Comp>.vue`: `<script setup lang="ts">` with typed `export interface <Comp>Props` + `withDefaults(defineProps<...>())` + multi-variant `v-if` / `v-else-if` / `v-else` `<template>` + `<style scoped>` when `styling === "modules"`.
  - `public/assets/*` & `README.md`.
- Update `writeTarget("vue", ...)` and `readme("vue", ...)`.

### Sub-Phase 2.1.3 — Update `src/core/export/site/index.ts` & `exportCommands.ts`
- In `src/core/export/site/index.ts`:
  - Route `vue` alongside `vite` in `finalizeSiteExport` for `public/lazylayout-drivers.js`, `public/lazylayout-scroll.js`, and `public/lazylayout-smooth.js` (injecting `<script src="/..." defer></script>` into `index.html`).
  - Update `prepareSiteExport` wording so CSS Modules note covers React targets and Scoped CSS works on Vue/React.
  - Extend `LayerCode` & `exportLayerCode()` with `vue: string` (`toVueTemplate(page.tree, "  ")`).
- In `src/core/export/site/exportCommands.ts`:
  - Widen `export.site` `z.enum` to `["html", "vite", "next", "vue"]`.

### Sub-Phase 2.1.4 — Unit Tests `src/core/export/site/__tests__/vue.test.ts`
- Test all 3 stylings (`css`, `modules` -> `<style scoped>`, `tailwind` utilities + `tailwind.config.js`), multi-page routing (`App.vue`), design components + variants + exposed props, gradients/shadows/inline SVGs, hidden layer exclusion, `[data-mode]` color modes, breakpoints, assets, drivers/scroll/smooth script tags, `exportLayerCode(...).vue`, and `buildDesignDepthDocument()`.
- **Verification before PR 2.1:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npx tsx --test "src/core/export/**/__tests__/*.test.ts"`, `npm run check:reachable`, `npm run check:no-adhoc-compat`.

---

## Phase 2.2 — Svelte 5 Runes Serializer & `svelte` Site Target

- **Sub-branch:** `feat/codegen-02b-svelte-serializer-and-target` (branched from `feat/codegen-02-multi-framework-targets`)
- **PR Target:** `feat/codegen-02-multi-framework-targets`

### Sub-Phase 2.2.1 — Create `src/core/export/site/serializeSvelte.ts`
- Implement `toSvelteMarkup(nodes: readonly ENode[], indent = ""): string`:
  - Keep standard HTML & SVG attribute names (`class`, `for`, `stroke-width`, `data-*`, `aria-*`).
  - Escape literal `{` / `}` inside `#text` (`{"{"}` / `{"}"}`) so Svelte 5 never misparses text content, while emitting `n.expr` (`props.<name> ?? <fallback>`) as `{props.<name> ?? ...}`.
  - Emit `n.attrExprs` as `attr={expr}` and `n.showIf` as `{#if expr}\n...\n{/if}`.
  - Emit `mergeClass` as `class={[cls, props.class].filter(Boolean).join(" ")}` so component callers override placement cleanly.
  - Emit `#component` calls as `<ComponentName ... />` with string attributes or `prop={val}` bindings (and pass component placement `class="..."`).
- Implement `scopeSvelteCss(css: string, placementClasses: ReadonlySet<string>): string`:
  - Svelte 5 removes or warns on CSS selectors inside `<style>` whose selector does not match static markup inside that component file:
    1. `[data-mode="..."] .cls` rules -> `:global([data-mode="..."]) .cls` (because `data-mode` sits on `<html>`).
    2. Placement/component-call `.cls` rules passed into child components -> `:global(.cls)` when styled in a parent/page `<style>` (or emit placement CSS onto the shared global sheet when needed so child components receive styles cleanly without Svelte compiler warnings).

### Sub-Phase 2.2.2 — Add `svelteTarget` to `src/core/export/site/targets.ts`
- Extend `export type Target = "html" | "vite" | "next" | "vue" | "svelte";`
- Implement `svelteTarget(input: TargetInput): SiteFile[]`:
  - `package.json`: `svelte: "^5.0.0"`, devDependencies `@sveltejs/vite-plugin-svelte: "^5.0.0"`, `svelte-check: "^4.0.0"`, `vite: "^7.0.0"`, `typescript: "^5.6.0"`, plus Tailwind packages when `styling === "tailwind"`.
  - `index.html`: `<div id="app"></div>` + `<script type="module" src="/src/main.ts"></script>`, plus font links and runtime scripts.
  - `svelte.config.js` (`import { vitePreprocess } from "@sveltejs/vite-plugin-svelte"; export default { preprocess: vitePreprocess() };`) & `vite.config.ts` (`svelte()` plugin).
  - `tsconfig.json` & `src/vite-env.d.ts` (`/// <reference types="svelte" />`, `/// <reference types="vite/client" />`).
  - `src/main.ts`: `import { mount } from "svelte"; import App from "./App.svelte"; import "./styles.css"; mount(App, { target: document.getElementById("app")! });`
  - `src/App.svelte`: Svelte 5 Runes client router (`let path = $state(window.location.pathname); const route = $derived(match(path)); $effect(() => { document.title = route.title; });` + `<svelte:component>` or `{#if}` / dynamic `<CurrentPage />` component rendering compatible with Svelte 5 strict types!).
  - `src/pages/<Page>.svelte` & `src/components/<Comp>.svelte`: `<script lang="ts">`, `interface Props { ... }`, `let props: Props = $props();`, multi-variant `{#if ...}...{:else if ...}...{:else}...{/if}`, `<style>` with `scopeSvelteCss` when `styling === "modules"`.
  - Update `TAILWIND_FILES` `content` globs to include `.vue` and `.svelte`.

### Sub-Phase 2.2.3 — Update `src/core/export/site/index.ts` & `exportCommands.ts`
- Include `target === "svelte"` in runtime script injection (`lazylayout-drivers.js`, `lazylayout-scroll.js`, `lazylayout-smooth.js` in `public/` + `index.html`).
- Add additive `svelte: string` to `LayerCode` & `exportLayerCode()`.
- Widen `export.site` `z.enum` in `src/core/export/site/exportCommands.ts` to `["html", "vite", "next", "vue", "svelte"]`.

### Sub-Phase 2.2.4 — Unit Tests `src/core/export/site/__tests__/svelte.test.ts`
- Full parity coverage mirroring `vue.test.ts` plus explicit checks for Svelte 5 Runes (`$props()`, `$state`, `{#if}`/`{:else if}`), literal brace escaping, `:global([data-mode=...])` CSS scoping, `exportLayerCode(...).svelte`, and `buildDesignDepthDocument()`.
- **Verification before PR 2.2:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npx tsx --test "src/core/export/**/__tests__/*.test.ts"`, `npm run check:reachable`, `npm run check:no-adhoc-compat`.

---

## Phase 2.3 — Wire Vue 3 & Svelte 5 Into Editor UI + Item 1 Follow-Ups

- **Sub-branch:** `feat/codegen-02c-wire-editor-ui` (branched from `feat/codegen-02-multi-framework-targets`)
- **PR Target:** `feat/codegen-02-multi-framework-targets`

### Sub-Phase 2.3.1 — Adapter, Entry-File Helper & Clip-Hook Fix
- **`src/editor/panels/code-view/siteExportAdapter.ts`:**
  - Extend `CompiledLang` to `"tsx" | "ts" | "js" | "css" | "html" | "vue" | "svelte" | "json" | "md"`.
  - Extend `langOfPath` (`.vue` -> `"vue"`, `.svelte` -> `"svelte"`), `categoryOfPath` (`src/pages/*.vue|svelte` and `src/App.vue|svelte` -> `"Pages"`, `src/components/*.vue|svelte` -> `"Components"`), and `emittedTypeOfPath`.
  - Export shared `primaryEntryFile<T extends { path: string }>(files: readonly T[]): T | null` preferring:
    1. `app/page.tsx`
    2. `^src\/pages\/.*\.(tsx|vue|svelte)$`
    3. `^src\/App\.(tsx|vue|svelte)$`
    4. `index.html`
    5. `files[0]`
  - **Item 1 follow-up fix:** Change `if (input.target !== "html")` in `compileSitePreview` to `if (input.target === "next" || input.target === "vite")` so React GSAP hooks are never injected into `vue` or `svelte` previews.
- **`src/editor/panels/code-view/__tests__/siteExportAdapter.test.ts`:**
  - Add unit tests verifying `compileSitePreview` for `"vue"` and `"svelte"` (file categories, languages, `.vue`/`.svelte` components, zero React `"use client"` hooks leaked, `primaryEntryFile` ordering).

### Sub-Phase 2.3.2 — Syntax Highlighting, CodePanel & FilesTree
- **`src/editor/panels/code-view/SyntaxHighlighter.tsx`:**
  - Add `"svelte"` to `SyntaxHighlighterProps["language"]` (`"tsx" | ... | "vue" | "svelte"`).
  - Add Svelte 5 runes & template keywords (`$props`, `$state`, `$derived`, `$effect`, `mount`) and ensure `{#if}` / `{:else}` / `{/if}` blocks highlight cleanly.
- **`src/editor/panels/code-view/CodePanel.tsx`:**
  - Use `primaryEntryFile(activeList)` for `defaultEntryId`.
  - Extend `highlighterLangOf` (`vue` -> `"vue"`, `svelte` -> `"svelte"`), `iconKeyOf` (`vue` | `svelte` -> `"fvue"`), and `langLabelMap` (`vue: "Vue SFC"`, `svelte: "Svelte"`).
  - Wire `"More code options"` (`•••` button) to a real design-system `<Menu>` (`MenuItem` entries using `--ll-*` / `ll:` classes) offering `Find in code`, `Toggle word wrap`, `Copy current file`, `Download current file`, `Copy npm install`, `Open Export dialog…`, and `Download Repo .zip` instead of downloading a ZIP immediately on click.
- **`src/editor/shell/left-panel/FilesTree.tsx`:**
  - Recognize `.vue` and `.svelte` alongside `.tsx`/`.html` in `getFileIcon`.

### Sub-Phase 2.3.3 — Unified 5-Target Framework Control in `CodeInspector.tsx`
- **`src/editor/panels/code-view/types.ts`:**
  - Allow optional `targetLib?: "React" | "HTML" | "Vue" | "Svelte"` on `CodeInspectorProps` (keeping full backwards compatibility with `/design-system` demos).
- **`src/editor/panels/code-view/CodeInspector.tsx`:**
  - Replace the 2-option `React | HTML` `SegmentedControl` + filtered `TARGETS_BY_OUTPUT` with a direct 5-target `Framework` `<Select>`:
    - `"next"` -> `Next.js (App Router)`
    - `"vite"` -> `React (Vite)`
    - `"vue"` -> `Vue 3 (Vite)`
    - `"svelte"` -> `Svelte 5 (Vite)`
    - `"html"` -> `HTML & CSS`
  - Show contextual Styling options (`Scoped CSS` instead of `CSS Modules` when `target === "vue" || target === "svelte"`), disabled when `target === "html"`.
  - Use `primaryEntryFile(compiled.files)` for `primaryPageFile` so both the header sublabel and `"Inspect file"` point to the generated `.vue` / `.svelte` / `.tsx` page file.
  - In Layer Mode (`data-k="layer"`), select `layerCode.vue` when `target === "vue"` and `layerCode.svelte` when `target === "svelte"`.

### Sub-Phase 2.3.4 — Unified `ExportDialog.tsx`, `exportFiles.ts` & `ExportFileTree.tsx`
- **`src/editor/shell/export-dialog/exportFiles.ts`:**
  - Add `"vue" | "svelte"` to `ExportFile["language"]`, `languageOf(path)`, and map `CompiledFile` `.lang` accurately instead of hardcoding `"ts"`.
- **`src/editor/shell/export-dialog/ExportDialog.tsx`:**
  - Add `{ value: "vue", label: "Vue 3 (Vite)" }` and `{ value: "svelte", label: "Svelte 5 (Vite)" }` to `SETUP_OPTIONS`.
  - Contextualize Styling label (`Scoped CSS` when `target === "vue" || target === "svelte"`).
  - Use `primaryEntryFile(files)` for initial `current` file selection.
- **`src/editor/shell/export-dialog/ExportFileTree.tsx`:**
  - Include `.vue`, `.svelte`, `.html` in `iconFor`.

### Sub-Phase 2.3.5 — Motion/Preview Console Error & Live State Fixes
- **`src/editor/panels/inspectors/KeyframeInspector.tsx`:**
  - Remove the side-effecting `motionActions.ensureLayer(targetId)` call from `useMemo` and run it safely in a `useEffect` (with an effect dependency on `targetId` and `found`), eliminating React's `Cannot update a component ('OnionSkinOverlay') while rendering a different component ('KeyframeInspector')` runtime error.
- **`src/editor/stage/useCanvasEngine.ts`:**
  - Include `useCanvasViewStore.getState().mode === "preview"` in `states.live` and `variants.live` callbacks so clicking Preview in the top bar immediately activates Hover/Pressed layer states and interactive component variants without needing the Playground sub-toggle.
- **Verification before PR 2.3:** `npm run typecheck`, `npx eslint src tests --max-warnings=463`, `npx tsx --test src/editor/panels/code-view/__tests__/*.test.ts "src/core/export/**/__tests__/*.test.ts"`, `npm run build`, `npm run check:reachable`, `npm run check:bundle-scope`, `npm run check:no-adhoc-compat`.

---

## Phase 2.4 — Add Svelte 5 Harness Fixture & Migrate `tests/export-harness/build.mts`

- **Sub-branch:** `feat/codegen-02d-export-harness-vue-svelte` (branched from `feat/codegen-02-multi-framework-targets`)
- **PR Target:** `feat/codegen-02-multi-framework-targets`

### Sub-Phase 2.4.1 — Add `tests/export-harness/fixtures/svelte/`
- Add a minimal, pinned Vite + Svelte 5 workspace under `tests/export-harness/fixtures/svelte/`:
  - `package.json`: `"name": "export-harness-svelte"`, scripts `"typecheck": "svelte-check --tsconfig ./tsconfig.json"` and `"build": "vite build"`, dependencies `"svelte": "^5.0.0"`, devDependencies `"@sveltejs/vite-plugin-svelte": "^5.0.0"`, `"svelte-check": "^4.0.0"`, `"typescript": "^5"`, `"vite": "^8.3.1"`.
  - `vite.config.ts`, `svelte.config.js`, `tsconfig.json`, `index.html`, `src/main.ts` placeholder.
- Add `"tests/export-harness/fixtures/svelte"` to root `package.json` `workspaces` and run `npm install` (update `package-lock.json`).

### Sub-Phase 2.4.2 — Migrate `tests/export-harness/build.mts` Onto `buildSiteExport`
- Update `tests/export-harness/build.mts` so every target builds real `buildSiteExport` output (`buildSiteFixture` and `buildDesignDepthDocument`), **without deleting any legacy `src/compiler/**` files** (Item 7 handles deletions):
  - Extend `SITE_PATHS` / `buildSite` to support:
    - `"next"` (`css`, `modules`, `design-depth`, plus `--self-test` corrupting real emitted `app/page.tsx`)
    - `"vite"` (`css`, `modules`, `design-depth`)
    - `"vue"` (`css`, `modules`, `design-depth`, checked via `vue-tsc --noEmit` + `vite build`)
    - `"svelte"` (`css`, `modules`, `design-depth`, checked via `svelte-check` + `vite build`, checking zero errors)
  - Update vanilla/HTML harness check (`buildSiteExport(..., { target: "html" })`) to validate generated `index.html`, `styles.css`, Stage 3 design-depth constructs, and `node --check` on emitted `lazylayout-*.js` scripts.
- Update the header comment of `tests/export-harness/build.mts` and `Export Build Harness` GitHub workflow description if appropriate (leaving workflow triggers intact).
- **Verification before PR 2.4:** `npm run export-harness -- --self-test` passes 100% across Next.js, Vite+React, Vue 3, Svelte 5, HTML, and the self-test failure injector.

---

## Phase 2.5 — E2E Parity Gate & Final Merge to `main`

- **Sub-branch:** `feat/codegen-02e-e2e-and-merge` (branched from `feat/codegen-02-multi-framework-targets`)
- **PR Target:** `feat/codegen-02-multi-framework-targets` -> then `feat/codegen-02-multi-framework-targets` -> `main`

### Sub-Phase 2.5.1 — Update `tests/e2e/code-mode-export.spec.ts`
- Update `CodeInspector` interaction to use the unified 5-target `Framework` `<Select>` cleanly.
- Extend `tests/e2e/code-mode-export.spec.ts` to assert end-to-end in Chromium on `/editor`:
  - Switching `Framework` to **Vue 3 (Vite)** lists `App.vue` + `pages/RootCanvas.vue`, opens the `.vue` page automatically (`Vue SFC`, `(vue / css)`), contains `<svg`, `"Pay"`, zero legacy `"use client"` hook leaks, and switching Styling to **Scoped CSS** emits `<style scoped>` with `linear-gradient` & `box-shadow`.
  - Switching `Framework` to **Svelte 5 (Vite)** lists `App.svelte` + `pages/RootCanvas.svelte`, opens the `.svelte` page (`Svelte`, `(svelte / css)`), contains `<svg`, `"Pay"`, and **Scoped CSS** emits `<style>` cleanly.
  - Clicking `More code options` (`•••`) in `CodePanel` opens the options menu (`Open Export dialog…`, `Download Repo .zip`, etc.) rather than immediately downloading a ZIP.
  - Selecting the `"Pay"` layer on canvas updates Layer Code Inspector (`#ins-code[data-k="layer"]`) with valid framework-matched markup/CSS.
  - Exporting via **File → Export…**: test downloading both a **Vue 3** or **Svelte 5** `.zip` and **HTML & CSS** `.zip` and inspecting unzipped files via `fflate.unzipSync` (confirming real SVGs, gradients, shadows, `"Pay"`, and zero `"Secret Hidden Row"`).

### Sub-Phase 2.5.2 — Full Local Verification Gate & Merge to `main`
Run all checks before merging into `main`:
1. `npm run typecheck`
2. `npx eslint src tests --max-warnings=463`
3. `npx tsx --test src/editor/panels/code-view/__tests__/*.test.ts "src/core/export/**/__tests__/*.test.ts"`
4. `NEXT_PUBLIC_EDITION=full npx tsx --test src/editor/panels/code-view/__tests__/*.test.ts "src/core/export/**/__tests__/*.test.ts"`
5. `npm run build`
6. `npm run check:reachable`
7. `npm run check:bundle-scope`
8. `npm run check:no-adhoc-compat`
9. `npm run check:doc-links`
10. `npm run export-harness -- --self-test`
11. `npx playwright test tests/e2e/code-mode-export.spec.ts tests/e2e/export.spec.ts --project=chromium`
12. `npx playwright test tests/e2e/wire-64-71.spec.ts --project=chromium --workers=1`
13. `graphify update .`

---

## Verification & User-Impact Summary

| Phase | Branch | Key User-Visible Result After Merge | Verification Command |
| :--- | :--- | :--- | :--- |
| **2.1** | `feat/codegen-02a-vue-serializer-and-target` | Vue 3 SFC exporter ready in `core/export/site/` (CSS, Scoped CSS, Tailwind, components, routes) | `vue.test.ts` + `typecheck` + `eslint` |
| **2.2** | `feat/codegen-02b-svelte-serializer-and-target` | Svelte 5 Runes exporter ready in `core/export/site/` with `:global` mode-safe scoping | `svelte.test.ts` + `typecheck` + `eslint` |
| **2.3** | `feat/codegen-02c-wire-editor-ui` | **Users see & use all 5 frameworks** (`Next.js`, `React Vite`, `Vue 3`, `Svelte 5`, `HTML`) live in Code Mode, Layer Inspector, & Export ZIP dialog with direct dropdown + smart page auto-open | `siteExportAdapter.test.ts` + `next build` + `check:*` |
| **2.4** | `feat/codegen-02d-export-harness-vue-svelte` | Automated real-compiler proof (`vue-tsc`, `svelte-check`, `vite build`, `next build`) for every exported framework | `npm run export-harness -- --self-test` |
| **2.5** | `feat/codegen-02e-e2e-and-merge` | Full browser E2E guarantee across Vue 3, Svelte 5, Vite, Next.js, and HTML ZIP exports; Item 2 merged into `main` | Full local gate + Playwright E2E -> PR to `main` |
