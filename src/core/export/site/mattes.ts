/**
 * Track mattes in the export: a layer masked by another one. The canvas works the mask out every frame from where the two
 * layers are (`withMatte` in `kernel/evaluate.ts`). Here the mask is written as it is at rest, so the page is right without
 * a script, and, when one of the two moves, the page script (`runtime/effects.ts`) keeps it in place.
 */

import type { PropValue } from "../../document/registry";
import type { Layer, MotionDocument } from "../../document/schema";
import { canvasOrigin, mattesFollowPointer, matteShapesPath, matteSourceShapes, sharedAncestor } from "../../geometry/matteShape";
import { evaluate, mattesOf } from "../../kernel/evaluate";
import { maskSpec, maskSvg, readerOf } from "../../render/compositing";

export interface LiveMatte {
  target: string;
  source: string;
  /** The mask as SVG, its shape in the source's own pixels, with `MATRIX` where the source's place in the target goes. */
  svg: string;
}

type Props = Readonly<Record<string, PropValue>>;
const MOVES = new Set(["transform.x", "transform.y", "transform.scale", "transform.scaleX", "transform.scaleY", "transform.rotate", "frame.rotation"]);

/** Whether anything on the way from a layer up to `stop` is moved by a timeline, a driver, a link or the scroll. */
function moves(doc: MotionDocument, id: string, stop: string | undefined, moving: ReadonlySet<string>): boolean {
  for (let at: string | null = id, n = 0; at && at !== stop && n < 64; at = doc.layers[at]?.parentId ?? null, n++) if (moving.has(at)) return true;
  return false;
}

/** The document with every mask written on its layer as it is at rest, and the masks that have to follow a moving layer. */
export function bakeMattes(doc: MotionDocument): { doc: MotionDocument; live: LiveMatte[]; warnings: string[] } {
  const index = mattesOf(doc);
  if (index.size === 0) return { doc, live: [], warnings: [] };
  // nothing moving: the layers as they are laid out
  const still: MotionDocument = { ...doc, clips: {}, bindings: {} };
  const comp = doc.compositions.comp_main ? "comp_main" : Object.keys(doc.compositions)[0];
  const layers: Record<string, Layer> = { ...doc.layers };
  const write = (id: string, patch: Record<string, PropValue>) => (layers[id] = { ...layers[id], properties: { ...layers[id].properties, ...patch } } as Layer);
  const moving = new Set<string>();
  for (const b of Object.values(doc.bindings ?? {})) if (b.enabled !== false && b.ownerLayerId) moving.add(b.ownerLayerId);
  for (const c of Object.values(doc.clips)) if (c.enabled !== false) moving.add(c.layerId);
  const live: LiveMatte[] = [];
  for (const [sourceId, targets] of index) {
    const hidden = evaluate(still, comp, sourceId, 0);
    if (hidden["appearance.opacity"] === 0) write(sourceId, { "appearance.opacity": 0 });
    for (const target of targets) {
      const at = evaluate(still, comp, target, 0);
      const mask = Object.fromEntries(Object.entries(at).filter(([k]) => k.startsWith("mask."))) as Record<string, PropValue>;
      if (mask["mask.shape"] !== "path") continue;
      write(target, mask);
      const shared = sharedAncestor(doc.layers, sourceId, target);
      if (!moves(doc, sourceId, shared, moving) && !moves(doc, target, shared, moving)) continue;
      // the same shape in the source's own pixels: its place and turn are read from the page
      const own = (id: string): Props => (id === sourceId ? (Object.fromEntries(Object.entries(doc.layers[id].properties).filter(([k]) => !MOVES.has(k))) as Props) : (doc.layers[id]?.properties as Props));
      const shapes = matteSourceShapes(doc.layers, sourceId, own, { upTo: shared });
      const origin = canvasOrigin(doc.layers, sourceId, own, shared);
      const size = { width: Number(at["frame.width"]) || 0, height: Number(at["frame.height"]) || 0 };
      const spec = shapes && origin ? maskSpec(readerOf({ ...at, "mask.path": matteShapesPath(shapes, origin) }), size) : null;
      if (spec) live.push({ target, source: sourceId, svg: maskSvg(spec, size).replace("<path ", '<path transform="matrix(MATRIX)" ') });
    }
  }
  const warnings = mattesFollowPointer(doc) ? ["A mask made of copies that react to the pointer is exported with the copies at rest; the mask itself still moves."] : [];
  return { doc: { ...doc, layers }, live, warnings };
}
