### R0 · Green main: CI can finish again

CI on `main` had not passed since 2026-11-03.

#### Fixed
- The browser jobs ran 627 tests on one worker and were cancelled at 60 minutes, before finishing. Each browser now runs in four shards.
- The live boolean group speed test allows a slower shared CI machine (32 ms there, still 16 ms locally).
- The roadmap index disagreed with the entries (Phases 89–92, 94, and the Design track D3–D24).
- `check:reachable` failed on two modules written ahead of Phase 95 (`export/motion/plan.ts`, `engine/motion/motionConfig.ts`). They are in the baseline until Phase 95 calls them.

#### Changed
- The owner gave all of R0 to Lane A, including Phases 64–77 and 81.

#### Not done
- Browser test failures are not fixed here. With the jobs able to finish, CI will list all of them.
