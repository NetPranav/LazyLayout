/**
 * "Show me" (Front door track, FD2): while it is on, moving, turning or fading the layer describes a pose instead of changing
 * the design. The sliders keep the pose here and draw it on the layer; dragging the layer on the canvas works too, and Done
 * puts the design back and turns the difference into a look.
 */
import { create } from "zustand";
import { applyLook } from "@/core/animate/animateOps";
import type { Moment } from "@/core/animate/looks";
import { poseBetween } from "@/core/animate/poses";
import type { PropValue } from "@/core/document/registry";
import { evaluate } from "@/core/kernel/evaluate";
import { styleWrites } from "@/core/engine/stage/styleWrites";
import { transaction } from "@/core/editing/editOps";
import { getDocument } from "@/core/store/documentState";
import { documentCommands } from "@/core/store/useDocumentStore";
import { stageElement, toKeyframe } from "./playLook";

export type PosedMoment = Exclude<Moment, "pointer">;
interface PoseSession {
  layerId: string | null;
  moment: PosedMoment;
  /** The layer's own properties when it began. */
  rest: Record<string, PropValue>;
  /** What the sliders have set, over the rest. */
  pose: Record<string, PropValue>;
}
const OFF: PoseSession = { layerId: null, moment: "appear", rest: {}, pose: {} };
export const usePoseSession = create<PoseSession>(() => OFF);

let shown: Animation | null = null;
function draw(): void {
  shown?.cancel();
  shown = null;
  const { layerId, pose } = usePoseSession.getState();
  const doc = getDocument();
  const layer = layerId ? doc.layers[layerId] : undefined;
  const el = layerId ? stageElement(layerId) : null;
  if (!layerId || !layer || !el || Object.keys(pose).length === 0) return;
  const posed = { ...doc, clips: {}, states: {}, bindings: {}, layers: { ...doc.layers, [layerId]: { ...layer, properties: { ...layer.properties, ...pose } } } };
  const style = toKeyframe(styleWrites(new Set(Object.keys(pose)), evaluate(posed, "comp_main", layerId, 0), layerId));
  shown = el.animate([style, style], { duration: 1, fill: "both" });
}

export function startPose(layerId: string, moment: PosedMoment): void {
  const layer = getDocument().layers[layerId];
  if (!layer || layer.locked) return;
  usePoseSession.setState({ layerId, moment, rest: { ...layer.properties } as Record<string, PropValue>, pose: {} });
}

export function setPose(path: string, value: number): void {
  usePoseSession.setState((s) => ({ pose: { ...s.pose, [path]: value } }));
  draw();
}

/** The design back as it was; what was moved on the canvas meanwhile comes back with it. */
function restore(layerId: string, rest: Record<string, PropValue>): void {
  const layer = getDocument().layers[layerId];
  if (!layer || JSON.stringify(layer.properties) === JSON.stringify(rest)) return;
  documentCommands.mutate("Show me", (draft) => { draft.layers[layerId].properties = { ...rest } as typeof layer.properties; });
}

export function cancelPose(): void {
  const { layerId, rest } = usePoseSession.getState();
  usePoseSession.setState(OFF);
  draw();
  if (layerId) restore(layerId, rest);
}

/** Null when it worked, else what to tell the person. */
export function finishPose(): string | null {
  const { layerId, moment, rest, pose } = usePoseSession.getState();
  const layer = layerId ? getDocument().layers[layerId] : undefined;
  if (!layerId || !layer) {
    usePoseSession.setState(OFF);
    return "The layer is gone.";
  }
  const moved = poseBetween(rest, { ...(layer.properties as Record<string, PropValue>) }, layer.archetype);
  const together: Record<string, PropValue> = { ...moved };
  for (const [path, v] of Object.entries(pose)) {
    const from = moved[path];
    const own = typeof rest[path] === "number" ? (rest[path] as number) : 0;
    // dragged and slid: both count
    together[path] = (path === "transform.x" || path === "transform.y") && typeof from === "number" && typeof v === "number" ? from + v - own : v;
  }
  if (Object.keys(together).length === 0) return "Nothing has changed yet. Move, fade, turn or resize the layer first.";
  usePoseSession.setState(OFF);
  draw();
  return transaction("Animate: Your own", () => {
    restore(layerId, rest);
    const out = applyLook([layerId], `fx_look_${moment}_posed`, { pose: together });
    return out.ok ? null : out.message;
  });
}
