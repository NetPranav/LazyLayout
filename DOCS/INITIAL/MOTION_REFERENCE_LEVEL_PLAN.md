# Motion at the level of the reference video

Status: **2026-12-18. Steps 0 and 1 are built. The other steps are not started.** The owner decides what is applied.

Reference: the 13.7 s collectui "Gestalt" phone flow. Goal: rebuild it in the editor UI, inside one component, with its
motion intact: staggered rows, blur swaps, a smooth 3D card turn and a count-up that starts when its screen opens.

## 1. What is true today

| Finding | Evidence |
| --- | --- |
| `a/goo-squash` is 39 commits behind `origin/main` and 13 ahead, with 7 uncommitted 3D files | `git rev-list`, `git status` |
| Merging `main` conflicts in `export/site/index.ts`, `EditorShell.tsx`, `useCanvasEngine.ts` | `git merge-tree` |
| Merging the unmerged `feat/codegen-03d-real-logic-workspace` also conflicts in `StageEngine.ts` and `RightPanelConnected.tsx` | `git merge-tree` |
| Animated blur is never visible: the engine writes `filter: 12px`, not `filter: blur(12px)` | `styleWrites()` run on the saved project; `cssValue` in `styleWrites.ts`. The Web Animations path samples through the same function, so it has the same fault |
| Nothing starts a clip when a component variant (a screen) opens | `VariantDriver.ts` only mixes properties; `InteractionTimelineDriver.ts` handles hover and click only |
| Timeline "Add property" offers 5 properties: opacity, X, Y, scale, rotation | `PropId` in `motion-model/types.ts`. Codex's work shows other animated properties as rows once they exist |
| Playback is slow on the 1,661-layer project (5 s took about 17 s, on a busy Mac, with recording on). **Cause unknown** | Working out a variant switch takes 0-4 ms, so that is not it |
| A value equal in two consecutive variants falls back to the instance's own value | Seen on screen; `lookDifference` leaves equal values out of the mix |

### Step 1, what was found and changed (2026-12-18)

- **Blur:** fixed in `styleWrites.ts`, for the kernel and Web Animations. Checked in Chromium, scrubbing and playing. An image's own
  blur (`media.filter.blur`) still has the fault.
- **Equal variant values:** fixed in `lookDifference` and `VariantDriver.ts`.
- **Slow playback:** the cause was not page drawing. `motion-model/store.ts` made a new work area object on every frame, which
  redrew the whole timeline (1,659 rows a frame). On the Usage page of this project, headless Chromium against the dev server, playback
  went from 33 to 56 frames a second. The earlier "5 s took 17 s" was not reproduced: 5 s took 5 s before and after.
- **Count-up while scrubbing:** not reproduced, in a small project (also after a reload) or on this project's Usage page. Nothing was
  changed; a browser test now covers it.

### The Motion bottom bar, each button clicked in a blank project

| Button | Nothing selected | Layer selected | Also in the timeline panel |
| --- | --- | --- | --- |
| Add keyframe | Nothing, no message | Adds one opacity key | Yes |
| Split | Nothing, no message | Splits the clip | Yes |
| Easing | Nothing, no message | Nothing unless keys are selected (not tested with keys selected) | Inspector |
| Marker, work area start and end | Work | Work | Yes |
| Duplicate keys | Disabled | Works with keys selected | Ctrl+D |

So the bar works, but it repeats the timeline and gives no way to make an animation.

## 2. Work already done that this plan builds on

- **Codex** (`DOCS/TEAM/CODEX_MOTION_STUDIO_HANDOFF.md`): Properties and Interactions tabs, hover and click timelines that play live,
  interaction presets, Capture pose and Record, timed CSS export, 3D properties in Motion.
- **OVERxPOWERED, on `main`:** Preview makes states and variants live; five export targets.
- **OVERxPOWERED, unmerged:** `GraphDriver` runs logic graphs in Preview (Click, Show, Hide, Set, SpringTo, Play). Its `Play`
  drives the whole transport, not one clip. Their Item 5 plans copy/paste animation, interaction playback and motion export.

## 3. Steps, as agreed with Codex

Each step waits for the owner's yes.

| Step | What you get | Work |
| --- | --- | --- |
| **0. Get up to date** | The partner's latest work, with ours kept | Keep the 7 uncommitted 3D files safe. Merge `origin/main`, resolve 3 conflicts, run the checks. Leave the unmerged 03d branch alone |
| **1. Fix the basics** | Blur you can see; screens that keep their values | Compose `filter` in the shared writer (kernel and Web Animations). Use the active variant's full look as the base. Reproduce the count-up reload bug, then fix it. Profile playback, then fix what the profile shows |
| **2. First slice: Usage** | Tap into Usage: the amount counts up and three rows blur in one after another. Leave, come back, it plays again | "When screen opens" trigger, played inside the component, plus one inspector action to create and open that timeline |
| **3. Leaving a screen** | Old screen blurs out while the new one blurs in; the card turn | Exit clips that overlap the entry. Only the active screen takes taps and keyboard focus |
| **4. Easy authoring** | Stagger several layers, or swap two screens, in one step | Selection-aware picker; "Add property" gains blur, 3D rotation, perspective and text progress first, then what the rebuild needs |
| **5. Bottom bar** | Select, Hand and one **Add animation** button | Remove the seven timeline commands from the bar; they stay in the timeline and inspector. The button opens the same picker as Interactions |
| **6. Prove it** | The full reference rebuilt in one component, and a new video | Compare frame by frame, test interruption, fast taps, reduced motion and export |

Later, not in this plan: links between pages, a tap on one layer choosing the screen, the token benchmark (the partner's Item 6).

## 4. Design decisions

1. **Trigger.** `variantEnter`, with `variantExit` in step 3. `VariantDriver` reports the change; `InteractionTimelineDriver` runs the
   clips. Not `GraphDriver`: its `Play` drives the whole transport.
2. **Clips live on the component's main.** Nothing carries clips from a main to its instances today, so playback needs a map from
   main layers to instance layers, built the way `variantLook` matches them. Each instance has its own clock.
3. **Leaving does not delay the tap.** The new screen commits at once and the two overlap. This works where each screen is its own
   group, as in Gestalt. Where two variants share one layer, it morphs; a true two-sided exit there is later work.
4. **Who wins.** While an enter or exit clip is animating a property, it replaces the variant's own change for that property.
   Enter beats exit. The clip must end on the screen's own value, or it will snap.

## 5. Split with OVERxPOWERED (proposed, not yet discussed with them)

- **Us:** steps 0-5, including hover and click playback in Preview, which already exists here and is also in their Item 5.
- **Them:** copy/paste animation and playing this motion in all five export targets.
- **Shared:** the trigger and timing format, and one test project.

## 6. Acceptance

- Each fix has a test that fails before it and passes after it.
- Two instances of one component play independently. Reload, replay and fast taps are tested in the browser.
- Blur is checked as the browser draws it, both playing and scrubbing.
- A frame rate target is set after the profile in step 1, on a named machine.
- Typecheck, lint, unit tests, build and the canvas contract suite pass.
- The export plays the same motion or says what is missing.

## 7. Main risks

- Wrong layer mapping could animate a hidden screen or the wrong instance while the timing looks right.
- Steps 1 and 2 touch `StageEngine.ts`, which the partner's 03d branch also changes. Tell them before starting.
- Playback was measured on one page of one project. Pages with more animated layers may still drop frames.

## 8. The discussion with Codex

Two read-only rounds, 2026-12-18. Codex changed the plan by: finding the same blur fault in the Web Animations path; arguing for one
clock per instance; proposing the Usage slice; and raising input on hidden screens. Claude changed Codex's view on: exits delaying
every tap; the bottom bar (Codex wanted no animation action there); and the saved component, which Codex had first missed.
Codex ran no browser tests or profiles.
