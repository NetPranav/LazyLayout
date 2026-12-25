/**
 * Putting looks on layers and taking them off (Front door track, FD1). The record is an effect instance (`doc.effects`), the
 * way the motion library keeps its own; the clip, state and drivers it wrote are found from the record's id, so a change of a
 * slider rewrites exactly those and nothing a person made by hand. One look per moment per layer: picking another replaces it.
 */
import { hydrateClip } from "../document/factories";
import type { Clip, Layer, MotionDocument } from "../document/schema";
import type { PropValue } from "../document/registry";
import { setDriversNamed } from "../bindings/bindingCommands";
import { setLayerProps, transaction } from "../editing/editOps";
import { isLettersGroup, splitText } from "../editing/splitText";
import { createId } from "../ids";
import { getDocument } from "../store/documentState";
import { documentCommands } from "../store/useDocumentStore";
import { statesOf } from "../states/states";
import { getLook, settingsOf, transitionFor, type Look, type LookContext, type LookParts, type LookSettings, type Moment } from "./looks";

const VERSION = "1.0.0";
export const lookClipId = (instanceId: string): string => `clip_${instanceId}`;
export const lookDriverName = (instanceId: string): string => `look:${instanceId}`;

export interface AppliedLook {
  id: string;
  layerId: string;
  look: Look;
  settings: LookSettings;
}

type Measure = (layerId: string) => LookContext["measured"];
let measure: Measure | null = null;
/** The editor says where a layer is drawn (Follow needs it); core does not read the page. */
export function registerLayerMeasurer(fn: Measure | null): void {
  measure = fn;
}

export function contextOf(doc: Pick<MotionDocument, "layers">, layerId: string): LookContext {
  const layer = doc.layers[layerId];
  return { layerId, archetype: layer.archetype, own: layer.properties as LookContext["own"], measured: measure?.(layerId) ?? null };
}

/** The looks on a layer, in the order of the moments they answer. */
export function looksOn(doc: Pick<MotionDocument, "effects">, layerId: string): AppliedLook[] {
  return Object.values(doc.effects ?? {}).flatMap((fx) => {
    const look = fx.layerId === layerId ? getLook(fx.effectId) : undefined;
    return look ? [{ id: fx.id, layerId, look, settings: settingsOf(look, fx.propOverrides) }] : [];
  });
}

/** Motion on a layer that no look made: keyframes by hand, a library effect, an import. The card names it and leaves it alone. */
export function handMadeClips(doc: Pick<MotionDocument, "clips" | "effects">, layerId: string): Clip[] {
  const mine = new Set(looksOn(doc, layerId).map((a) => lookClipId(a.id)));
  return Object.values(doc.clips).filter((c) => c.layerId === layerId && !mine.has(c.id) && c.tracks.length > 0);
}

/** Whether a look's animation was edited on the timeline since: its settings no longer describe it. */
export function changedByHand(doc: Pick<MotionDocument, "layers" | "clips">, applied: AppliedLook): boolean {
  const clip = doc.clips[lookClipId(applied.id)];
  if (!clip) return false;
  const keys = (tracks: ReadonlyArray<{ property: string; keyframes: ReadonlyArray<{ time: number; value?: unknown }> }>) =>
    JSON.stringify(tracks.map((t) => [t.property, t.keyframes.map((k) => [Math.round(k.time * 100), typeof k.value === "number" ? Math.round(k.value * 100) : k.value])]));
  return keys(clip.tracks) !== keys((applied.look.build(contextOf(doc, applied.layerId), applied.settings).clip?.tracks ?? []) as never);
}

/** What the card works on: a group of split words or letters stands for its pieces. A layer whose parent is selected too goes with its parent, or it would move twice. */
export function targetsOf(doc: Pick<MotionDocument, "layers">, ids: readonly string[]): string[] {
  const chosen = new Set(ids.filter((id) => doc.layers[id]?.parentId)); // not the canvas itself
  const goesWithParent = (id: string) => {
    for (let up = doc.layers[id]?.parentId; up; up = doc.layers[up]?.parentId ?? null) if (chosen.has(up)) return true;
    return false;
  };
  const out = ids.flatMap((id) => {
    const layer = doc.layers[id];
    if (!layer || goesWithParent(id)) return [];
    return isLettersGroup(layer, doc.layers) || isPieces(layer) ? layer.children.filter((c) => doc.layers[c]?.archetype === "text") : [id];
  });
  return [...new Set(out)];
}
export const isPieces = (layer: Layer | undefined): boolean => ["words", "lines", "letters"].includes(String(layer?.properties["group.role"]));

/** Reading order: top to bottom, then left to right, for layers placed by hand in one parent; otherwise their order in the page. */
export function readingOrder(doc: Pick<MotionDocument, "layers">, ids: readonly string[]): string[] {
  const parents = new Set(ids.map((id) => doc.layers[id]?.parentId ?? null));
  const at = (id: string, path: string) => { const v = doc.layers[id]?.properties[path]; return typeof v === "number" ? v : 0; };
  if (parents.size !== 1) return [...ids];
  const siblings = doc.layers[[...parents][0] ?? ""]?.children ?? [];
  const placed = ids.every((id) => doc.layers[id]?.properties.positioning === "absolute");
  return [...ids].sort((a, b) => {
    if (!placed) return siblings.indexOf(a) - siblings.indexOf(b);
    const dy = at(a, "frame.y") - at(b, "frame.y");
    return Math.abs(dy) > 8 ? dy : at(a, "frame.x") - at(b, "frame.x");
  });
}

const stored = (s: LookSettings): Record<string, PropValue> => ({ time: s.time, strength: s.strength, feel: s.feel, delay: s.delay, ...(s.pose ? { pose: s.pose } : {}) });

function write(id: string, layerId: string, look: Look, settings: LookSettings, label: string): void {
  const parts = look.build(contextOf(getDocument(), layerId), settings);
  documentCommands.mutate(label, (draft) => {
    draft.effects[id] = { id, layerId, effectId: look.id, version: VERSION, propOverrides: stored(settings), bindingOverrides: {}, seed: 0 };
  });
  if (parts.layerProps) setLayerProps([layerId], parts.layerProps, label);
  if (parts.clip) documentCommands.addClip(layerId, { ...hydrateClip(parts.clip), id: lookClipId(id) }, label);
  if (parts.state) {
    const { name, props } = parts.state;
    const row = statesOf(getDocument(), layerId).find((s) => s.name === name);
    if (!row) documentCommands.addState(layerId, name, props, label);
    else documentCommands.mutate(label, (draft) => { draft.states[row.id].props = { ...draft.states[row.id].props, ...props }; });
    setLayerProps([layerId], transitionFor(settings), label);
  }
  if (parts.drivers) setDriversNamed(layerId, lookDriverName(id), parts.drivers, label);
}

/** Takes off what a look wrote. The record goes too, unless it is about to be written again. */
function erase(applied: AppliedLook, label: string, keepProps = false): void {
  const { id, layerId, look, settings } = applied;
  const doc = getDocument();
  let parts: LookParts = {};
  try {
    parts = look.build(contextOf(doc, layerId), settings);
  } catch {
    // Follow on a layer that is not drawn now: its drivers are still found by name below
  }
  if (doc.clips[lookClipId(id)]) documentCommands.removeClip(lookClipId(id), label);
  if (parts.state) {
    const { name, props } = parts.state;
    const row = statesOf(getDocument(), layerId).find((s) => s.name === name);
    if (row) {
      const rest = Object.fromEntries(Object.entries(row.props).filter(([path]) => !(path in props)));
      if (Object.keys(rest).length === 0) documentCommands.removeState(row.id, label);
      else documentCommands.mutate(label, (draft) => { draft.states[row.id].props = rest; });
    }
  }
  if (Object.values(getDocument().bindings ?? {}).some((b) => b.name === lookDriverName(id))) setDriversNamed(layerId, lookDriverName(id), [], label);
  if (parts.layerProps && !keepProps) setLayerProps([layerId], Object.fromEntries(Object.keys(parts.layerProps).map((k) => [k, null])), label);
  documentCommands.mutate(label, (draft) => { delete draft.effects[id]; });
}

/** A loop waits until the layer has arrived, so the two never pull at the same property. */
function settle(layerId: string, label: string): void {
  const on = looksOn(getDocument(), layerId);
  const arrives = on.find((a) => a.look.moment === "appear");
  // made by hand on the timeline: until its last key
  const byHand = handMadeClips(getDocument(), layerId).filter((c) => c.enabled && c.trigger === "mount" && (c.repeat ?? 0) === 0);
  const wait = Math.max(0, arrives ? arrives.settings.delay + arrives.settings.time : 0, ...byHand.map((c) => (c.delay ?? 0) + Math.max(0, ...c.tracks.map((t) => t.keyframes[t.keyframes.length - 1]?.time ?? 0))));
  for (const a of on) {
    const id = lookClipId(a.id);
    if (a.look.moment !== "loop" || (getDocument().clips[id]?.delay ?? 0) === wait) continue;
    documentCommands.mutate(label, (draft) => { draft.clips[id].delay = wait; });
  }
}

export type Pieces = "whole" | "words" | "letters";
export interface ApplyOptions extends Partial<LookSettings> {
  /** Seconds between one layer (or word) and the next. */
  stagger?: number;
  /** Text only: animate it in pieces. The text becomes a group of one layer per piece, which "Join" turns back. */
  pieces?: Pieces;
}
export type ApplyResult = { ok: true; ids: string[]; layerIds: string[]; replaced: string[] } | { ok: false; message: string };
/** An entrance made on the timeline that moves the same things gives way: a layer arrives one way. Undo brings it back. */
function giveWay(layerId: string, look: Look, settings: LookSettings, label: string): string[] {
  const tracks = new Set(look.build(contextOf(getDocument(), layerId), settings).clip?.tracks?.map((t) => t.property));
  const names: string[] = [];
  for (const clip of handMadeClips(getDocument(), layerId)) {
    if (clip.trigger !== "mount" || (clip.repeat ?? 0) !== 0 || !clip.tracks.some((t) => tracks.has(t.property))) continue;
    names.push(clip.name);
    documentCommands.removeClip(clip.id, label);
  }
  return names;
}
export const DEFAULT_STAGGER: Record<Pieces, number> = { whole: 0.12, words: 0.09, letters: 0.035 };

/** Puts a look on layers, one undo step. Several layers go one after another when the look is a way to appear. */
export function applyLook(ids: readonly string[], lookId: string, options: ApplyOptions = {}): ApplyResult {
  const look = getLook(lookId);
  if (!look) return { ok: false, message: "There is no such look." };
  let doc = getDocument();
  const usable = ids.filter((id) => doc.layers[id] && doc.layers[id].locked !== true);
  if (usable.length === 0) return { ok: false, message: ids.length ? "This layer is locked. Unlock it to animate it." : "Select something on the page first." };
  const label = `Animate: ${look.name}`;
  const { stagger, pieces = "whole", ...given } = options;
  return transaction(label, (): ApplyResult => {
    let chosen = usable;
    let groups: string[] = usable;
    if (pieces !== "whole") {
      groups = [];
      for (const id of usable) {
        if (doc.layers[id].archetype !== "text") { groups.push(id); continue; }
        for (const old of looksOn(getDocument(), id)) erase(old, label); // a look on the whole text would play on top of its pieces
        const out = splitText(id, pieces);
        if (!out.group) return { ok: false, message: out.why ?? "This text could not be taken apart." };
        groups.push(out.group);
      }
      chosen = groups;
    }
    doc = getDocument();
    const targets = readingOrder(doc, targetsOf(doc, chosen));
    for (const id of targets) {
      const why = look.why?.(contextOf(doc, id));
      if (why) return { ok: false, message: why };
    }
    if (look.id === "fx_look_pointer_follow" && targets.some((id) => !contextOf(doc, id).measured)) return { ok: false, message: "The layer has to be on the page for it to follow the pointer." };
    const step = look.moment === "appear" && targets.length > 1 ? (stagger ?? DEFAULT_STAGGER[pieces]) : 0;
    const base = settingsOf(look, given);
    const replaced: string[] = [];
    targets.forEach((id, i) => {
      if (look.moment === "appear") replaced.push(...giveWay(id, look, base, label));
      for (const old of looksOn(getDocument(), id)) if (old.look.moment === look.moment) erase(old, label);
      write(createId("fxi"), id, look, settingsOf(look, { ...base, delay: base.delay + i * step }), label);
      settle(id, label);
    });
    return { ok: true, ids: targets, layerIds: groups, replaced };
  });
}

/** Changes the sliders of the looks of one moment. `stagger` spaces them out again. */
export function tuneLooks(layerIds: readonly string[], moment: Moment, patch: Partial<LookSettings> & { stagger?: number }): number {
  const { stagger, ...given } = patch;
  const doc = getDocument();
  const order = readingOrder(doc, targetsOf(doc, layerIds)).filter((id) => doc.layers[id]?.locked !== true);
  const found = order.flatMap((id) => looksOn(doc, id).filter((a) => a.look.moment === moment));
  if (found.length === 0) return 0;
  const step = stagger ?? staggerOf(found);
  const first = given.delay ?? found[0].settings.delay;
  const label = `Animate: ${found[0].look.name}`;
  return transaction(label, () => {
    found.forEach((a, i) => {
      const next = settingsOf(a.look, { ...a.settings, ...given, delay: found.length > 1 ? first + i * step : first });
      erase(a, label, true);
      write(a.id, a.layerId, a.look, next, label);
      settle(a.layerId, label);
    });
    return found.length;
  });
}
/** The gap between one layer and the next, read back from what is stored. */
export const staggerOf = (found: readonly AppliedLook[]): number => (found.length > 1 ? Math.max(0, Math.round(((found[found.length - 1].settings.delay - found[0].settings.delay) / (found.length - 1)) * 1000) / 1000) : 0);

export function removeLooks(layerIds: readonly string[], moment?: Moment): number {
  const doc = getDocument();
  const found = targetsOf(doc, layerIds).flatMap((id) => looksOn(doc, id)).filter((a) => !moment || a.look.moment === moment);
  if (found.length === 0) return 0;
  transaction("Remove animation", () => {
    for (const a of found) erase(a, "Remove animation");
    for (const id of new Set(found.map((a) => a.layerId))) settle(id, "Remove animation");
  });
  return found.length;
}
