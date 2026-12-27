import { frameScheduler } from "@/core/time/scheduler";

/** Runs once, after React has drawn what was just changed (two frames on). */
export function afterDraw(run: () => void): void {
  let frames = 0;
  const off = frameScheduler.register("overlay", () => {
    if (++frames < 2) return;
    off();
    run();
  });
}
