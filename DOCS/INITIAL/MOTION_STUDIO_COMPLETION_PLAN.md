# LazyLayout 2D Motion Studio completion plan

The [Codex handoff](../TEAM/CODEX_MOTION_STUDIO_HANDOFF.md) records implementation progress and open release gates.

## Product promise

**Build a responsive design from scratch, or bring in the web project you already work on. See it in the LazyLayout viewport, add and refine motion visually, then export code that fits your project.**

The studio has two first-class entry points. **Create** starts with a blank page or an editable recipe. **Bring your code** starts with pasted code, a component, or a supported project. Both use the same Design, Motion and Preview controls where the selected element supports them. The import workflow must also show the original running page, which elements can be edited, and the source changes that will ship. The long-term goal is to bring an entire supported project into its viewport, choose any route, enhance supported elements, and integrate the changes back into the same codebase.

### Where the checkout stands

The existing editor already has useful design tools, responsive mirrors, a functioning timeline, states, drivers, scroll previews, local project files, and two code-export paths. The earlier audit verified static export at five widths and found a real motion gap. Gestalt's six enabled entrance clips were absent from its HTML site output, with no warning. A sticker project emitted warnings about omitted scale drivers. The main editor imports portable `.lazy.json` files. The source entry points inspected for this plan do not expose a general code or repository import journey. The detailed future import roadmap contains design work to reuse. Treat its feature descriptions as specifications until they pass a host-project round trip.

- [Product audit](../../LAZYLAYOUT_PRODUCT_AUDIT.md)
- [Release roadmap and existing phase IDs](ROADMAP.md)
- [Existing-project import research and implementation outline](../FUTURE/ROADMAP_EXISTING_PROJECT_IMPORT.md)

## What “complete” means

| Journey | A user can finish when |
| --- | --- |
| Create and resume | Start blank, use a recipe, or reopen a recent project. Save, back up, reopen elsewhere and recover from an interruption with assets and motion intact. |
| Design and reuse | Build a responsive page with text, images, vectors, stacks and grids. Make a component, author a variant, use shared styles and tokens, and change a breakpoint override with a visible path back to the base value. |
| Animate and preview | Add entrance, hover, press, focus, scroll reveal, pinning and pointer effects with editable controls. Refine timing, easing and tracks with the timeline. Test the actual interaction with a mouse, keyboard and touch. |
| Export original work | Preview generated output and copy a complete component or download a site. See preserved behavior, required dependencies, runtime size and any omissions before committing to a target. |
| Enhance existing code | Import a supported project, switch between its routes in the viewport, select a source-owned element, add or adjust supported motion, review a small diff, and apply it to the same project. The updated app builds and its original interactions still pass. |
| Iterate and recover | Undo a visual edit, export a fresh patch, and update the import baseline when the host source changes. A stale patch presents an actionable conflict. |

## Delivery sequence

### 0. Establish the baseline and choose a supported matrix

- Turn the audit's observed failures into release cases. Use the Gestalt entrance, sticker scale drivers, portable file round trip and inspector walker as concrete starting points.
- Tag test coverage by what it proves: UI authoring, command-level integration, preview, generated artifact, or clean host build. Repair the inspector walker so workspace actions and document edits have appropriate assertions. Keep independent fixtures for project-version rejection and capture the URL before import. Exercise actual editor controls in first-run journeys. Put the local MCP origin under test configuration if MCP is in the supported path.
- Agree on the first shipping targets. Proposed defaults are **HTML/CSS and React/Vite** for native export, with Next App Router verified for feature claims before it is marked supported. For code import, prove **HTML/CSS snippets and React/Vite** first, then open Next App Router as its own compatibility milestone.
- Establish a common reference set with baseline screenshots, expected interactions, assets, breakpoint behavior and a project containing existing animation and interactive state. Decide per reference which artifacts should be CSS-only, include a small generated script or use a declared host dependency.

**Exit:** The team has a coverage matrix, an owner for each flow, repeatable defects and demonstrable acceptance cases. Existing successful authoring and static export cases stay green.

### 1. Make authored 2D motion ship correctly

- Give export, exported preview and Code mode one target-aware source of truth. Reuse the existing site and compiler logic behind that contract. Wire the disconnected motion-export planning code if it meets the contract. Retire an older user-facing path only after its supported outputs have been carried across.
- Ship mount-triggered keyframes first, including the Gestalt entrance clips and commonly authored properties. Resolve the dedicated X/Y scale driver omission. Close compatibility for states, scroll reveal, scrub and pinned scenes, pointer-follow, repeated delays and text splitting in the promised target matrix.
- Check how animations combine. Position, rotation, scale, existing transitions and runtime drivers can act on the same element. Give each supported combination predictable composition, and show a targeted incompatibility wherever faithful output requires a different strategy.
- Use CSS for exact browser-native behavior where appropriate. Use a documented scoped runtime where a behavior needs it. Export target selection must show JS and asset weights, dependencies, offline or linked asset assumptions and precise warnings. Include warnings in both preview and the downloaded package.
- Replace sample Ship issues with real checks for the current project. Replace synthetic Console and Trace content with actual diagnostics or move it to a labeled demonstration. Show the actual output in an isolated preview. Verify typing, keyboard focus, reduced motion, touch, scroll and asset availability from that preview.
- Provide **Copy component** for targeted handoff and **Download site** for a complete site. Include scoped styles, inputs, assets and an integration example with the component.

**Exit:** A fresh user can author the button and responsive hero and see their exported behavior in HTML and a React host. Existing project output either preserves every supported behavior or reports the precise limitation before download. The Gestalt test checks actual animation in generated output rather than the presence of filenames.

### 2. Make the first session and day-to-day editing easier

- Put **Recent projects**, **Blank**, **Start from a recipe**, **Open LazyLayout file** and **Bring your code** together. Keep the existing hero as an optional example. Clearly label the difference between a local editor URL and a shareable artifact. Show save errors, missing assets, a backup action, recovery and tab ownership.
- Put **Add interaction** on a selected layer. Start with Hover, Press, Focus, On Enter, Scroll Into View, Follow Pointer and Pin on Scroll. Apply editable defaults. Surface trigger, target, timing, easing, intensity and a live preview together. Show whether edits affect the base, a state, an instance or a device. Link to the timeline and reveal advanced driver or expression controls when relevant.
- Make the core timeline coherent: play, scrub, keyframe, edit curves, adjust a group of keys, copy, paste, undo and move between nested views. Confirm that keyframe edits, preset edits and on-canvas changes stay synchronized. Put scroll and pointer simulation next to the interaction that uses them.
- Make responsiveness and reuse explicit. Label the editing device on the canvas and inspector, show inheritance, expose reset per override, and cover desktop, tablet and phone. Put create component, edit main, instance overrides, variants, style and token actions near the selections that use them. Add convenient bulk edits and replace asset. Explain blocked edits inline, including locked layers and layout-managed coordinates.
- Ship editable recipes for a button, hero, image card, navigation, and pinned scroll section. Give recipes sensible focus behavior and phone layouts. Default narrow-screen review to fit the artboard and keep Preview available.
- Make AI an optional shortcut in either entry path. Let the user target the selection or page, preview a bounded proposal, approve or reject it, and undo each acceptance as one operation. Label offline and provider-backed modes and maintain the manual flow when the provider is unavailable. Measure live prompt performance before making first-draft success claims.

**Exit:** A newcomer can complete three reference builds using the visible product. A saved project can move to a fresh browser with assets, motion, responsiveness and reusable settings. The result can be finished manually.

### 3. Deliver the existing-code USP as a complete small round trip

Build the import foundation alongside the first native export work. Start by bringing one real host project all the way through before adding more source frameworks.

1. **Ingest and review.** Accept pasted HTML/CSS as a fast entry point and an uploaded supported React/Vite source project as the first project flow. Let the user select a route or component, review the source and assets in scope, and see what code is previewable or editable. Preserve the source tree and its dependencies. Keep supplied code in an isolated preview with an explicit local-development option, and make handling of secrets and private project files clear.
2. **Show the whole supported app in its original preview.** Preserve the existing DOM, styles, responsive rules, fonts and interactions. Start with whole-project viewport access and selected-subtree editability. Maintain explicit links from viewport selections to source and route, including component definitions, instances and repeated items. Mark view-only elements and explain why.
3. **Add motion as an edit to the host.** Store motion changes separately from the source snapshot while the user is editing. Prefer host-native CSS for simple transitions and keyframes. Reuse an existing motion library when the project supports that path. Use design and motion controls wherever a layer is safely mapped. For an opaque component, support an outer motion or an explicitly chosen source-level edit when possible. Preserve event handlers, hooks, existing animations, styling scope and semantics. A user has to know whether a change targets one instance or every use of a component.
4. **Prove and export the patch.** Show original versus enhanced at the same device size and interaction step. Display the files modified, new dependencies and generated size. Export changed files or a patch against the import baseline. Include a reversible source diff and show conflicts if the host diverged. A no-edit export should produce an empty patch.
5. **Expand compatibility from evidence.** Cover CSS Modules, Tailwind, local assets and font handling according to the projects target users bring. Add Next App Router and a published matrix for what is visible or editable in server-rendered versus client components. Supply a safe way to preview existing custom code in its host context. Add import of existing CSS, GSAP and Motion tracks gradually, including passthrough for clips whose behavior cannot be represented with fidelity. Treat automatic two-way sync and broad framework discovery as scope expansions after repeatable patch handoff.

**Exit:** A developer imports an existing interactive Vite project, navigates multiple routes, targets a real component, adds motion, exports the patch, and applies it to the original repo. CI builds and runs the patched app, verifies the new motion, and checks existing navigation, keyboard behavior and a stateful control. A second sample preserves a pre-existing animation. Unsupported layers remain visible where the original preview can run them and have a clear status.

### 4. Close interactions, parity and release readiness

- Finish the five release recipes in the active roadmap: stateful spring button, split-text scroll hero, pointer-tilt card with pinned label, pinned parallax section and reactive dot grid. Track common combinations of states, responsive overrides, effects, links, repeaters, scroll/pointer drivers and text motion. Add a sixth recipe for enhancing an existing project's component.
- Check originals and exports in Chromium, Firefox and WebKit. Exercise multiple widths, keyboard focus, touch, reduced motion, asset load failures, semantic controls, and animation at several points. For imported apps, verify no-edit baseline and enhanced flows with route navigation, an existing action and source diff assertions.
- Measure editor startup, manipulation, playback and export time separately from output payload and runtime performance. Use a mid-tier device and representative user files. Record served compressed and raw size with dependencies identified. Include a stable green CI run and a manual walkthrough by someone who did not build the feature.
- Run first-use comparisons with illustrative targets. Recruit five designers and five developers. Aim for eight out of ten unassisted successes within 15 minutes for preset-based button and hero tasks. Measure the import task separately, including the time to apply and verify the patch in the original repo. Compare against the person's normal design and code workflow. Record what they looked for, where they got stuck, and how long the exported result took to integrate.
- Keep the foil button as the first follow-on showcase. Bring its material and pointer controls into an editable recipe with a static fallback once the 2D release checks are met. Continue taking feedback on the watch, photo wrap and anime cases through their own acceptance criteria.

**Exit:** Both entry points pass a public, reproducible journey. Release evidence includes source and exported artifacts, a runnable host patch, measurements, limitations and actual user recordings.

## First delivery slice

| Work | Acceptance |
| --- | --- |
| Native path | Export the existing Gestalt entrance clips and verify on-page playback plus reduced motion. Route the result through the existing preview and Ship controls. |
| Import path | Use one small real React/Vite app with two routes, a stateful control, CSS and an existing animation. Select a hero or CTA in the viewport, add an entrance or hover treatment, export a patch and apply it to the app. |
| Shared experience | Give both paths a visible entry point, the same interaction editing controls, a compatible output preview and a warning linked to anything the user needs to fix. |
| Verification | Record the end-to-end journey and run baseline and changed behavior against the same sample. Capture time, assistance and handoff work for a first-time user. |

## Coverage of the original feedback

| Audit feedback | Planned work |
| --- | --- |
| 1–2 · Start screen, recent projects, save and recovery | Phase 2 |
| 3–5 · Unified export, exported preview and real diagnostics | Phases 1 and 3 |
| 6–9 · Outcome-first effects, layer controls, responsiveness and editable recipes | Phases 2 and 4 |
| 10–11 · Optional AI and less repetitive editing | Phase 2, with the shared selection model used by Phase 3 |
| 12 · An approachable 3D recipe | Phase 4 follow-on |
| 13 · Existing-project handoff | Phase 3, expanded into a first-class code import, visual enhancement and patch export path |
| 14–15 · Evidence and separate authoring/output performance | Phases 0 and 4, as well as every phase's exit condition |
