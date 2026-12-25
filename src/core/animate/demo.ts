/**
 * What a look does to a layer, as CSS frames (Front door track, FD3): so the editor can show it on the real layer, at once,
 * in any workspace, without the timeline and without writing to the document. The numbers come from the same places the engine
 * takes them (`sampleTrack`, the state's own spring, `evaluate`), so what is shown is what will play. Pure.
 */
import type { MotionDocument } from "../document/schema";
import type { PropValue } from "../document/registry";
import { hydrateClip } from "../document/factories";
import { getPropertyDefinition } from "../document/properties";
import { evaluate, mixValue, sampleTrack } from "../kernel/evaluate";
import { styleWrites } from "../engine/stage/styleWrites";
import { kernelMover, transitionOf } from "../states/transitions";
import { contextOf } from "./animateOps";
import { transitionFor, type Look, type LookSettings } from "./looks";

export interface Demo {
  /** One set of inline styles per frame, evenly spaced over `duration`. */
  frames: Array<Record<string, string>>;
  duration: number;
  delay: number;
}
const FPS = 60;
/** How long the pointer is imagined to stay on the layer, and off it. */
const HOLD = { hover: 0.9, press: 0.45 } as const;

/** Null when the look can only be shown by the engine (it changes the words themselves). */
export function demoOf(doc: MotionDocument, layerId: string, look: Look, s: LookSettings): Demo | null {
  const layer = doc.layers[layerId];
  if (!layer || look.engineOnly) return null;
  const ctx = contextOf(doc, layerId);
  const patches: Array<Record<string, PropValue | undefined | null>> = [];
  let duration = 0;
  const parts = look.at ? null : look.build(ctx, s);

  if (look.at) {
    duration = 2.4;
    for (let i = 0; i <= duration * FPS; i++) {
      const p = i / (duration * FPS);
      const reach = Math.sin(Math.PI * p); // out from the middle, once round, and back
      patches.push(look.at(Math.cos(p * Math.PI * 2 - Math.PI / 2) * reach, Math.sin(p * Math.PI * 2 - Math.PI / 2) * reach, ctx, s));
    }
  } else if (parts?.clip) {
    const clip = hydrateClip(parts.clip);
    const scrubbed = clip.trigger === "scrollProgress";
    const looping = clip.repeat === -1;
    duration = scrubbed ? 1.6 : looping ? Math.min(6, clip.duration * (clip.duration < 2.5 ? 2 : 1)) : clip.duration;
    const n = Math.max(2, Math.round(duration * FPS));
    for (let i = 0; i <= n; i++) {
      const at = scrubbed ? i / n : looping ? ((i / n) * duration) % clip.duration : (i / n) * clip.duration;
      patches.push(Object.fromEntries(clip.tracks.map((t) => [t.property, sampleTrack(t, at, layer.properties)])));
    }
  } else if (parts?.state) {
    const { props } = parts.state;
    const spec = transitionOf({ ...layer.properties, ...transitionFor(s) });
    const mover = kernelMover(spec);
    const hold = HOLD[look.moment === "press" ? "press" : "hover"] + s.time;
    duration = hold + Math.max(0.4, s.time * 1.6);
    for (let i = 0; i <= duration * FPS; i++) {
      mover.to(i / FPS < hold ? 1 : 0);
      if (i > 0) mover.step(1 / FPS);
      patches.push(Object.fromEntries(Object.entries(props).map(([path, to]) => [path, mixValue(path, layer.properties[path] ?? getPropertyDefinition(path)?.default, to, mover.value)])));
    }
  } else return null;

  const paths = new Set(patches.flatMap((p) => Object.keys(p)));
  // nothing else may move the layer while it is sampled: only its own design and this look
  const alone: MotionDocument = { ...doc, clips: {}, states: {}, bindings: {}, behaviours: {} };
  const frames = patches.map((patch) => {
    const given = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined && v !== null)) as Record<string, PropValue>;
    const posed: MotionDocument = { ...alone, layers: { ...doc.layers, [layerId]: { ...layer, properties: { ...layer.properties, ...(parts?.layerProps ?? {}), ...given } } } };
    return styleWrites(paths, evaluate(posed, "comp_main", layerId, 0), layerId);
  });
  return { frames, duration, delay: look.moment === "appear" ? s.delay : 0 };
}
