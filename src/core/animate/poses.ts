/**
 * "Show me" (Front door track, FD2): a person puts the layer where it starts and where it ends, and the difference becomes a
 * look. Moving a layer changes its place in the frame; here that becomes an offset (`transform.x`, `transform.y`), so the
 * layer can be moved in the design later without breaking its animation. Pure.
 */
import type { ArchetypeId, PropValue } from "../document/registry";
import { getPropertyDefinition, isPropertyLegalFor } from "../document/properties";
import type { Props } from "./looks";

const OFFSET: Record<string, string> = { "frame.x": "transform.x", "frame.y": "transform.y" };
const num = (v: PropValue | undefined, rest = 0) => (typeof v === "number" ? v : rest);
/** Turned on by looks or by measuring, not by posing. */
const NOT_A_POSE = /^(transition|text\.fx|content|media|layout|sizing|positioning|typography\.fontFamily)/;

/** What `other` changes from `rest`, as a pose a look can use: only what can move from one value to the other. */
export function poseBetween(rest: Props, other: Props, archetype: ArchetypeId): Record<string, PropValue> {
  const pose: Record<string, PropValue> = {};
  for (const path of new Set([...Object.keys(rest), ...Object.keys(other)])) {
    const a = rest[path];
    const b = other[path];
    if (JSON.stringify(a) === JSON.stringify(b) || NOT_A_POSE.test(path)) continue;
    const offset = OFFSET[path];
    if (offset) {
      const by = num(b) - num(a);
      if (Math.abs(by) > 0.01) pose[offset] = Math.round((num(pose[offset], num(rest[offset])) + by) * 100) / 100;
      continue;
    }
    if ((path === "transform.x" || path === "transform.y") && path in pose) {
      pose[path] = num(pose[path]) + num(b) - num(a);
      continue;
    }
    const def = getPropertyDefinition(path);
    if (!def?.animatable || !isPropertyLegalFor(path, archetype)) continue;
    const value = b ?? def.default;
    if (typeof value === "number" || typeof value === "string") pose[path] = value;
  }
  return pose;
}
