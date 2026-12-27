import { parse3DPath } from "../3d/paths";
/**
 * ============================================================================
 * CANONICAL PROPERTY REGISTRY (MDM, ROADMAP Phase 42.1)
 * ============================================================================
 * One name for every property a layer can carry: static props, state
 * snapshots, animation tracks, links and the inspector all address a property
 * by the canonical dot-path declared here (e.g. `transform.y`,
 * `appearance.background.color`, `typography.fontSize`).
 *
 * Canonical names follow CONVENTIONS §4 (the animatable-path catalogue the
 * runtime and presets already speak). Paths CONVENTIONS doesn't cover
 * (layout, content, interaction, 3D, geometry) extend the same grouping.
 * Decision record: DOCS/INITIAL/decisions/0003-geometry-vs-transform.md.
 *
 * Legacy names — the flat v2 prop keys (`backgroundColor`, `borderRadius`)
 * and the preset track dialect (`transform.translateY`) — resolve through
 * LEGACY_ALIASES. Some legacy keys mean different things on different
 * archetypes (`color` is text colour on a button but line colour on a
 * divider), so aliases can be archetype-specific. The v2 → v3 migration
 * (Phase 42.2) rewrites stored documents through `resolvePropertyPath`.
 * ============================================================================
 */

import { ARCHETYPE_IDS, ARCHETYPE_REGISTRY, type ArchetypeId, type PropValue } from "./registry";
import type { DetailSectionId } from "../types/element-sections";
import type { AnimationTrackId } from "../types/animations";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type PropertyValueType =
  | "number"
  | "length"
  | "angle"
  | "color"
  | "string"
  | "enum"
  | "boolean"
  | "pathData"
  | "clipPath"
  | "vector3"
  | "quaternion"
  | "gradientStops"
  | "object";

/**
 * What changing the property costs the browser. Drives the Phase 8 rules
 * (animating `layout` properties needs the rules to accept the cost).
 * `none` = does not affect rendering (metadata, accessibility, behaviour flags).
 */
export type CompositingClass = "gpu" | "paint" | "layout" | "none";

/**
 * How a property's value moves between two keyframes (Phase 7.1). Derived from
 * the value type; the evaluation kernel (Phase 9) implements each method.
 * `discrete` properties can still be keyframed when `animatable`: every
 * keyframe is a hold (the value switches at the keyframe's time).
 */
export type InterpolationMethod =
  | "numeric" //    number / length / angle: lerp through the easing
  | "color" //      colours: mixed in OKLab (Phase 9.2)
  | "path" //       SVG path data: point-matched morph (Phase 16.2)
  | "clipPath" //   CSS clip-path shapes of the same kind
  | "vector" //     vector3: per-component lerp
  | "slerp" //      quaternion: spherical lerp
  | "gradient" //   gradient stops: per-stop colour + offset
  | "discrete"; //  strings, enums, booleans, objects: step (hold)

/** Numeric constraints for values the schema can check without an engine. */
export interface ValueRange {
  min?: number;
  max?: number;
  integer?: boolean;
}
/** Which archetypes carry a property. */
type Scope =
  | { kind: "visual" }
  | { kind: "section"; sections: readonly DetailSectionId[]; extra?: readonly ArchetypeId[] }
  | { kind: "archetypes"; archetypes: readonly ArchetypeId[] };

export interface PropertyDefinition {
  path: string;
  valueType: PropertyValueType;
  /** Default unit for `length` / `angle` values. */
  unit?: "px" | "deg" | "%" | "s";
  default: PropValue;
  /** CSS property this maps to on the web renderer, or null when it has none. */
  css: string | null;
  compositing: CompositingClass;
  animatable: boolean;
  /** Allowed values for `enum` properties, when the set is closed. */
  options?: readonly string[];
  /** Checked by `validatePropertyValues` when present. */
  range?: ValueRange;
  /**
   * Values are type-checked on layers (`validatePropertyValues`). True for every
   * path added from schema v4 on; older paths are checked in states and
   * keyframes and gain it as the inspector (Phase 22) types their writers.
   */
  typed?: boolean;
  /** How keyframed values move between keyframes (Phase 7.1). */
  interpolation: InterpolationMethod;
  archetypes: readonly ArchetypeId[];
}

const INTERPOLATION_BY_TYPE: Record<PropertyValueType, InterpolationMethod> = {
  number: "numeric",
  length: "numeric",
  angle: "numeric",
  color: "color",
  pathData: "path",
  clipPath: "clipPath",
  vector3: "vector",
  quaternion: "slerp",
  gradientStops: "gradient",
  string: "discrete",
  enum: "discrete",
  boolean: "discrete",
  object: "discrete",
};

// ---------------------------------------------------------------------------
// Scopes
// ---------------------------------------------------------------------------

const VISUAL: Scope = { kind: "visual" };
const section = (...sections: DetailSectionId[]): Scope => ({ kind: "section", sections });
const sectionPlus = (sections: DetailSectionId[], extra: ArchetypeId[]): Scope => ({ kind: "section", sections, extra });
const only = (...archetypes: ArchetypeId[]): Scope => ({ kind: "archetypes", archetypes });

function resolveScope(scope: Scope): ArchetypeId[] {
  switch (scope.kind) {
    case "visual":
      return ARCHETYPE_IDS.filter((id) => ARCHETYPE_REGISTRY[id].kind !== "scene3d");
    case "section":
      return ARCHETYPE_IDS.filter(
        (id) => ARCHETYPE_REGISTRY[id].sections.some((s) => scope.sections.includes(s)) || scope.extra?.includes(id)
      );
    case "archetypes":
      return [...scope.archetypes];
  }
}

// ---------------------------------------------------------------------------
// Definitions
// ---------------------------------------------------------------------------

// Canvas-backed 3D scenes share the page layout box with DOM layers.
const FRAME_BOX = only(...resolveScope(VISUAL), "scene3d");

type Def = Omit<PropertyDefinition, "path" | "archetypes" | "interpolation"> & { scope: Scope };

const num = (dflt: number, css: string | null, compositing: CompositingClass, scope: Scope, animatable = true): Def => ({
  valueType: "number", default: dflt, css, compositing, animatable, scope,
});
const px = (dflt: number, css: string | null, compositing: CompositingClass, scope: Scope, animatable = true): Def => ({
  valueType: "length", unit: "px", default: dflt, css, compositing, animatable, scope,
});
const deg = (dflt: number, css: string | null, compositing: CompositingClass, scope: Scope): Def => ({
  valueType: "angle", unit: "deg", default: dflt, css, compositing, animatable: true, scope,
});
const color = (dflt: string, css: string | null, compositing: CompositingClass, scope: Scope): Def => ({
  valueType: "color", default: dflt, css, compositing, animatable: true, scope,
});
const str = (dflt: string, css: string | null, compositing: CompositingClass, scope: Scope): Def => ({
  valueType: "string", default: dflt, css, compositing, animatable: false, scope,
});
const oneOf = (options: readonly string[] | null, dflt: string, css: string | null, compositing: CompositingClass, scope: Scope): Def => ({
  valueType: "enum", default: dflt, css, compositing, animatable: false, scope, ...(options ? { options } : {}),
});
const flag = (dflt: boolean, compositing: CompositingClass, scope: Scope): Def => ({
  valueType: "boolean", default: dflt, css: null, compositing, animatable: false, scope,
});
const unitOf = (scope: Scope): Def => oneOf(["px", "rem", "em", "%", "vw", "vh", "auto"], "px", null, "layout", scope);
/** A value with bounds the schema checks (Phase 7.1 / 7.6). */
const ranged = (def: Def, range: ValueRange): Def => ({ ...def, range, typed: true });
/** A v4 path whose layer values are type-checked. */
const typed = (def: Def): Def => ({ ...def, typed: true });
/** CONVENTIONS §4 lists these discrete paths as keyframeable: they animate as holds. */
const held = (def: Def): Def => ({ ...def, animatable: true });

const TYPOGRAPHY = section("typography", "text_content");
const LAYOUT = section("layout", "container_layout");
const FLEX = section("container_layout");
const BUTTON = only("button", "fab");
const IMAGE = only("image");
const TEXT_ONLY = only("text");
const SURFACE = only("container", "rectangle", "ellipse");
/** Parametric shape archetypes (Phase 7.6). */
export const SHAPE_ARCHETYPES = ["rectangle", "ellipse", "line", "polygon", "star", "arrow"] as const satisfies readonly ArchetypeId[];
const SVG_STROKED = only("icon", "svgPath", "svgGroup", "svgUse", "svgText", ...SHAPE_ARCHETYPES);
/** Layers drawn from one `svg.path`: the ones a morph and a stroke drawing apply to (Phase 85). */
const PATH_DRAWN = only("icon", "svgPath");
const INTERACTIVE = only("button", "toggle", "fab", "input", "form");
const OBJECT3D = only("object3D");
const CAMERA3D = only("camera3D");
const LIGHT3D = only("light3D");
const SCENE3D = only("object3D", "camera3D", "light3D");
const ALL = only(...ARCHETYPE_IDS);
/** Stroke ends (FigCraft port F3), plus the three older names Phase 7.6 stored. */
const CAP_OPTIONS = ["none", "round", "square", "lineArrow", "triangleArrow", "reversedTriangle", "circleFilled", "diamondFilled", "arrow", "triangle", "circle"] as const;

/**
 * The effect stack (Phase 75): an ordered list of up to 8 effects per layer, one numbered slot each, so every parameter
 * is an ordinary keyframeable property (`fx.1.radius`, `fx.3.color`). The list's order is the slot order. Slot, type
 * and parameter names are in `core/render/fxStack.ts`; defaults here are neutral (a new effect is written with its own
 * starting values by `layer.addEffect`).
 */
const FX_TYPE_OPTIONS = ["none", "blur", "glow", "dropShadow", "colorAdjust", "displacement", "noise", "halftone", "alphaThreshold", "edgeOnly", "shine", "refract", "colorSplit"] as const;
/**
 * Property links (Phase 76): up to 8 per layer, one numbered slot each. A link makes one of this layer's properties follow a
 * property of another layer (or of this one): `link.N.target` is the property path it drives, `link.N.source` the layer id
 * and `link.N.sourceProperty` the path it reads. `link.N.map` says how the number is carried across (`direct`, a `range`
 * remap, or a `curve` through an easing); the map's numbers are ordinary properties, so they can be keyframed too.
 */
function linkSlotDefs(): Record<string, Def> {
  const out: Record<string, Def> = {};
  for (let slot = 1; slot <= 8; slot++) {
    const at = (name: string) => `link.${slot}.${name}`;
    out[at("target")] = typed(str("", null, "paint", VISUAL));
    out[at("source")] = typed(str("", null, "paint", VISUAL));
    out[at("sourceProperty")] = typed(str("", null, "paint", VISUAL));
    out[at("map")] = typed(oneOf(["direct", "range", "curve"], "direct", null, "paint", VISUAL));
    out[at("enabled")] = typed(flag(true, "paint", VISUAL));
    out[at("clamp")] = typed(flag(true, "paint", VISUAL));
    out[at("curve")] = typed(str("linear", null, "paint", VISUAL));
    for (const [name, dflt] of [["inMin", 0], ["inMax", 1], ["outMin", 0], ["outMax", 1]] as const) out[at(name)] = ranged(num(dflt, null, "paint", VISUAL), { min: -1000000, max: 1000000 });
  }
  return out;
}

/**
 * Expressions (Phase 77): up to 8 per layer, one numbered slot each. `expr.N.target` is the property path the expression
 * drives and `expr.N.text` its source (`wiggle(2, 10)`); `expr.N.enabled` switches it off without losing it. The language
 * and what an expression can see are in `core/expressions/`. An expression runs after the property's keyframes and links, and its
 * `value` is what they left.
 */
function exprSlotDefs(): Record<string, Def> {
  const out: Record<string, Def> = {};
  for (let slot = 1; slot <= 8; slot++) {
    out[`expr.${slot}.target`] = typed(str("", null, "paint", VISUAL));
    out[`expr.${slot}.text`] = typed(str("", null, "paint", VISUAL));
    out[`expr.${slot}.enabled`] = typed(flag(true, "paint", VISUAL));
  }
  return out;
}

/**
 * Transitions between states (Phase 79, `core/states/transitions.ts`): how the layer moves from one state to another,
 * and up to three properties that move on a transition of their own. Settings, not animated themselves.
 */
function transitionDefs(): Record<string, Def> {
  const out: Record<string, Def> = {
    "transition.type": typed(oneOf(["spring", "tween"], "spring", null, "paint", VISUAL)),
    "transition.duration": ranged(num(0.35, null, "paint", VISUAL, false), { min: 0.01, max: 10 }),
    "transition.bounce": ranged(num(0.15, null, "paint", VISUAL, false), { min: 0, max: 1 }),
    "transition.curve": typed(oneOf(["linear", "power2.out", "power2.in", "power2.inOut", "power4.out"], "power2.out", null, "paint", VISUAL)),
  };
  // an instance's own interaction that switches its variant (Phase 80, `core/components/variantMotion.ts`)
  out["variantTrigger.on"] = typed(oneOf(["none", "click", "hover", "press"], "none", null, "paint", VISUAL));
  out["variantTrigger.property"] = typed(str("", null, "paint", VISUAL));
  out["variantTrigger.value"] = typed(str("", null, "paint", VISUAL));
  // motion safety (Phase 93, `core/rules/motionSafety.ts`): motion that is needed to understand the page, and motion a visitor can pause
  out["motion.essential"] = typed(flag(false, "paint", VISUAL));
  out["motion.pausable"] = typed(flag(false, "paint", VISUAL));
  // layout motion and presence (Phase 87, `core/engine/motion/layoutMotion.ts`)
  out["layoutMotion.on"] = typed(flag(false, "paint", VISUAL));
  out["presence.enter"] = typed(oneOf(["none", "fade", "scale", "rise"], "none", null, "paint", VISUAL));
  out["presence.exit"] = typed(oneOf(["none", "fade", "scale", "rise"], "none", null, "paint", VISUAL));
  // page transitions (Phase 89, `core/pages/pageTransitions.ts`): how a page is entered, and a layer shared between pages
  out["pageTransition.type"] = typed(oneOf(["none", "fade", "slide", "push", "zoom"], "none", null, "paint", VISUAL));
  out["pageTransition.duration"] = ranged(num(0.4, null, "paint", VISUAL, false), { min: 0.05, max: 10 });
  out["sharedElement.id"] = typed(str("", null, "paint", VISUAL));
  for (let slot = 1; slot <= 3; slot++) {
    out[`transition.${slot}.property`] = typed(str("", null, "paint", VISUAL));
    out[`transition.${slot}.type`] = typed(oneOf(["spring", "tween"], "spring", null, "paint", VISUAL));
    out[`transition.${slot}.duration`] = ranged(num(0.35, null, "paint", VISUAL, false), { min: 0.01, max: 10 });
    out[`transition.${slot}.bounce`] = ranged(num(0.15, null, "paint", VISUAL, false), { min: 0, max: 1 });
  }
  return out;
}

function fxSlotDefs(): Record<string, Def> {
  const out: Record<string, Def> = {};
  for (let slot = 1; slot <= 8; slot++) {
    const at = (name: string) => `fx.${slot}.${name}`;
    out[at("type")] = typed(oneOf(FX_TYPE_OPTIONS, "none", null, "paint", VISUAL));
    out[at("enabled")] = typed(flag(true, "paint", VISUAL));
    out[at("radius")] = ranged(px(0, null, "paint", VISUAL), { min: 0, max: 200 });
    out[at("intensity")] = ranged(num(1, null, "paint", VISUAL), { min: 0, max: 4 });
    out[at("x")] = ranged(px(0, null, "paint", VISUAL), { min: -1000, max: 1000 });
    out[at("y")] = ranged(px(0, null, "paint", VISUAL), { min: -1000, max: 1000 });
    out[at("opacity")] = ranged(num(1, null, "paint", VISUAL), { min: 0, max: 1 });
    out[at("color")] = typed(color("#000000", null, "paint", VISUAL));
    out[at("brightness")] = ranged(num(1, null, "paint", VISUAL), { min: 0, max: 5 });
    out[at("contrast")] = ranged(num(1, null, "paint", VISUAL), { min: 0, max: 5 });
    out[at("saturate")] = ranged(num(1, null, "paint", VISUAL), { min: 0, max: 5 });
    out[at("hueRotate")] = deg(0, null, "paint", VISUAL);
    out[at("scale")] = ranged(px(0, null, "paint", VISUAL), { min: 0, max: 500 });
    out[at("frequency")] = ranged(num(0.02, null, "paint", VISUAL), { min: 0.001, max: 1 });
    out[at("seed")] = ranged(num(1, null, "paint", VISUAL), { min: 0, max: 100000 });
    out[at("amount")] = ranged(num(0.3, null, "paint", VISUAL), { min: 0, max: 1 });
    out[at("size")] = ranged(num(1, null, "paint", VISUAL), { min: 0.5, max: 50 });
    // Halftone: how far apart the dots are, how far round the pointer they spread, and how small they get under it
    out[at("spacing")] = ranged(px(12, null, "paint", VISUAL), { min: 3, max: 80 });
    out[at("reach")] = ranged(px(180, null, "paint", VISUAL), { min: 10, max: 1200 });
    out[at("gap")] = ranged(num(0.3, null, "paint", VISUAL), { min: 0, max: 1 });
    // Alpha threshold: where solid begins, and how wide the soft band at the edge is
    out[at("cut")] = ranged(num(0.5, null, "paint", VISUAL), { min: 0, max: 1 });
    out[at("softness")] = ranged(num(0.1, null, "paint", VISUAL), { min: 0, max: 1 });
    // Edge only, Shine, Refract, Colour split
    out[at("width")] = ranged(px(8, null, "paint", VISUAL), { min: 0.5, max: 200 });
    out[at("angle")] = ranged(num(0, null, "paint", VISUAL), { min: -360, max: 360 });
    out[at("height")] = ranged(num(45, null, "paint", VISUAL), { min: 0, max: 90 });
    out[at("shininess")] = ranged(num(20, null, "paint", VISUAL), { min: 1, max: 128 });
    out[at("strength")] = ranged(num(1, null, "paint", VISUAL), { min: -400, max: 400 });
    out[at("lightOnly")] = ranged(num(0, null, "paint", VISUAL), { min: 0, max: 1 });
    out[at("feather")] = ranged(px(4, null, "paint", VISUAL), { min: 0, max: 100 });
    out[at("spread")] = ranged(px(2, null, "paint", VISUAL), { min: 0, max: 50 });
  }
  return out;
}

const DEFS = {
  // --- Geometry (Phase 42.3): layout, what the canvas edits -----------------
  "frame.x": px(0, "left", "layout", FRAME_BOX),
  "frame.y": px(0, "top", "layout", FRAME_BOX),
  "frame.width": px(0, "width", "layout", FRAME_BOX),
  "frame.height": px(0, "height", "layout", FRAME_BOX),
  "frame.widthUnit": unitOf(FRAME_BOX),
  "frame.heightUnit": unitOf(FRAME_BOX),
  "frame.rotation": deg(0, "rotate", "layout", FRAME_BOX),
  // Phase 28: a frame's ruler guides, as JSON text: [{"axis":"x"|"y","pos":px relative to the frame}]. Only top-level frames use it.
  "frame.guides": str("[]", null, "layout", only("container")),
  /** Layout grids shown over a frame (FigCraft port F6, `core/layout/layoutGrids.ts`): JSON; editor-only, never exported. */
  "frame.layoutGrids": typed(str("", null, "none", only("container"))),
  /** What a container is (FigCraft port F11): a frame, a group (its box is its layers', no fill or clip), or a section (a canvas organiser holding frames). */
  /** Id of the frame this frame is a live linked view of (device views); empty on an ordinary frame. */
  "frame.mirrorOf": str("", null, "none", only("container")),
  /** Device a frame was opened as: desktop, tablet or mobile; empty when none. */
  "frame.device": str("", null, "none", only("container")),
  "frame.kind": oneOf(["frame", "group", "section"], "frame", null, "none", only("container")),
  /** Export settings as JSON (FigCraft port F11): `[{ "format": "png" | "jpg" | "svg", "scale": 2, "suffix": "@2x" }]`. */
  "export.settings": typed(str("", null, "none", VISUAL)),
  /**
   * A live boolean group (FigCraft port F5): a container whose children are drawn as one shape, combined by this
   * operation (union, subtract, intersect, exclude). Empty: an ordinary container. See `core/editing/layerOutline.ts`.
   */
  "boolean.operation": typed(oneOf(["", "union", "subtract", "intersect", "exclude"], "", null, "paint", only("container", "form"))),
  /** In a boolean group, how this operand combines with the ones below it; empty takes the group's operation. */
  /** Soft union (Phase 108): a union group's children melt together where they are closer than twice this, in px. */
  "boolean.softness": ranged(px(0, null, "paint", only("container", "form")), { min: 0, max: 500 }),
  "boolean.operandOp": typed(oneOf(["", "union", "subtract", "intersect", "exclude"], "", null, "paint", only("rectangle", "ellipse", "polygon", "star", "svgPath", "container", "form"))),
  "sizing.horizontal": oneOf(["fixed", "hug", "fill"], "hug", null, "layout", VISUAL),
  "sizing.vertical": oneOf(["fixed", "hug", "fill"], "hug", null, "layout", VISUAL),
  positioning: oneOf(["absolute", "flow"], "flow", "position", "layout", FRAME_BOX),

  // --- Transform: motion offset on top of frame, GPU-only (CONVENTIONS §4.1) -
  "transform.x": px(0, "transform", "gpu", VISUAL),
  "transform.y": px(0, "transform", "gpu", VISUAL),
  "transform.z": px(0, "transform", "gpu", VISUAL),
  "transform.scale": num(1, "transform", "gpu", VISUAL),
  "transform.scaleX": num(1, "transform", "gpu", VISUAL),
  "transform.scaleY": num(1, "transform", "gpu", VISUAL),
  "transform.rotate": deg(0, "transform", "gpu", VISUAL),
  "transform.rotateX": deg(0, "transform", "gpu", VISUAL),
  "transform.rotateY": deg(0, "transform", "gpu", VISUAL),
  /** How strong the 3D is, in px (CSS `perspective()`): smaller is more dramatic, 0 is flat. With it set, Rot X / Rot Y tilt the layer into the distance and Rotation turns it on that plane. */
  "transform.perspective": px(0, "transform", "gpu", VISUAL),
  "transform.translateZ": px(0, "transform", "gpu", VISUAL),
  "transform.style3d": oneOf(["flat", "preserve3d"], "flat", "transform-style", "gpu", VISUAL),
  /**
   * Phase 129: a 3D space's camera. Pan (px across and down), dolly (px towards the scene: things come closer), the depth
   * in focus (px) and the aperture (blur, px, for every 100 px a layer stands from the focus; 0: everything sharp).
   */
  "camera.x": px(0, null, "gpu", only("container", "form")),
  "camera.y": px(0, null, "gpu", only("container", "form")),
  "camera.z": px(0, null, "gpu", only("container", "form")),
  "camera.focus": px(0, null, "paint", only("container", "form")),
  "camera.aperture": ranged(num(0, null, "paint", only("container", "form")), { min: 0, max: 50 }),
  /** Corner pin: "x0,y0,x1,y1,x2,y2,x3,y3", the layer's top left, top right, bottom right and bottom left corners in its parent's px. Empty: not pinned. */
  "transform.pin": str("", null, "gpu", VISUAL),
  /** Warp mesh: "cols,rows;x,y;x,y;...", control points of a cols x rows grid, row-major, in the layer's parent px. Empty: off. */
  "transform.mesh": str("", null, "gpu", VISUAL),
  "transform.skewX": deg(0, "transform", "gpu", VISUAL),
  "transform.skewY": deg(0, "transform", "gpu", VISUAL),
  /** The point a rotation, scale or skew turns about (CSS `transform-origin`). Supports 9 preset pins, custom pins and coordinate strings. */
  "transform.origin": str("center", "transform-origin", "paint", VISUAL),
  /** CSS motion path (`offset-path`); the layer travels along it as `transform` does. */
  /**
   * A path the layer travels along (Phase 86), in px from where the layer rests: its centre sits on the path. Used when
   * `motionPath.source` names no layer. The kernel turns the position on it into `transform.x` / `transform.y`
   * (`core/paths/pathFollow.ts`), so it is not written as CSS `offset-path`.
   */
  "transform.motionPath": { valueType: "pathData", default: "", css: null, compositing: "gpu", animatable: true, scope: VISUAL },
  /** The path layer this layer travels along (its id); the path is followed where it is drawn on the canvas. */
  "motionPath.source": typed(str("", null, "gpu", VISUAL)),
  /** How far along the path the layer is, 0 (the start) to 1 (the end), at constant speed. Keyframe it to travel. */
  "motionPath.progress": typed(num(0, null, "gpu", VISUAL)),
  /** Added to the progress: two layers on one path with different offsets follow each other. */
  "motionPath.offset": typed(num(0, null, "gpu", VISUAL)),
  /** The layer turns to face the way it is travelling. */
  "motionPath.autoRotate": typed(flag(false, "gpu", VISUAL)),
  /** Degrees added to the layer's rotation while it is on the path. */
  "motionPath.rotate": typed(deg(0, null, "gpu", VISUAL)),
  /**
   * Transform parent layer ID (Phase 73, After Effects pick-whip parenting independent of the DOM layer tree).
   * Note: Canonical authoritative storage is `layer.parentRef`. This property entry is maintained
   * as a derived read-only projection for property inspector / registry compatibility.
   */
  "transform.parent": str("", null, "none", VISUAL),

  // --- Appearance (CONVENTIONS §4.1 / §4.2) ---------------------------------
  "appearance.opacity": num(1, "opacity", "gpu", VISUAL),
  // --- Paint and effects (Phase 35): lists stored as JSON text, first entry on top; see `core/paint/paints.ts` ---
  /** The layer's fills: solid colours and linear, radial and conic gradients. When set it replaces the plain colour. */
  "paint.fills": typed(str("", null, "paint", only("container", "form", "generic", "button", "badge", "fab", "rectangle", "ellipse", "polygon", "star", "arrow", "text"))),
  /** Drop and inner shadows. */
  "paint.shadows": typed(str("", "box-shadow", "paint", VISUAL)),
  /** FigCraft port F7: blurs (uniform or progressive), noise, texture and glass, as a JSON list (`paint/effects.ts`). */
  "paint.effects": typed(str("", null, "paint", VISUAL)),
  /** Blur of what shows through the layer, in px. */
  "paint.backgroundBlur": ranged(px(0, "backdrop-filter", "paint", VISUAL), { min: 0, max: 200 }),
  "appearance.radius": px(0, "border-radius", "paint", VISUAL),
  "appearance.background.color": color("transparent", "background-color", "paint", VISUAL),
  "appearance.border.color": color("transparent", "border-color", "paint", VISUAL),
  "appearance.border.width": px(0, "border-width", "layout", VISUAL),
  "appearance.border.style": oneOf(["none", "solid", "dashed", "dotted"], "none", "border-style", "paint", VISUAL),
  /** CSS `border` shorthand, e.g. `1px solid #e2e8f0`. */
  "appearance.border": str("none", "border", "paint", VISUAL),
  "appearance.border.bottom": str("none", "border-bottom", "paint", VISUAL),
  "appearance.backdropFilter": str("none", "backdrop-filter", "paint", VISUAL),
  "appearance.blendMode": oneOf(null, "normal", "mix-blend-mode", "paint", VISUAL),
  "appearance.variant": oneOf(null, "primary", null, "paint", only("button", "badge")),
  "appearance.elevation": oneOf(["none", "sm", "md", "lg", "xl"], "none", null, "paint", VISUAL),
  "appearance.shadow": str("none", "box-shadow", "paint", VISUAL),
  "appearance.cursor": oneOf(null, "auto", "cursor", "none", VISUAL),
  "appearance.pointerEvents": oneOf(["auto", "none"], "auto", "pointer-events", "none", VISUAL),
  "appearance.userSelect": oneOf(["auto", "none", "text", "all"], "auto", "user-select", "none", VISUAL),
  "appearance.willChange": oneOf(["auto", "transform", "opacity"], "auto", "will-change", "none", VISUAL),
  /**
   * Kinetic composition (Phase 7.5 types, 88.1 runtime): a `helper` is logic-only —
   * never rendered in Preview or export, never focused or announced (grammar 6.17).
   */
  "render.role": typed(oneOf(["content", "helper", "adjustment"], "content", null, "none", VISUAL)),
  // --- Compositing (Phase 74): blend, isolation, adjustment and masks; drawn by `core/render/compositing.ts` ----------
  /** `isolate` makes the layer a group: what is inside blends only with itself, not with what is behind the group. */
  "appearance.isolation": typed(oneOf(["auto", "isolate"], "auto", "isolation", "paint", VISUAL)),
  /** Adjustment (a layer with `render.role: "adjustment"`, or any layer): filters applied to what is BEHIND the layer's box (CSS `backdrop-filter`). */
  "adjust.blur": ranged(px(0, null, "paint", VISUAL), { min: 0, max: 200 }),
  "adjust.brightness": ranged(num(1, null, "paint", VISUAL), { min: 0, max: 5 }),
  "adjust.contrast": ranged(num(1, null, "paint", VISUAL), { min: 0, max: 5 }),
  "adjust.saturate": ranged(num(1, null, "paint", VISUAL), { min: 0, max: 5 }),
  "adjust.hueRotate": deg(0, null, "paint", VISUAL),
  "adjust.grayscale": ranged(num(0, null, "paint", VISUAL), { min: 0, max: 1 }),
  "adjust.sepia": ranged(num(0, null, "paint", VISUAL), { min: 0, max: 1 }),
  "adjust.invert": ranged(num(0, null, "paint", VISUAL), { min: 0, max: 1 }),
  /**
   * A mask (the shape that decides what of the layer shows). `alpha`: the shape is the visible part; `luma`: how bright
   * the shape's colour is decides how much shows; `…Inverted`: everything but the shape. In layer pixels.
   */
  "mask.mode": typed(oneOf(["none", "alpha", "alphaInverted", "luma", "lumaInverted"], "none", null, "paint", VISUAL)),
  "mask.shape": typed(oneOf(["rect", "ellipse", "path"], "rect", null, "paint", VISUAL)),
  /** SVG path data in layer pixels, used when the shape is `path`. Animatable: the path morphs. */
  "mask.path": typed({ valueType: "pathData", default: "", css: null, compositing: "paint", animatable: true, scope: VISUAL }),
  /** The shape's box for `rect` and `ellipse`; a width or height of -1 (the default) means the layer's own, so 0 is a real zero and a shape can grow from nothing. */
  "mask.x": ranged(px(0, null, "paint", VISUAL), { min: -100000, max: 100000 }),
  "mask.y": ranged(px(0, null, "paint", VISUAL), { min: -100000, max: 100000 }),
  "mask.width": ranged(px(-1, null, "paint", VISUAL), { min: -1, max: 100000 }),
  "mask.height": ranged(px(-1, null, "paint", VISUAL), { min: -1, max: 100000 }),
  "mask.radius": ranged(px(0, null, "paint", VISUAL), { min: 0, max: 100000 }),
  /** Soft edge, in px. */
  "mask.feather": ranged(px(0, null, "paint", VISUAL), { min: 0, max: 200 }),
  /** Grows the shape by this many px all round. */
  "mask.expansion": ranged(px(0, null, "paint", VISUAL), { min: 0, max: 200 }),
  /** The shape's colour: for `luma` masks its brightness is how much shows (white all, black none). */
  "mask.fill": typed(color("#ffffff", null, "paint", VISUAL)),
  "mask.opacity": ranged(num(1, null, "paint", VISUAL), { min: 0, max: 1 }),
  /**
   * A track matte (After Effects): another layer is the mask. `matte.source` is that layer's id (a rectangle, ellipse or
   * any box on the same absolute-positioned canvas); its shape, position, scale and rotation, animated, become this
   * layer's mask (`core/geometry/matteShape.ts`). The source layer is hidden unless `matte.showSource` is on.
   */
  "matte.source": typed(str("", null, "paint", VISUAL)),
  "matte.mode": typed(oneOf(["none", "alpha", "alphaInverted", "luma", "lumaInverted"], "none", null, "paint", VISUAL)),
  "matte.showSource": typed(flag(false, "paint", VISUAL)),
  /** What a group was made for, so commands find it by this mark rather than by its name: `letters` (a text split into letters). */
  "group.role": oneOf(["none", "letters", "words", "lines"], "none", null, "none", only("container")),
  /** The text a letters, words or lines group was split from (Design track D12): what Re-detect puts back before it splits again. */
  "split.source": str("", null, "none", only("container")),
  "filter.blur": px(0, "filter", "paint", VISUAL),

  // --- Typography (CONVENTIONS §4.2) ----------------------------------------
  // The FAB has no typography section but its `color` tints its icon glyph; containers
  // and forms set text colour/alignment for the text they contain (CSS inheritance).
  "typography.color": color("#0f172a", "color", "paint", sectionPlus(["typography", "text_content"], ["fab", "container", "form"])),
  "typography.fontSize": px(16, "font-size", "layout", TYPOGRAPHY),
  "typography.fontSizeUnit": unitOf(TYPOGRAPHY),
  "typography.fontWeight": oneOf(null, "400", "font-weight", "layout", TYPOGRAPHY),
  "typography.fontFamily": str("Inter", "font-family", "layout", TYPOGRAPHY),
  /** Variable-font axes as `tag value, tag value` (Phase 38), drawn as `font-variation-settings`. */
  "typography.fontVariations": typed(str("", "font-variation-settings", "layout", TYPOGRAPHY)),
  "typography.fontStyle": oneOf(["normal", "italic"], "normal", "font-style", "layout", TYPOGRAPHY),
  "typography.letterSpacing": px(0, "letter-spacing", "layout", TYPOGRAPHY),
  "typography.letterSpacingUnit": unitOf(TYPOGRAPHY),
  "typography.lineHeight": num(1.4, "line-height", "layout", TYPOGRAPHY),
  "typography.lineHeightUnit": unitOf(TYPOGRAPHY),
  "typography.wordSpacing": px(0, "word-spacing", "layout", TYPOGRAPHY),
  "typography.wordSpacingUnit": unitOf(TYPOGRAPHY),
  "typography.textAlign": oneOf(["left", "center", "right", "justify"], "left", "text-align", "layout", sectionPlus(["typography", "text_content"], ["container", "form"])),
  "typography.textTransform": oneOf(["none", "uppercase", "lowercase", "capitalize"], "none", "text-transform", "layout", TYPOGRAPHY),
  "typography.textDecoration": oneOf(null, "none", "text-decoration-line", "paint", TYPOGRAPHY),
  "typography.textDecorationColor": color("currentColor", "text-decoration-color", "paint", TYPOGRAPHY),
  /** How the webfont shows while it loads (`font-display`): written with the font when the page is exported. */
  "typography.fontLoading": oneOf(["auto", "swap", "block", "fallback", "optional"], "swap", null, "none", TYPOGRAPHY),
  "typography.textOverflow": oneOf(["clip", "ellipsis"], "clip", "text-overflow", "paint", TYPOGRAPHY),
  "typography.whiteSpace": oneOf(null, "normal", "white-space", "layout", TYPOGRAPHY),
  "typography.format.bold": flag(false, "layout", TYPOGRAPHY),
  "typography.format.italic": flag(false, "layout", TYPOGRAPHY),
  "typography.format.underline": flag(false, "paint", TYPOGRAPHY),
  "typography.format.strike": flag(false, "paint", TYPOGRAPHY),
  "typography.format.code": flag(false, "layout", TYPOGRAPHY),
  "typography.split": oneOf(["none", "chars", "words", "lines"], "none", null, "layout", TYPOGRAPHY),
  // FigCraft port F8: how a decoration line looks, small caps, OpenType features
  "typography.decorationStyle": oneOf(["solid", "dotted", "wavy"], "solid", "text-decoration-style", "paint", TYPOGRAPHY),
  /** The decoration's thickness (px); 0 is the font's own. */
  "typography.decorationThickness": ranged(px(0, "text-decoration-thickness", "paint", TYPOGRAPHY), { min: 0, max: 100 }),
  /** How far below the baseline an underline sits (px); 0 is the font's own. */
  "typography.decorationOffset": ranged(px(0, "text-underline-offset", "paint", TYPOGRAPHY), { min: -100, max: 100 }),
  /** Whether underlines break where descenders cross them (`auto`, the browser's own, does). */
  "typography.decorationSkipInk": oneOf(["auto", "none"], "auto", "text-decoration-skip-ink", "paint", TYPOGRAPHY),
  "typography.smallCaps": flag(false, "layout", TYPOGRAPHY),
  /** OpenType feature toggles as JSON (`{"liga": false, "tnum": true}`), drawn as `font-feature-settings`. */
  "typography.fontFeatures": typed(str("", "font-feature-settings", "layout", TYPOGRAPHY)),
  // FigCraft port F8, text layers: paragraphs, lists, truncation, vertical alignment and trim, text on a path
  "typography.paragraphSpacing": ranged(px(0, null, "layout", only("text")), { min: 0, max: 1000 }),
  "typography.paragraphIndent": ranged(px(0, null, "layout", only("text")), { min: 0, max: 1000 }),
  "typography.list": oneOf(["none", "bulleted", "numbered"], "none", null, "layout", only("text")),
  /** Each paragraph's list settings as JSON (`[{"list":"numbered","indent":1}]`), when they differ from `typography.list`. */
  "typography.listParagraphs": typed(str("", null, "layout", only("text"))),
  "typography.listSpacing": ranged(px(0, null, "layout", only("text")), { min: 0, max: 1000 }),
  "typography.hangingList": flag(false, "layout", only("text")),
  "typography.hangingPunctuation": flag(false, "layout", only("text")),
  /** Lines shown before an ellipsis (0: as many as fit). */
  "typography.maxLines": ranged(num(0, null, "layout", only("text")), { min: 0, max: 1000 }),
  "typography.verticalAlign": oneOf(["top", "middle", "bottom"], "top", null, "layout", only("text")),
  "typography.leadingTrim": oneOf(["none", "capHeight"], "none", null, "layout", only("text")),
  /** Text on a path as JSON (`{"d": "M…", "start": 0, "flip": false}`, the path in the layer's own space). */
  /** Phase 125: text that fills a shape, as JSON (`{"d": "M…", "inset": 8}`, the outline in the text box's own space). */
  "text.shape": typed(str("", null, "layout", only("text"))),
  /** Phase 125: the text in columns (1 is none), with a gap between them. */
  "typography.columns": ranged(num(1, "column-count", "layout", only("text"), false), { min: 1, max: 8 }),
  "typography.columnGap": ranged(px(24, "column-gap", "layout", only("text")), { min: 0, max: 500 }),
  "typography.textPath": typed(str("", null, "layout", only("text"))),
  /**
   * Phase 124: where text on a path starts along it, in % of its length (it wins over the start stored with the path).
   * Animatable: the motion engine writes it as the CSS variable `--ll-text-path-start`, and the text follows.
   */
  "typography.textPathStart": ranged(num(0, "--ll-text-path-start", "paint", only("text")), { min: -100, max: 200 }),

  // --- Surfaces (ROADMAP S2–S6) ---------------------------------------------------
  /** Flat (a normal fill) or inflated: the layer is a surface with height, lit by a studio light, that dents when pressed. */
  "surface.mode": oneOf(["flat", "inflated"], "flat", null, "paint", SURFACE),
  /** How the resting shape is made: a cloth simulation (real creases and wrinkles; a moment to compute) or the quick membrane. */
  "surface.method": oneOf(["cloth", "quick"], "cloth", null, "paint", SURFACE),
  /** Extra material in the sheet (cloth): more is more wrinkles. */
  "surface.slack": ranged(num(0.06, null, "paint", SURFACE), { min: 0, max: 0.3 }),
  /** The seam stays put (a clean outline) or slides in as the air pulls it (a real foil pillow's pinched edge). */
  "surface.seam": oneOf(["fixed", "free"], "fixed", null, "paint", SURFACE),
  /** Cloth particle spacing, px: smaller is finer wrinkles and slower. */
  "surface.detail": ranged(px(4, null, "paint", SURFACE), { min: 2, max: 12 }),
  /** How hard the air pushes (cloth). */
  "surface.pressure": ranged(num(0.7, null, "paint", SURFACE), { min: 0.1, max: 1 }),
  /** Height of the highest point, px. */
  "surface.depth": ranged(px(22, null, "paint", SURFACE), { min: 0, max: 200 }),
  /** 0: a soft dome; 1: a full pillow with steep sides and a flat top. */
  "surface.fullness": ranged(num(0.6, null, "paint", SURFACE), { min: 0, max: 1 }),
  /** Foil (metallised film), plastic or satin; the colour is the layer's fill. */
  "surface.material": oneOf(["foil", "plastic", "satin"], "foil", null, "paint", SURFACE),
  "surface.gloss": ranged(num(0.4, null, "paint", SURFACE), { min: 0, max: 1 }),
  /** Folds from the corners where the surface runs short of material (S4). */
  "surface.creases": ranged(num(0.6, null, "paint", SURFACE), { min: 0, max: 1 }),
  "surface.creaseLength": ranged(px(70, null, "paint", SURFACE), { min: 0, max: 400 }),
  /** Short ridges across the edge (S4). */
  "surface.wrinkles": ranged(num(0.6, null, "paint", SURFACE), { min: 0, max: 1 }),
  "surface.wrinkleSize": ranged(px(12, null, "paint", SURFACE), { min: 2, max: 100 }),
  "surface.wrinkleLength": ranged(px(22, null, "paint", SURFACE), { min: 1, max: 200 }),
  /** Fine crumple over the whole surface. */
  "surface.crinkle": ranged(num(0.25, null, "paint", SURFACE), { min: 0, max: 1 }),
  "surface.seed": ranged(num(1, null, "paint", SURFACE, false), { min: 0, max: 1000000 }),
  /** Press physics (S6): how fast it springs back, how much it rings, how deep and wide a press goes. */
  "surface.stiffness": ranged(num(520, null, "paint", SURFACE), { min: 50, max: 3000 }),
  "surface.damping": ranged(num(0.35, null, "paint", SURFACE), { min: 0, max: 1 }),
  "surface.dentDepth": ranged(px(14, null, "paint", SURFACE), { min: 0, max: 200 }),
  "surface.dentSize": ranged(px(34, null, "paint", SURFACE), { min: 2, max: 400 }),
  "surface.volume": ranged(num(0.6, null, "paint", SURFACE), { min: 0, max: 1 }),
  "surface.give": ranged(num(0.02, null, "paint", SURFACE), { min: 0, max: 0.1 }),
  "surface.pressWrinkles": ranged(num(0.6, null, "paint", SURFACE), { min: 0, max: 1 }),
  /** Text on the surface (S5): drawn onto it; how much it bends with the slope and is pulled into a press. */
  "surface.drawContent": flag(true, "paint", only("container")),
  "surface.contentWarp": ranged(num(0.6, null, "paint", SURFACE), { min: 0, max: 4 }),
  "surface.contentPull": ranged(num(0.35, null, "paint", SURFACE), { min: 0, max: 2 }),

  // --- Content ---------------------------------------------------------------
  "content.text": str("", null, "layout", only("text", "svgText", "generic")),
  /** Styled runs over `content.text` (bold, italic, underline, strike, colour) as JSON; ignored unless they spell the text exactly (Phase 31). */
  "content.runs": typed(str("", null, "layout", only("text"))),
  /** How a text layer's box follows its text: auto-width (one line, grows), auto-height (fixed width, grows down) or fixed (Phase 31). */
  /** Extruded depth (standing letters): copies of the text drawn behind it, `text.depth` px deep. 0: none. Drawn by the renderer, so they follow the text's edits and animations. */
  "text.depth": ranged(px(0, null, "paint", only("text")), { min: 0, max: 400 }),
  /** How many copies make the depth (more: smoother sides). */
  "text.depthSteps": ranged(num(8, null, "paint", only("text"), false), { min: 1, max: 24 }),
  /** The colour of the depth; empty: the text colour, darkened. */
  "text.depthColor": str("", null, "paint", only("text")),
  /** A fill laid out on a larger box than the layer (a split letter keeps its part of the word's gradient): "x,y,w,h", the layer's offset inside that box and its size. */
  "paint.fillBox": str("", null, "paint", only("text")),
  "text.sizing": typed(oneOf(["fixed", "autoWidth", "autoHeight"], "fixed", null, "layout", only("text"))),
  // The FAB's label shows when it expands on hover (`button.expandOnHover`).
  "content.label": str("", null, "layout", only("button", "badge", "toggle", "fab")),
  "content.isRichText": flag(false, "layout", only("text")),
  "content.icon": str("plus", null, "layout", only("fab")),
  "content.iconName": str("Sparkles", null, "layout", only("icon")),
  /** Phase 126: the asset a layer was made from (an icon or a stock photo), where its source and licence are kept. */
  "asset.source": str("", null, "none", ALL),
  /** Count-up text (PRD §5.2): the displayed number, formatted by the fields below. */
  "content.counter.value": typed(num(0, null, "layout", only("text"))),
  "content.counter.decimals": ranged(num(0, null, "layout", only("text"), false), { min: 0, max: 6, integer: true }),
  "content.counter.prefix": typed(str("", null, "layout", only("text"))),
  "content.counter.suffix": typed(str("", null, "layout", only("text"))),
  "content.counter.separator": typed(oneOf(["none", "comma", "space", "locale"], "none", null, "layout", only("text"))),

  // --- Layout (flow and container) -------------------------------------------
  "layout.display": oneOf(["block", "flex", "grid", "inline", "inline-flex", "none"], "block", "display", "layout", LAYOUT),
  "layout.mode": oneOf(null, "stack", null, "layout", FLEX),
  "layout.flexDirection": oneOf(["row", "column", "row-reverse", "column-reverse"], "column", "flex-direction", "layout", FLEX),
  "layout.flexWrap": oneOf(["nowrap", "wrap", "wrap-reverse"], "nowrap", "flex-wrap", "layout", FLEX),
  "layout.justifyContent": oneOf(null, "flex-start", "justify-content", "layout", FLEX),
  /** Wrapped lines (FigCraft port F6): `auto` packs them where the cross alignment says, `space-between` spreads them. */
  "layout.alignContent": typed(oneOf(["auto", "space-between"], "auto", null, "layout", FLEX)),
  /** Whether the frame's own inside stroke takes up room in its auto layout, like padding (FigCraft port F6). */
  "layout.strokesIncluded": typed(flag(true, "layout", FLEX)),
  /** Canvas stacking: the first child paints on top instead of the last (FigCraft port F6). */
  "layout.reverseZ": typed(flag(false, "paint", FLEX)),
  "layout.alignItems": oneOf(null, "stretch", "align-items", "layout", FLEX),
  "layout.gap": px(0, "gap", "layout", FLEX),
  "layout.gapUnit": unitOf(FLEX),
  "layout.rowGap": px(0, "row-gap", "layout", FLEX),
  "layout.columnGap": px(0, "column-gap", "layout", FLEX),
  "layout.gridColumns": num(2, null, "layout", FLEX, false),
  "layout.gridRows": num(1, null, "layout", FLEX, false),
  "layout.gridTemplateColumns": str("", "grid-template-columns", "layout", FLEX),
  "layout.gridTemplateRows": str("", "grid-template-rows", "layout", FLEX),
  /** This container is an auto-layout frame (Phase 41): its children flow, and the editor offers stack controls. */
  "layout.auto": typed(flag(false, "layout", FLEX)),
  "layout.paddingTop": ranged(px(0, "padding-top", "layout", LAYOUT), { min: 0 }),
  "layout.paddingRight": ranged(px(0, "padding-right", "layout", LAYOUT), { min: 0 }),
  "layout.paddingBottom": ranged(px(0, "padding-bottom", "layout", LAYOUT), { min: 0 }),
  "layout.paddingLeft": ranged(px(0, "padding-left", "layout", LAYOUT), { min: 0 }),
  "layout.padding": px(0, "padding", "layout", LAYOUT),
  "layout.paddingX": px(0, "padding-inline", "layout", LAYOUT),
  "layout.paddingY": px(0, "padding-block", "layout", LAYOUT),
  "layout.margin": px(0, "margin", "layout", LAYOUT),
  "layout.marginTop": px(0, "margin-top", "layout", LAYOUT),
  "layout.marginBottom": px(0, "margin-bottom", "layout", LAYOUT),
  "layout.marginLeft": px(0, "margin-left", "layout", LAYOUT),
  "layout.marginRight": px(0, "margin-right", "layout", LAYOUT),
  "layout.alignSelf": oneOf(null, "auto", "align-self", "layout", LAYOUT),
  /** A grid child's horizontal place in its cell (FigCraft port F6); `layout.alignSelf` is the vertical one. Empty follows the grid. */
  "layout.justifySelf": typed(oneOf(["", "start", "center", "end", "stretch"], "", "justify-self", "layout", LAYOUT)),
  "layout.flex": str("", "flex", "layout", LAYOUT),
  /** How a free layer follows its frame when the frame is resized (Phase 42); the editor applies it at the resize. */
  /** A top-level frame whose width follows the breakpoint being viewed (Phase 43). */
  "breakpoints.responsive": typed(flag(false, "layout", only("container"))),
  /** The frame's free layers reflow by themselves at narrower breakpoints (a frame opened through a device view). See core/breakpoints/adaptLayout.ts. */
  "breakpoints.adapt": flag(false, "layout", only("container")),
  "constraints.horizontal": typed(oneOf(["left", "right", "leftRight", "center", "scale"], "left", null, "layout", LAYOUT)),
  "constraints.vertical": typed(oneOf(["top", "bottom", "topBottom", "center", "scale"], "top", null, "layout", LAYOUT)),
  /** A child's cell in a grid container (Phase 42): 1-based start (0 = auto) and how many tracks it spans. */
  "layout.gridColumnStart": ranged(num(0, "grid-column-start", "layout", LAYOUT, false), { min: 0, max: 200 }),
  "layout.gridColumnSpan": ranged(num(1, null, "layout", LAYOUT, false), { min: 1, max: 200 }),
  "layout.gridRowStart": ranged(num(0, "grid-row-start", "layout", LAYOUT, false), { min: 0, max: 200 }),
  "layout.gridRowSpan": ranged(num(1, null, "layout", LAYOUT, false), { min: 1, max: 200 }),
  "layout.flexGrow": num(0, "flex-grow", "layout", LAYOUT, false),
  "layout.flexShrink": num(1, "flex-shrink", "layout", LAYOUT, false),
  "layout.position": oneOf(["static", "relative", "absolute", "fixed", "sticky"], "static", "position", "layout", LAYOUT),
  "layout.top": px(0, "top", "layout", LAYOUT),
  "layout.right": px(0, "right", "layout", LAYOUT),
  "layout.bottom": px(0, "bottom", "layout", LAYOUT),
  "layout.left": px(0, "left", "layout", LAYOUT),
  "layout.zIndex": num(0, "z-index", "paint", LAYOUT, false),
  "layout.minWidth": px(0, "min-width", "layout", LAYOUT),
  "layout.maxWidth": px(0, "max-width", "layout", LAYOUT),
  "layout.minHeight": px(0, "min-height", "layout", LAYOUT),
  "layout.maxHeight": px(0, "max-height", "layout", LAYOUT),
  "layout.overflowX": oneOf(["visible", "hidden", "scroll", "auto"], "visible", "overflow-x", "paint", LAYOUT),
  "layout.overflowY": oneOf(["visible", "hidden", "scroll", "auto"], "visible", "overflow-y", "paint", LAYOUT),
  "layout.boxSizing": oneOf(["border-box", "content-box"], "border-box", "box-sizing", "layout", LAYOUT),

  // --- Interaction & accessibility -------------------------------------------
  "interaction.disabled": flag(false, "paint", INTERACTIVE),
  "a11y.label": str("", null, "none", ALL),
  "a11y.role": str("", null, "none", ALL),
  /** Left out of what assistive technology reads (`aria-hidden`): a piece of a split text, whose group carries the text. */
  "a11y.hidden": flag(false, "none", ALL),
  /** Explicit semantic tag for export (overrides the archetype's inferred tag). */
  "export.tag": str("", null, "none", ALL),
  /** Repeater (Design track D8): copies of a layer, each stepped. Copy 0 is the layer; see `core/render/repeater.ts`. Absolute layers only. */
  "repeat.count": ranged(num(1, null, "paint", VISUAL, false), { min: 1, max: 500, integer: true }),
  "repeat.x": px(0, null, "paint", VISUAL, false),
  "repeat.y": px(0, null, "paint", VISUAL, false),
  "repeat.rotate": deg(0, null, "paint", VISUAL),
  "repeat.scale": ranged(num(1, null, "paint", VISUAL, false), { min: 0, max: 10 }),
  "repeat.opacity": ranged(num(1, null, "paint", VISUAL, false), { min: 0, max: 1 }),
  /** Seconds each copy of a repeated or cloned layer runs behind the one before, when the layer is animated (0: together). */
  "copy.delay": ranged(num(0, null, "paint", VISUAL, false), { min: -10, max: 10 }),
  /** Speed effects (Design track D18): squash and stretch, lean and blur from how fast the layer moves; see `core/kernel/speedEffects.ts`. */
  "speed.stretch": ranged(num(0, null, "paint", VISUAL, false), { min: 0, max: 5 }),
  "speed.lean": ranged(num(0, null, "paint", VISUAL, false), { min: -60, max: 60 }),
  "speed.blur": ranged(num(0, null, "paint", VISUAL, false), { min: 0, max: 0.2 }),
  "speed.ref": ranged(num(1200, null, "paint", VISUAL, false), { min: 1, max: 20000 }),
  /** Smooth scrolling of the exported page (Design track D14): seconds to catch up with the wheel; 0 is the browser's own. Set on a page frame. */
  /** Text motion (Design track D12): what a text shows as `text.fxProgress` goes 0 to 1; see `core/text/textFx.ts`. */
  "text.fx": oneOf(["off", "scramble", "typewriter", "rotate", "countup"], "off", null, "none", TEXT_ONLY),
  "text.fxProgress": ranged(num(1, null, "none", TEXT_ONLY, true), { min: 0, max: 1 }),
  "text.fxSeed": ranged(num(0, null, "none", TEXT_ONLY, false), { min: 0, max: 100000, integer: true }),
  "text.fxCaret": flag(false, "none", TEXT_ONLY),
  "text.fxWords": str("", null, "none", TEXT_ONLY),
  "text.fxDecimals": ranged(num(0, null, "none", TEXT_ONLY, false), { min: 0, max: 8, integer: true }),
  /** Variable-font axis animation (Design track D12): the axis tag (wght, wdth, slnt, opsz) and its value. */
  /** Gradient sheen (Design track D12): a band of light crossing the text, 0 to 1; below 0 is off. */
  "text.sheen": ranged(num(-1, null, "none", TEXT_ONLY, true), { min: -1, max: 1 }),
  "text.sheenColor": str("#ffffff", null, "none", TEXT_ONLY),
  "text.axis": str("", null, "none", TEXT_ONLY),
  "text.axisValue": ranged(num(400, null, "none", TEXT_ONLY, true), { min: -1000, max: 1000 }),
  "scroll.smooth": ranged(num(0, null, "none", ALL, false), { min: 0, max: 2 }),
  /** Cloner (Design track D9): copies as a grid, a ring, or filling the parent; see `core/render/cloner.ts`. Absolute layers only. */
  "clone.mode": oneOf(["off", "grid", "radial", "fill"], "off", null, "paint", VISUAL),
  "clone.cols": ranged(num(3, null, "paint", VISUAL, false), { min: 1, max: 200, integer: true }),
  "clone.rows": ranged(num(3, null, "paint", VISUAL, false), { min: 1, max: 200, integer: true }),
  "clone.gapX": px(10, null, "paint", VISUAL, false),
  "clone.gapY": px(10, null, "paint", VISUAL, false),
  "clone.count": ranged(num(8, null, "paint", VISUAL, false), { min: 1, max: 5000, integer: true }),
  "clone.radius": ranged(px(100, null, "paint", VISUAL, false), { min: 0 }),
  "clone.start": deg(0, null, "paint", VISUAL),
  "clone.faceOut": flag(false, "paint", VISUAL),
  /** Effector (Design track D10): varies each copy of a repeater or cloner by a field; see `core/render/effector.ts`. */
  "effector.mode": oneOf(["off", "index", "noise", "pointer", "scroll"], "off", null, "paint", VISUAL),
  "effector.scale": ranged(num(1, null, "paint", VISUAL, false), { min: 0, max: 20 }),
  "effector.fade": ranged(num(1, null, "paint", VISUAL, false), { min: 0, max: 1 }),
  "effector.offsetX": px(0, null, "paint", VISUAL, false),
  "effector.offsetY": px(0, null, "paint", VISUAL, false),
  "effector.radius": ranged(px(200, null, "paint", VISUAL, false), { min: 1 }),
  "effector.falloff": oneOf(["linear", "smoothstep", "gaussian", "inverse-square"], "smoothstep", null, "paint", VISUAL),
  "effector.seed": ranged(num(1, null, "paint", VISUAL, false), { integer: true }),
  "effector.hue": deg(0, null, "paint", VISUAL),
  "effector.spread": ranged(num(3, null, "paint", VISUAL, false), { min: 0.5, max: 200 }),
  /** Style code (Design track D3): CSS declarations written for this layer that are not a control, kept as written; see `core/style/styleCode.ts`. */
  "style.custom": typed(str("", null, "paint", ALL)),
  /** Behaviour code: a script for this layer, run in the export preview and the exported page and never in the editor; see `core/export/runtime/behaviour.ts`. */
  "code.js": typed(str("", null, "none", ALL)),

  // --- Button & FAB states (button_states) -----------------------------------
  "button.type": oneOf(["button", "submit", "reset"], "button", null, "none", only("button")),
  "button.size": px(56, "width", "layout", BUTTON),
  "button.hoverBgColor": color("#174f43", "background-color", "paint", BUTTON),
  "button.activeBgColor": color("#123f36", "background-color", "paint", BUTTON),
  "button.focusRingColor": color("#2dd4bf", "outline-color", "paint", BUTTON),
  "button.focusRingWidth": px(2, "outline-width", "paint", BUTTON),
  "button.disabledOpacity": num(0.5, "opacity", "gpu", BUTTON),
  "button.rippleEnabled": flag(false, "none", BUTTON),
  "button.rippleDuration": { valueType: "number", unit: "s", default: 0.6, css: null, compositing: "none", animatable: false, scope: BUTTON },
  "button.rippleOrigin": oneOf(["pointer", "center"], "pointer", null, "none", BUTTON),
  "button.isLoading": flag(false, "layout", BUTTON),
  "button.loadingLabel": str("Loading…", null, "layout", BUTTON),
  "button.spinnerType": oneOf(null, "ring", null, "paint", BUTTON),
  "button.spinnerColor": color("currentColor", null, "paint", BUTTON),
  "button.disableWhileLoading": flag(true, "none", BUTTON),
  "button.expandOnHover": flag(false, "layout", BUTTON),

  // --- Toggle (toggle_states) -------------------------------------------------
  "toggle.checked": flag(false, "paint", only("toggle")),
  "toggle.activeColor": color("#206859", "background-color", "paint", only("toggle")),
  "toggle.inactiveColor": color("#e2e8f0", "background-color", "paint", only("toggle")),
  "toggle.size": oneOf(["sm", "md", "lg"], "md", null, "layout", only("toggle")),

  // --- Input & form (input_validation) ---------------------------------------
  "input.type": oneOf(null, "text", null, "none", only("input")),
  "input.placeholder": str("", null, "paint", only("input")),
  "input.value": str("", null, "paint", only("input")),
  "input.required": flag(false, "none", only("input", "form")),
  "input.readOnly": flag(false, "none", only("input")),
  "input.pattern": str("", null, "none", only("input")),
  "input.errorMessage": str("", null, "layout", only("input", "form")),

  // --- Media: image (CONVENTIONS §4.3) ----------------------------------------
  "media.src": held(str("", null, "paint", IMAGE)),
  "media.fallbackSrc": str("", null, "none", IMAGE),
  "media.alt": str("", null, "none", IMAGE),
  /** Image sequence (Design track D13): the picture is a sheet of frames, `cols` x `rows`; `frame` picks one (drive it by scroll, the pointer or time). 0 columns: an ordinary picture. */
  "sequence.cols": ranged(num(0, null, "paint", IMAGE, false), { min: 0, max: 64, integer: true }),
  "sequence.rows": ranged(num(0, null, "paint", IMAGE, false), { min: 0, max: 64, integer: true }),
  /** How many frames the sheet holds (the last row may be short); 0: all cols x rows. */
  "sequence.frames": ranged(num(0, null, "paint", IMAGE, false), { min: 0, max: 4096, integer: true }),
  "sequence.frame": ranged(num(0, null, "paint", IMAGE, true), { min: 0, max: 4095 }),
  /** Where a piece cut from a picture belongs, "x,y" in its parent's px: a piece dragged close to it snaps back there. */
  "media.cutHome": str("", null, "none", IMAGE),
  "media.objectFit": held(oneOf(["cover", "contain", "fill", "none", "scale-down"], "cover", "object-fit", "paint", IMAGE)),
  "media.objectPosition": str("center", "object-position", "paint", IMAGE),
  "media.aspectRatio": str("auto", "aspect-ratio", "layout", IMAGE),
  "media.loadingMode": oneOf(["lazy", "eager"], "lazy", null, "none", IMAGE),
  "media.placeholder": oneOf(["none", "blur", "color"], "none", null, "paint", IMAGE),
  "media.focalPoint.x": num(50, "object-position", "paint", IMAGE),
  "media.focalPoint.y": num(50, "object-position", "paint", IMAGE),
  "media.filter.grayscale": num(0, "filter", "paint", IMAGE),
  "media.filter.blur": px(0, "filter", "paint", IMAGE),
  "media.filter.brightness": num(1, "filter", "paint", IMAGE),
  "media.filter.contrast": num(1, "filter", "paint", IMAGE),
  "media.filter.saturate": num(1, "filter", "paint", IMAGE),
  /** Phase 122: FigCraft's seven adjustments (each -1..1) as JSON, drawn by an SVG filter; the file is never changed. */
  "media.adjust": typed(str("", null, "paint", IMAGE)),
  /** Phase 122: a curve, a gradient map (duotone), sharpen, blur and "show original" as JSON (`paint/imageLook.ts`). */
  "media.look": typed(str("", null, "paint", IMAGE)),
  "media.clipPath": { valueType: "clipPath", default: "none", css: "clip-path", compositing: "paint", animatable: true, scope: IMAGE },
  "media.overlay.color": color("#000000", "background-color", "paint", IMAGE),
  "media.overlay.opacity": num(0, "opacity", "gpu", IMAGE),
  "media.overlay.blendMode": oneOf(null, "normal", "mix-blend-mode", "paint", IMAGE),

  // --- SVG / icon (CONVENTIONS §4.3) ------------------------------------------
  "svg.path": { valueType: "pathData", default: "", css: "d", compositing: "paint", animatable: true, scope: only("icon", "svgPath") },
  "svg.size": px(24, "width", "layout", only("icon")),
  "svg.stroke": color("currentColor", "stroke", "paint", SVG_STROKED),
  "svg.strokeWidth": px(2, "stroke-width", "paint", SVG_STROKED),
  "svg.fill": color("none", "fill", "paint", SVG_STROKED),
  "svg.strokeDasharray": str("none", "stroke-dasharray", "paint", SVG_STROKED),
  "svg.strokeDashoffset": num(0, "stroke-dashoffset", "paint", SVG_STROKED),
  /** The drawn path as nodes with handles, times and pressures, JSON (Phase 39); `svg.path` is what is drawn, this is what is edited and replayed. */
  "svg.nodes": typed(str("", null, "paint", only("svgPath"))),
  /**
   * A vector network (FigCraft port F4, `core/paths/vectorNetwork.ts`), JSON in the same 200 × 200 space as `svg.path`:
   * points joined by any number of segments, filled by regions. When set it is what the layer draws; a Phase 40 path
   * edit drops it.
   */
  "svg.network": typed(str("", null, "paint", only("svgPath"))),
  /** How overlapping parts of one path are filled; the boolean operations make compound paths that need `evenodd` (Phase 40). */
  "svg.fillRule": typed(oneOf(["nonzero", "evenodd"], "nonzero", "fill-rule", "paint", only("svgPath"))),
  "svg.href": str("", null, "paint", only("svgUse")),
  /** SVG code: the drawing written as SVG markup, cleaned like an imported file; it draws in the page, so it takes the page's fonts and the layer's colour. See `core/render/svgCode.tsx`. */
  "svg.code": typed(str("", null, "paint", only("svgGroup"))),
  "svg.viewBox": str("0 0 24 24", null, "layout", only("icon", "svgGroup")),
  "svg.filter.gaussianBlur": num(0, "filter", "paint", SVG_STROKED),
  "svg.filter.colorMatrix": str("", "filter", "paint", SVG_STROKED),
  "svg.filter.displacementScale": num(0, "filter", "paint", SVG_STROKED),
  "svg.strokeLinecap": typed(oneOf(["butt", "round", "square"], "butt", "stroke-linecap", "paint", SVG_STROKED)),
  "svg.strokeLinejoin": typed(oneOf(["miter", "round", "bevel"], "miter", "stroke-linejoin", "paint", SVG_STROKED)),

  // --- Path morph and stroke drawing (Phase 85) ---------------------------------
  // How a keyframed `svg.path` morphs (`core/paths/morphMatch.ts`), and how much of the stroke is drawn
  // (`core/paths/strokeDraw.ts`). None has a CSS property of its own: the render definition and the engine make the
  // path data and the dashes from them.
  /** `auto` picks the start point and direction that move the points least; `order` morphs the paths as written. */
  "morph.match": typed(oneOf(["auto", "order"], "auto", null, "paint", PATH_DRAWN)),
  /** Moves the second path's start point on by this many points, after the automatic choice (closed paths). */
  "morph.startOffset": ranged(num(0, null, "paint", PATH_DRAWN, false), { min: -256, max: 256, integer: true }),
  /** Flips the second path's direction, after the automatic choice. */
  "morph.reverse": typed(flag(false, "paint", PATH_DRAWN)),
  /** The part of the stroke that is drawn, 0 to 1 along its length (After Effects' Trim Paths). */
  "draw.start": ranged(num(0, null, "paint", PATH_DRAWN), { min: 0, max: 1 }),
  "draw.end": ranged(num(1, null, "paint", PATH_DRAWN), { min: 0, max: 1 }),
  /** Slides the drawn part along the path, in turns: 1 is once round. */
  "draw.offset": typed(num(0, null, "paint", PATH_DRAWN)),
  /** Draws from the path's other end. */
  "draw.reverse": typed(flag(false, "paint", PATH_DRAWN)),
  /** With several sub-paths: 0 draws them together, 1 one after another. */
  "draw.stagger": ranged(num(0, null, "paint", PATH_DRAWN, false), { min: 0, max: 1 }),

  // --- Parametric shapes (Phase 7.6) -------------------------------------------
  // Geometry is the layer's frame; these are the shape's own parameters. Fill,
  // stroke and dash are the `svg.*` paths above. Render definitions: Phase 48.
  "shape.cornerRadius": ranged(px(0, "rx", "paint", only("rectangle")), { min: 0 }),
  "shape.cornerRadius.topLeft": ranged(px(0, null, "paint", only("rectangle")), { min: 0 }),
  "shape.cornerRadius.topRight": ranged(px(0, null, "paint", only("rectangle")), { min: 0 }),
  "shape.cornerRadius.bottomRight": ranged(px(0, null, "paint", only("rectangle")), { min: 0 }),
  "shape.cornerRadius.bottomLeft": ranged(px(0, null, "paint", only("rectangle")), { min: 0 }),
  /** Polygon side count. Changing it re-topologises the path, so it holds. */
  "shape.sides": held(ranged(num(6, null, "paint", only("polygon"), false), { min: 3, max: 64, integer: true })),
  "shape.points": held(ranged(num(5, null, "paint", only("star"), false), { min: 3, max: 64, integer: true })),
  /** Star inner radius as a fraction of the outer radius. */
  "shape.innerRadius": ranged(num(0.5, null, "paint", only("star")), { min: 0, max: 1 }),
  /** Corner rounding of polygon and star vertices. */
  "shape.vertexRadius": ranged(px(0, null, "paint", only("polygon", "star")), { min: 0 }),
  /** Corner smoothing, 0 to 1: the continuous-curvature corner (0.6 is the iOS look). FigCraft port F1 (`core/geometry/shapes.ts`). */
  "shape.cornerSmoothing": ranged(num(0, null, "paint", only("rectangle", "polygon", "star")), { min: 0, max: 1 }),
  /** The modifier stack (Phases 109–110): an ordered JSON list of { id, type, on, params }; see core/paths/modifiers.ts. */
  "shape.modifiers": typed(str("", null, "paint", only("rectangle", "ellipse", "polygon", "star", "svgPath", "line"))),
  /** How corners are shaped (Phase 107): round (with smoothing), cut, scoop or inverted (a square notch). */
  "shape.cornerStyle": typed(oneOf(["round", "cut", "scoop", "inverted"], "round", null, "paint", only("rectangle", "polygon", "star"))),
  /** Ellipse arcs, pies and rings (FigCraft port F1): where the arc starts, clockwise from 3 o'clock, and how far it sweeps. */
  "shape.arcStart": ranged(deg(0, null, "paint", only("ellipse")), { min: -360, max: 360 }),
  "shape.arcSweep": ranged(deg(360, null, "paint", only("ellipse")), { min: -360, max: 360 }),
  /** A ring's hole, as a fraction of the ellipse (0 is a solid pie or ellipse). */
  "shape.arcInnerRatio": ranged(num(0, null, "paint", only("ellipse")), { min: 0, max: 1 }),
  /**
   * Line, arrow and path ends. A line runs across its frame's width at mid-height; rotate the frame to angle it.
   * FigCraft port F3 adds round, the five arrowheads and draws them; `arrow`, `triangle` and `circle` are the older
   * names of line arrow, triangle arrow and circle, still read.
   */
  "shape.startCap": typed(oneOf(CAP_OPTIONS, "none", null, "paint", only("line", "arrow", "svgPath"))),
  "shape.endCap": typed(oneOf(CAP_OPTIONS, "none", null, "paint", only("line", "arrow", "svgPath"))),

  // --- Strokes (FigCraft port F3, `core/paths/strokes.ts`) -------------------------
  /** Where the stroke sits: inside the edge, centred on it, or outside. Unset keeps each archetype's older drawing. */
  "stroke.align": typed(oneOf(["inside", "center", "outside"], "inside", null, "paint", VISUAL)),
  /** Per-side weights, "top right bottom left" in px (rectangles and frames). Empty: one weight all round. */
  "stroke.sides": typed(str("", null, "paint", only("rectangle", "container", "form", "button", "badge", "fab", "generic"))),
  /** Variable width: JSON points `[{t, scale, bias?}]` along the path (see `parseWidthProfile`). Empty: uniform. */
  "stroke.widthProfile": typed(str("", null, "paint", only("line", "svgPath", "rectangle", "ellipse", "polygon", "star"))),
  /** A brush the stroke is drawn with (FigCraft port F3), as JSON: `{ "preset": "taper" | "dots" | …, spacing, sizeJitter, rotationJitter, scatter, seed }`. */
  "stroke.brush": typed(str("", null, "paint", only("line", "svgPath", "rectangle", "ellipse", "polygon", "star"))),
  /** Corners sharper than this ratio bevel instead of mitring (default 4, about 29°). */
  "stroke.miterLimit": ranged(num(4, "stroke-miterlimit", "paint", SVG_STROKED), { min: 1, max: 100 }),
  /** More than one stroke: a list of paints like `paint.fills`, first on top. When set it replaces the plain stroke colour. */
  "paint.strokes": typed(str("", null, "paint", only("rectangle", "ellipse", "polygon", "star", "line", "svgPath", "text"))),
  "shape.headLength": ranged(px(16, null, "paint", only("arrow")), { min: 0 }),
  "shape.headWidth": ranged(px(16, null, "paint", only("arrow")), { min: 0 }),
  "shape.shaftWidth": ranged(px(4, null, "paint", only("arrow")), { min: 0 }),

  // --- Divider (CONVENTIONS §4.4) ---------------------------------------------
  "divider.orientation": oneOf(["horizontal", "vertical"], "horizontal", null, "layout", only("divider")),
  "divider.length": num(100, "width", "layout", only("divider")),
  "divider.thickness": px(1, "height", "layout", only("divider")),
  "divider.style": oneOf(["solid", "dashed", "dotted", "gradient"], "solid", "border-style", "paint", only("divider")),
  "divider.color": color("#e2e8f0", "background-color", "paint", only("divider")),
  "divider.capStyle": oneOf(["butt", "round", "square"], "round", "stroke-linecap", "paint", only("divider")),
  "divider.strokeDashoffset": num(0, "stroke-dashoffset", "paint", only("divider")),
  "divider.gradient.angle": deg(90, "background-image", "paint", only("divider")),

  // --- Background (CONVENTIONS §4.4) ------------------------------------------
  "background.type": oneOf(["solid", "gradient", "image", "pattern", "noise"], "solid", null, "paint", only("background")),
  "background.color": color("#0f172a", "background-color", "paint", only("background")),
  "background.gradient.stops": { valueType: "gradientStops", default: [], css: "background-image", compositing: "paint", animatable: false, scope: only("background") },
  "background.gradient.angle": deg(135, "background-image", "paint", only("background")),
  "background.gradient.stopOffset": num(0, "background-image", "paint", only("background")),
  "background.gradient.stopColor": color("#0f172a", "background-image", "paint", only("background")),
  "background.parallax.speed": num(0, null, "gpu", only("background")),
  "background.blendMode": held(oneOf(null, "normal", "mix-blend-mode", "paint", only("background"))),
  "background.noise.opacity": num(0, "opacity", "paint", only("background")),
  "background.pattern": str("none", "background-image", "paint", only("background")),

  // --- 3D scene -----------------------------------------------------------------
  "scene3d.position": { valueType: "vector3", default: [0, 0, 0], css: null, compositing: "gpu", animatable: true, scope: SCENE3D },
  "scene3d.rotation": { valueType: "quaternion", default: [0, 0, 0, 1], css: null, compositing: "gpu", animatable: true, scope: SCENE3D },
  "scene3d.scale": { valueType: "vector3", default: [1, 1, 1], css: null, compositing: "gpu", animatable: true, scope: SCENE3D },
  "scene3d.visible": flag(true, "gpu", SCENE3D),
  "scene3d.castShadow": flag(true, "gpu", OBJECT3D),
  "scene3d.receiveShadow": flag(true, "gpu", OBJECT3D),
  "scene3d.geometry": { valueType: "object", default: { type: "box", dimensions: [1, 1, 1] }, css: null, compositing: "gpu", animatable: false, scope: OBJECT3D },
  "scene3d.material.color": color("#4f46e5", null, "gpu", OBJECT3D),
  "scene3d.material.roughness": num(0.4, null, "gpu", OBJECT3D),
  "scene3d.material.metalness": num(0.2, null, "gpu", OBJECT3D),
  "scene3d.material.emissive": color("#000000", null, "gpu", OBJECT3D),
  "scene3d.material.emissiveIntensity": num(0, null, "gpu", OBJECT3D),
  "scene3d.material.wireframe": flag(false, "gpu", OBJECT3D),
  "scene3d.material.transparent": flag(false, "gpu", OBJECT3D),
  "scene3d.material.opacity": num(1, null, "gpu", OBJECT3D),
  "scene3d.camera.projection": oneOf(["perspective", "orthographic"], "perspective", null, "gpu", CAMERA3D),
  "scene3d.camera.fov": num(60, null, "gpu", CAMERA3D),
  "scene3d.camera.near": num(0.1, null, "gpu", CAMERA3D),
  "scene3d.camera.far": num(1000, null, "gpu", CAMERA3D),
  "scene3d.camera.aspect": num(16 / 9, null, "gpu", CAMERA3D),
  "scene3d.camera.lookAt": { valueType: "vector3", default: [0, 0, 0], css: null, compositing: "gpu", animatable: true, scope: CAMERA3D },
  "scene3d.light.type": oneOf(["directional", "point", "spot", "ambient", "hemisphere"], "directional", null, "gpu", LIGHT3D),
  "scene3d.light.color": color("#ffffff", null, "gpu", LIGHT3D),
  "scene3d.light.intensity": num(1, null, "gpu", LIGHT3D),
  "scene3d.light.castShadow": flag(true, "gpu", LIGHT3D),
  "scene3d.light.distance": num(0, null, "gpu", LIGHT3D),
  "scene3d.light.decay": num(1, null, "gpu", LIGHT3D),
  /** Scene layer archetype (ROADMAP_3D Phase 3D-007): points at a 3D scene id */
  "scene": typed(str("", null, "none", only("scene3d"))),

  // --- Editor metadata stored on layers ------------------------------------------
  "motion.attachedSampleId": str("", null, "none", ALL),
  "motion.trigger": str("", null, "none", ALL),
  /** Motion per breakpoint (Phase 88, `core/breakpoints/breakpointMotion.ts`): whether the layer's clips play, how slow, how far, and whether its loops run. Overridden at a breakpoint like any property. */
  "motion.plays": typed(flag(true, "none", ALL)),
  "motion.timeScale": typed(ranged(num(1, null, "none", ALL, false), { min: 0.1, max: 10 })),
  "motion.distance": typed(ranged(num(1, null, "none", ALL, false), { min: 0, max: 4 })),
  "motion.loops": typed(flag(true, "none", ALL)),
  /** Reduced motion (Phase 93): `auto` keeps fades and drops movement, `full` plays as written, `off` doesn't play. */
  "motion.reduced": typed(oneOf(["auto", "full", "off"], "auto", null, "none", ALL)),
  /** Motion blur (Phase 75), when the layer's motion blur switch is on: the shutter angle in degrees (180 is half a frame's time open, After Effects' default). */
  "motion.shutterAngle": ranged(num(180, null, "paint", VISUAL), { min: 1, max: 720 }),
  /** Logic Blueprint graph this layer's events run (After-track; read by the dependency graph). */
  "logic.blueprintGraphId": str("", null, "none", ALL),
} satisfies Record<string, Def>;

/** Every canonical property path, as a type: readers index props with these. */
export type PropertyPath = keyof typeof DEFS;

export const PROPERTY_REGISTRY: Readonly<Record<string, PropertyDefinition>> = Object.fromEntries(
  Object.entries({ ...(DEFS as Record<string, Def>), ...fxSlotDefs(), ...linkSlotDefs(), ...exprSlotDefs(), ...transitionDefs() }).map(([path, { scope, ...def }]) => [
    path,
    { path, ...def, interpolation: INTERPOLATION_BY_TYPE[def.valueType], archetypes: resolveScope(scope) },
  ])
);

export const PROPERTY_PATHS: readonly string[] = Object.keys(PROPERTY_REGISTRY);

// ---------------------------------------------------------------------------
// Legacy aliases (v2 prop keys + track dialects → canonical)
// ---------------------------------------------------------------------------

export interface LegacyAlias {
  /** Canonical path for archetypes not listed in `byArchetype`. */
  to?: string;
  byArchetype?: Partial<Record<ArchetypeId, string>>;
  /**
   * The legacy value is an object whose keys become sub-paths of the target
   * (`filter: { blur }` on an image → `media.filter.blur`).
   */
  split?: boolean;
  /** Multiply numeric values by this on migration, per archetype (image opacity was 0–100). */
  scaleByArchetype?: Partial<Record<ArchetypeId, number>>;
}

const TEXT_COLOR_OWNERS: Partial<Record<ArchetypeId, string>> = {
  divider: "divider.color",
  background: "background.color",
  light3D: "scene3d.light.color",
  icon: "svg.stroke",
};

export const LEGACY_ALIASES: Readonly<Record<string, LegacyAlias>> = {
  // Track dialect (presets) — the §4.1 row 4 scrub bug
  "transform.translateX": { to: "transform.x" },
  "transform.translateY": { to: "transform.y" },
  "transform.translateZ": { to: "transform.z" },
  "transform.rotateZ": { to: "transform.rotate" },
  opacity: { to: "appearance.opacity", scaleByArchetype: { image: 0.01 } },

  // Flat v2 prop keys
  backgroundColor: { to: "appearance.background.color" },
  borderRadius: { to: "appearance.radius" },
  borderColor: { to: "appearance.border.color" },
  borderWidth: { to: "appearance.border.width" },
  border: { to: "appearance.border" },
  borderBottom: { to: "appearance.border.bottom" },
  boxShadow: { to: "appearance.shadow" },
  shadow: { to: "appearance.shadow" },
  blur: { to: "filter.blur", byArchetype: { image: "media.filter.blur" } },
  backdropFilter: { to: "appearance.backdropFilter" },
  marginTop: { to: "layout.marginTop" },
  marginBottom: { to: "layout.marginBottom" },
  alignSelf: { to: "layout.alignSelf" },
  flex: { to: "layout.flex" },
  styleType: { to: "divider.style" },
  color: { to: "typography.color", byArchetype: TEXT_COLOR_OWNERS },
  blendMode: { to: "appearance.blendMode", byArchetype: { background: "background.blendMode" } },
  variant: { to: "appearance.variant" },
  elevation: { to: "appearance.elevation" },
  cursor: { to: "appearance.cursor" },
  pointerEvents: { to: "appearance.pointerEvents" },
  userSelect: { to: "appearance.userSelect" },
  willChange: { to: "appearance.willChange" },

  fontSize: { to: "typography.fontSize" },
  fontSizeUnit: { to: "typography.fontSizeUnit" },
  fontWeight: { to: "typography.fontWeight" },
  fontFamily: { to: "typography.fontFamily" },
  fontStyle: { to: "typography.fontStyle" },
  letterSpacing: { to: "typography.letterSpacing" },
  letterSpacingUnit: { to: "typography.letterSpacingUnit" },
  lineHeight: { to: "typography.lineHeight" },
  lineHeightUnit: { to: "typography.lineHeightUnit" },
  wordSpacing: { to: "typography.wordSpacing" },
  wordSpacingUnit: { to: "typography.wordSpacingUnit" },
  textAlign: { to: "typography.textAlign" },
  textTransform: { to: "typography.textTransform" },
  textDecoration: { to: "typography.textDecoration" },
  textDecorationColor: { to: "typography.textDecorationColor" },
  textOverflow: { to: "typography.textOverflow" },
  whiteSpace: { to: "typography.whiteSpace" },
  formatBold: { to: "typography.format.bold" },
  formatItalic: { to: "typography.format.italic" },
  formatUnderline: { to: "typography.format.underline" },
  formatStrike: { to: "typography.format.strike" },
  formatCode: { to: "typography.format.code" },
  splitText: { to: "typography.split" },

  // Text on a button or badge is its label.
  textContent: { to: "content.text", byArchetype: { button: "content.label", badge: "content.label", fab: "content.label" } },
  content: { to: "content.text", byArchetype: { button: "content.label", badge: "content.label", fab: "content.label" } },
  text: { to: "content.text", byArchetype: { button: "content.label", badge: "content.label", fab: "content.label" } },
  label: { to: "content.label" },
  isRichText: { to: "content.isRichText" },
  icon: { to: "content.icon" },
  iconName: { to: "content.iconName" },

  width: { to: "frame.width" },
  height: { to: "frame.height" },
  widthUnit: { to: "frame.widthUnit" },
  heightUnit: { to: "frame.heightUnit" },
  display: { to: "layout.display" },
  layoutMode: { to: "layout.mode" },
  flexDirection: { to: "layout.flexDirection" },
  flexWrap: { to: "layout.flexWrap" },
  justifyContent: { to: "layout.justifyContent" },
  alignItems: { to: "layout.alignItems" },
  gap: { to: "layout.gap" },
  gapUnit: { to: "layout.gapUnit" },
  rowGap: { to: "layout.rowGap" },
  columnGap: { to: "layout.columnGap" },
  gridColumns: { to: "layout.gridColumns" },
  gridRows: { to: "layout.gridRows" },
  gridTemplateColumns: { to: "layout.gridTemplateColumns" },
  gridTemplateRows: { to: "layout.gridTemplateRows" },
  padding: { to: "layout.padding" },
  paddingX: { to: "layout.paddingX" },
  paddingY: { to: "layout.paddingY" },
  margin: { to: "layout.margin" },
  flexGrow: { to: "layout.flexGrow" },
  flexShrink: { to: "layout.flexShrink" },
  position: { to: "layout.position" },
  top: { to: "layout.top" },
  right: { to: "layout.right" },
  bottom: { to: "layout.bottom" },
  left: { to: "layout.left" },
  zIndex: { to: "layout.zIndex" },
  minWidth: { to: "layout.minWidth" },
  maxWidth: { to: "layout.maxWidth" },
  minHeight: { to: "layout.minHeight" },
  maxHeight: { to: "layout.maxHeight" },
  overflowX: { to: "layout.overflowX" },
  overflowY: { to: "layout.overflowY" },
  boxSizing: { to: "layout.boxSizing" },

  disabled: { to: "interaction.disabled" },
  ariaLabel: { to: "a11y.label" },
  role: { to: "a11y.role" },
  semanticTag: { to: "export.tag" },

  size: { byArchetype: { fab: "button.size", button: "button.size", toggle: "toggle.size", icon: "svg.size" } },
  hoverBgColor: { to: "button.hoverBgColor" },
  activeBgColor: { to: "button.activeBgColor" },
  focusRingColor: { to: "button.focusRingColor" },
  focusRingWidth: { to: "button.focusRingWidth" },
  disabledOpacity: { to: "button.disabledOpacity" },
  rippleEnabled: { to: "button.rippleEnabled" },
  rippleDuration: { to: "button.rippleDuration" },
  rippleOrigin: { to: "button.rippleOrigin" },
  isLoading: { to: "button.isLoading" },
  loadingLabel: { to: "button.loadingLabel" },
  spinnerType: { to: "button.spinnerType" },
  spinnerColor: { to: "button.spinnerColor" },
  disableWhileLoading: { to: "button.disableWhileLoading" },
  expandOnHover: { to: "button.expandOnHover" },

  checked: { to: "toggle.checked" },
  defaultChecked: { to: "toggle.checked" },
  activeColor: { to: "toggle.activeColor" },
  inactiveColor: { to: "toggle.inactiveColor" },

  inputType: { to: "input.type" },
  value: { to: "input.value" },
  placeholder: { to: "input.placeholder", byArchetype: { image: "media.placeholder" } },
  required: { to: "input.required" },
  readOnly: { to: "input.readOnly" },
  pattern: { byArchetype: { input: "input.pattern", background: "background.pattern" } },
  errorMessage: { to: "input.errorMessage" },

  src: { to: "media.src" },
  imageSrc: { to: "media.src" },
  fallbackSrc: { to: "media.fallbackSrc" },
  alt: { to: "media.alt" },
  objectFit: { to: "media.objectFit" },
  objectPosition: { to: "media.objectPosition" },
  aspectRatio: { to: "media.aspectRatio" },
  loadingMode: { to: "media.loadingMode" },
  focalPoint: { to: "media.focalPoint", split: true },
  filter: { to: "media.filter", split: true },
  overlay: { to: "media.overlay", split: true },
  clipPath: { to: "media.clipPath" },

  path: { to: "svg.path" },
  d: { to: "svg.path" },
  stroke: { to: "svg.stroke" },
  strokeWidth: { to: "svg.strokeWidth" },
  fill: { to: "svg.fill" },
  strokeDasharray: { to: "svg.strokeDasharray" },
  strokeDashoffset: { to: "svg.strokeDashoffset", byArchetype: { divider: "divider.strokeDashoffset" } },
  href: { to: "svg.href" },
  viewBox: { to: "svg.viewBox" },

  orientation: { to: "divider.orientation" },
  length: { to: "divider.length" },
  thickness: { to: "divider.thickness" },
  style: { to: "divider.style" },
  capStyle: { to: "divider.capStyle" },

  type: { byArchetype: { background: "background.type", input: "input.type", button: "button.type" } },
  gradientStops: { to: "background.gradient.stops" },
  gradientAngle: { to: "background.gradient.angle", byArchetype: { divider: "divider.gradient.angle" } },
  parallaxSpeed: { to: "background.parallax.speed" },
  noiseOpacity: { to: "background.noise.opacity" },

  position3D: { to: "scene3d.position" },
  rotation3D: { to: "scene3d.rotation" },
  scale3D: { to: "scene3d.scale" },
  visible: { to: "scene3d.visible" },
  castShadow: { to: "scene3d.castShadow", byArchetype: { light3D: "scene3d.light.castShadow" } },
  receiveShadow: { to: "scene3d.receiveShadow" },
  geometry: { to: "scene3d.geometry" },
  material: { to: "scene3d.material", split: true },
  projection: { to: "scene3d.camera.projection" },
  fov: { to: "scene3d.camera.fov" },
  near: { to: "scene3d.camera.near" },
  far: { to: "scene3d.camera.far" },
  aspect: { to: "scene3d.camera.aspect" },
  lookAtTarget: { to: "scene3d.camera.lookAt" },
  lightType: { to: "scene3d.light.type" },
  intensity: { to: "scene3d.light.intensity" },
  distance: { to: "scene3d.light.distance" },
  decay: { to: "scene3d.light.decay" },

  attachedAnimationSampleId: { to: "motion.attachedSampleId" },
  animationTrigger: { to: "motion.trigger" },
  blueprintGraphId: { to: "logic.blueprintGraphId" },
};

/**
 * The legacy animation-sample vocabulary (`AnimationSample` tracks, used by the
 * sample library and the GSAP emitter) mapped onto canonical paths. Typed
 * against the full `AnimationTrackId` union, so a new id without a mapping
 * fails to compile. The sample model itself retires in Phase 57.
 */
export const ANIMATION_TRACK_ID_PATHS: Readonly<Record<AnimationTrackId, PropertyPath>> = {
  translateX: "transform.x",
  translateY: "transform.y",
  translateZ: "transform.z",
  scale: "transform.scale",
  scaleX: "transform.scaleX",
  scaleY: "transform.scaleY",
  rotate: "transform.rotate",
  rotateX: "transform.rotateX",
  rotateY: "transform.rotateY",
  skewX: "transform.skewX",
  skewY: "transform.skewY",
  opacity: "appearance.opacity",
  backgroundColor: "appearance.background.color",
  borderRadius: "appearance.radius",
  boxShadow: "appearance.shadow",
  filterBlur: "filter.blur",
  filterBrightness: "media.filter.brightness",
  filterContrast: "media.filter.contrast",
  letterSpacing: "typography.letterSpacing",
  lineHeight: "typography.lineHeight",
  color: "typography.color",
  fontSize: "typography.fontSize",
  pathMorph: "svg.path",
  strokeDashoffset: "svg.strokeDashoffset",
  motionPath: "transform.motionPath",
  feGaussianBlur: "svg.filter.gaussianBlur",
  feColorMatrix: "svg.filter.colorMatrix",
  feDisplacementMap: "svg.filter.displacementScale",
  gradientStopOffset: "background.gradient.stopOffset",
  gradientStopColor: "background.gradient.stopColor",
  position3D: "scene3d.position",
  rotation3D: "scene3d.rotation",
  scale3D: "scene3d.scale",
  cameraFov: "scene3d.camera.fov",
  lightIntensity: "scene3d.light.intensity",
  lightColor: "scene3d.light.color",
};

// ---------------------------------------------------------------------------
// Lookup & resolution
// ---------------------------------------------------------------------------

export function isCanonicalPath(path: string): boolean {
  return Object.prototype.hasOwnProperty.call(PROPERTY_REGISTRY, path);
}

export function getPropertyDefinition(path: string): PropertyDefinition | undefined {
  return isCanonicalPath(path) ? PROPERTY_REGISTRY[path] : undefined;
}

export function isPropertyLegalFor(path: string, archetype: ArchetypeId): boolean {
  return getPropertyDefinition(path)?.archetypes.includes(archetype) ?? false;
}

export type PathResolution =
  | { ok: true; path: string; definition: PropertyDefinition; aliasedFrom?: string; scale?: number }
  | { ok: false; input: string; suggestion?: string; reason: string };

function aliasTarget(alias: LegacyAlias, archetype?: ArchetypeId): string | undefined {
  return (archetype && alias.byArchetype?.[archetype]) || alias.to;
}

/**
 * Resolves any property name (canonical, legacy flat key, legacy track path,
 * or a sub-path of a split legacy object) to its canonical definition.
 * `archetype` disambiguates keys whose meaning depends on the layer.
 */
export function resolvePropertyPath(input: string, archetype?: ArchetypeId): PathResolution {
  if (isCanonicalPath(input)) return { ok: true, path: input, definition: PROPERTY_REGISTRY[input] };

  const direct = Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, input) ? LEGACY_ALIASES[input] : undefined;
  if (direct && !direct.split) {
    const target = aliasTarget(direct, archetype);
    if (target && isCanonicalPath(target)) {
      const scale = archetype ? direct.scaleByArchetype?.[archetype] : undefined;
      return { ok: true, path: target, definition: PROPERTY_REGISTRY[target], aliasedFrom: input, ...(scale ? { scale } : {}) };
    }
    return { ok: false, input, reason: `"${input}" has no meaning on ${archetype ?? "this layer"}.` };
  }

  // Sub-path of a split legacy object: `filter.blur` → `media.filter.blur`.
  const dot = input.indexOf(".");
  if (dot > 0) {
    const head = input.slice(0, dot);
    const split = Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, head) ? LEGACY_ALIASES[head] : undefined;
    const base = split?.split ? aliasTarget(split, archetype) : undefined;
    if (base) {
      const target = `${base}${input.slice(dot)}`;
      if (isCanonicalPath(target)) return { ok: true, path: target, definition: PROPERTY_REGISTRY[target], aliasedFrom: input };
    }
  }

  const suggestion = suggestPropertyPath(input);
  return {
    ok: false,
    input,
    ...(suggestion ? { suggestion } : {}),
    reason: suggestion ? `Unknown property "${input}". Did you mean "${suggestion}"?` : `Unknown property "${input}".`,
  };
}

/** The closest canonical path by edit distance, or undefined when nothing is close. */
export function suggestPropertyPath(input: string): string | undefined {
  const needle = input.toLowerCase();
  let best: string | undefined;
  let bestDistance = Infinity;
  for (const path of PROPERTY_PATHS) {
    const d = editDistance(needle, path.toLowerCase());
    if (d < bestDistance) {
      bestDistance = d;
      best = path;
    }
  }
  return best !== undefined && bestDistance <= Math.max(2, Math.floor(input.length / 4)) ? best : undefined;
}

function editDistance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

// ---------------------------------------------------------------------------
// Per-archetype prop validation (the check Phase 2 left open)
// ---------------------------------------------------------------------------

export interface PropIssue {
  key: string;
  message: string;
}

/**
 * Checks every key of a props bag resolves to a property legal for the
 * archetype. Legacy keys pass (they resolve through aliases) until the v3
 * migration rewrites them; split objects are checked key by key.
 */
export function validateLayerProps(archetype: ArchetypeId, props: Record<string, PropValue>): PropIssue[] {
  const issues: PropIssue[] = [];
  for (const [key, value] of Object.entries(props)) {
    const alias = Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, key) ? LEGACY_ALIASES[key] : undefined;
    const subKeys =
      alias?.split && value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value) : null;
    const paths = subKeys ? subKeys.map((sub) => `${key}.${sub}`) : [key];
    for (const path of paths) {
      const res = resolvePropertyPath(path, archetype);
      if (!res.ok) issues.push({ key: path, message: res.reason });
      else if (!res.definition.archetypes.includes(archetype)) {
        issues.push({ key: path, message: `"${res.path}" is not a property of ${archetype}.` });
      }
    }
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Canonicalization (the v2 → v3 migration and the store's write boundary)
// ---------------------------------------------------------------------------

/** v1 node-shaped style blocks (see `migrations/v1-to-v2.ts` NODE_STYLE_FIELDS). */
const STYLE_BLOCKS = ["layout", "appearance", "transform", "typography"] as const;

export interface CanonicalizeResult {
  props: Record<string, PropValue>;
  /** Keys that could not be kept: unknown, or not a property of this archetype. */
  dropped: PropIssue[];
}

function scaleValue(value: PropValue, scale: number | undefined): PropValue {
  // `|| 0` folds a rounded -0 into 0 so a rescaled value survives JSON unchanged.
  return scale !== undefined && typeof value === "number" ? Math.round(value * scale * 1e6) / 1e6 || 0 : value;
}

/**
 * Rewrites a props bag onto canonical paths for `archetype`: legacy keys are
 * renamed (per archetype), split legacy objects become leaf paths, and values
 * are rescaled where the unit changed. When two keys land on one path, an
 * already-canonical key wins over a legacy one, then the first key wins.
 */
export function canonicalizeProps(archetype: ArchetypeId, props: Record<string, PropValue>): CanonicalizeResult {
  const out: Record<string, PropValue> = {};
  const fromCanonical = new Set<string>();
  const dropped: PropIssue[] = [];

  const place = (path: string, value: PropValue, canonicalSource: boolean) => {
    if (path in out && (fromCanonical.has(path) || !canonicalSource)) return;
    out[path] = value;
    if (canonicalSource) fromCanonical.add(path);
  };

  for (const [key, value] of Object.entries(props)) {
    // v1 node-shaped elements stored style blocks (`layout: { width }`, `transform: { x }`).
    // Unpack them: `<block>.<sub>` when that is canonical, else the sub-key as a legacy name.
    if ((STYLE_BLOCKS as readonly string[]).includes(key) && value && typeof value === "object" && !Array.isArray(value)) {
      for (const [sub, subValue] of Object.entries(value)) {
        const nested = `${key}.${sub}`;
        const res = isPropertyLegalFor(nested, archetype) ? resolvePropertyPath(nested, archetype) : resolvePropertyPath(sub, archetype);
        if (res.ok && res.definition.archetypes.includes(archetype)) place(res.path, scaleValue(subValue, res.scale), false);
        else dropped.push({ key: nested, message: res.ok ? `"${res.path}" is not a property of ${archetype}.` : res.reason });
      }
      continue;
    }
    const alias = Object.prototype.hasOwnProperty.call(LEGACY_ALIASES, key) ? LEGACY_ALIASES[key] : undefined;
    if (alias?.split && value && typeof value === "object" && !Array.isArray(value)) {
      const base = aliasTarget(alias, archetype);
      for (const [sub, subValue] of Object.entries(value)) {
        // The split object's own target wins (an image's `filter.blur` is
        // `media.filter.blur`, not the universal `filter.blur`).
        const direct = base ? `${base}.${sub}` : undefined;
        if (direct && isPropertyLegalFor(direct, archetype)) {
          place(direct, subValue, false);
          continue;
        }
        const res = resolvePropertyPath(`${key}.${sub}`, archetype);
        if (res.ok && res.definition.archetypes.includes(archetype)) place(res.path, subValue, false);
        else dropped.push({ key: `${key}.${sub}`, message: res.ok ? `"${res.path}" is not a property of ${archetype}.` : res.reason });
      }
      continue;
    }
    const res = resolvePropertyPath(key, archetype);
    if (!res.ok) {
      dropped.push({ key, message: res.reason });
    } else if (!res.definition.archetypes.includes(archetype)) {
      dropped.push({ key, message: `"${res.path}" is not a property of ${archetype}.` });
    } else {
      place(res.path, scaleValue(value, res.ok ? res.scale : undefined), !res.aliasedFrom);
    }
  }
  dropped.push(...normalizeGeometryProps(out));
  return { props: out, dropped };
}

/** The canonical path for a track property on `archetype`, or null when it has none. */
export function canonicalizeTrackPath(path: string, archetype: ArchetypeId): { path: string; scale?: number } | null {
  if (archetype === "scene3d" && parse3DPath(path).ok) return { path };
  const res = resolvePropertyPath(path, archetype);
  if (!res.ok || !res.definition.archetypes.includes(archetype)) return null;
  return res.scale !== undefined ? { path: res.path, scale: res.scale } : { path: res.path };
}

/** Rescales a keyframe value when its track was renamed across a unit change. */
export function rescaleValue(value: PropValue, scale: number | undefined): PropValue {
  return scaleValue(value, scale);
}

// ---------------------------------------------------------------------------
// Typed reads
// ---------------------------------------------------------------------------

/**
 * A reader over a props bag that only accepts canonical paths, so a legacy
 * name at a call site is a compile error: `const get = propReader(layer.properties);
 * get("appearance.background.color")`.
 */
export function propReader(props: Record<string, PropValue> | undefined) {
  const bag = props ?? {};
  return (path: PropertyPath): PropValue | undefined => bag[path];
}

// ---------------------------------------------------------------------------
// Geometry (Phase 42.3)
// ---------------------------------------------------------------------------

export type Sizing = "fixed" | "hug" | "fill";
export type Positioning = "absolute" | "flow";

export interface LayerGeometry {
  /** Parent space. For `flow` layers x/y are computed by the parent's layout (read-only). */
  frame: { x: number; y: number; width: number; height: number; rotation: number };
  /** CSS unit of `frame.width` / `frame.height` (`px` unless stored otherwise). */
  units: { width: string; height: string };
  sizing: { horizontal: Sizing; vertical: Sizing };
  positioning: Positioning;
}

/**
 * A top-level layer is a frame on the canvas (Figma's top-level frame; the
 * v2 document-level `artboard` became this). Its design size when none is
 * stored is the old artboard default.
 */
export const DEFAULT_ROOT_FRAME = { width: 1440, height: 900 } as const;

/** Geometry paths whose stored values must be numbers. */
const GEOMETRY_NUMBERS = ["frame.x", "frame.y", "frame.width", "frame.height", "frame.rotation"] as const;

/**
 * The complete geometry of a visual layer. Geometry is stored sparsely in the
 * layer's props under its canonical paths; anything not stored takes its
 * default: roots are `absolute` frames at 0,0 sized to DEFAULT_ROOT_FRAME that
 * fill horizontally and hug vertically; children `flow` and hug; an explicit
 * width or height implies `fixed` sizing on that axis.
 */
export function getLayerGeometry(layer: { parentId: string | null; properties: Record<string, PropValue> }): LayerGeometry {
  const get = propReader(layer.properties);
  const isRoot = layer.parentId === null;
  const num = (path: PropertyPath, fallback: number) => {
    const v = get(path);
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  };
  const hasWidth = typeof get("frame.width") === "number";
  const hasHeight = typeof get("frame.height") === "number";
  const sizing = (path: PropertyPath, explicitSize: boolean, rootDefault: Sizing): Sizing => {
    const v = get(path);
    if (v === "fixed" || v === "hug" || v === "fill") return v;
    return explicitSize ? "fixed" : isRoot ? rootDefault : "hug";
  };
  const positioning = get("positioning");
  return {
    frame: {
      x: num("frame.x", 0),
      y: num("frame.y", 0),
      width: num("frame.width", isRoot ? DEFAULT_ROOT_FRAME.width : 0),
      height: num("frame.height", isRoot ? DEFAULT_ROOT_FRAME.height : 0),
      rotation: num("frame.rotation", 0),
    },
    units: {
      width: typeof get("frame.widthUnit") === "string" ? String(get("frame.widthUnit")) : "px",
      height: typeof get("frame.heightUnit") === "string" ? String(get("frame.heightUnit")) : "px",
    },
    sizing: { horizontal: sizing("sizing.horizontal", hasWidth, "fill"), vertical: sizing("sizing.vertical", hasHeight, "hug") },
    positioning: positioning === "absolute" || positioning === "flow" ? positioning : isRoot ? "absolute" : "flow",
  };
}

const CSS_LENGTH = /^\s*(-?\d*\.?\d+)\s*(px|%|rem|em|vw|vh)?\s*$/;

/**
 * Normalizes stored geometry values in place: CSS length strings on
 * `frame.width` / `frame.height` (`"100%"`, `"400px"`) become a number plus a
 * unit companion, so rendering is unchanged; `"auto"` means the axis hugs its
 * content. Returns the values that could not be understood.
 */
export function normalizeGeometryProps(props: Record<string, PropValue>): PropIssue[] {
  const issues: PropIssue[] = [];
  for (const [axis, sizingPath] of [
    ["width", "sizing.horizontal"],
    ["height", "sizing.vertical"],
  ] as const) {
    const path = `frame.${axis}`;
    const value = props[path];
    if (typeof value !== "string") continue;
    if (value.trim() === "auto" || value.trim() === "fit-content") {
      delete props[path];
      if (props[sizingPath] === undefined) props[sizingPath] = "hug";
      continue;
    }
    const match = CSS_LENGTH.exec(value);
    if (!match) {
      delete props[path];
      issues.push({ key: path, message: `"${value}" is not a length; ${path} dropped.` });
      continue;
    }
    props[path] = Number(match[1]);
    if (match[2] && match[2] !== "px") props[`frame.${axis}Unit`] = match[2];
  }
  return issues;
}

/** Does `value` have the shape the property's value type needs? */
export function valueFitsProperty(def: PropertyDefinition, value: PropValue): boolean {
  switch (def.valueType) {
    case "number":
    case "length":
    case "angle":
      return typeof value === "number" && Number.isFinite(value);
    case "color":
    case "string":
    case "pathData":
    case "clipPath":
      return typeof value === "string";
    case "enum":
      return typeof value === "string" && (!def.options || def.options.includes(value));
    case "boolean":
      return typeof value === "boolean";
    case "vector3":
      return Array.isArray(value) && value.length === 3 && value.every((v) => typeof v === "number");
    case "quaternion":
      return Array.isArray(value) && value.length === 4 && value.every((v) => typeof v === "number");
    case "gradientStops":
      return Array.isArray(value);
    case "object":
      return value !== null && typeof value === "object" && !Array.isArray(value);
  }
}

const LEADING_NUMBER = /^\s*(-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?)\s*(px|deg|%|s|ms|rem|em|turn)?\s*$/;

/**
 * The value as its property's value type, when it can be read as one: a
 * number from a numeric string with a unit (`"20px"` → 20, `"1"` → 1), or the
 * value itself when it already fits. Otherwise the property's default. The
 * store's write boundary and the v3 → v4 migration use it, so keyframes and
 * state values written by older UI (strings, `"default"`) become typed.
 */
export function coercePropertyValue(def: PropertyDefinition, value: PropValue): PropValue {
  if (valueFitsProperty(def, value)) return value;
  if (def.valueType === "number" || def.valueType === "length" || def.valueType === "angle") {
    if (typeof value === "string") {
      const m = LEADING_NUMBER.exec(value);
      if (m && (!m[2] || m[2] === def.unit || (def.unit === undefined && m[2] === "px"))) return Number(m[1]);
    }
    if (typeof value === "boolean") return value ? 1 : 0;
  }
  if ((def.valueType === "color" || def.valueType === "string" || def.valueType === "pathData" || def.valueType === "clipPath") && typeof value === "number") {
    return String(value);
  }
  return def.default;
}

/**
 * Layer values of `typed` paths (Phase 7.1): the wrong type, not one of an
 * enum's options, out of a declared range, or not an integer.
 */
export function validatePropertyValues(props: Record<string, PropValue>): PropIssue[] {
  const issues: PropIssue[] = [];
  for (const [path, value] of Object.entries(props)) {
    const def = getPropertyDefinition(path);
    if (!def?.typed) continue;
    if (!valueFitsProperty(def, value)) {
      const expected = def.options ? `one of ${def.options.join(", ")}` : `a ${def.valueType}`;
      issues.push({ key: path, message: `${path} must be ${expected} (got ${JSON.stringify(value)}).` });
      continue;
    }
    const problem = def.range ? checkRange(value, def.range) : null;
    if (problem) issues.push({ key: path, message: `${path} ${problem} (got ${JSON.stringify(value)}).` });
  }
  return issues;
}

/** Why `value` breaks `range`, or null when it fits. */
export function checkRange(value: PropValue, range: ValueRange): string | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return "must be a finite number";
  if (range.integer && !Number.isInteger(value)) return "must be a whole number";
  if (range.min !== undefined && value < range.min) return `must be at least ${range.min}`;
  if (range.max !== undefined && value > range.max) return `must be at most ${range.max}`;
  return null;
}

/** Type issues in stored geometry values (numbers for the frame, the closed sets for sizing/positioning). */
export function validateGeometryValues(props: Record<string, PropValue>): PropIssue[] {
  const issues: PropIssue[] = [];
  for (const path of GEOMETRY_NUMBERS) {
    const v = props[path];
    if (v !== undefined && (typeof v !== "number" || !Number.isFinite(v))) {
      issues.push({ key: path, message: `${path} must be a finite number (got ${JSON.stringify(v)}).` });
    }
  }
  for (const path of ["sizing.horizontal", "sizing.vertical", "positioning", "frame.widthUnit", "frame.heightUnit"] as const) {
    const v = props[path];
    const options = PROPERTY_REGISTRY[path].options ?? [];
    if (v !== undefined && !options.includes(v as string)) {
      issues.push({ key: path, message: `${path} must be one of ${options.join(", ")} (got ${JSON.stringify(v)}).` });
    }
  }
  return issues;
}
