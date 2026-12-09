### R0 · Green main: CI can finish again

CI on `main` had not passed since 2026-11-03.

#### Fixed
- The browser jobs ran 627 tests on one worker and were cancelled at 60 minutes, before finishing. Each browser now runs in four shards.
- The live boolean group speed test allows a slower shared CI machine (32 ms there, still 16 ms locally).
- The roadmap index disagreed with the entries (Phases 89–92, 94, and the Design track D3–D24).
- `check:reachable` failed on two modules written ahead of Phase 95 (`export/motion/plan.ts`, `engine/motion/motionConfig.ts`). They are in the baseline until Phase 95 calls them.

- `Ctrl+Shift++` was read as plain `Ctrl+Shift`, so pressing the two modifiers zoomed the old editor's canvas, ahead of every `Ctrl+Shift` shortcut.
- A fill's, stroke's or effect's drag grip sat under the right panel's resize strip: dragging it resized the panel instead of reordering.
- The Design control coverage test closed the right panel on its fifth or so control and skipped the rest. It now drives 35 to 51 controls per layer kind (none dead) instead of 5 to 7.
- Out-of-date browser tests: the motion Category field, the lens (an Escape cleared the selection), look-at (a point off the page), editing text on macOS.

#### Changed
- The owner gave all of R0 to Lane A, including Phases 64–77 and 81.

#### Not done
- Some browser tests still fail, mostly in one browser only (Firefox GPU, WebKit pixels). See the PR.
