import { hydrateClip } from "../document/factories";
import type { MotionDocument } from "../document/schema";
import type { PropValue } from "../document/registry";
import { createId } from "../ids";
import { contextOf, lookClipId } from "./animateOps";
import { getLook, settingsOf, transitionFor, type LookSettings } from "./looks";

/** Puts a look into a document that is still being built (a starting piece): the same record the Animate card would leave. */
export function bakeLook(doc: MotionDocument, layerId: string, lookId: string, given: Partial<LookSettings> = {}): void {
  const look = getLook(lookId);
  if (!look) throw new Error(`There is no look ${lookId}.`);
  const settings = settingsOf(look, given);
  const parts = look.build(contextOf(doc, layerId), settings);
  if (parts.drivers) throw new Error("A starting piece cannot carry a pointer look.");
  const id = createId("fxi");
  const { time, strength, feel, delay } = settings;
  doc.effects[id] = { id, layerId, effectId: look.id, version: "1.0.0", propOverrides: { time, strength, feel, delay }, bindingOverrides: {}, seed: 0 };
  if (parts.clip) doc.clips[lookClipId(id)] = { ...hydrateClip(parts.clip), id: lookClipId(id), layerId };
  if (parts.state) {
    const { name, props } = parts.state;
    const row = Object.values(doc.states).find((s) => s.layerId === layerId && s.name === name);
    if (row) Object.assign(row.props, props);
    else {
      const stateId = createId("state");
      doc.states[stateId] = { id: stateId, layerId, name, props };
    }
    Object.assign(doc.layers[layerId].properties as Record<string, PropValue>, transitionFor(settings));
  }
}
