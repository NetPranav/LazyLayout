# Codex handoff for Claude and Antigravity

## 2026-12-15 14:07 IST — Started timed motion export

**Problem.** The site exporter writes static styles and scroll-driven animation, but omits Gestalt's six mount clips. The editor and the downloaded site therefore differ without an export warning.

**Approach.** Work in the site and runtime exporters and focused tests. Reuse kernel sampling and carry browser-native CSS in all supported site targets. Track limitations as export warnings. The existing edits to `RenderLayer.tsx`, `effectsRender.tsx` and `geometry.ts` belong to the shared worktree and are outside this change.

**Release checklist.** See the [2D Motion Studio plan](../INITIAL/MOTION_STUDIO_COMPLETION_PLAN.md). This entry is a work claim, with outcomes recorded below after verification.

## 2026-12-15 14:14 IST — Projects, import and real Ship checks

**Problem.** Fresh users were dropped into a sample, native imports accepted only .lazy.json files, and Ship showed two example warnings.

**Solution under verification.** Added /projects with blank, sample, recent and portable-file flows. Added a bounded static HTML import. Elements with unique IDs become editable snapshot layers, then the source motion download targets those IDs in the original HTML with CSS. The importer measures an inert copy in a script-disabled iframe. Ship reads current image and solid-button checks, selects affected layers, and opens the real Export Site dialog.

**Boundary.** The imported editable snapshot covers supported static HTML with inline styling. The patch contains supported timeline motion on source-owned elements. React/Vite or Next project import, live multi-route source mapping, and writing general design edits back to source remain open.

## 2026-12-15 18:42 IST — Diagnosed the false blank-project layers

**Problem.** Browser verification showed Hero rows even though the persisted project contained only its sized root frame.

**Solution.** Removed the production Layers and Motion sample fallbacks from `useLeftPanelData.ts`. The launcher saves a real 1440 × 900 empty document. The browser test now confirms that its layer list is empty and the same project appears in Recent projects.

## 2026-12-15 18:55 IST — Connected the core 2D workflows

| Problem | Change and evidence |
| --- | --- |
| Downloaded pages lost timed entrances and axis scale drivers | `timedMotion.ts` samples supported clips through the kernel, writes CSS keyframes to the shared target plan and honors reduced motion. The runtime now exports and combines X/Y scale drivers. Chromium played a Gestalt entrance from opacity 0 to 1. Gestalt emitted all six clips. The sticker export carried both scale inputs. |
| Ship looked like publishing but used example warnings | `preflight.ts` checks available image descriptions and solid-button contrast. Ship selects the relevant layer and opens the real site export. Its separate output preview shows the generated HTML in a sandbox, with desktop, tablet and phone sizes. |
| A creator had to discover separate motion tools before seeing a result | The Design inspector now offers entrance, hover, press, focus, reveal, pin and follow presets. They write regular clips, states or drivers and remain editable through the existing inspector and timeline. The launcher includes an interactive button recipe. |
| The Code sidebar had example paths | The Code-only left panel loads the actual compiler tree and shares file selection with the bottom Code view. Design mode stays on its own lazy-loading path. The repository compiler and Export Site remain separate output paths. |
| Static source CSS needed an actual return path | Paste static HTML from Projects, animate an ID-backed layer, then use File → Download source motion CSS. The CSS can be attached to the original source, targeting the existing IDs. The browser test reloads the project, downloads the CSS, applies it to the original heading and verifies motion and reduced motion. CSS states are also included. The source download reports scroll and driver runtime requirements. |

**Verification commands.** `npm run typecheck`, `npm run check:reachable` (or `node --import tsx scripts/check-reachable.mts`), focused site/runtime unit suites, and `tests/e2e/motion-studio-delivery.spec.ts`. This macOS session required Chromium's single-process flags and a fresh browser process per case. A direct production build recovered from the initial five-minute Playwright web-server build timeout.

**Open release gates.**

- Render arbitrary supported React/Vite projects in their own host context, map routes and selections to source, and emit a conflict-checked patch. Next.js import depends on proving this contract. The current source flow captures static HTML and exports motion CSS.
- Finish full target parity for composition timing, overlapping clips, reactive triggers, scroll and pointer combinations, and page navigation. The HTML output preview covers one generated route and its bundled assets. It blocks external resources and page navigation within the preview.
- Complete the remaining reference recipes, editor discoverability and responsive inheritance work. Measure first-use outcomes, Firefox/WebKit behavior, and performance budgets. These are part of the completion gate and have no passing release evidence in this handoff.

## 2026-12-15 19:20 IST — Checked the existing TSX import seam

**Problem.** The Phase 196 TSX tests use the word “import,” which could be mistaken for a way to preview a real React repository.

**Finding.** `src/core/components/codeComponents.ts` infers props and events from source and produces sandbox/dependency metadata. Its generated Next host currently returns a placeholder div. The interactive lab and these tests exercise that metadata contract. A full-project workflow still needs a working host preview, route and element mapping, and source patch validation. Reuse the sandbox contract where possible and validate against a running non-fixture host app.

**Final check for this batch.** The production build and `npm test` passed. The initial edition recorded 4,642 passes and 3 skips. The full edition recorded 4,641 passes and 4 skips. The seven delivery browser tests and the four existing export browser tests passed in Chromium using isolated launches. Reachability, bundle scope and compatibility checks passed.

## 2026-12-16 12:49 IST — Split the Motion inspector and connected the timeline tools

| Problem | Change |
| --- | --- |
| Animation and pointer tools crowded the Design inspector | The Motion inspector now has Properties and Interactions tabs. Properties keeps the existing composition, layer, keyframe, and animation options. Interactions uses the existing controls for states, scroll, links, motion paths, drivers, effectors, and 3D surface press. Driver setup now labels what supplies the input and what changes. Vary copies explains its connection to Repeat and Clone. |
| Moving a layer later on the ruler could leave the animation unchanged | Record changes writes supported property edits at the playhead and creates a starting key when a property is first changed later. Capture pose records supported properties together in one undo step. Expanded track rows now include properties beyond the original stopwatch list. Appear here adds held opacity keys to a layer with no opacity animation. |
| Hover and Click needed independent timelines | Normal shows the always-playing tracks. The On hover and On click actions open or create saved timelines for the selected layer. Press retains its original trigger. Test interactions opens Normal and enables input-driven canvas playback so the authored 2D effects can be tried in place. |
| 3D required switching modes to edit | Selecting a scene exposes its objects and the existing 3D properties in Motion. Picking another object works from the inspector. Capture pose and Record changes cover object position, rotation, and scale. The scene viewport evaluates the active timeline during playback and scrubbing. |

The static HTML import and source CSS workflow still uses the original selectors. Timed CSS handles supported pose transforms and sizes, absolute position, opacity, and blur. It omits unchanged tracks so a captured pose can retain responsive geometry. Full project import and source patching, export of timed Hover and Click compositions, and live pointer-triggered 3D playback remain separate work. Existing hover and focus state presets still export through the state CSS path.

**Verification.** TypeScript and 172 focused tests passed. Chromium verified the inspector move and existing hover CSS preset export, independent timelines after reload, live canvas hover and click playback, pose recording from an actual canvas drag, and motion CSS playing back against the original imported HTML.

The Connect input and Vary copies browser checks also passed. Their setup now creates a blank frame through Projects, so it no longer depends on sample layer names or deletes the sample’s root frame.

## 2026-12-16 13:24 IST — Removed the extra timeline toolbar and audited the inspector

**Problem.** The six-button row crowded the timeline and duplicated functions already represented by the transport or the inspector. Automatic component-variant switching was still under Design. Page scrolling was available in Motion only with no selection. The button states panel moved static size and type away from Design while putting real focus and ripple fields behind its options icon.

**Solution.** The timeline strip shows composition tabs and the existing Precomp action. Capture pose and Appear at playhead are in the layer row’s context menu. Record uses the existing transport or footer. The right-side Trigger section opens or creates separate Hover and Click timelines, and the existing state switch now tests interactions from Normal. Variant switching moved to Interactions. Smooth scrolling is reachable with or without a selection. Button size and type are in Design, with the real focus, disabled, loading, and ripple controls directly visible under Button states in Motion.

| Selection or scope | Reachable controls |
| --- | --- |
| Single layer | Interaction presets, hover/press/focus/custom states, layout and state transitions, scroll clips, pointer and other inputs, path following, movement speed and trails, variation of copies, links and expressions, shared page elements |
| Specific layer type | Button states on buttons, text motion on text, image sequences on images, morph and stroke animation on paths or icons, variant switching on eligible component instances |
| Page or 3D | Smooth scrolling with any selection, page entry transitions on root frames, surface press on inflated surfaces, object controls when a supported 3D scene or object is selected |
| Motion Properties | Trigger settings, clip timing and easing, animation library, breakpoint overrides and motion safety with a compatible selection |
| Design | Geometry, layout, copy creation, button size and type, manual component variants, paint and static 3D surface appearance |

This inventory covers the mounted inspector in the current editor. The unmounted ReactivityCard prototype has no editor entry point. Timed interaction export and live pointer-triggered 3D playback are still open.
