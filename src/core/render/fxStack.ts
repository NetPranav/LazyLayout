import type { PropValue } from "../document/registry";
import type { FilterPrimitive } from "../paint/effects";
import type { PropReader } from "./compositing";

/**
 * ============================================================================
 * THE EFFECT STACK (ROADMAP Phase 75)
 * ============================================================================
 * An ordered list of up to eight effects per layer: blur, glow, drop shadow, colour adjust, displacement and noise,
 * each with parameters that can be keyframed. Effect N is the property group `fx.N.*` (`fx.2.radius`), and the order of
 * the list is the order of the slots, so reordering is rewriting slots (`layer.moveEffect`).
 *
 * Pure functions from a layer's resolved properties to what the browser is asked to draw, shared by the render
 * definitions (the stage and the export) and the animation engine's style writer so an animated effect is drawn by the
 * code that draws a still one:
 *  - blur, glow, drop shadow and colour adjust are CSS `filter` functions;
 *  - displacement and noise need an SVG filter (CSS has none), one `<filter>` per effect, which the engine keeps in the
 *    frame document and updates attribute by attribute as a parameter animates.
 * Which route an effect takes, and why, is `rules/effectRouting.ts`.
 *
 * Motion blur (the layer's switch plus the shutter angle) is a Gaussian blur along the layer's own velocity, drawn by one
 * more SVG filter; the kernel supplies the amount (`motion.blur.x`, `motion.blur.y`).
 * ============================================================================
 */

export const FX_SLOTS = 8;
export const FX_TYPES = ["blur", "glow", "dropShadow", "colorAdjust", "displacement", "noise", "halftone", "alphaThreshold", "edgeOnly", "shine", "refract", "colorSplit"] as const;
export type FxType = (typeof FX_TYPES)[number];

export const FX_LABELS: Record<FxType, string> = { blur: "Blur", glow: "Glow", dropShadow: "Drop shadow", colorAdjust: "Colour adjust", displacement: "Displacement", noise: "Noise", halftone: "Halftone (follows the pointer)", alphaThreshold: "Alpha threshold", edgeOnly: "Edge only", shine: "Shine", refract: "Refract (bend at the edges)", colorSplit: "Colour split" };

/** The parameters each effect has (the rest of a slot's properties are ignored for it). */
export const FX_PARAMS: Record<FxType, readonly string[]> = {
  blur: ["radius"],
  glow: ["radius", "intensity", "color", "opacity"],
  dropShadow: ["x", "y", "radius", "color", "opacity"],
  colorAdjust: ["brightness", "contrast", "saturate", "hueRotate"],
  displacement: ["scale", "frequency", "seed"],
  noise: ["amount", "size", "seed"],
  halftone: ["spacing", "reach", "gap"],
  alphaThreshold: ["cut", "softness"],
  edgeOnly: ["width", "feather"],
  shine: ["angle", "height", "size", "shininess", "strength", "lightOnly"],
  refract: ["strength", "width"],
  colorSplit: ["spread", "angle"],
};

/** What a new effect starts with (`layer.addEffect`), so adding one shows something. */
export const FX_DEFAULTS: Record<FxType, Readonly<Record<string, number | string>>> = {
  blur: { radius: 8 },
  glow: { radius: 12, intensity: 1, color: "#ffffff", opacity: 1 },
  dropShadow: { x: 0, y: 8, radius: 12, color: "#000000", opacity: 0.35 },
  colorAdjust: { brightness: 1, contrast: 1, saturate: 1, hueRotate: 0 },
  displacement: { scale: 20, frequency: 0.02, seed: 1 },
  noise: { amount: 0.3, size: 1, seed: 1 },
  halftone: { spacing: 12, reach: 180, gap: 0.3 },
  alphaThreshold: { cut: 0.5, softness: 0.1 },
  edgeOnly: { width: 8, feather: 4 },
  shine: { angle: 225, height: 45, size: 10, shininess: 20, strength: 1, lightOnly: 0 },
  refract: { strength: 40, width: 20 },
  colorSplit: { spread: 2, angle: 0 },
};

/** The path of one parameter of one slot. */
export const fxPath = (slot: number, param: string): string => `fx.${slot}.${param}`;
export const isFxPath = (path: string): boolean => path.startsWith("fx.");
/** Every property of one slot, for clearing it. */
export const FX_SLOT_PARAMS = ["type", "enabled", "radius", "intensity", "x", "y", "opacity", "color", "brightness", "contrast", "saturate", "hueRotate", "scale", "frequency", "seed", "amount", "size", "spacing", "reach", "gap", "cut", "softness", "width", "angle", "height", "shininess", "strength", "lightOnly", "feather", "spread"] as const;

export interface FxEffect {
  slot: number;
  type: FxType;
  enabled: boolean;
  params: Record<string, number | string>;
}

const isFxType = (v: unknown): v is FxType => typeof v === "string" && (FX_TYPES as readonly string[]).includes(v);

/** The effects a layer has, in order. A slot with no type, or an unknown one, is empty. Disabled effects are listed (with `enabled: false`) so a list can show them. */
export function readStack(read: PropReader): FxEffect[] {
  const out: FxEffect[] = [];
  for (let slot = 1; slot <= FX_SLOTS; slot++) {
    const type = read(fxPath(slot, "type"));
    if (!isFxType(type)) continue;
    const params: Record<string, number | string> = {};
    for (const name of FX_PARAMS[type]) {
      const v = read(fxPath(slot, name));
      if (typeof v === "number" && Number.isFinite(v)) params[name] = v;
      else if (typeof v === "string") params[name] = v;
    }
    out.push({ slot, type, enabled: read(fxPath(slot, "enabled")) !== false, params });
  }
  return out;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
const num = (e: FxEffect, name: string, fallback = 0): number => (typeof e.params[name] === "number" ? (e.params[name] as number) : fallback);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const SAFE_COLOUR = /^(#[0-9a-fA-F]{3,8}|(?:rgb|hsl)a?\([0-9.,%\s/-]+\)|[a-zA-Z]{3,20})$/;
const colourOf = (e: FxEffect, fallback: string): string => {
  const v = e.params.color;
  return typeof v === "string" && SAFE_COLOUR.test(v.trim()) ? v.trim() : fallback;
};
/** A colour at an opacity: `color-mix` keeps the colour's own alpha and works in every current browser. */
const withOpacity = (colour: string, opacity: number): string => (opacity >= 1 ? colour : `color-mix(in srgb, ${colour} ${round(clamp(opacity, 0, 1) * 100)}%, transparent)`);

/** Whether an effect is drawn by an SVG filter (the rest are CSS). */
export const isSvgEffect = (type: FxType): boolean => type === "displacement" || type === "noise" || type === "halftone" || type === "alphaThreshold" || type === "edgeOnly" || type === "shine" || type === "refract" || type === "colorSplit";

/** The CSS `filter` functions one effect makes, or none when it would change nothing. */
export function fxCssFunctions(e: FxEffect): string[] {
  switch (e.type) {
    case "blur": {
      const r = clamp(num(e, "radius"), 0, 200);
      return r > 0 ? [`blur(${round(r)}px)`] : [];
    }
    case "glow": {
      const r = clamp(num(e, "radius"), 0, 200);
      const opacity = clamp(num(e, "opacity", 1), 0, 1);
      const copies = Math.round(clamp(num(e, "intensity", 1), 0, 4));
      if (r <= 0 || opacity <= 0 || copies < 1) return [];
      return Array.from({ length: copies }, () => `drop-shadow(0px 0px ${round(r)}px ${withOpacity(colourOf(e, "#ffffff"), opacity)})`);
    }
    case "dropShadow": {
      const opacity = clamp(num(e, "opacity", 1), 0, 1);
      if (opacity <= 0) return [];
      return [`drop-shadow(${round(num(e, "x"))}px ${round(num(e, "y"))}px ${round(clamp(num(e, "radius"), 0, 200))}px ${withOpacity(colourOf(e, "#000000"), opacity)})`];
    }
    case "colorAdjust": {
      const parts: string[] = [];
      const b = clamp(num(e, "brightness", 1), 0, 5);
      const c = clamp(num(e, "contrast", 1), 0, 5);
      const s = clamp(num(e, "saturate", 1), 0, 5);
      const h = num(e, "hueRotate");
      if (b !== 1) parts.push(`brightness(${round(b)})`);
      if (c !== 1) parts.push(`contrast(${round(c)})`);
      if (s !== 1) parts.push(`saturate(${round(s)})`);
      if (h !== 0) parts.push(`hue-rotate(${round(h)}deg)`);
      return parts;
    }
    default:
      return [];
  }
}

const safeId = (layerId: string) => layerId.replace(/[^A-Za-z0-9_-]/g, "_");
export const fxFilterId = (layerId: string, slot: number): string => `fxs-${safeId(layerId)}-${slot}`;
export const motionBlurFilterId = (layerId: string): string => `mb-${safeId(layerId)}`;

/** A filter the engine keeps in the frame document: its id, how far past the layer it reaches (px), and its primitives. */
export interface FxFilterSpec {
  id: string;
  /** How far the effect can move pixels outside the layer, in px (sizes the filter region). */
  region: number;
  primitives: FilterPrimitive[];
}

/** Grain frequency for a grain size: features about `size` px across. */
const grainFrequency = (size: number) => Math.min(2, 1 / Math.max(0.5, size * 2));

/** The SVG filter of one displacement or noise effect, or null for a CSS effect. */
export function fxFilterSpec(layerId: string, e: FxEffect): FxFilterSpec | null {
  const id = fxFilterId(layerId, e.slot);
  if (e.type === "displacement") {
    const scale = clamp(num(e, "scale"), 0, 500);
    const f = clamp(num(e, "frequency", 0.02), 0.001, 1);
    return {
      id,
      region: scale,
      primitives: [
        { tag: "feTurbulence", attrs: { type: "fractalNoise", baseFrequency: round(f), numOctaves: 2, seed: Math.round(num(e, "seed", 1)), result: "t" } },
        { tag: "feDisplacementMap", attrs: { in: "SourceGraphic", in2: "t", scale: round(scale), xChannelSelector: "R", yChannelSelector: "G" } },
      ],
    };
  }
  if (e.type === "noise") {
    const k = round(clamp(num(e, "amount", 0.3), 0, 1) / 1.5);
    return {
      id,
      region: 0,
      primitives: [
        { tag: "feTurbulence", attrs: { type: "fractalNoise", baseFrequency: round(grainFrequency(clamp(num(e, "size", 1), 0.5, 50))), numOctaves: 1, seed: Math.round(num(e, "seed", 1)), result: "n" } },
        { tag: "feColorMatrix", attrs: { in: "n", type: "matrix", values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${k} ${k} ${k} 0 0`, result: "g" } },
        { tag: "feComposite", attrs: { in: "g", in2: "SourceAlpha", operator: "in", result: "k" } },
        { tag: "feMerge", attrs: {}, children: [{ tag: "feMergeNode", attrs: { in: "SourceGraphic" } }, { tag: "feMergeNode", attrs: { in: "k" } }] },
      ],
    };
  }
  if (e.type === "halftone") return halftoneFilterSpec(layerId, id, e);
  if (e.type === "alphaThreshold") return alphaThresholdSpec(id, e);
  if (e.type === "edgeOnly") return edgeOnlySpec(id, e);
  if (e.type === "shine") return shineSpec(id, e);
  if (e.type === "refract") return refractSpec(id, e);
  if (e.type === "colorSplit") return colorSplitSpec(id, e);
  return null;
}

/**
 * Halftone that follows the pointer: inside a soft circle round the pointer the layer breaks into a 45° grid of dots,
 * which grow back together towards the circle's edge; outside it the layer is drawn as it is.
 *
 * The filter thresholds a tiled field of dots (1 at a dot's centre, 0 between dots) against a soft spot:
 * `alpha = S·dots − gap·S·spot + (0.5 + 0.1·S)`, then keeps the layer's pixels only where that is on. With the spot's
 * weight at 0 (`k3` unset) every pixel is on, so at rest the layer is unchanged. The pointer (the canvas's
 * `halftonePointer`, the export's runtime) places the spot (`x`, `y`, `width`, `height` of the `feImage` marked
 * `data-ll-halftone`) and fades its weight in (`k3` = −`data-ll-halftone-k` × how near the pointer is). Those
 * attributes are left out here on purpose, so redrawing the filter never undoes where the pointer put them.
 */
export const HALFTONE_SHARPNESS = 10;
const svgData = (svg: string): string => `data:image/svg+xml,${encodeURIComponent(svg)}`;
/**
 * One tile of the dot field: two dots, a quarter and three quarters of the way across, which tiled make a grid at 45°.
 * No dot touches the tile's edge, so where a browser leaves a hairline between tiles (Safari) it falls in a gap.
 */
export function halftoneCell(spacing: number): string {
  const p = round(spacing);
  const r = round(spacing / 4);
  const dot = (c: number) => `<circle cx="${round(c)}" cy="${round(c)}" r="${r}" fill="url(#d)"/>`;
  return svgData(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${p}" height="${p}" viewBox="0 0 ${p} ${p}"><defs><radialGradient id="d"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs><rect width="${p}" height="${p}" fill="#000"/>${dot(p / 4)}${dot((3 * p) / 4)}</svg>`,
  );
}
/** The soft spot: full in its middle half, fading to nothing at its rim, transparent outside it. */
export const HALFTONE_SPOT = svgData(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><defs><radialGradient id="s"><stop offset="0.4" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient></defs><circle cx="50" cy="50" r="50" fill="url(#s)"/></svg>',
);
function halftoneFilterSpec(layerId: string, id: string, e: FxEffect): FxFilterSpec {
  const spacing = clamp(num(e, "spacing", 12), 3, 80);
  const reach = clamp(num(e, "reach", 180), 10, 1200);
  const gap = clamp(num(e, "gap", 0.3), 0, 1);
  const S = HALFTONE_SHARPNESS;
  return {
    id,
    region: 0,
    primitives: [
      { tag: "feImage", attrs: { href: halftoneCell(spacing), x: 0, y: 0, width: round(spacing), height: round(spacing), preserveAspectRatio: "none", result: "cell" } },
      { tag: "feTile", attrs: { in: "cell", result: "tiled" } },
      // fully opaque, so a hairline a browser leaves between tiles (Safari) reads as a gap, not as a cut
      { tag: "feColorMatrix", attrs: { in: "tiled", type: "matrix", values: "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1", result: "dots" } },
      { tag: "feImage", attrs: { href: HALFTONE_SPOT, preserveAspectRatio: "none", "data-ll-halftone": layerId, "data-ll-halftone-reach": round(reach), result: "spot" } },
      { tag: "feComposite", attrs: { in: "dots", in2: "spot", operator: "arithmetic", k2: S, k4: round(0.5 + 0.1 * S), "data-ll-halftone-k": round(gap * S), result: "t" } },
      { tag: "feColorMatrix", attrs: { in: "t", type: "matrix", values: "0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 0 0 0", result: "m" } },
      { tag: "feComposite", attrs: { in: "SourceGraphic", in2: "m", operator: "in" } },
    ],
  };
}

/**
 * Alpha threshold: what is more opaque than `cut` becomes solid, what is less becomes clear, with a soft band `softness`
 * wide between them (0: a hard edge). Colours are kept. After a blur it turns soft, overlapping edges back into hard ones,
 * which joins shapes that come close (liquid, goo); on its own it cuts a hard stencil out of a soft mask or a gradient.
 */
export function alphaThresholdSpec(id: string, e: FxEffect): FxFilterSpec {
  const cut = clamp(num(e, "cut", 0.5), 0, 1);
  const w = Math.max(0.01, clamp(num(e, "softness", 0.1), 0, 1));
  // alpha' = (alpha - (cut - w/2)) / w, clamped to 0-1 by the filter
  const k = 1 / w;
  return {
    id,
    region: 0,
    primitives: [{ tag: "feColorMatrix", attrs: { in: "SourceGraphic", type: "matrix", values: `1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${round(k)} ${round(-(cut - w / 2) * k)}` } }],
  };
}

/**
 * Edge only: keeps a band `width` px wide along the inside of the layer's edge and clears the middle, so a filled shape
 * becomes its own outline in its own colours. After Blur and Alpha threshold it outlines the joined shape, necks and all.
 *
 * The shape is shrunk by blurring its alpha (σ = width / 2) and keeping only what stays nearly solid: along a straight
 * edge the blurred alpha reaches 0.977 two σ in, so the kept part is the shape eroded by `width`. An feMorphology erode
 * gives the same band but browsers draw it on the CPU, about one frame in three over a page-wide layer; a blur is cheap.
 */
export const EDGE_ONLY_KEEP = 0.977;
export function edgeOnlySpec(id: string, e: FxEffect): FxFilterSpec {
  const width = clamp(num(e, "width", 8), 0.5, 200);
  const soft = clamp(num(e, "feather", 4), 0, 100);
  const k = 20;
  return {
    id,
    region: 0,
    primitives: [
      { tag: "feGaussianBlur", attrs: { in: "SourceAlpha", stdDeviation: round(width / 2), result: "spread" } },
      { tag: "feColorMatrix", attrs: { in: "spread", type: "matrix", values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${k} ${round(-(EDGE_ONLY_KEEP * k - 0.5))}`, result: "inner" } },
      ...(soft > 0 ? [{ tag: "feGaussianBlur" as const, attrs: { in: "inner", stdDeviation: round(soft), result: "inner" } }] : []),
      { tag: "feComposite", attrs: { in: "SourceGraphic", in2: "inner", operator: "out" } },
    ],
  };
}

/**
 * Shine: a soft white highlight inside every lobe of the layer's shape, on the side the light comes from (`angle`, in
 * degrees: 225 is the top left), as on a glossy drop. The shape minus itself moved `size` px away from the light leaves a
 * crescent on the lit side of each lobe, whatever its size; its thickest middle is kept (`shininess` keeps less), moved in
 * from the rim (a higher `height` moves it further in), softened and laid on in white. `lightOnly` 1 draws the highlight
 * alone (to lay it over other layers).
 */
export function shineSpec(id: string, e: FxEffect): FxFilterSpec {
  const size = clamp(num(e, "size", 10), 0.5, 100);
  const strength = clamp(num(e, "strength", 1), 0, 10);
  const lightOnly = num(e, "lightOnly", 0) >= 0.5;
  const t = 0.35 + 0.5 * Math.min(1, clamp(num(e, "shininess", 20), 1, 128) / 128);
  const inset = size * (0.2 + clamp(num(e, "height", 45), 0, 90) / 90);
  const a = (num(e, "angle", 225) * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const k = 10;
  return {
    id,
    region: 0,
    primitives: [
      { tag: "feOffset", attrs: { in: "SourceAlpha", dx: round(-ux * size), dy: round(-uy * size), result: "away" } },
      { tag: "feComposite", attrs: { in: "SourceAlpha", in2: "away", operator: "out", result: "crescent" } },
      { tag: "feGaussianBlur", attrs: { in: "crescent", stdDeviation: round(size * 0.45), result: "cb" } },
      { tag: "feColorMatrix", attrs: { in: "cb", type: "matrix", values: `0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 ${k} ${round(-t * k)}`, result: "core" } },
      { tag: "feOffset", attrs: { in: "core", dx: round(-ux * inset), dy: round(-uy * inset), result: "inset" } },
      { tag: "feGaussianBlur", attrs: { in: "inset", stdDeviation: round(Math.max(0.5, size * 0.2)), result: "soft" } },
      { tag: "feFlood", attrs: { "flood-color": "#ffffff", "flood-opacity": round(Math.min(1, strength)), result: "white" } },
      { tag: "feComposite", attrs: { in: "white", in2: "soft", operator: "in", result: "spot" } },
      { tag: "feComposite", attrs: { in: "spot", in2: "SourceAlpha", operator: "in", result: "lit" } },
      ...(lightOnly ? [] : [{ tag: "feMerge" as const, attrs: {}, children: [{ tag: "feMergeNode" as const, attrs: { in: "SourceGraphic" } }, { tag: "feMergeNode" as const, attrs: { in: "lit" } }] }]),
    ],
  };
}

/**
 * Refract: bends what the layer shows near its edges, as a curved glass or a drop of water does: how deep a pixel is inside
 * its own (blurred) shape sets how far its sample is pushed, so content swells towards the rim. `width` is how far in
 * from the edge the bend reaches; `strength` how far it pushes, in px (below 0 it pinches instead of swelling).
 */
export function refractSpec(id: string, e: FxEffect): FxFilterSpec {
  const width = clamp(num(e, "width", 20), 1, 200);
  const strength = clamp(num(e, "strength", 40), -400, 400);
  return {
    id,
    region: 0,
    primitives: [
      { tag: "feGaussianBlur", attrs: { in: "SourceAlpha", stdDeviation: round(width), result: "h" } },
      // the map: the blurred shape's alpha in red and green, so a pixel's push grows from the rim inwards. (This was two
      // feConvolveMatrix slopes, but those ran on SourceAlpha's colour channels, which are zero; only the alpha they kept
      // reached the map. One colour matrix gives the same pixels, checked in Chromium, without the costly convolutions.)
      { tag: "feColorMatrix", attrs: { in: "h", type: "matrix", values: "0 0 0 1 0  0 0 0 1 0  0 0 0 0 0  0 0 0 0 1", result: "map" } },
      { tag: "feDisplacementMap", attrs: { in: "SourceGraphic", in2: "map", scale: round(-strength), xChannelSelector: "R", yChannelSelector: "G", result: "bent" } },
      { tag: "feComposite", attrs: { in: "bent", in2: "SourceAlpha", operator: "in" } },
    ],
  };
}

/** Colour split: red moves `spread` px one way along `angle` and blue the other, as a lens's colour fringes do. */
export function colorSplitSpec(id: string, e: FxEffect): FxFilterSpec {
  const amount = clamp(num(e, "spread", 2), 0, 50);
  const a = (num(e, "angle", 0) * Math.PI) / 180;
  const dx = round(amount * Math.cos(a));
  const dy = round(amount * Math.sin(a));
  return {
    id,
    region: Math.ceil(amount),
    primitives: [
      { tag: "feColorMatrix", attrs: { in: "SourceGraphic", type: "matrix", values: "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0", result: "r0" } },
      { tag: "feOffset", attrs: { in: "r0", dx, dy, result: "r" } },
      { tag: "feColorMatrix", attrs: { in: "SourceGraphic", type: "matrix", values: "0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0", result: "g" } },
      { tag: "feColorMatrix", attrs: { in: "SourceGraphic", type: "matrix", values: "0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0", result: "b0" } },
      { tag: "feOffset", attrs: { in: "b0", dx: -dx, dy: -dy, result: "b" } },
      { tag: "feBlend", attrs: { in: "r", in2: "g", mode: "screen", result: "rg" } },
      { tag: "feBlend", attrs: { in: "rg", in2: "b", mode: "screen" } },
    ],
  };
}

/** The motion blur filter: a Gaussian blur of `sx` px across and `sy` px down (the standard deviations). */
export function motionBlurSpec(layerId: string, sx: number, sy: number): FxFilterSpec {
  return { id: motionBlurFilterId(layerId), region: Math.ceil(Math.max(sx, sy) * 4), primitives: [{ tag: "feGaussianBlur", attrs: { stdDeviation: `${round(sx)} ${round(sy)}` } }] };
}

export interface FxResult {
  /** The CSS `filter` functions in order, with `url(#id)` where an SVG effect belongs (only when `svg` is asked for). */
  functions: string[];
  /** The SVG filters those `url()`s point at. */
  filters: FxFilterSpec[];
}

/**
 * The stack, as the pieces of a CSS `filter` and the SVG filters it refers to. Without `svg` the SVG effects are left
 * out (the export and the first paint before the engine runs); with it they are `url(#…)` in their place in the list.
 * `motionBlur` is the amount the kernel worked out (sigma across and down), or null.
 */
export function fxStyle(layerId: string, read: PropReader, options: { svg: boolean }): FxResult {
  const functions: string[] = [];
  const filters: FxFilterSpec[] = [];
  for (const e of readStack(read)) {
    if (!e.enabled) continue;
    if (isSvgEffect(e.type)) {
      if (!options.svg) continue;
      const spec = fxFilterSpec(layerId, e);
      if (spec) {
        functions.push(`url(#${spec.id})`);
        filters.push(spec);
      }
      continue;
    }
    functions.push(...fxCssFunctions(e));
  }
  if (options.svg) {
    const sx = read("motion.blur.x");
    const sy = read("motion.blur.y");
    if ((typeof sx === "number" && sx > 0) || (typeof sy === "number" && sy > 0)) {
      const spec = motionBlurSpec(layerId, typeof sx === "number" ? sx : 0, typeof sy === "number" ? sy : 0);
      functions.push(`url(#${spec.id})`);
      filters.push(spec);
    }
  }
  return { functions, filters };
}

/** Whether a layer has anything for the engine to draw: an enabled effect, or the motion blur switch. */
export function hasFx(props: Readonly<Record<string, PropValue>>, motionBlurOn: boolean): boolean {
  if (motionBlurOn) return true;
  for (let slot = 1; slot <= FX_SLOTS; slot++) {
    const type = props[fxPath(slot, "type")];
    if (isFxType(type) && props[fxPath(slot, "enabled")] !== false) return true;
  }
  return false;
}

/** Motion blur's standard deviations from the layer's velocity: a box blur of `speed × exposure` px has a deviation of about 0.2887 times that. */
export function motionBlurSigma(velocity: { x: number; y: number }, fps: number, shutterAngle: number): { x: number; y: number } {
  const exposure = clamp(shutterAngle, 0, 720) / 360 / Math.max(1, fps);
  return { x: round(Math.abs(velocity.x) * exposure * 0.2887), y: round(Math.abs(velocity.y) * exposure * 0.2887) };
}
