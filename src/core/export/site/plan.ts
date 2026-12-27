/**
 * ============================================================================
 * THE EXPORT PLAN (ROADMAP Phase 49)
 * ============================================================================
 * Turns a document into what every target writes: for each page, markup with classes (no inline styles), the CSS that
 * those classes need (base rules, one block for every narrower breakpoint, one for every other mode), the pictures and
 * fonts it uses, and the links as hrefs. The page is drawn with the stage's own render definitions at every
 * breakpoint and mode, so the CSS is what the stage shows; a target decides only how files are laid out.
 * ============================================================================
 */

import type { Layer, MotionDocument } from "../../document/schema";
import { assetFamily } from "../../fonts/families";
import type { FontDisplay } from "../../fonts/catalog";
import { baseBreakpoint, breakpointsOf, resolveDocumentAt } from "../../breakpoints/breakpoints";
import { anchorOf, pagesOf, resolveLink } from "../../pages/pages";
import { modesOf, hasTokens } from "../../tokens/tokens";
import { PRESENTATION_ATTRS, classNameFor, diffDecls, renderingOf, tailwindUtility, toCss, type CssBlock, type Decl, type Rule } from "./css";
import { parseMarkup, walk, type ENode } from "./markup";
import { collapseDotGrids } from "./dotGrid";
import { renderLayerMarkup } from "./render";
import { buildTimedMotion } from "./timedMotion";
import type { TextMotion } from "../runtime/textMotion";
import { motionKey, motionTransition } from "../../engine/motion/motionConfig";
import { evaluateSpring, type PhysicalSpring } from "../../kernel/springs";
import { transitionOf, transitionOverrides } from "../../states/transitions";
import { drawVariants, layersShowing, planVariants, variantStatesOf, variantsIn, type VariantSwaps, type VariantSwitch, type VariantViews } from "./variants";
import { pageTransitionsCss, siteTransitionsOf, type SiteTransitions } from "../runtime/pageTransitions";
import { bakeMattes } from "./mattes";
import { markEffects, type PageEffects } from "../runtime/effects";
import { componentize, type ComponentDef } from "./components";

export type Styling = "css" | "modules" | "tailwind";

export interface PlanOptions {
  styling: Styling;
  /** Hrefs of links between pages: relative file paths (a plain HTML site) or routes (`/about`, for an app router). */
  hrefs: "files" | "routes";
  /**
   * Loading pages: frames that are not pages of the site but the screen shown while the page they lead to loads.
   * `toRootId` is the frame of that page (null: the whole site, the home page's folder).
   */
  loading?: { rootId: string; toRootId: string | null }[];
  /** Write a grid of identical plain dots as one element with a CSS background (default true). Off, for a test to compare the two. */
  dotGrids?: boolean;
  /**
   * The pages to export, by their frame ids (null or left out: all of them). A design with several frames exports only the
   * ones chosen; when the home page is not among them, the first one chosen becomes the home page (`/`).
   */
  frames?: readonly string[] | null;
}

export interface PagePlan {
  id: string;
  name: string;
  route: string;
  title: string;
  /** The final markup: classes in place of styles, ids on sections, links wrapped. */
  tree: ENode[];
  /** Base rules, then a block for each narrower breakpoint, then for each other mode. Empty with Tailwind (the classes are the styles). */
  blocks: CssBlock[];
  /** The asset ids this page draws. */
  assets: Set<string>;
  /** `"loading"`: not a page but the `loading` file of the folder for `route` (the page it leads to). */
  kind?: "loading";
  /** The font families of the first screen's text. */
  families?: string[];
}

export interface SitePlan {
  /** The scripts written for layers (Behaviour code). */
  behaviour: BehaviourPlan;
  motionCss?: string;
  /** Texts whose words change over time (typed, counted up), for the text script. */
  textMotion?: TextMotion[];
  /** The effects that need a page script. */
  effects?: PageEffects;
  /** How pages are entered; null when no page has a transition. */
  transitions?: SiteTransitions | null;
  /** What a component that switches variants changes beyond its CSS; null when none does. */
  variantSwaps?: VariantSwaps | null;
  pages: PagePlan[];
  /** Fonts: the Google Fonts stylesheet to link, and the imported font assets to pack with their @font-face rules. */
  fonts: { googleUrl: string | null; uploads: { id: string; family: string; mime: string }[]; display: FontDisplay };
  /** Every asset the whole site draws (pictures and fonts). */
  assets: Set<string>;
  /** Things the export could not carry exactly, said plainly. */
  warnings: string[];
  /** The mode ids besides the first, for `data-mode`. */
  extraModes: string[];
  /** The component files (React targets). */
  components: ComponentPlan[];
}

function stateTransition(layer: Layer | undefined, property: string): string {
  const own = layer?.properties;
  if (!own || !Object.keys(own).some((key) => key.startsWith("transition."))) return `${property} 0.14s ease`;
  const overrides = transitionOverrides(own);
  return cssTransition(property, [...overrides].find(([path]) => {
    const key = motionKey(path);
    return key?.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`) === property
      || (property === "transform" && path.startsWith("transform."));
  })?.[1] ?? transitionOf(own));
}

/** A transition of the editor (a spring or a curve) for one CSS property. */
function cssTransition(property: string, spec: ReturnType<typeof transitionOf>): string {
  const timing = motionTransition(spec);
  if (timing.type === "tween") {
    const ease = timing.ease === "linear" ? "linear" : `cubic-bezier(${timing.ease.join(", ")})`;
    return `${property} ${spec.duration}s ${ease}`;
  }
  const spring: PhysicalSpring = { stiffness: timing.stiffness, damping: timing.damping, mass: timing.mass };
  const points = Array.from({ length: 25 }, (_, i) => i === 24 ? 1 : Number(evaluateSpring(spring, spec.duration * i / 24).value.toFixed(4)));
  return `${property} ${spec.duration}s linear(${points.join(", ")})`;
}

const ROOT_DROP = new Set(["position", "left", "top", "right", "bottom", "margin"]);

/** The page root: fluid between breakpoints instead of a fixed canvas frame. */
function normalizeRoot(n: ENode): void {
  const out: Decl[] = [];
  let width: string | null = null;
  for (const [k, v] of n.style) {
    if (ROOT_DROP.has(k)) continue;
    if (k === "width") {
      width = v;
      continue;
    }
    if (k === "height") {
      out.push(["min-height", v]);
      continue;
    }
    out.push([k, v]);
  }
  n.style = [["position", "relative"], ["margin", "0 auto"], ["width", "100%"], ...(width ? ([["max-width", width]] as Decl[]) : []), ...out];
}

/** A component's root: it has no place of its own (an instance says where it sits). */
function normalizeComponentRoot(n: ENode): void {
  // (its `position` goes too: the instance always says absolute or relative, which is what its children are placed against)
  n.style = n.style.filter(([k]) => !PLACEMENT_CSS.has(k));
}

/** `over` laid on `under`: its declarations win; a property reset to `initial` is gone. */
function overlay(under: readonly Decl[], over: readonly Decl[]): Decl[] {
  const m = new Map(under);
  for (const [k, v] of over) {
    if (v === "unset") m.delete(k);
    else m.set(k, v);
  }
  return [...m];
}

/** The HTML tags a layer may be written with (Accessibility, HTML tag): boxes and text only, so nothing gains a behaviour it was not given. */
const EXPORT_TAGS = new Set(["main", "section", "article", "aside", "header", "footer", "nav", "h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "ul", "ol", "li", "strong", "em", "figure", "figcaption", "button"]);
/** Tags that may hold only words and inline elements: a box inside one would make the browser close it early. */
const WORDS_ONLY = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "span", "strong", "em", "button"]);
const INLINE = new Set(["span", "strong", "em", "a", "br", "img"]);
/** A layer that is a link looks like the layer, not like a link. */
const LINK_RESET = `:where(a) {\n  color: inherit;\n  text-decoration: inherit;\n}`;
/**
 * What the browser gives a tag by itself, taken off a layer written with that tag. It goes in the layer's own rule and never
 * on the tag: a Button layer is a `<button>` too, and its centred label is part of how the canvas draws it.
 */
const BUTTON_LOOK: Decl[] = [["padding", "0"], ["border", "0"], ["background", "none"], ["color", "inherit"], ["font", "inherit"], ["letter-spacing", "inherit"], ["text-align", "inherit"]];
const tagReset = (tag: string): Decl[] => [
  ...(/^(h[1-6]|p|figure|ul|ol|button)$/.test(tag) ? [["margin", "0"] as Decl] : []),
  ...(tag === "ul" || tag === "ol" ? [["padding", "0"], ["list-style", "none"]] as Decl[] : []),
  ...(tag === "button" ? BUTTON_LOOK : []),
];
const exportTag = (layer: Layer | undefined, node: ENode): string => {
  const tag = layer?.properties["export.tag"];
  if (typeof tag !== "string" || !EXPORT_TAGS.has(tag)) return node.tag;
  if (WORDS_ONLY.has(tag)) {
    let boxes = false;
    const look = (nodes: readonly ENode[]) => nodes.forEach((n) => {
      if (n.tag === "svg" || n.tag === "#text") return;
      if (!INLINE.has(n.tag)) boxes = true;
      look(n.children);
    });
    look(node.children);
    if (boxes) return node.tag;
  }
  return tag;
};

const slugRoute = (route: string): string => route.replace(/^\/+|\/+$/g, "") || "index";

export function hrefBetween(from: string, to: string, mode: PlanOptions["hrefs"], anchor?: string): string {
  const hash = anchor ? `#${anchor}` : "";
  if (mode === "routes") return `${to}${hash}`;
  // relative file paths: a page `/about` is `about/index.html`, the home page `index.html`
  const depth = (r: string) => (r === "/" ? 0 : r.replace(/^\/+|\/+$/g, "").split("/").length);
  const up = "../".repeat(depth(from));
  const file = to === "/" ? "index.html" : `${slugRoute(to)}/index.html`;
  return `${up || "./"}${file}${hash}`;
}

/** The exported pages: the document's pages, or, when it has none, every top-level frame (the first is the home page). */
export function exportedPages(doc: MotionDocument): { id: string; name: string; route: string; title: string }[] {
  const pages = pagesOf(doc);
  if (pages.length > 0) return pages.map((p) => ({ id: p.id, name: p.name, route: p.route, title: p.title ?? p.name }));
  const frames = Object.values(doc.layers).filter((l) => l.parentId === null && l.archetype === "container").sort((a, b) => (Number(a.properties["frame.x"]) || 0) - (Number(b.properties["frame.x"]) || 0));
  return frames.map((f, i) => ({ id: f.id, name: f.name, route: i === 0 ? "/" : `/${f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `frame-${i + 1}`}`, title: f.name }));
}

/** The properties that say where an element sits in its parent, as CSS: an instance of a component keeps these of its own. */
export const PLACEMENT_CSS = new Set(["position", "left", "top", "right", "bottom", "z-index", "margin", "margin-left", "margin-right", "margin-top", "margin-bottom", "flex", "flex-grow", "flex-shrink", "flex-basis", "align-self", "justify-self", "order", "grid-column", "grid-row", "transform", "rotate"]);

/** What an instance root may change by itself and still be a plain use of its component: where it sits. */
const PLACEMENT_PROPS = new Set(["frame.x", "frame.y", "positioning", "frame.rotation", "breakpoints.responsive", "layout.gridColumnStart", "layout.gridColumnSpan", "layout.gridRowStart", "layout.gridRowSpan", "constraints.horizontal", "constraints.vertical"]);

export interface ComponentProp {
  /** The prop's name in the component (camelCase). */
  name: string;
  type: "text" | "image" | "boolean";
  /** The id of the component property it comes from. */
  id: string;
  /** What the component shows when the prop is left out. */
  fallback: string | boolean;
}

export interface ComponentVariant {
  /** The main layer this variant is drawn from. */
  mainId: string;
  values: Record<string, string>;
  tree: ENode[];
  blocks: CssBlock[];
}

export interface ComponentPlan {
  id: string;
  /** The component's name in PascalCase. */
  name: string;
  variantProps: { name: string; prop: string; values: string[] }[];
  props: ComponentProp[];
  variants: ComponentVariant[];
  /** How many times pages use it. */
  uses: number;
}

const camel = (s: string): string => {
  const w = s.replace(/[^a-zA-Z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  const out = w.map((x, i) => (i === 0 ? x[0].toLowerCase() + x.slice(1) : x[0].toUpperCase() + x.slice(1))).join("");
  return /^[a-z]/.test(out) ? out : `p${out}`;
};
const pascal = (s: string): string => {
  const out = s.replace(/[^a-zA-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1)).join("");
  return /^[A-Z]/.test(out) ? out : `C${out}`;
};

/** Makes a root's markup, class names and CSS from the document drawn at every breakpoint and mode. */
interface RootPlan {
  tree: ENode[];
  blocks: CssBlock[];
  /** The element key of each class, and the class of each key. */
  classOf: Map<string, string>;
  /** The key of the root's markup nodes by layer id (the first node that draws it). */
  nodeOfLayer: Map<string, ENode>;
  families: string[];
}

/** The pages a site export writes: `exportedPages`, narrowed to `frames` when given, with a home page (`/`) always among them. */
export function chosenPages(doc: MotionDocument, frames?: readonly string[] | null): { id: string; name: string; route: string; title: string }[] {
  const all = exportedPages(doc);
  if (!frames) return all;
  const keep = all.filter((p) => frames.includes(p.id));
  if (keep.length === 0 || keep.some((p) => p.route === "/")) return keep;
  return keep.map((p, i) => (i === 0 ? { ...p, route: "/" } : p));
}

export function buildPlan(
  input: MotionDocument,
  options: PlanOptions & {
    components?: boolean;
    /** Plan this layer alone, as a component-like root (the Code tab). */
    only?: string;
    /** How `only` is planned: as a component (the Code tab) or as a section to drop into another site (fluid like a page, its links still lead to the document's pages). */
    onlyAs?: "component" | "section";
  },
): SitePlan {
  const { doc: source, live: liveMattes, warnings: matteWarnings } = bakeMattes(input);
  const warnings: string[] = [...matteWarnings];
  const loadingOf = new Map((options.loading ?? []).filter((l) => !options.only && source.layers[l.rootId]).map((l) => [l.rootId, l] as const));
  const pagesList = options.only && source.layers[options.only] ? [{ id: options.only, name: source.layers[options.only].name, route: "/", title: source.layers[options.only].name }] : chosenPages(source, options.frames).filter((p) => !loadingOf.has(p.id));
  // every exported page follows the breakpoints, whether or not the frame was marked responsive
  const doc: MotionDocument = options.only
    ? source
    : {
        ...source,
        layers: {
          ...source.layers,
          ...Object.fromEntries([...pagesList.map((p) => p.id), ...loadingOf.keys()].map((id) => [id, { ...source.layers[id], properties: { ...source.layers[id].properties, "breakpoints.responsive": true } }])),
        },
      };
  const bps = breakpointsOf(doc);
  const base = baseBreakpoint(bps);
  const modes = modesOf(doc);
  const useModes = hasTokens(doc) && Object.keys(doc.variables ?? {}).length > 0 && modes.length > 1;
  const modeIds = useModes ? modes.map((m) => m.id) : [modes[0].id];
  const liveEffectorLayers = new Set(exportableEffectors(doc).map((e) => e.layer)); // their copies are restyled by the page script
  const siteAssets = new Set<string>();
  // a section's links lead to the pages of the site it came from (by their routes)
  const routeOf = new Map([...(options.only && options.onlyAs === "section" ? exportedPages(source) : []), ...pagesList].map((p) => [p.id, p.route]));
  const behaviour = behaviourPlan(doc);
  const coded = new Set(behaviour.layers.map((l) => l.id));
  warnings.push(...behaviour.warnings);
  for (const file of behaviour.files.values()) siteAssets.add(file.id);
  const transitions = options.only ? null : siteTransitionsOf(source, pagesList);
  const switches: VariantSwitch[] = [];
  const used = new Set<string>(); // class names, across the whole site
  const layers = doc.layers;

  /**
   * Draws `rootId` at every breakpoint and mode and turns it into a tree with classes and the rules for them. A page root is
   * fluid; a component root loses its place (the instance has its own).
   */
  const planRoot = (rootId: string, kind: "page" | "component", fromRoute: string, hrefs: PlanOptions["hrefs"], assets: Set<string>): RootPlan => {
    const render = (bpId: string | null, modeId: string | null, override?: (layers: Record<string, Layer>) => Record<string, Layer>) => {
      const view = resolveDocumentAt(doc, bpId, modeId === modes[0].id ? null : modeId);
      const html = renderLayerMarkup(override ? override(view.layers) : view.layers, rootId, { assetUrl: (id) => (assets.add(id), siteAssets.add(id), `{{asset:${id}}}`) }, kind === "page");
      const parsed = parseMarkup(html);
      const roots = options.dotGrids === false ? parsed : collapseDotGrids(parsed, liveEffectorLayers);
      // (a layer that is hidden at a breakpoint draws nothing there)
      if (roots[0]) {
        if (kind === "page") normalizeRoot(roots[0]);
        else normalizeComponentRoot(roots[0]);
      }
      return { roots, ...renderingOf(roots) };
    };
    let baseView = render(null, modeIds[0]);
    // the instances that switch variants on a click, hover or press: the elements only another variant has go in hidden
    const switching = variantStatesOf(doc).flatMap((states) => {
      const node = baseView.byKey.get(states.layerId);
      if (!node) return [];
      const views: VariantViews = {
        draw: (bpId, modeId, values) => {
          const view = resolveDocumentAt(doc, bpId, modeId);
          const shown = values ? layersShowing(view, states.layerId, values) : view.layers;
          if (!shown) return null;
          const tree = parseMarkup(renderLayerMarkup(shown, states.layerId, { assetUrl: (id) => (assets.add(id), siteAssets.add(id), `{{asset:${id}}}`) }, false));
          return (options.dotGrids === false ? tree : collapseDotGrids(tree, liveEffectorLayers))[0] ?? null;
        },
        breakpoints: bps.filter((bp) => bp.id !== base.id),
        modes: modeIds.slice(1),
        ease: (property) => cssTransition(property, transitionOf(layers[states.layerId].properties)),
      };
      return [{ drawn: drawVariants(node, states, views), views }];
    });
    if (switching.length > 0) baseView = { roots: baseView.roots, ...renderingOf(baseView.roots) };
    const keyOf = baseView.keys;
    const classOf = new Map<string, string>();
    const blocks: CssBlock[] = [];
    const baseRules: Rule[] = [];
    const ruleOf = new Map<string, Rule>();
    walk(baseView.roots, (n) => {
      if (n.tag === "#text" || n.style.length === 0) return;
      const key = keyOf.get(n)!;
      const layerId = n.attrs["data-element-id"];
      const cls = classNameFor(layerId ? (layers[layerId]?.name ?? "el") : "el", layerId ?? key.replace(/[^a-zA-Z0-9]/g, ""), used);
      classOf.set(key, cls);
      // a layer's own code (the Code tab) is read by itself, without the site's reset, so it says everything
      const rule: Rule = { selector: `.${cls}`, decls: n.style };
      ruleOf.set(cls, rule);
      baseRules.push(rule);
    });
    blocks.push({ wrapper: null, rules: baseRules });
    // Snap scrolling (Design track D11): the page's `scroll-snap-type` belongs to the scrolling element, which is the document
    if (kind === "page" && !options.only) {
      const snapType = customDeclaration(layers[rootId]?.properties[CUSTOM_STYLE_PATH], "scroll-snap-type");
      if (snapType) blocks.push({ wrapper: null, rules: [{ selector: "html", decls: [["scroll-snap-type", snapType]] }] });
    }

    const state = new Map<string, Decl[] | null>();
    for (const [k, v] of baseView.rendering.styles) state.set(k, v);
    const bpStates: { bp: (typeof bps)[number]; rendering: ReturnType<typeof render> }[] = [];
    for (const bp of bps) if (bp.id !== base.id) bpStates.push({ bp, rendering: render(bp.id, modeIds[0]) });
    const classFor = (key: string): string => {
      let cls = classOf.get(key);
      if (!cls) {
        cls = classNameFor("el", key.replace(/[^a-zA-Z0-9]/g, ""), used);
        classOf.set(key, cls);
      }
      return cls;
    };
    const emitDiff = (selectorPrefix: string, prev: Map<string, Decl[] | null>, next: ReturnType<typeof render>, warnKey: string, suffix = ""): Rule[] => {
      const rules: Rule[] = [];
      const seen = new Set<string>();
      for (const [key, decls] of next.rendering.styles) {
        seen.add(key);
        const before = prev.get(key);
        if (before === undefined) continue;
        if (before === null) {
          const display = decls.find(([k]) => k === "display")?.[1] ?? "revert";
          rules.push({ selector: `${selectorPrefix}.${classFor(key)}${suffix}`, decls: [...decls.filter(([k]) => k !== "display").map(toCss), ["display", display]] });
        } else {
          const d = diffDecls(before, decls);
          if (d.length > 0) rules.push({ selector: `${selectorPrefix}.${classFor(key)}${suffix}`, decls: d.map(toCss) });
        }
        prev.set(key, decls);
      }
      for (const [key, before] of prev) {
        if (seen.has(key) || before === null) continue;
        rules.push({ selector: `${selectorPrefix}.${classFor(key)}`, decls: [["display", "none"]] });
        prev.set(key, null);
      }
      const baseByKey = baseView.byKey;
      const plain = (a: Record<string, string>) => JSON.stringify(Object.entries(a).filter(([k]) => !PRESENTATION_ATTRS.has(k)));
      for (const [key, node] of next.byKey) {
        const b = baseByKey.get(key);
        if (!b || b.tag === "#text" || node.tag === "#text") continue;
        const same = plain(b.attrs) === plain(node.attrs) && JSON.stringify(b.children.filter((c) => c.tag === "#text").map((c) => c.text)) === JSON.stringify(node.children.filter((c) => c.tag === "#text").map((c) => c.text));
        if (!same && !warnings.includes(`${warnKey}: ${key}`)) warnings.push(`${warnKey}: ${key}`);
      }
      return rules;
    };
    for (const { bp, rendering } of bpStates) {
      blocks.push({ wrapper: `@media (max-width: ${bp.width}px)`, rules: emitDiff("", state, rendering, `Text or attributes of an element differ at ${bp.name} and are exported as at ${base.name}`) });
    }
    // Design track D15: a layer's hover, pressed and focus states become :hover, :active and :focus-within rules, eased by a transition
    const STATE_SELECTOR: Record<string, string> = { hover: ":hover", focus: ":focus-within", pressed: ":active" };
    const rootIds = new Set<string>();
    walk(baseView.roots, (n) => {
      if (n.tag !== "#text" && n.attrs["data-element-id"]) rootIds.add(n.attrs["data-element-id"]);
    });
    const easeBy = new Map<string, Map<string, string>>();
    const layerByClass = new Map([...classOf].map(([key, cls]) => [cls, layers[key]]));
    const stateRules: Rule[] = [];
    const stateNames = Object.keys(STATE_SELECTOR);
    const stateRows = Object.values(doc.states ?? {}).sort((a, b) => stateNames.indexOf(a.name) - stateNames.indexOf(b.name));
    for (const row of stateRows) {
      if (!rootIds.has(row.layerId)) continue;
      const suffix = STATE_SELECTOR[row.name];
      if (!suffix) {
        const note = `State "${row.name}" is not exported: only Hover, Pressed and Focus become CSS`;
        if (!warnings.includes(note)) warnings.push(note);
        continue;
      }
      const shown = render(null, modeIds[0], (ls) => (ls[row.layerId] ? { ...ls, [row.layerId]: { ...ls[row.layerId], properties: { ...ls[row.layerId].properties, ...row.props } } as Layer } : ls));
      const rules = emitDiff("", new Map<string, Decl[] | null>(baseView.rendering.styles), shown, `State ${row.name}`, suffix);
      const className = classOf.get(row.layerId);
      const own = layers[row.layerId]?.properties;
      if (className && own) {
        const placement: Decl[] = [];
        const number = (path: string) => {
          const value = row.props[path] ?? own[path];
          return typeof value === "number" && Number.isFinite(value) ? value : 0;
        };
        if (row.props["transform.x"] !== undefined || row.props["transform.y"] !== undefined) {
          placement.push(["translate", `${number("transform.x")}px ${number("transform.y")}px`]);
        }
        if (row.props["transform.rotate"] !== undefined) placement.push(["rotate", `${number("transform.rotate")}deg`]);
        // a loop on the layer's transform never lets go of it, so the state's scale goes on the property of its own
        if (Object.values(doc.clips).some((c) => c.layerId === row.layerId && c.enabled && c.repeat === -1 && c.tracks.some((t) => t.property.startsWith("transform.")))) {
          const ratio = (axis: string) => {
            const at = (p: Record<string, unknown>) => ["transform.scale", axis].reduce((all, path) => all * (typeof p[path] === "number" ? (p[path] as number) : typeof own[path] === "number" ? (own[path] as number) : 1), 1);
            return Math.round((at(row.props) / (at(own) || 1)) * 1e4) / 1e4;
          };
          if (["transform.scale", "transform.scaleX", "transform.scaleY"].some((path) => row.props[path] !== undefined)) {
            for (const rule of rules) if (rule.selector === `.${className}${suffix}`) rule.decls = rule.decls.filter(([property]) => property !== "transform");
            placement.push(["scale", `${ratio("transform.scaleX")} ${ratio("transform.scaleY")}`]);
          }
        }
        if (placement.length) rules.push({ selector: `.${className}${suffix}`, decls: placement });
      }
      for (const r of rules) {
        stateRules.push(r);
        const cls = r.selector.slice(1, r.selector.length - suffix.length);
        const next = easeBy.get(cls) ?? new Map<string, string>();
        for (const [property] of r.decls) {
          if (property !== "display" && !next.has(property)) {
            next.set(property, stateTransition(layerByClass.get(cls) ?? layers[row.layerId], property));
          }
        }
        easeBy.set(cls, next);
      }
    }
    if (stateRules.length > 0) {
      const easing: Rule[] = [...easeBy].map(([cls, props]) => ({ selector: `.${cls}`, decls: [["transition", [...props.values()].join(", ")]] as Decl[] }));
      blocks.push({ wrapper: null, rules: [...easing, ...stateRules] });
      blocks.push({ wrapper: "@media (prefers-reduced-motion: reduce)", rules: [...easeBy.keys()].map((cls) => ({ selector: `.${cls}`, decls: [["transition", "none"]] as Decl[] })) });
    }
    if (modeIds.length > 1) {
      for (const modeId of modeIds.slice(1)) {
        const prev = new Map<string, Decl[] | null>(baseView.rendering.styles);
        const ms = render(null, modeId);
        const baseRules2 = emitDiff(`[data-mode="${modeId}"] `, prev, ms, `Mode ${modeId}`);
        blocks.push({ wrapper: null, rules: baseRules2 });
        const baseModeDecls = new Map<string, Decl[]>();
        for (const r of baseRules2) {
          const key = [...classOf].find(([, c]) => `[data-mode="${modeId}"] .${c}` === r.selector)?.[0];
          if (key) baseModeDecls.set(key, r.decls);
        }
        for (const { bp, rendering } of bpStates) {
          const at = new Map<string, Decl[] | null>();
          for (const [k, d] of rendering.rendering.styles) at.set(k, overlay(d, baseModeDecls.get(k) ?? []));
          const r2 = render(bp.id, modeId);
          blocks.push({ wrapper: `@media (max-width: ${bp.width}px)`, rules: emitDiff(`[data-mode="${modeId}"] `, at, r2, `Mode ${modeId} at ${bp.name}`) });
        }
      }
    }

    const variants = switching.map(({ drawn, views }) => planVariants(drawn, views, (n) => classFor(keyOf.get(n)!)));

    const exportedDrivers = exportableDrivers(doc).drivers;
    const drivenLayerIds = exportableProps(doc).layerIds;
    const viewLayerIds = viewLayerIdsOf(exportedDrivers);
    const liveEffectorIds = new Set(exportableEffectors(doc).map((e) => e.layer));
    const tiltedLayerIds = new Set(exportableProps(doc).props.filter((p) => p.prop === "transform.rotateX" || p.prop === "transform.rotateY").map((p) => p.layer));
    const scrollLayerIds = exportableScrollClips(doc).layerIds;
    const nodeOfLayer = new Map<string, ENode>();
    const first = kind === "page" ? firstScreen(baseView.roots, layers) : null;
    const finalize = (nodes: ENode[]): ENode[] =>
      nodes.map((n) => {
        if (n.tag === "#text") return n;
        const key = keyOf.get(n)!;
        // words side by side: a line break added between them in the file would show as a space
        const tight = n.children.some((c) => c.style.some(([k, v]) => k === "display" && v.startsWith("inline") && v !== "inline-block"));
        const attrs = { ...n.attrs };
        const layerId = attrs["data-element-id"];
        const copyOf = attrs["data-repeat-of"];
        const copyIndex = attrs["data-repeat-copy"];
        // the editor's own attributes never reach shipped code
        for (const name of EDITOR_ONLY_ATTRIBUTES) delete attrs[name];
        const cls = classOf.get(key);
        let out: ENode = { ...n, attrs, ...(tight ? { tight } : {}), style: [], children: finalize(n.children), ...(layerId ? { layerId } : {}) };
        // a layer a driver moves is found by the driver script through this mark (only layers drivers carry get one)
        if (layerId && drivenLayerIds.has(layerId)) out.attrs["data-ll"] = layerId;
        // a tilt is drawn with perspective, in front of the layer's own transform, so the script is told both
        if (layerId && tiltedLayerIds.has(layerId)) out.attrs["data-ll-tilt"] = `${Number(layers[layerId]?.properties["transform.perspective"]) || 0}|${n.style.find(([property]) => property === "transform")?.[1] ?? ""}`;
        // a layer a driver reads the scroll position of (view) is found by its box
        if (layerId && viewLayerIds.has(layerId)) out.attrs["data-ll-view"] = layerId;
        // a text with motion carries its words and settings for the script to compute from
        if (layerId && layers[layerId]?.archetype === "text") {
          const cfg = textFxOf((p) => layers[layerId].properties[p]);
          if (cfg) out.attrs["data-ll-fx"] = JSON.stringify({ mode: cfg.mode, text: String(layers[layerId].properties["content.text"] ?? ""), seed: cfg.seed, caret: cfg.caret, words: cfg.words, decimals: cfg.decimals });
        }
        if (layerId && transitions?.sharedLayers.has(layerId)) out.attrs["data-shared"] = transitions.sharedLayers.get(layerId)!;
        // a layer a scroll animation moves is found by the scroll script
        if (layerId && scrollLayerIds.has(layerId)) out.attrs["data-ll-scroll"] = layerId;
        // and so is each copy of a layer whose copies react to the pointer or the scroll
        if (copyOf && copyIndex && liveEffectorIds.has(copyOf)) out.attrs["data-ll-copy"] = `${copyOf}:${copyIndex}`;
        // a layer with behaviour code, and the layers its code asks for by name
        if (layerId && coded.has(layerId)) out.attrs["data-ll-code"] = layerId;
        if (layerId && behaviour.names.has(layers[layerId]?.name)) out.attrs["data-name"] = layers[layerId].name;
        if (layerId && out.tag === "div") out.tag = exportTag(layers[layerId], out);
        if (cls) out.attrs.class = cls;
        // the element's tag is known now: its rule loses what says nothing on that tag, and takes off what the tag brings
        const rule = cls && !options.only ? ruleOf.get(cls) : undefined;
        if (rule) {
          const lean = leanDecls(rule.decls, out.tag);
          rule.decls = out.tag === n.tag ? lean : [...tagReset(out.tag).filter(([k]) => !lean.some(([other]) => other === k)), ...lean];
        }
        if (out.tag === "img" && !options.only) out.attrs = { ...(first?.later.has(n) ? { loading: "lazy" } : n === first?.main ? { fetchpriority: "high" } : {}), decoding: "async", ...out.attrs };
        if (layerId) {
          out.animationBaseFilter = n.style.find(([property]) => property === "filter")?.[1];
          out.keeps3d = n.style.some(([property, value]) => property === "transform-style" && value === "preserve-3d");
          nodeOfLayer.set(layerId, out);
        }
        const layer: Layer | undefined = layerId ? layers[layerId] : undefined;
        if (layer?.section) out.attrs.id = anchorOf(layer);
        if (layer?.link) {
          const dest = resolveLink(doc, layer.link);
          if (dest && dest.kind !== "frame") {
            let href: string | null = null;
            let blank = false;
            if (dest.kind === "url") {
              href = dest.url;
              blank = !/^(?:\/|mailto:|tel:)/.test(dest.url); // another site opens beside this one; the same site and an address don't
            } else {
              const to = routeOf.get(dest.pageId);
              if (to) href = hrefBetween(fromRoute, to, hrefs, dest.kind === "anchor" ? dest.anchor : undefined);
            }
            if (href && layer.properties["export.tag"] === "a" && (out.tag === "div" || out.tag === "a")) {
              // the layer is the link itself: it takes the focus, and there is no element around it
              out.tag = "a";
              Object.assign(out.attrs, { href, ...(blank ? { target: "_blank", rel: "noopener noreferrer" } : {}) });
              nodeOfLayer.set(layerId!, out);
            } else if (href) {
              const wrap: ENode = { tag: "a", attrs: { class: "lnk", href, ...(blank ? { target: "_blank", rel: "noopener noreferrer" } : {}) }, style: [], children: [out] };
              nodeOfLayer.set(layerId!, out);
              out = wrap;
            }
          }
        }
        return out;
      });
    switches.push(...variants);
    const tree = finalize(baseView.roots);
    return { tree, blocks, classOf, nodeOfLayer, families: first?.families ?? [] };
  };

  const pageAssets = new Map<string, Set<string>>();
  const roots = pagesList.map((p) => {
    const assets = new Set<string>();
    pageAssets.set(p.id, assets);
    return { page: p, plan: planRoot(p.id, options.only && options.onlyAs !== "section" ? "component" : "page", p.route, options.hrefs, assets) };
  });

  // a loading page is planned like a page, at the route of the page it leads to
  const loadingRoots = [...loadingOf.values()].map((l) => {
    const route = (l.toRootId ? routeOf.get(l.toRootId) : undefined) ?? "/";
    const assets = new Set<string>();
    pageAssets.set(l.rootId, assets);
    const page = { id: l.rootId, name: "Loading", route, title: "Loading" };
    return { page, plan: planRoot(l.rootId, "page", route, options.hrefs, assets) };
  });

  // components: React targets use a component file for every component an instance (or a main) on a page can call
  const components = new Map<string, ComponentPlan>();
  if (options.components) {
    const defs = new Map<string, ComponentDef>();
    for (const { page, plan } of [...roots, ...loadingRoots]) componentize(doc, plan, page.id, defs, components, planRoot, siteAssets, warnings);
  }

  const pages: PagePlan[] = [...roots, ...loadingRoots].map(({ page, plan }) => {
    let blocks = plan.blocks;
    if (options.styling === "tailwind") {
      applyTailwind([plan.tree], blocks);
      blocks = [];
    }
    return { id: page.id, name: page.name, route: page.route, title: page.title, tree: plan.tree, blocks, assets: pageAssets.get(page.id)!, families: plan.families, ...(loadingOf.has(page.id) ? { kind: "loading" as const } : {}) };
  });
  const comps = [...components.values()];
  if (options.styling === "tailwind") {
    for (const c of comps) for (const v of c.variants) {
      applyTailwind(v.tree, v.blocks);
      v.blocks = [];
    }
  }
  const uploads: { id: string; family: string; mime: string }[] = [];
  const trees = [...pages.flatMap((p) => p.tree), ...comps.flatMap((c) => c.variants.flatMap((v) => v.tree))];
  const effects = markEffects(trees, liveMattes);
  const motion = buildTimedMotion(doc, trees);
  const variants = variantsIn(trees, switches);
  let linked = false;
  walk(trees, (n) => {
    if (n.tag === "a" && n.attrs.class !== "lnk") linked = true;
  });
  const motionCss = [linked ? LINK_RESET : "", variants.css, motion.source, transitions ? pageTransitionsCss(transitions, options.hrefs === "files") : ""].filter(Boolean).join("\n\n");
  warnings.push(...motion.warnings);
  return { ...finishFonts(doc, pages, doc.layers, uploads, siteAssets, warnings, modeIds.slice(1), comps), motionCss, behaviour, textMotion: motion.text, effects, transitions, variantSwaps: variants.used ? variants.swaps : null };
}

/** Tailwind: the declarations become utilities on the element; modes and media become variants. */
function applyTailwind(trees: ENode[][] | ENode[], blocks: CssBlock[]): void {
  const utilities = new Map<string, string[]>();
  for (const b of blocks) {
    const variant = !b.wrapper ? "" : b.wrapper.includes("prefers-reduced-motion") ? "motion-reduce:" : `max-[${b.wrapper.replace(/^@media \(max-width: /, "").replace(/px\)$/, "")}px]:`;
    for (const r of b.rules) {
      const m = /^(?:\[data-mode="([^"]+)"\] )?\.([^:]+)(:hover|:active|:focus-within)?$/.exec(r.selector);
      if (!m) continue;
      const modeVariant = (m[1] ? `[[data-mode=${m[1]}]_&]:` : "") + (m[3] ? `${m[3].slice(1)}:` : "");
      const list = utilities.get(m[2]) ?? [];
      for (const [k, v] of r.decls) list.push(tailwindUtility(k, v, `${variant}${modeVariant}`));
      utilities.set(m[2], list);
    }
  }
  const forest = (Array.isArray(trees[0]) ? (trees as ENode[][]).flat() : (trees as ENode[]));
  walk(forest, (n) => {
    const c = n.attrs.class;
    if (c && utilities.has(c)) n.attrs.class = utilities.get(c)!.join(" ");
  });
}

import { firstScreen, leanDecls } from "./optimize";
import { behaviourPlan, type BehaviourPlan } from "../runtime/behaviour";
import { fontPlan, googleFontsUrl, missingFamilies } from "../../fonts/families";
import { EDITOR_ONLY_ATTRIBUTES } from "../../document/editorOnly";
import { exportableDrivers, exportableEffectors, exportableProps, viewLayerIdsOf } from "../runtime/drivers";
import { exportableScrollClips } from "../runtime/scrollClips";
import { textFxOf } from "../../text/textFx";
import { CUSTOM_STYLE_PATH, customDeclaration } from "../../style/styleCode";

function finishFonts(doc: MotionDocument, pages: PagePlan[], layers: Record<string, Layer>, uploads: { id: string; family: string; mime: string }[], siteAssets: Set<string>, warnings: string[], extraModes: string[], components: ComponentPlan[] = []): Omit<SitePlan, "behaviour"> {
  const display: FontDisplay = doc.fontDisplay ?? "swap";
  // only the layers of the exported pages and components: a frame that isn't exported doesn't bring its fonts
  const inPages: Record<string, Layer> = {};
  const roots = new Set([...pages.map((p) => p.id), ...components.flatMap((c) => c.variants.map((v) => v.mainId))]);
  for (const l of Object.values(layers)) {
    let cur: Layer | undefined = l;
    let guard = 0;
    while (cur && guard++ < 10_000) {
      if (roots.has(cur.id)) {
        inPages[l.id] = l;
        break;
      }
      cur = cur.parentId ? layers[cur.parentId] : undefined;
    }
  }
  const plan = fontPlan(inPages, doc.assets);
  for (const family of missingFamilies(inPages, plan)) warnings.push(`The font "${family}" is not in the export: visitors who don't have it see another font. Import its file, or choose a font from the list.`);
  for (const u of plan.uploads) {
    const family = assetFamily(u);
    if (family) {
      uploads.push({ id: u.id, family, mime: u.mime });
      siteAssets.add(u.id);
    }
  }
  return { pages, fonts: { googleUrl: googleFontsUrl(plan, display), uploads, display }, assets: siteAssets, warnings, extraModes, components };
}

