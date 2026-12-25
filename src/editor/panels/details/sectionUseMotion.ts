import type { Layer, MotionDocument } from "@/core/document/schema";
import { getEffect } from "@/core/motionLibrary/library";
import { getLook } from "@/core/animate/looks";

/** The sections whose use is in the document's other tables, not in the layer's own properties. What a look wrote is the Animate card's to show. */
export function targetsMotion(sectionId: string, doc: MotionDocument, layer: Layer): boolean {
  const id = layer.id;
  const looks = Object.values(doc.effects).filter((fx) => fx.layerId === id && getLook(fx.effectId));
  switch (sectionId) {
    case "link": return Boolean(layer.link);
    case "components": return Boolean(layer.instance) || Object.values(doc.designComponents ?? {}).some((c) => JSON.stringify(c).includes(`"${id}"`));
    case "variables": return Object.keys(layer.tokens ?? {}).length > 0 || Object.keys(layer.styleRefs ?? {}).length > 0;
    case "layer-states": return Object.values(doc.states).some((s) => s.layerId === id && !looks.some((fx) => fx.effectId.includes(s.name === "pressed" ? "_press_" : `_${s.name}_`)));
    case "scroll": return Object.values(doc.clips).some((c) => c.layerId === id && (c.trigger === "inView" || c.trigger === "scrollProgress") && !looks.some((fx) => `clip_${fx.id}` === c.id));
    case "driven-by": return Object.values(doc.bindings ?? {}).some((b) => b.target.kind === "property" && b.target.on.kind === "layer" && b.target.on.ref === id && !b.name?.startsWith("look:"));
    case "motion-library": return Object.values(doc.effects).some((fx) => fx.layerId === id && getEffect(fx.effectId));
    default: return false;
  }
}
