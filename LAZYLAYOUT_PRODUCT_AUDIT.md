# LazyLayout product audit

This audit records the checkout before the completion work. See the [Codex handoff](DOCS/TEAM/CODEX_MOTION_STUDIO_HANDOFF.md) for changes and verification since this baseline.

## Verdict

LazyLayout has a substantial visual design and motion engine. The strongest product is a studio for creating a distinctive interactive web component or section and handing it off as code. A user can already do real work in the current editor. Predictable first-use, project recovery and export fidelity are the areas that need to catch up with the engine.

| Question | Judgment |
| --- | --- |
| Is the focused idea worth pursuing? | **8.5/10.** Designers and frontend developers have a concrete problem when moving from a visual idea to an editable, production-ready interaction. |
| Is “build anything more easily” a strong launch proposition? | **5/10.** It puts the product in direct competition across site publishing, application logic, design systems and 3D simultaneously. |
| How far along is it? | **Approximately 65–75% for an early 2D motion studio and 30–40% against the broad website/app builder vision.** These are judgment ranges, based on creation, editing, recovery, handoff and missing platform services. They are independent of phase counts. |
| Is it demonstrably easier than competitors? | **Unproven.** The code and tests demonstrate capabilities. Comparative completion time, assistance, mistakes and cleanup require observed user sessions. |

## Core USP confirmed by the project owner

**Bring your existing code into LazyLayout, see the project in the viewport, enhance it with the same visual Design and Motion tools, and export the enhanced source back into your project.** This is a first-class product journey alongside building from scratch. It includes pasting code or bringing in a supported project. The long-term goal is access to the whole supported project in the viewport, with a clear distinction between edits that can be mapped back to source and areas that remain view-only.

The current editor's portable project import provides only the LazyLayout file workflow. In the source reviewed for this update, there is no general source-project importer connected to the primary editor. The core USP therefore needs a real host-project round trip as a release gate. The proposed first complete path is a source patch against a supported React/Vite project, with the original behavior verified after applying the changes. [2D Motion Studio completion plan](DOCS/INITIAL/MOTION_STUDIO_COMPLETION_PLAN.md)

## What the product actually exposes

| Area | Current assessment | Main user cost |
| --- | --- | --- |
| Entry and workspace | The homepage opens the studio. Fresh editor sessions are seeded with a sample page. The current Project Hub is a stub, and the homepage does not mount the old launcher. | The first decision is implicit. Users have no obvious way to resume a recent project, start from a blank canvas, open a file or choose a starter from one screen. |
| Core design | The main editor has a real canvas, layers, selection, transform tools, paint, typography, images, vectors and layout controls. The Adventure hero journey uses actual tools and inspector inputs. Its “from empty” setup starts by deleting four sample groups. | A precise layout involves many individual commands and numeric edits. Users should be able to start from useful structure and edit it in place. |
| Responsive design | Device mirrors are wired through the Design control. Tests cover live changes, breakpoint overrides and structural restrictions. | A new user needs to learn the relationship between a base frame, a mirror, an independent frame and a local override. Desktop/Tablet/Mobile are deliberately absent from the top bar. |
| Pages and templates | The main shell mounts the Pages manager and has section insertion. Loading-page authoring and Next.js output have explicit implementations. HTML and Vite omit loading pages with an export warning. | Choosing a startup path and finding reusable sections are separate tasks. The expected output varies with the selected framework. |
| Assets, storage and portability | IndexedDB, persistent history, project locking, crash recovery and portable project files are real implementation. The primary editor invokes the project file hook. Copy Link copies the current browser URL. | Users need to know whether they saved locally, made a portable backup or created a link someone else can access. Project import and export deserve a visible home. |
| Components, styles and tokens | The main editor has buttons to create a component, add variants and detach an instance. Its Variables section exposes variable and style creation. The Phase 52 browser journey passes using a mix of direct commands and visible controls. | Promote “make reusable,” edit shared properties and reset to main into the normal layer workflow. |
| Motion | The Motion timeline, document synchronization and transport driver are mounted in the production shell. Code and tests cover clips, keyframes, navigation, easing and scroll. The QA tests use a mix of visible controls and seeded test state. | Users still need to know whether to use a state, keyframe, scroll scene, trigger or property driver for an outcome. |
| Advanced interaction | Drivers, repeats, links, expressions, scroll scenes and effects have concrete implementation. Reachability and target support vary. Export code appends small standalone scripts when relevant. | A user can spend time editing an effect before learning what survives handoff. Connect authoring controls to available export behavior. |
| Code and handoff | Export Site compiles HTML, Vite and Next and packages assets. The repository export calls a separate generator. The repo dialog locks framework to Next and styling to CSS. Code Console contains sample rows, and Trace draws scripted steps. | Users need a single authoritative preview of the output that will ship, with the assumptions and tradeoffs visible before download. |
| AI and MCP | The main shell calls a real streaming route with model providers, validation and an offline path. Production server keys are disabled by default unless explicitly enabled. Offline and bring-your-own-key paths are present. The AI browser test intercepts the API and verifies UI behavior. A local MCP bridge is implemented. | Provider setup and debugging interrupt the first-run experience. Plan approval should make the proposed result obvious and undoable. Actual model quality and repeatability still need measurement. |
| 2.5D / 3D | Scene authoring, viewport and properties controls exist. The 3D Studio is mounted inside the main editor. Its integration test inserts a scene with a command and checks prepared panels, pointer-light readouts, foil press, photo and anime controls. | The evidence for editing demos is stronger than the evidence for a stranger building and exporting a new scene from a blank project. A 3D studio tab by itself adds another workflow to learn. |
| Website publishing and application logic | The default build is the initial edition. The database route redirects to the editor. Broad logic, collaboration, publishing and existing-repository import belong to the wider product vision. A portable LazyLayout project file is a different input from a Next or Vite source repository. | A user expecting a complete app builder still needs external tools for ordinary backend and deployment workflows. |
| Accessibility, performance and platform support | The repo has keyboard controls, reduced-motion work, browser configuration, perf probes and regression tests. Assets, GPU scenes, hydration and complex projects need representative device validation. | A site's accessibility and export size should be visible while the user can still fix them. Editor support at narrow widths is a separate question from whether the exported page is responsive. |

Code anchors include `src/app/page.tsx`, `src/editor/shell/EditorShell.tsx`, `src/editor/shell/useEditorActions.ts`, `src/editor/panels/launcher/ProjectHub.tsx`, `src/core/storage/ProjectSession.ts`, `src/core/export/site/index.ts`, `src/editor/panels/code-view/codeExport.ts`, `src/ai/llm/routeHandler.ts`, `src/app/database/page.tsx` and `src/core/flags.ts`.

## Where the roadmap and source disagree

- **R0 · Solid ground.** The roadmap still lists opening and saving a project file in the new UI as work. The shell and command handler already expose the workflows. Assess remaining reliability with the portable file browser test, refresh and crash recovery, multi-tab behavior and asset round trips. The current checkout fails the reachable-source gate.
- **R1 · 2D motion studio.** The repository contains states, scroll, drivers and shipping code. Completeness depends on whether each reference interaction can be authored, previewed, exported and verified through the same product path. The disconnected motion plan, parallel code generators and target-specific differences deserve direct investigation.
- **R2 · Public beta.** The “no model is called” audit statement is outdated. There is model integration. A reliable public first-draft experience also needs usable defaults, measured task success, transparent limits, an accurate fallback label, recovery, and a production support policy.
- **R3 · Foil button.** There is real surface, lighting, material and 3D authoring work. Count the phase as proven when a user can create a new shape, apply and edit the material and reaction, and download a result that behaves the same. The studio's sample labels and payload counters do not establish that export for an arbitrary user scene.
- **R4 · Watch page.** Relevant primitives for scroll, 3D and bindings exist. The benchmark must prove the entire page together, including pinned scroll, part labels, responsive fallback, motion preference and an independently runnable export.
- **Photo wrap and anime.** Existing test panels show useful experiments. Keep them available to explore. Rate them on arbitrary user inputs, authoring controls and exported results before promising them as finished workflows.
- **Tracking.** The release checker reports 75 completed phases, 128 assigned and open, and 274 Later after removing 62 pointers. The 3D checker reports 11 complete and 216 started. These describe planning state. The reachability checker gives a different view of the same repository.

## Estimated first-use difficulty

These ratings describe the effort expected for a new user based on the walkthroughs and required decisions. Five means expert work or help is likely. These are estimates for prioritization.

| User goal | Difficulty | What would reduce it most |
| --- | --- | --- |
| Open a sample and restyle the text and colors | 2/5 | Present the sample as a named starter and select the first editable item. |
| Resume an earlier project or move it to another device | 3/5 | Recent projects and an obvious portable backup action. |
| Build a responsive hero from scratch | 4/5 | An editable starter with responsive layout, semantic roles and live device preview. |
| Add hover, press and focus to a button | 3/5 | An interaction preset and one place to edit all three states. |
| Build a scroll reveal or pointer effect | 4/5 | A preset with a preview scrubber and clear target selection. |
| Ship a static page | 2/5 for a developer | One clearly named output path with runnable instructions. |
| Ship a timed or advanced interaction with confidence | 5/5 | Explicit compatibility results and a preview of the downloaded output. |
| Create and export a custom foil or 3D scene | 5/5 | A guided editable recipe with one export path and a low-cost fallback. |

## Feedback in priority order

### P0 · Finish the journey from first open to handoff

1. **Add a real starting screen.** Offer Recent projects, Blank project, Open file and a handful of interactive examples. Keep the current sample as a one-click tutorial that users can clone. A return visit should make the previous project easy to find.
2. **Make the save state explain itself.** Show “Saved on this device” and a clear backup or download action. A local editor URL should be labeled accordingly. Let users recover from interrupted work, see when an asset is missing and identify which tab owns editing.
3. **Give each export destination one consistent entry point.** Start with Copy component and Download site. Move file selection and framework details behind those choices. Generate Code mode preview, downloadable output and diagnostics from the same target model. Show runtime dependencies, estimated size, required assets and behavior warnings before export.
4. **Add an exported preview.** Let users test the actual generated output in the same flow, with hover, press, keyboard focus, touch, scroll, device widths and reduced motion. Tie warnings to a specific page, layer or interaction so someone can repair the issue.
5. **Replace sample diagnostics with useful validation.** Show actual build errors, missing assets and unsupported target behavior. Put example traces in the design system or a labeled demonstration.

### P1 · Reduce the knowledge required for common builds

6. **Start effects with the outcome.** The selected layer should offer Add interaction → Hover, Press, Scroll into view, Follow pointer, or Pin on scroll. Apply an editable preset with safe defaults and show the effect immediately. Reveal graphs, expressions and curves on demand.
7. **Keep related edits together.** When a person creates an interaction, show its trigger, target, direction, intensity, timing and preview at the layer. Link out to the full timeline. Mark every active state clearly so editing a hover pose cannot accidentally change the base pose.
8. **Make responsive edits visible and reversible.** Label which device is being edited in both canvas and inspector. Show inherited values, overridden values and a reset action at the property. Start each template with a functioning phone layout.
9. **Give people functional, editable starting points.** Ship a responsive hero, CTA, image card, navigation header and one pinned scroll section. Keep semantics and layout intact. Let users change content or swap a motion preset without editing a collection of unnamed layers.
10. **Make AI optional acceleration.** Scope prompts to a selected element, page or named group. Show what will change visually, accept or reject the proposal, and make the accepted change one undo. Clearly label offline or provider-backed execution and preserve manual editing when a provider fails.
11. **Reduce repeated editing.** Surface reusable components, styles, bulk changes and a replace-asset action next to the selected content. Include “why didn’t this change?” explanations for locked layers, layout-managed coordinates and instance overrides.

### P2 · Build the advanced advantage after the first complete workflow

12. **Offer an interactive 3D recipe in the 2D workflow.** A selected button could get an editable foil appearance, one pointer-light control and a static fallback. Keep the detailed 3D editor available when the user needs complete control.
13. **Make existing-code enhancement a first-class workflow.** Bring a supported project into the viewport, show editable and view-only regions, and export a small source patch after visual changes. Start with one real host project. Verify its original behavior and the new motion after the patch is applied. Carry scoped styles, assets, dependencies and an integration summary with it.
14. **Maintain an outcome-based release record.** For each recipe, store the authoring recording, downloaded files, target build result, interaction screenshots, package size and accessibility checks. Use Chromium, Firefox and WebKit on real generated output. Mark tests by what they exercise when they seed state, use legacy routes or mock providers.
15. **Measure authoring and output performance separately.** Record first usable editor, gesture latency, playback smoothness and export time, then independently track exported script and asset sizes. Re-test realistic documents and a moderate laptop or phone. A timing failure during parallel testing needs a controlled rerun before it establishes a user-facing regression.

## How to prove LazyLayout is easier

Recruit five designers and five frontend developers who have never used it. Start them on the homepage with the same brief and assets in each product. Randomize the order. Give them a button with hover, press and keyboard focus, then a responsive hero with a split-text scroll reveal, then one challenging interaction such as the pointer-lit foil button. For developers, require installing the result into a fresh host repo. For designers, require downloading or sharing a working preview and later reopening their editable artifact.

Record time to first response and time to shipping, task completion, hints requested, wrong-panel visits, recovery attempts, output discrepancies and developer cleanup. As an initial target, aim for at least 8 of 10 unassisted successes on the button and hero, with a working artifact in 15 minutes for a preset-based build. Then demonstrate a material advantage on median time or handoff effort against the appropriate competitor. These are proposed targets.

Framer already offers editable AI-generated layouts, responsive editing and managed publishing. Webflow already provides visual GSAP interactions, a timeline and paid site export. Spline already offers editable 2D/3D scenes, interactivity and web exports. LazyLayout's opportunity is a particularly short route from expressive, editable interaction to maintainable code that fits into someone else's project, with verifiable behavior, dependencies and ownership.

- [Framer design and AI](https://www.framer.com/design/)
- [Framer publishing](https://www.framer.com/publish/)
- [Webflow visual GSAP interactions](https://webflow.com/updates/introducing-webflow-interactions-powered-by-gsap)
- [Webflow site export](https://help.webflow.com/hc/en-us/articles/33961386739347-How-do-I-export-my-Webflow-site-code)
- [Spline web export](https://spline.design/web)
- [Spline editor and AI](https://docs.spline.design/)

## Direct checks on this checkout

Inspected the current working tree on `a/goo-squash` at `6910669e`, including the three pre-existing render edits. This is a feature-family audit, with representative browser flows and sample-project exports. It does not certify every advertised feature, every platform, or the latest remote `main`. All authoring checks used an isolated browser session or test context.

### Fresh editor

- At 1440 px, the project is labeled “Blank Project” although it has a prepared hero. The default inspector already shows 3D space settings and the panel is dense. The sample gives a visual starting point. An explicit choice between a sample and a blank project would avoid unwanted cleanup.
- At 390 px, both side panels start collapsed. The sample desktop artboard opens at 50%, visibly cropped, and the top bar does not show the desktop Ship button. Fit-to-screen and a visible preview action would make the narrow experience easier to understand. The product should set a clear distinction between reviewing a project on a phone and authoring on one.
- From the File submenu I imported the supplied Gestalt file and reached its Usage page. The browser rendered project content with no page exceptions during that walkthrough. Comparing all saved content and motion requires the project round-trip and export checks below.

### Supplied project files

Generated the site export for each file in HTML, Vite and Next. File counts include project configuration where applicable. Payloads here are raw, uncompressed generated driver scripts. Generation is distinct from installing and building each framework export.

| File | Observed output |
| --- | --- |
| `gestalt-flow.lazy.json` | 88 layers, six document clips, six output pages per target. The site exporter returned 8 HTML, 14 Vite and 12 Next files. It warned about stepped progressive blur and the fallback for unavailable backdrop filtering. |
| `lazylayout-sticker-and-one-design.lazy.json` | 82 layers, one page per target. All three exports emitted a 147,716-byte driver script and warned that the `transform.scaleX` and `transform.scaleY` drivers would be omitted. The 2.5D export also warned that link and button hit areas follow the flat layout. |
| `peel-sticker-google.lazy.json` | 27 layers, one page per target. All three exports emitted a 17,515-byte driver script and the 2.5D hit-area warning. |

Treat the omitted drivers as a release issue for any example that relies on them. Report byte size per published interaction and test its behavior in the exported browser. The raw sizes here are properties of these complete project samples. Compare recipe budgets with the same recipe and measurement method.

### Code and test evidence

- TypeScript checking passed. Playwright's server built the application in production mode with labs enabled.
- The reachability gate failed. Its checker reports 1,258 product-reachable files, 87 lab-only files and 146 unreachable files within its 1,491-file scan. Two files fail the current baseline, `src/core/engine/motion/motionConfig.ts` and `src/core/export/motion/plan.ts`. These counts measure import graph coverage. They do not measure user-facing feature quality.
- Unit tests exercised 4,639 cases in each edition. The initial-edition sandbox run recorded 4,615 passing, 5 failing, 3 skipped and 16 cancelled. The full-edition run recorded 4,617 passing, 2 failing, 4 skipped and 16 cancelled. The MCP cancellations occurred when the sandbox blocked opening a local socket. Other initial failures were timing assertions in 3D instancing, 2D light, stateful simulation, cutout and onion skin. The full run failed the cutout and onion-skin timing assertions.
- There is a coverage defect in the inspector walker. It gathers dozens of controls, toggles Preview and the inspector panel while walking, then skips many controls it can no longer find. The rectangle test reported 8 controls driven out of 81 collected, with Preview classified as dead because it did not change the document. Make a fresh setup for each control group, assert workspace actions by their own outcomes, and report undriven controls as unverified. The current walker cannot establish complete control coverage.

### Two release priorities confirmed by the running app and output

1. **Make timed motion survive site export.** All six Gestalt clips are enabled mount-triggered clips, including two Blur-Up Line Reveal clips. Its generated HTML had no script, CSS animation declarations or keyframes. The exporter warned about blur implementation, but it did not warn that those timeline animations were absent. The separate Code/repo path has its own clip handling. Before promoting the no-runtime claim for motion, either emit the mount clips in Export Site or warn explicitly and offer a target that preserves them.
2. **Make Ship report real checks.** The production editor shows “Ship, 2 to fix” on the fresh project. The main shell passes an export callback to the top bar and does not pass a project-specific issue list to the Ship controls, so the popover uses its default issues. Its built-in items are a missing hero alt and a 3.9:1 button contrast warning. Connect the current control to actual project checks and give each issue a fix location. This matters more than adding another export menu.

### Chromium outcome by journey

- The first production-browser selection finished with **35 passed, 6 failed and 6 skipped**. Passes included the full Adventure hero in the Design tab, nine device-view cases, seven keyframing cases, four static export cases, the puffy button, all three portable project-file cases, three design-gate journeys and the 1,000-layer canvas probe. The AI approval browser case passed with a mocked response.
- The six failures were four inspector-walker failures, one pinned-scroll timeout and a legacy-route MCP pairing failure. The MCP browser test hard-codes port 3000 in the bridge origin list, while the local production test server was on 3300. The standalone bridge rerun passed all 16 cases after it was allowed to open a local socket. The five timing assertions still failed in the serial rerun, with browser checks running concurrently. These runs establish a missed test budget on this machine under load.
- The second Chromium selection finished with **18 passed, 1 failed and 1 skipped**. All three prepared scenes in the main editor's 3D Studio passed their assertions. The dependent invalid-version check was skipped after a portable-file round-trip timed out. The failure trace already shows the imported rectangle and picture in the new context. The test reads the starting URL after submitting the file, which can wait for a URL change that has already occurred. Capture the starting URL before import and give the invalid-version case its own fixture.
- A serial recheck passed **14 of 14** cases. It covered the three project-file cases, five scroll-scene cases including pinning, and six scoped GSAP pixel-parity checks, including rejection of a deliberately broken export. The GSAP oracle checks a known fixture. It does not cover Gestalt's mount clips through Export Site.
- The team still needs live-model evaluations, fresh-user task observations and Firefox/WebKit runs to support reliability and comparative ease claims. The tested checkout also contains in-progress rendering edits, so these results describe the working tree that was tested.

## Recommended release order

| Order | Deliverable | Acceptance |
| --- | --- | --- |
| 1 | An interactive button that makes it into an existing project | Start from the homepage, edit the label, add hover/press/focus, preview with mouse and keyboard, copy it into a host project, and verify the installed behavior. |
| 2 | A responsive hero with a timed entrance and a scroll reveal | Use the same editable design at desktop, tablet and phone widths. Reopen it from a portable file. Verify the exported animation, static reduced-motion result and working navigation. |
| 3 | Existing-project round trip | Open a supported React/Vite project, select a real route and component in the viewport, enhance it, then apply and verify the patch in the original repo. Start this track alongside native export. |
| 4 | One advanced showpiece, the foil button | A new user starts with their own shape, changes material and pointer response, and ships an output with a measured size, touch behavior and static fallback. |
