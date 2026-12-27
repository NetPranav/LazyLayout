/**
 * Which sections of the inspector are on show (Front door track, FD4). A section is there because every layer needs it, because
 * the layer uses it, or because the person asked for it with "Add". The rest wait in that menu, by name.
 */
import { create } from "zustand";
import { targetsMotion } from "./sectionUseMotion";
import { getDocument } from "@/core/store/documentState";
import type { Layer } from "@/core/document/schema";
import { getPropertyDefinition } from "@/core/document/properties";
import { getDefaultProps } from "@/core/document/registry";

/** Property prefixes a section edits: the section is in use when the layer has one of them set to something that shows. */
const PATHS: Record<string, readonly string[]> = {
  "type-details": ["typography.fontVariations", "typography.wordSpacing", "typography.textTransform", "typography.textDecoration", "typography.smallCaps", "typography.fontFeatures", "typography.paragraph", "typography.list", "typography.hanging", "typography.maxLines", "typography.leadingTrim", "typography.columns", "typography.verticalAlign", "text.sheen", "text.axis", "text.depth", "text.shape"],
  "text-path": ["typography.textPath"],
  stroke: ["paint.strokes", "appearance.border", "stroke.", "svg.stroke"],
  space: ["transform.style3d", "camera."],
  "colour-tools": ["adjust."],
  effects: ["paint.effects", "paint.shadows", "appearance.shadow", "appearance.elevation", "filter.", "appearance.backdropFilter", "paint.backgroundBlur"],
  "effect-stack": ["fx."],
  compositing: ["mask.", "matte.", "appearance.blendMode", "appearance.isolation"],
  clone: ["clone."],
  repeat: ["repeat.", "copy."],
  "style-code": ["style.custom"],
  "behaviour-code": ["code.js"],
  accessibility: ["a11y."],
  modifiers: ["shape.modifiers"],
  "morph-draw": ["morph.", "draw."],
  "text-motion": ["text.fx"],
  sequence: ["sequence."],
  "follow-path": ["motionPath.", "transform.motionPath"],
  speed: ["speed."],
  effector: ["effector."],
  "parent-links": ["transform.parent", "link.", "expr."],
  "page-transition": ["pageTransition.", "sharedElement."],
  "page-scroll": ["scroll.smooth"],
  transition: ["layoutMotion.", "presence.", "transition.1", "transition.2", "transition.3"],
  "motion-at": ["motion.plays", "motion.timeScale", "motion.distance", "motion.loops"],
  "motion-safety": ["motion.reduced", "motion.essential", "motion.pausable"],
};
/** Shown whatever the layer uses: where it is, how it looks, what it says. */
const SOMETIMES = new Set([...Object.keys(PATHS), "variables", "components", "link", "layer-states", "scroll", "driven-by", "states", "object3d-settings", "motion-library"]);

const EMPTY = new Set(["", "none", "off", "normal", "[]", "{}", "false", "0", "null", "undefined", "auto"]);
function shows(layer: Layer, prefixes: readonly string[]): boolean {
  const usual = getDefaultProps(layer.archetype);
  return Object.entries(layer.properties).some(([path, value]) => {
    if (!prefixes.some((p) => path === p || (path.startsWith(p) && (p.endsWith(".") || path !== p)))) return false;
    if (EMPTY.has(typeof value === "object" ? JSON.stringify(value) : String(value))) return false;
    const rest = usual[path] ?? getPropertyDefinition(path)?.default;
    return JSON.stringify(value) !== JSON.stringify(rest);
  });
}

export function isInUse(sectionId: string, layerIds: readonly string[]): boolean {
  if (!SOMETIMES.has(sectionId)) return true;
  const doc = getDocument();
  return layerIds.some((id) => {
    const layer = doc.layers[id];
    if (!layer) return false;
    if (PATHS[sectionId] && shows(layer, PATHS[sectionId])) return true;
    return targetsMotion(sectionId, doc, layer);
  });
}

const KEY = "ll.inspector.everySection";
const read = () => {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
interface SectionUse {
  /** The person wants every section, always (kept on this computer). */
  every: boolean;
  /** Sections asked for with "Add", by layer. */
  asked: Record<string, readonly string[]>;
  setEvery: (on: boolean) => void;
  ask: (layerId: string, sectionId: string) => void;
}
export const useSectionUse = create<SectionUse>((set) => ({
  every: read(),
  asked: {},
  setEvery: (every) => {
    try {
      localStorage.setItem(KEY, every ? "1" : "0");
    } catch {
      // private window: it lasts as long as the page
    }
    set({ every });
  },
  ask: (layerId, sectionId) => set((s) => ({ asked: { ...s.asked, [layerId]: [...new Set([...(s.asked[layerId] ?? []), sectionId])] } })),
}));

/** Splits sections into the ones on show and the ones that wait under "Add". */
export function splitByUse<T extends { id: string }>(sections: readonly T[], layerIds: readonly string[], use: Pick<SectionUse, "every" | "asked">): { shown: T[]; waiting: T[] } {
  if (use.every || layerIds.length === 0) return { shown: [...sections], waiting: [] };
  const asked = new Set(layerIds.flatMap((id) => use.asked[id] ?? []));
  const shown: T[] = [];
  const waiting: T[] = [];
  for (const s of sections) (asked.has(s.id) || isInUse(s.id, layerIds) ? shown : waiting).push(s);
  return { shown, waiting };
}
