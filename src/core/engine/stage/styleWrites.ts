import { getLayerParentRef } from "../../geometry/parentTransforms";
import { sequenceGrid, sequencePosition } from "../../render/sequence";
import { sheenBackground, variationSettings } from "../../text/axis";
import type { MotionDocument } from "../../document/schema";
import { getPropertyDefinition, type PropertyDefinition } from "../../document/properties";
import { mattesOf, type ResolvedProps } from "../../kernel/evaluate";
import { adjustmentFilter, isAdjustPath, isMaskPath, maskStyle, readerOf } from "../../render/compositing";
import { baseFilterFunctions } from "../../render/geometry";
import { hasLinks, readLinks } from "../../links/linkModel";
import { hasExpressions, readExpressions } from "../../expressions/exprModel";
import { fxStyle, hasFx, isFxPath, type FxFilterSpec } from "../../render/fxStack";
import { speedEffectsOn } from "../../kernel/speedEffects";
import { CUSTOM_STYLE_PATH, customDeclaration } from "../../style/styleCode";
import { followsPath } from "../../paths/pathFollow";

/**
 * ROADMAP Phase 57: the bridge from the kernel's output (property path → value) to CSS. Pure, so the mapping is
 * tested without a browser. Only properties a layer actually animates are written; everything else stays as React
 * drew it.
 */

const isTransformPath = (path: string) => (path.startsWith("transform.") && path !== "transform.motionPath") || path === "frame.rotation";

/** The SVG filters a layer's effect stack and motion blur need at this moment (the engine keeps them in the frame document). */
export function fxFilters(layerId: string, resolved: ResolvedProps): FxFilterSpec[] {
  return fxStyle(layerId, readerOf(resolved), { svg: true }).filters;
}

/** The property paths animated on a layer: its clips' tracks and its `loop` behaviours, in any composition. */
export function animatedPaths(doc: MotionDocument, layerId: string): Set<string> {
  const paths = new Set<string>();
  for (const clip of Object.values(doc.clips)) {
    if (clip.layerId !== layerId || !clip.enabled) continue;
    for (const track of clip.tracks) if (!track.muted) paths.add(track.property);
  }
  for (const behaviour of Object.values(doc.behaviours)) {
    if (behaviour.layerId === layerId && behaviour.enabled && behaviour.type === "loop") paths.add(behaviour.params.property);
  }
  // Phase 74: a layer with a track matte has its mask written every frame (the source moves), and a matte's source is hidden by opacity.
  const own = doc.layers[layerId]?.properties;
  if (own && typeof own["matte.source"] === "string" && own["matte.source"] !== "" && own["matte.mode"] !== undefined && own["matte.mode"] !== "none") paths.add("mask.path");
  if (mattesOf(doc).has(layerId)) paths.add("appearance.opacity");
  // Phase 75: a layer with an effect, or with motion blur on, has its filter written every frame (a parameter or the velocity may change).
  if (own && hasFx(own, doc.layers[layerId]?.motionBlur === true || speedEffectsOn(own))) paths.add("fx.stack");
  // Phase 86: a layer on a path has its transform written every frame (its place on the path, or the path itself, may move)
  if (own && followsPath(own)) paths.add("transform.x");
  // Design track D18: a layer with a speed effect has its transform written every frame (its speed may change)
  if (own && speedEffectsOn(own)) paths.add("transform.x");
  // Phase 76: a property a link drives is written every frame (its source may move), so it counts as animated.
  if (own) for (const link of readLinks(own)) if (link.enabled) paths.add(link.target);
  // Phase 77: so is a property an expression drives (it may move with time alone).
  if (own) for (const expr of readExpressions(own)) if (expr.enabled) paths.add(expr.target);
  // Design track D4: and a property a binding drives (the pointer or scroll may move it).
  for (const b of Object.values(doc.bindings ?? {})) if (b.enabled && b.target.kind === "property" && b.target.on.kind === "layer" && b.target.on.ref === layerId) paths.add(b.target.path);
  // Phase 73: a layer with a transform parent has its transform written every frame (the parent may move)
  const parent = getLayerParentRef(doc.layers[layerId]);
  if (parent && doc.layers[parent]) paths.add("transform.x");
  // Design track D15: a layer with states has every property a state sets written (a state may be on, or easing in or out).
  for (const state of Object.values(doc.states ?? {})) if (state.layerId === layerId) for (const k of Object.keys(state.props)) paths.add(k);
  return paths;
}

/** Layers a binding drives (Design track D4): the kernel draws them, because a Web Animation cannot follow the pointer or the scroll. */
export function boundLayerIds(doc: MotionDocument): Set<string> {
  const out = new Set<string>();
  for (const b of Object.values(doc.bindings ?? {})) if (b.enabled && b.target.kind === "property" && b.target.on.kind === "layer") out.add(b.target.on.ref);
  return out;
}

/**
 * Layers with a transform parent (Phase 73, the pick whip): the kernel draws them every frame, because the parent may be
 * moved by anything (keyframes, the pointer, the scroll) and only the kernel puts the parent's pose and the layer's together.
 */
export function parentedLayerIds(doc: MotionDocument): Set<string> {
  const out = new Set<string>();
  for (const layer of Object.values(doc.layers)) {
    const parent = getLayerParentRef(layer);
    if (parent && doc.layers[parent]) out.add(layer.id);
  }
  return out;
}

/** Layers drawn with copies (a repeater or a cloner): the kernel draws them, because the copies follow the layer's animation and a Web Animation on one element cannot. */
export function copiedLayerIds(doc: MotionDocument): Set<string> {
  const out = new Set<string>();
  for (const layer of Object.values(doc.layers)) {
    const p = layer.properties;
    if ((typeof p["repeat.count"] === "number" && p["repeat.count"] > 1) || (typeof p["clone.mode"] === "string" && p["clone.mode"] !== "off" && p["clone.mode"] !== "")) out.add(layer.id);
  }
  return out;
}

/**
 * Layers that keep their children in 3D and fade: the browser draws one flat for as long as an animation runs on its opacity,
 * even where that opacity is 1, so the kernel writes it. The export has the same rule (`export/site/timedMotion.ts`).
 */
export function fading3dLayerIds(doc: MotionDocument): Set<string> {
  const out = new Set<string>();
  for (const clip of Object.values(doc.clips)) {
    const p = doc.layers[clip.layerId]?.properties;
    if (!clip.enabled || !p || !clip.tracks.some((t) => t.property === "appearance.opacity" && !t.muted)) continue;
    if (p["transform.style3d"] === "preserve3d" || customDeclaration(p[CUSTOM_STYLE_PATH], "transform-style") === "preserve-3d") out.add(clip.layerId);
  }
  return out;
}

/** Layers that animate anything, with the paths they animate. */
export function animatedLayers(doc: MotionDocument): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const layerIds = new Set<string>();
  for (const clip of Object.values(doc.clips)) if (clip.enabled) layerIds.add(clip.layerId);
  for (const behaviour of Object.values(doc.behaviours)) if (behaviour.enabled && behaviour.type === "loop") layerIds.add(behaviour.layerId);
  for (const layer of Object.values(doc.layers)) if (hasFx(layer.properties, layer.motionBlur === true || speedEffectsOn(layer.properties)) || hasLinks(layer.properties) || hasExpressions(layer.properties) || followsPath(layer.properties)) layerIds.add(layer.id);
  for (const b of Object.values(doc.bindings ?? {})) if (b.enabled && b.target.kind === "property" && b.target.on.kind === "layer") layerIds.add(b.target.on.ref);
  for (const state of Object.values(doc.states ?? {})) layerIds.add(state.layerId);
  for (const id of parentedLayerIds(doc)) layerIds.add(id);
  for (const [source, targets] of mattesOf(doc)) {
    layerIds.add(source);
    for (const id of targets) layerIds.add(id);
  }
  for (const id of layerIds) {
    if (!doc.layers[id]) continue;
    const paths = animatedPaths(doc, id);
    if (paths.size > 0) out.set(id, paths);
  }
  return out;
}

function cssValue(def: PropertyDefinition, resolved: ResolvedProps, value: unknown): string | null {
  switch (def.valueType) {
    case "number":
      return typeof value === "number" && Number.isFinite(value) ? String(value) : null;
    case "length": {
      if (typeof value !== "number" || !Number.isFinite(value)) return null;
      const unitOverride = resolved[`${def.path}Unit`];
      const unit = typeof unitOverride === "string" ? unitOverride : (def.unit ?? "px");
      const isSize = def.path === "frame.width" || def.path === "frame.height";
      return `${isSize ? Math.max(0, value) : value}${unit}`;
    }
    case "angle":
      return typeof value === "number" && Number.isFinite(value) ? `${value}deg` : null;
    case "color":
    case "string":
    case "enum":
    case "clipPath":
      return typeof value === "string" ? value : null;
    default:
      return null;
  }
}

/**
 * The inline styles that show `resolved` for the animated `paths`: `{ "opacity": "0.5", "transform": "…" }`.
 * Every `transform.*` and the frame's rotation become one `transform` (Single Transform Authority), the rotation
 * first, as the stage draws it.
 */
export function styleWrites(paths: Iterable<string>, resolved: ResolvedProps, layerId = ""): Record<string, string> {
  const out: Record<string, string> = {};
  let transformTouched = false;
  for (const path of paths) {
    if (isTransformPath(path)) {
      transformTouched = true;
      continue;
    }
    if (path === "filter.blur") continue; // one function of `filter`, written with the rest of it below
    const def = getPropertyDefinition(path);
    if (!def?.css || resolved[path] === undefined) continue;
    const css = cssValue(def, resolved, resolved[path]);
    if (css !== null) out[def.css] = css;
  }
  // Compositing (Phase 74): an adjustment and a mask are each one CSS value made from several properties.
  const paths2 = Array.from(paths);
  const read = readerOf(resolved);
  if (paths2.some(isAdjustPath)) {
    const blur = typeof resolved["paint.backgroundBlur"] === "number" && resolved["paint.backgroundBlur"] > 0 ? `blur(${Math.min(200, resolved["paint.backgroundBlur"])}px) ` : "";
    const filter = `${blur}${adjustmentFilter(read)}`.trim() || "none";
    out["backdrop-filter"] = filter;
    out["-webkit-backdrop-filter"] = filter;
  }
  if (paths2.some(isMaskPath)) {
    const width = typeof resolved["frame.width"] === "number" ? resolved["frame.width"] : 0;
    const height = typeof resolved["frame.height"] === "number" ? resolved["frame.height"] : 0;
    const mask = maskStyle(read, { width, height });
    for (const key of ["mask-image", "-webkit-mask-image", "mask-size", "-webkit-mask-size", "mask-repeat", "-webkit-mask-repeat"]) out[key] = mask ? { "mask-image": mask.maskImage, "-webkit-mask-image": mask.WebkitMaskImage, "mask-size": mask.maskSize, "-webkit-mask-size": mask.WebkitMaskSize, "mask-repeat": mask.maskRepeat, "-webkit-mask-repeat": mask.WebkitMaskRepeat }[key]! : "none";
  }
  // Variable-font axis animation (Design track D12)
  if (paths2.includes("text.axisValue")) {
    const v = variationSettings((p) => resolved[p]);
    if (v) out["font-variation-settings"] = v;
  }
  // Gradient sheen (Design track D12)
  if (paths2.includes("text.sheen")) {
    const b = sheenBackground((p) => resolved[p]);
    out["background-image"] = b ?? "none";
  }
  // Image sequence (Design track D13): the frame shown is a background position made from the grid and the frame number.
  if (paths2.includes("sequence.frame")) {
    const grid = sequenceGrid((p) => resolved[p]);
    if (grid) out["background-position"] = sequencePosition(grid, resolved["sequence.frame"]);
  }
  // The effect stack and motion blur (Phase 75): one `filter` made of the layer's own filters, the stack's functions in order and
  // the `url()`s of its SVG filters (which the engine keeps in the frame, see `fxFilters.ts`).
  // A layer's plain blur is a length, so on its own it is one function of that same `filter`.
  if (paths2.some((p) => isFxPath(p) || p === "fx.stack" || p === "filter.blur")) {
    out.filter = [...baseFilterFunctions(read, typeof layerId === "string" ? layerId : "", false), ...fxStyle(typeof layerId === "string" ? layerId : "", read, { svg: true }).functions].join(" ") || "none";
  }
  if (transformTouched) {
    const parts: string[] = [];
    const rotation = resolved["frame.rotation"];
    if (typeof rotation === "number" && rotation !== 0) parts.push(`rotate(${rotation}deg)`);
    const transform = resolved.transform;
    if (typeof transform === "string" && transform !== "none") parts.push(transform);
    out.transform = parts.length > 0 ? parts.join(" ") : "none";
  }
  return out;
}
