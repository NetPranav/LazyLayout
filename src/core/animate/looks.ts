/**
 * Looks (Front door track, FD1): the short list behind the Animate button. A look is what a person wants to happen at one
 * moment ("slide up when it appears", "lift on hover"), and it is made only of things the document already has: a clip, a
 * state or drivers. So the canvas, the timeline and the export need to know nothing about looks.
 *
 * The rule for adding a capability (ROADMAP Law 26): it becomes a look here, or it goes under "More settings". It never
 * becomes another section that is always open.
 *
 * Pure: a look is given the layer's own properties and answers with the parts to write.
 */
import type { ClipDraft } from "../document/factories";
import type { ArchetypeId, PropValue } from "../document/registry";
import type { BindingDraft, Operator } from "../document/signals";
import { DEFAULT_FOLLOW, followDrafts, type PageBox, type Pose } from "../bindings/follow";
import { animationOf, listEffects, whyNotOn } from "../motionLibrary/library";

export const MOMENTS = ["appear", "hover", "press", "scroll", "pointer", "loop"] as const;
export type Moment = (typeof MOMENTS)[number];
export const MOMENT_LABEL: Record<Moment, string> = { appear: "Appears", hover: "Hover", press: "Press", scroll: "Scroll", pointer: "Pointer", loop: "Always" };
export const MOMENT_HINT: Record<Moment, string> = {
  appear: "When the page opens",
  hover: "While the pointer is over it",
  press: "While it is pressed",
  scroll: "As the page scrolls to it",
  pointer: "As the pointer moves around the page",
  loop: "Over and over, all the time",
};

export const FEELS = ["smooth", "snappy", "bouncy"] as const;
export type Feel = (typeof FEELS)[number];
export const FEEL_LABEL: Record<Feel, string> = { smooth: "Smooth", snappy: "Snappy", bouncy: "Bouncy" };
const EASE: Record<Feel, string> = { smooth: "power2.out", snappy: "expo.out", bouncy: "back.out(2.2)" };
const BOUNCE: Record<Feel, number> = { smooth: 0, snappy: 0.15, bouncy: 0.55 };

export interface LookSettings {
  /** Seconds the move takes. */
  time: number;
  /** Percent: 100 is the look as designed, 0 is no movement. */
  strength: number;
  feel: Feel;
  /** Seconds before it starts. */
  delay: number;
  /** "Show me": the pose the layer comes from (appear, scroll, always) or goes to (hover, press). */
  pose?: Record<string, PropValue>;
}
export const LIMITS = { time: { min: 0.1, max: 6 }, strength: { min: 0, max: 200 }, delay: { min: 0, max: 5 } } as const;

export type Props = Readonly<Record<string, PropValue>>;
export interface LookContext {
  layerId: string;
  archetype: ArchetypeId;
  own: Props;
  /** The layer's drawn box, for looks that need to know where it is (Follow). */
  measured?: { box: PageBox; pose: Pose } | null;
}
export interface LookParts {
  clip?: ClipDraft;
  state?: { name: "hover" | "pressed"; props: Record<string, PropValue> };
  drivers?: BindingDraft[];
  /** Settings the layer needs for the look to show. */
  layerProps?: Record<string, PropValue>;
}
export interface Look {
  /** Stored as the effect id, so it keeps the document's `fx_` form. */
  id: string;
  moment: Moment;
  name: string;
  /** Other words people use for it (search and "say it"). */
  words: readonly string[];
  time: number;
  feel: Feel;
  /** Why it cannot go on this layer, or null. */
  why?(ctx: Pick<LookContext, "archetype" | "own">): string | null;
  build(ctx: LookContext, s: LookSettings): LookParts;
  /** Pointer looks only: what the layer does with the pointer at (-1..1, -1..1), for the demonstration. */
  at?(x: number, y: number, ctx: LookContext, s: LookSettings): Record<string, PropValue>;
  /** Shows only through the engine (the words themselves change), so it is played on the timeline instead of sampled. */
  engineOnly?: boolean;
}

const num = (own: Props, path: string, rest: number): number => (typeof own[path] === "number" ? (own[path] as number) : rest);
const round = (v: number) => Math.round(v * 1e4) / 1e4;
/** What a property is when the layer does not say. */
const REST: Record<string, number> = { "transform.scale": 1, "transform.scaleX": 1, "transform.scaleY": 1, "appearance.opacity": 1 };
const restOf = (path: string) => REST[path] ?? 0;

type Offsets = Record<string, number>;
/** Offsets from the layer's own values, scaled by strength. Opacity stays between 0 and 1, sizes above 0. */
function moved(own: Props, offsets: Offsets, strength: number): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [path, by] of Object.entries(offsets)) {
    const v = num(own, path, restOf(path)) + (by * strength) / 100;
    out[path] = round(path === "appearance.opacity" ? Math.min(1, Math.max(0, v)) : path.startsWith("transform.scale") ? Math.max(0, v) : path === "filter.blur" ? Math.max(0, v) : v);
  }
  return out;
}

const track = (property: string, keys: Array<[number, PropValue]>, ease: string) => ({ property, keyframes: keys.map(([time, value]) => ({ time: round(time), value, ease })) });

/** Moves from an offset pose to the layer's own. Fades never overshoot, whatever the feel. */
function arrive(name: string, ctx: LookContext, s: LookSettings, from: Record<string, PropValue>, extra: Partial<ClipDraft>): ClipDraft {
  const ease = EASE[s.feel];
  return {
    name, type: "entrance", trigger: "mount", duration: s.time, easing: ease, enabled: true,
    ...(s.delay > 0 ? { delay: s.delay } : {}),
    ...extra,
    tracks: Object.entries(from).map(([path, value]) => {
      const overshoots = path.startsWith("transform.") || path.startsWith("frame.");
      const end = path in ctx.own ? ctx.own[path] : typeof value === "number" ? restOf(path) : value;
      return track(path, [[0, value], [s.time, end]], overshoots ? ease : "power2.out");
    }),
  };
}

const appear = (key: string, name: string, words: string[], offsets: Offsets, time = 0.6, feel: Feel = "smooth"): Look => ({
  id: `fx_look_appear_${key}`, moment: "appear", name, words, time, feel,
  build: (ctx, s) => ({ clip: arrive(name, ctx, s, { ...moved(ctx.own, { "appearance.opacity": -100 }, 100), ...moved(ctx.own, offsets, s.strength) }, {}) }),
});

const state = (moment: "hover" | "press", key: string, name: string, words: string[], offsets: Offsets, time = 0.3, feel: Feel = "snappy"): Look => ({
  id: `fx_look_${moment}_${key}`, moment, name, words, time, feel,
  build: (ctx, s) => ({ state: { name: moment === "hover" ? "hover" : "pressed", props: moved(ctx.own, offsets, s.strength) } }),
});

const reveal = (key: string, name: string, words: string[], offsets: Offsets): Look => ({
  id: `fx_look_scroll_${key}`, moment: "scroll", name, words, time: 0.7, feel: "smooth",
  build: (ctx, s) => ({
    clip: arrive(name, ctx, s, { ...moved(ctx.own, { "appearance.opacity": -100 }, 100), ...moved(ctx.own, offsets, s.strength) }, { trigger: "inView", scrollTrigger: { start: "top 85%" } }),
  }),
});

/** Follows how far the page is scrolled: from one side of the layer's own value to the other. */
const scrub = (key: string, name: string, words: string[], from: Offsets, to: Offsets, pin = false): Look => ({
  id: `fx_look_scroll_${key}`, moment: "scroll", name, words, time: 1, feel: "smooth",
  build: (ctx, s) => {
    const a = moved(ctx.own, from, s.strength);
    const b = moved(ctx.own, to, s.strength);
    return {
      clip: {
        name, type: "scroll", trigger: "scrollProgress", duration: 1, easing: "linear", enabled: true,
        scrollTrigger: pin ? { start: "top top", end: "bottom top", scrub: true, pin: true } : { start: "top bottom", end: "bottom top", scrub: true },
        tracks: Object.keys(a).map((path) => track(path, [[0, a[path]], [1, b[path]]], "linear")),
      },
    };
  },
});

/** Out to the offset and back, forever. */
const loop = (key: string, name: string, words: string[], offsets: Offsets, time: number): Look => ({
  id: `fx_look_loop_${key}`, moment: "loop", name, words, time, feel: "smooth",
  build: (ctx, s) => {
    const to = moved(ctx.own, offsets, s.strength);
    return {
      clip: {
        name, type: "loop", trigger: "time", duration: s.time, repeat: -1, easing: "sine.inOut", enabled: true, ...(s.delay > 0 ? { delay: s.delay } : {}),
        tracks: Object.entries(to).map(([path, v]) => { const own = num(ctx.own, path, restOf(path)); return track(path, [[0, own], [s.time / 2, v], [s.time, own]], "sine.inOut"); }),
      },
    };
  },
});

/** Two drivers on the pointer's place in the frame, -1..1 each way. */
function pointerPair(ctx: LookContext, s: LookSettings, pathX: string, ampX: number, pathY: string, ampY: number): BindingDraft[] {
  const make = (axis: "x" | "y", path: string, amp: number): BindingDraft => {
    const a = round((amp * s.strength) / 100);
    const operators: Operator[] = [
      { op: "component", axis },
      { op: "remap", inMin: -1, inMax: 1, outMin: -a, outMax: a, clamp: true },
      s.feel === "bouncy" ? { op: "spring", spring: { bounce: 0.5, time: Math.max(0.2, s.time) } } : { op: "smooth", tau: s.feel === "snappy" ? 0.06 : 0.16 },
    ];
    return { expr: { signal: { kind: "pointerIn", channel: "ndc", space: "frame" }, operators }, target: { kind: "property", on: { kind: "layer", ref: ctx.layerId }, path }, blend: "add" };
  };
  return [make("x", pathX, ampX), make("y", pathY, ampY)];
}

const pointer = (key: string, name: string, words: string[], pathX: string, ampX: number, pathY: string, ampY: number, layerProps?: Record<string, PropValue>): Look => ({
  id: `fx_look_pointer_${key}`, moment: "pointer", name, words, time: 0.5, feel: "smooth",
  build: (ctx, s) => ({ drivers: pointerPair(ctx, s, pathX, ampX, pathY, ampY), ...(layerProps ? { layerProps } : {}) }),
  at: (x, y, ctx, s) => ({
    [pathX]: num(ctx.own, pathX, 0) + (x * ampX * s.strength) / 100,
    [pathY]: num(ctx.own, pathY, 0) + (y * ampY * s.strength) / 100,
    ...layerProps,
  }),
});

const FOLLOW: Look = {
  id: "fx_look_pointer_follow", moment: "pointer", name: "Follow", words: ["follow", "chase", "cursor", "stick"], time: 0.5, feel: "smooth",
  build: (ctx, s) => {
    if (!ctx.measured) throw new Error("The layer has to be on the page for it to follow the pointer.");
    return { drivers: followDrafts(ctx.layerId, ctx.measured.box, { ...DEFAULT_FOLLOW, lag: Math.max(0.02, s.time * 0.3), bounce: s.feel === "bouncy" ? 0.6 : 0 }, ctx.measured.pose) };
  },
  at: (x, y, ctx) => ({ "transform.x": num(ctx.own, "transform.x", 0) + x * 90, "transform.y": num(ctx.own, "transform.y", 0) + y * 60 }),
};

/** A colour towards black, for "Darken". Null when the layer has no plain hex colour to darken. */
export function darker(color: PropValue | undefined, amount: number): string | null {
  const m = typeof color === "string" ? /^#([0-9a-f]{6})$/i.exec(color.trim()) : null;
  if (!m) return null;
  const n = parseInt(m[1], 16);
  const channels = [n >> 16, (n >> 8) & 255, n & 255];
  // a nearly black colour has nowhere darker to go, so it gets lighter instead
  const dark = Math.max(...channels) < 60;
  return `#${channels.map((c) => Math.round(dark ? c + (255 - c) * amount : c * (1 - amount)).toString(16).padStart(2, "0")).join("")}`;
}
const BG = "appearance.background.color";
const SHADE: Look = {
  id: "fx_look_hover_shade", moment: "hover", name: "Shade", words: ["darken", "shade", "colour", "color", "lighten"], time: 0.25, feel: "smooth",
  why: ({ own }) => (darker(own[BG], 0.2) ? null : "Shade needs a plain background colour on the layer."),
  build: (ctx, s) => ({ state: { name: "hover", props: { [BG]: darker(ctx.own[BG], Math.min(0.9, (0.22 * s.strength) / 100)) ?? "#000000" } } }),
};

/** "Show me": the look a person posed by hand on the canvas (FD2). One for each moment that has a pose. */
export const POSED = "Your own";
const mixPose = (own: Props, pose: Record<string, PropValue>, strength: number): Record<string, PropValue> =>
  Object.fromEntries(Object.entries(pose).map(([path, v]) => {
    const rest = num(own, path, restOf(path));
    return [path, typeof v === "number" ? round(rest + ((v - rest) * strength) / 100) : v];
  }));
const posed = (moment: Exclude<Moment, "pointer">): Look => ({
  id: `fx_look_${moment}_posed`, moment, name: POSED, words: [], time: moment === "loop" ? 2 : moment === "hover" || moment === "press" ? 0.3 : 0.7, feel: "smooth",
  build: (ctx, s) => {
    const pose = mixPose(ctx.own, s.pose ?? {}, s.strength);
    if (moment === "hover" || moment === "press") return { state: { name: moment === "hover" ? "hover" : "pressed", props: pose } };
    if (moment === "loop") {
      return { clip: { name: POSED, type: "loop", trigger: "time", duration: s.time, repeat: -1, easing: "sine.inOut", enabled: true, tracks: Object.entries(pose).map(([path, v]) => { const own = path in ctx.own ? ctx.own[path] : restOf(path); return track(path, [[0, own], [s.time / 2, v], [s.time, own]], "sine.inOut"); }) } };
    }
    return { clip: arrive(POSED, ctx, s, pose, moment === "scroll" ? { trigger: "inView", scrollTrigger: { start: "top 85%" } } : {}) };
  },
});

/**
 * Text looks that change the words themselves come from the motion library's own recipes. The rest of the library is not
 * offered here: its hover and press presets sit on the page's timeline instead of answering the pointer, and its staggers
 * name pieces of one layer, which nothing reads. The looks above do those jobs.
 */
const FROM_LIBRARY: Record<string, { key: string; moment: Moment; name: string; words: string[] }> = {
  fx_text_typed: { key: "typed", moment: "appear", name: "Typed", words: ["type", "typewriter", "typing"] },
  fx_text_decrypt: { key: "decrypt", moment: "appear", name: "Decrypt", words: ["scramble", "decode", "matrix"] },
  fx_text_count_up: { key: "countup", moment: "appear", name: "Count up", words: ["count", "counter", "number"] },
  fx_text_rotating_words: { key: "words", moment: "loop", name: "Swap words", words: ["rotate words", "rotating", "change words"] },
};
const libraryLooks = (): Look[] =>
  listEffects().filter((e) => FROM_LIBRARY[e.id]).map((e) => {
    const { key, moment, name, words } = FROM_LIBRARY[e.id];
    const time = e.props.find((p) => p.key === "duration")?.default ?? 1;
    return {
      id: `fx_look_${moment}_${key}`, moment, name, words, time, feel: "smooth" as Feel, engineOnly: true,
      why: ({ archetype, own }) => whyNotOn(e, archetype, typeof own["content.text"] === "string" ? own["content.text"] : ""),
      build: (_ctx, s) => ({ clip: { ...animationOf(e, { duration: s.time, delay: s.delay }), name }, layerProps: e.layerProps }),
    };
  });

let all: Look[] | null = null;
/** Every look, in the order the picker shows them. */
export const looks = (): readonly Look[] => (all ??= [
  appear("fade", "Fade in", ["fade", "soft"], {}),
  appear("up", "Slide up", ["rise", "slide", "up", "bottom"], { "transform.y": 48 }),
  appear("pop", "Pop", ["pop", "bounce in", "spring"], { "transform.scale": -0.4 }, 0.5, "bouncy"),
  appear("left", "From left", ["left"], { "transform.x": -90 }),
  appear("right", "From right", ["right"], { "transform.x": 90 }),
  appear("drop", "Drop", ["drop", "fall", "top", "down"], { "transform.y": -110 }, 0.7, "bouncy"),
  appear("blur", "Blur in", ["blur", "focus", "dreamy"], { "filter.blur": 18 }, 0.8),
  appear("zoom", "Zoom out", ["zoom", "shrink", "big"], { "transform.scale": 0.35 }, 0.8),
  appear("swing", "Swing", ["swing", "turn", "tilt in", "rotate in"], { "transform.rotate": -14, "transform.y": 30 }, 0.7, "bouncy"),
  state("hover", "lift", "Lift", ["lift", "raise", "up", "float"], { "transform.y": -8 }),
  state("hover", "grow", "Grow", ["grow", "bigger", "scale", "zoom", "enlarge"], { "transform.scale": 0.08 }),
  state("hover", "tilt", "Tilt", ["tilt", "turn", "rotate"], { "transform.rotate": -4 }),
  SHADE,
  state("hover", "nudge", "Nudge", ["nudge", "shift", "slide", "right"], { "transform.x": 8 }),
  state("hover", "dim", "Dim", ["dim", "fade", "transparent"], { "appearance.opacity": -0.35 }, 0.25, "smooth"),
  state("press", "push", "Push in", ["push", "shrink", "press", "click", "smaller"], { "transform.scale": -0.08 }, 0.2),
  state("press", "sink", "Sink", ["sink", "down"], { "transform.y": 4 }, 0.15),
  state("press", "squash", "Squash", ["squash", "squish", "jelly"], { "transform.scaleX": 0.08, "transform.scaleY": -0.14 }, 0.3, "bouncy"),
  state("press", "dim", "Dim", ["dim", "fade"], { "appearance.opacity": -0.35 }, 0.15, "smooth"),
  reveal("up", "Rise in", ["rise", "slide", "up", "reveal"], { "transform.y": 60 }),
  reveal("fade", "Fade in", ["fade", "reveal"], {}),
  reveal("grow", "Grow in", ["grow", "zoom", "scale"], { "transform.scale": -0.25 }),
  reveal("left", "From left", ["left"], { "transform.x": -120 }),
  scrub("drift", "Drift", ["parallax", "drift", "depth"], { "transform.y": 90 }, { "transform.y": -90 }),
  scrub("turn", "Turn", ["turn", "rotate", "spin"], { "transform.rotate": -20 }, { "transform.rotate": 20 }),
  scrub("pin", "Hold still", ["pin", "stick", "sticky", "hold"], { "appearance.opacity": 0 }, { "appearance.opacity": 0 }, true),
  pointer("lean", "Lean", ["lean", "tilt", "3d"], "transform.rotateY", 16, "transform.rotateX", -14, { "transform.perspective": 900 }),
  pointer("drift", "Drift", ["drift", "parallax", "depth"], "transform.x", 26, "transform.y", 18),
  pointer("away", "Shy away", ["repel", "away", "avoid", "push"], "transform.x", -34, "transform.y", -24),
  FOLLOW,
  loop("float", "Float", ["float", "hover", "levitate", "bob"], { "transform.y": -14 }, 3),
  loop("breathe", "Breathe", ["breathe", "pulse", "beat"], { "transform.scale": 0.06 }, 2.4),
  loop("sway", "Sway", ["sway", "swing", "wobble"], { "transform.rotate": 6 }, 3),
  loop("blink", "Blink", ["blink", "flash", "glow"], { "appearance.opacity": -0.6 }, 1.6),
  {
    id: "fx_look_loop_spin", moment: "loop", name: "Spin", words: ["spin", "rotate", "turn"], time: 4, feel: "smooth",
    build: (ctx, s) => {
      const own = num(ctx.own, "transform.rotate", 0);
      return { clip: { name: "Spin", type: "loop", trigger: "time", duration: s.time, repeat: -1, easing: "linear", enabled: true, tracks: [track("transform.rotate", [[0, own], [s.time, own + 360]], "linear")] } };
    },
  },
  ...libraryLooks(),
  ...(["appear", "hover", "press", "scroll", "loop"] as const).map(posed),
]);

export const getLook = (id: string): Look | undefined => looks().find((l) => l.id === id);
/** What the picker offers for a moment on these layers: a look none of them can take is left out. */
export const looksFor = (moment: Moment, layers: ReadonlyArray<Pick<LookContext, "archetype" | "own">>): Look[] =>
  looks().filter((l) => l.moment === moment && l.name !== POSED && layers.every((c) => !l.why?.(c)));

export const defaultsOf = (look: Look): LookSettings => ({ time: look.time, strength: 100, feel: look.feel, delay: 0 });
const within = (v: unknown, rest: number, { min, max }: { min: number; max: number }) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : rest);
export function settingsOf(look: Look, stored: Readonly<Record<string, unknown>> = {}): LookSettings {
  const d = defaultsOf(look);
  const pose = stored.pose;
  return {
    time: within(stored.time, d.time, LIMITS.time),
    strength: within(stored.strength, d.strength, LIMITS.strength),
    feel: FEELS.includes(stored.feel as Feel) ? (stored.feel as Feel) : d.feel,
    delay: within(stored.delay, d.delay, LIMITS.delay),
    ...(pose && typeof pose === "object" && !Array.isArray(pose) ? { pose: pose as Record<string, PropValue> } : {}),
  };
}
/** How a layer moves in and out of its hover and press, for this feel. */
export const transitionFor = (s: LookSettings): Record<string, PropValue> => ({ "transition.type": "spring", "transition.duration": s.time, "transition.bounce": BOUNCE[s.feel] });
/** Which of the settings change anything for a look, so the card shows no slider that does nothing. */
export function controlsOf(look: Look): { time: boolean; strength: boolean; feel: boolean; delay: boolean } {
  const scrubbed = ["drift", "turn", "pin"].some((k) => look.id === `fx_look_scroll_${k}`);
  const still = ["fx_look_scroll_pin", "fx_look_pointer_follow", "fx_look_loop_spin", "fx_look_appear_fade", "fx_look_scroll_fade"].includes(look.id);
  return {
    time: !scrubbed && !(look.moment === "pointer" && look !== FOLLOW),
    strength: !look.engineOnly && !still,
    feel: !look.engineOnly && look.moment !== "loop" && !scrubbed && !look.id.endsWith("_fade"),
    delay: look.moment === "appear",
  };
}
