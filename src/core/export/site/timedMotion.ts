import { clipEnd, clipTime, MAIN_COMPOSITION_ID, MAIN_TRIGGERS } from "../../document/compositions";
import { getDefaultProps, type PropValue } from "../../document/registry";
import { getPropertyDefinition } from "../../document/properties";
import type { Clip, MotionDocument } from "../../document/schema";
import { synthesizeSingleTransformMatrix } from "../../engine/EngineAdapters";
import { sampleClip, sampleTrack } from "../../kernel/evaluate";
import { textFxOf } from "../../text/textFx";
import type { TextMotion } from "../runtime/textMotion";
import { getLayerParentRef } from "../../geometry/parentTransforms";
import { blurOf, parseEffects } from "../../paint/effects";
import { planMotionExport } from "../motion/plan";
import { walk, type ENode } from "./markup";

const TRANSFORM_PATHS = new Set([
  "frame.rotation", "transform.x", "transform.y", "transform.rotate",
  "transform.scale", "transform.scaleX", "transform.scaleY",
]);
const SIZE_PATHS = new Map([["frame.width", "width"], ["frame.height", "height"]]);
const POSITION_PATHS = new Map([["frame.x", "left"], ["frame.y", "top"]]);
const SCROLL_TRIGGERS = new Set(["inView", "scrollProgress"]);
const round = (value: number) => Math.round(value * 1e5) / 1e5;

/**
 * A layer that keeps its children in 3D (`transform-style: preserve-3d`) is drawn flat by the browser for as long as an
 * animation runs on its `opacity`, even where that opacity is 1. So there the animation runs on a number of its own, which
 * `opacity` reads.
 */
const OPACITY_VAR = "--ll-opacity";
const OPACITY_PROPERTY = `@property ${OPACITY_VAR} { syntax: "<number>"; inherits: false; initial-value: 1; }`;

function declarations(props: Record<string, PropValue>, paths: Set<string>, baseFilter: string, opacity: string): string {
  const number = (path: string, fallback: number) => {
    const value = props[path];
    return typeof value === "number" && Number.isFinite(value) ? round(value) : fallback;
  };
  const out: string[] = [];
  if (paths.has("appearance.opacity")) out.push(`${opacity}: ${Math.max(0, Math.min(1, number("appearance.opacity", 1)))}`);
  if (paths.has("filter.blur")) out.push(`filter: ${baseFilter}blur(${Math.max(0, Math.min(200, number("filter.blur", 0)))}px)`);
  for (const [path, css] of SIZE_PATHS) {
    if (paths.has(path)) out.push(`${css}: ${Math.max(0, number(path, 0))}px`);
  }
  for (const [path, css] of POSITION_PATHS) {
    if (paths.has(path)) out.push(`${css}: ${number(path, 0)}px`);
  }
  if ([...paths].some((p) => TRANSFORM_PATHS.has(p))) {
    const scale = number("transform.scale", 1);
    const transform = synthesizeSingleTransformMatrix({
      x: `${number("transform.x", 0)}px`,
      y: `${number("transform.y", 0)}px`,
      scaleX: paths.has("transform.scaleX") || !paths.has("transform.scale") ? number("transform.scaleX", scale) : scale,
      scaleY: paths.has("transform.scaleY") || !paths.has("transform.scale") ? number("transform.scaleY", scale) : scale,
      rotate: number("transform.rotate", 0),
      skewX: number("transform.skewX", 0),
      skewY: number("transform.skewY", 0),
    });
    const rotation = number("frame.rotation", 0);
    const parts = [rotation ? `rotate(${rotation}deg)` : "", transform === "none" ? "" : transform].filter(Boolean);
    out.push(`transform: ${parts.join(" ") || "none"}`);
  }
  return out.join("; ");
}

/** A clip that plays once ends at its last key: a longer bar would only keep a hover from taking the property over. */
function untilLastKey(clip: Clip): Clip {
  if ((clip.repeat ?? 0) !== 0 || (clip.direction ?? "normal") !== "normal") return clip;
  const last = Math.max(0, ...clip.tracks.filter((t) => !t.muted).map((t) => t.keyframes[t.keyframes.length - 1]?.time ?? 0));
  return last > 0 && last < clip.duration ? { ...clip, duration: last } : clip;
}

/** CSS for the always-playing composition. Unsupported clips are identified in the export preview and README. */
export function buildTimedMotion(doc: MotionDocument, roots: ENode[]): { source: string; warnings: string[]; text: TextMotion[] } {
  const text: TextMotion[] = [];
  const nodes = new Map<string, ENode[]>();
  walk(roots, (node) => {
    if (!node.layerId || node.component) return;
    const list = nodes.get(node.layerId) ?? [];
    list.push(node);
    nodes.set(node.layerId, list);
  });

  const main = doc.compositions?.[MAIN_COMPOSITION_ID];
  const routedOut = new Map(planMotionExport(doc).skipped.map((entry) => [entry.clipId, entry.reason]));
  const warnings: string[] = [];
  const keyframes: string[] = [];
  const animations = new Map<string, { names: string[]; properties: Map<string, number>; opacity?: number }>();
  const startOf = (clip: Clip) => (main?.clips.find((entry) => entry.clipId === clip.id)?.offset ?? 0) + (clip.delay ?? 0);
  // in the order they start, so a loop can take over a property from the entrance that has let go of it
  for (const stored of Object.values(doc.clips).sort((a, b) => startOf(a) - startOf(b))) {
    const clip = untilLastKey(stored);
    const layer = doc.layers[clip.layerId];
    const targets = nodes.get(clip.layerId);
    if (!clip.enabled || !layer || !targets || SCROLL_TRIGGERS.has(clip.trigger)) continue;
    const own = { ...getDefaultProps(layer.archetype), ...layer.properties };
    const tracks = clip.tracks.filter((track) => {
      if (track.muted || track.keyframes.length === 0) return false;
      const rest = own[track.property] ?? getPropertyDefinition(track.property)?.default;
      return track.keyframes.some((key) => JSON.stringify(key.value) !== JSON.stringify(rest));
    });
    if (tracks.length === 0) continue;
    const warn = (reason: string) => warnings.push(`Animation "${clip.name}" on "${layer.name}" was not exported: ${reason}.`);
    if (!MAIN_TRIGGERS.includes(clip.trigger)) {
      warn(`the ${clip.trigger} trigger is not supported by site export`);
      continue;
    }
    const routeReason = routedOut.get(clip.id);
    if (routeReason) {
      warn(routeReason);
      continue;
    }
    const placement = main?.clips.find((entry) => entry.clipId === clip.id);
    const bar = main?.layers[clip.layerId];
    if ((main && !placement) || clip.stagger || clip.scrollTrigger || clip.duration <= 0
      || ((clip.repeat ?? 0) !== 0 && (clip.repeatDelay ?? 0) > 0)
      || (bar && (bar.in > 0 || bar.out < main!.duration || bar.stretch !== 1 || bar.start < 0))) {
      warn("its composition, timing or stagger requires support beyond timed CSS");
      continue;
    }

    const absolute = targets.every((target) => target.style.some(([property, value]) => property === "position" && value === "absolute"));
    const supported = tracks.filter((track) =>
      (TRANSFORM_PATHS.has(track.property) || SIZE_PATHS.has(track.property)
        || (absolute && POSITION_PATHS.has(track.property)) || track.property === "appearance.opacity" || track.property === "filter.blur")
      && track.keyframes.every((key) => typeof key.value === "number" && Number.isFinite(key.value)));
    const supportedPaths = new Set(supported.map((track) => track.property));
    const delay = (placement?.offset ?? 0) + (bar?.start ?? 0) + (clip.delay ?? 0);
    // words that type, count or scramble: a small script writes them (`runtime/textMotion.ts`)
    const words = tracks.find((track) => track.property === "text.fxProgress" && textFxOf((path) => layer.properties[path]));
    if (words) {
      const steps = Math.min(240, Math.max(1, Math.ceil(clip.duration * 60)));
      const id = String(text.length + 1);
      for (const node of targets) node.attrs["data-ll-words"] = id;
      text.push({ id, delay, duration: clip.duration, repeat: clip.repeat ?? 0, direction: clip.direction ?? "normal", values: Array.from({ length: steps + 1 }, (_, i) => round(Number(sampleTrack(words, (clip.duration * i) / steps, own) ?? 1))) });
    }
    const omitted = tracks.filter((track) => track !== words && !supportedPaths.has(track.property));
    if (omitted.length) warnings.push(`Animation "${clip.name}" on "${layer.name}" has tracks outside timed CSS export (${omitted.map(({ property }) => property).join(", ")}).`);
    if (!supported.length) continue;
    const paths = supportedPaths;
    const hasTransform = supported.some((track) => TRANSFORM_PATHS.has(track.property));
    const hasBlur = paths.has("filter.blur");
    if ((hasTransform && (getLayerParentRef(layer) || own["transform.pin"] || own["transform.mesh"]
      || own["transform.style3d"] === "preserve3d" || own["transform.rotateX"] || own["transform.rotateY"]
      || own["transform.translateZ"] || own["transform.z"]))
      || (hasBlur && blurOf(parseEffects(own["paint.effects"]), "layerBlur"))) {
      warn("the animated property combines with a transform or blur effect that requires a runtime");
      continue;
    }

    const properties = [...paths].map((path) => TRANSFORM_PATHS.has(path) ? "transform" : path);
    const layerAnimations = animations.get(layer.id) ?? { names: [], properties: new Map<string, number>() };
    // two clips may share a property when the first has finished, back on the layer's own value, before the second starts
    const takesOver = properties.some((property) => layerAnimations.properties.has(property));
    if (properties.some((property) => (layerAnimations.properties.get(property) ?? 0) > delay + 1e-6)) {
      warn("another timed clip controls the same CSS property on this layer");
      continue;
    }
    const name = `ll-motion-${keyframes.length + 1}`;
    const ownBlur = own["filter.blur"];
    const baseFilter = (targets[0].animationBaseFilter ?? "")
      .replace(typeof ownBlur === "number" && ownBlur > 0 ? `blur(${Math.min(ownBlur, 200)}px)` : /^$/, "")
      .trim();
    const count = Math.min(240, Math.max(1, Math.ceil(clip.duration * 60)));
    const times = new Set(Array.from({ length: count + 1 }, (_, i) => clip.duration * i / count));
    for (const track of tracks) for (const [i, key] of track.keyframes.entries()) {
      times.add(key.time);
      // Keep a held keyframe flat until just before the discontinuity.
      const previous = track.keyframes[i - 1];
      if (previous?.hold && key.time > previous.time) times.add(key.time - Math.min((key.time - previous.time) / 2, clip.duration / 1e6));
    }
    const through3d = paths.has("appearance.opacity") && targets.some((node) => node.keeps3d);
    const stops = [...times].sort((a, b) => a - b).map((time) => {
      const props = { ...own, ...sampleClip(clip, time, own) };
      return { offset: round(time / clip.duration * 100), css: declarations(props, paths, baseFilter ? `${baseFilter} ` : "", through3d ? OPACITY_VAR : "opacity") };
    });
    const compact = stops.filter((stop, i) => stop.css !== stops[i - 1]?.css || stop.css !== stops[i + 1]?.css);
    keyframes.push(`@keyframes ${name} {\n${compact.map(({ offset, css }) => `  ${offset}% { ${css}; }`).join("\n")}\n}`);
    const end = clipEnd(clip);
    const last = Number.isFinite(end) ? sampleClip(clip, clipTime(clip, end).time, own) : null;
    const rest = new Map<string, number>([
      ["appearance.opacity", 1], ["transform.scale", 1], ["transform.scaleX", 1], ["transform.scaleY", 1],
    ]);
    const returnsToRest = !last || [...paths].every((path) => last[path] === (own[path] ?? rest.get(path) ?? 0));
    // Release animation precedence when the final pose equals the base, so hover and focus can take over.
    layerAnimations.names.push(`${name} ${clip.duration}s linear ${delay}s ${clip.repeat === -1 ? "infinite" : (clip.repeat ?? 0) + 1} ${clip.direction ?? "normal"} ${takesOver ? (returnsToRest ? "none" : "forwards") : returnsToRest ? "backwards" : "both"}`);
    for (const property of properties) layerAnimations.properties.set(property, returnsToRest && Number.isFinite(end) ? (placement?.offset ?? 0) + (bar?.start ?? 0) + end : Infinity);
    if (through3d) layerAnimations.opacity = typeof own["appearance.opacity"] === "number" ? own["appearance.opacity"] : 1;
    animations.set(layer.id, layerAnimations);
  }
  const rules: string[] = [];
  for (const [layerId, animation] of animations) {
    const id = String(rules.length + 1);
    for (const node of nodes.get(layerId)!) node.attrs["data-ll-motion"] = id;
    rules.push(`  [data-ll-motion="${id}"] { ${animation.opacity === undefined ? "" : `${OPACITY_VAR}: ${animation.opacity}; opacity: var(${OPACITY_VAR}); `}animation: ${animation.names.join(", ")}; }`);
  }
  return { source: rules.length ? [...([...animations.values()].some((a) => a.opacity !== undefined) ? [OPACITY_PROPERTY] : []), ...keyframes, `@media (prefers-reduced-motion: no-preference) {\n${rules.join("\n")}\n}`].join("\n\n") : "", warnings, text };
}
