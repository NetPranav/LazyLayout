import { insideRect, type InputSource } from "../../bindings/inputBus";
import { clipTimeInComposition } from "../../document/compositions";
import type { MotionDocument } from "../../document/schema";

/** Hover reverses on exit. Click plays from the start again on each activation. */
export class InteractionTimelineDriver {
  private readonly elapsed = new Map<string, number>();
  private clipTimes: Record<string, number> = {};

  update(
    doc: MotionDocument,
    source: InputSource,
    clickedLayers: ReadonlySet<string>,
    dt: number,
    live: boolean,
  ): { times: Record<string, number>; layers: Set<string> } | null {
    const times: Record<string, number> = {};
    const layers = new Set<string>();
    const pointer = live ? source.pointer() : null;
    const activeIds = new Set<string>();
    if (live) for (const composition of Object.values(doc.compositions)) {
      const trigger = composition.trigger;
      if (trigger?.on !== "hover" && trigger?.on !== "click") continue;
      const { id, duration } = composition;
      activeIds.add(id);
      const before = this.elapsed.get(id);
      let elapsed: number;
      if (trigger.on === "hover") {
        const rect = pointer && !pointer.coarse ? source.layerRect?.(trigger.layerId) : null;
        const inside = Boolean(pointer && rect && insideRect(rect, pointer.x, pointer.y));
        if (!inside && before === undefined) continue;
        elapsed = Math.max(0, Math.min(duration, (before ?? 0) + (inside ? dt : -dt)));
        if (!inside && elapsed === 0) {
          this.elapsed.delete(id);
          continue;
        }
      } else {
        const clicked = clickedLayers.has(trigger.layerId);
        if (!clicked && before === undefined) continue;
        elapsed = clicked ? 0 : Math.min(duration, (before ?? 0) + dt);
      }
      this.elapsed.set(id, elapsed);
      // Layer bars have an exclusive out-point. Sample just inside the final frame to retain the end pose.
      const time = Math.min(elapsed, duration - Number.EPSILON * Math.max(1, duration));
      for (const { clipId } of composition.clips) {
        const clip = doc.clips[clipId];
        if (!clip?.enabled || !clip.tracks.length) continue;
        const timing = clipTimeInComposition(composition, clip, time);
        if (!timing) continue;
        times[clipId] = timing.time;
        layers.add(clip.layerId);
      }
    }
    for (const id of this.elapsed.keys()) if (!activeIds.has(id)) this.elapsed.delete(id);
    const ids = Object.keys(times);
    if (ids.length === Object.keys(this.clipTimes).length && ids.every((id) => times[id] === this.clipTimes[id])) return null;
    this.clipTimes = times;
    return { times, layers };
  }
}
