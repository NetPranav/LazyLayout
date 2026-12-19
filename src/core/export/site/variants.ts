/**
 * Click, hover and press interactions that switch a component's variant, in the exported site. In the editor such an
 * instance moves from one variant's look to the next (`components/variantMotion.ts`). Here the instance is written once,
 * in the look it has at rest; every other variant is a set of CSS rules under `[data-variant="<name>"]`, eased by the
 * instance's own transition, and a small script changes that attribute. So the code stays one tree and a short style
 * sheet, and it works the same in plain HTML and in every framework.
 */

import { triggeredValues, variantInstanceRoots, variantLook, variantTriggerOf, variantValuesOf, VARIANT_OWN_PROPS } from "../../components/variantMotion";
import type { Layer, MotionDocument } from "../../document/schema";
import { EDITOR_ONLY_ATTRIBUTES } from "../../document/editorOnly";
import { PRESENTATION_ATTRS, cssText, diffDecls, toCss, type CssBlock, type Decl, type Rule } from "./css";
import { walk, type ENode } from "./markup";

/** What CSS can't change: an element's text, or an attribute such as a path or a picture. By part, then by variant. */
export type VariantSwaps = Record<string, Record<string, { text?: string; attrs?: Record<string, string | null> }>>;

export interface VariantSwitch {
  /** The instance root's `data-variant-root`. */
  root: string;
  blocks: CssBlock[];
  swaps: VariantSwaps;
}

export interface VariantStates {
  layerId: string;
  on: "click" | "hover" | "press";
  /** The variants in the order a click goes through them; the first is the one shown at rest. */
  values: string[];
  /** All of the variant's values, for each entry of `values`. */
  looks: Record<string, string>[];
}

/** The instances with an interaction, and the variants it can show. */
export function variantStatesOf(doc: MotionDocument): VariantStates[] {
  return variantInstanceRoots(doc).flatMap((layerId) => {
    const trigger = variantTriggerOf(doc, layerId);
    if (!trigger) return [];
    const rest = variantValuesOf(doc, layerId);
    const looks = [rest];
    for (let at = rest; looks.length < 200; ) {
      at = triggeredValues(doc, layerId, trigger, at, rest);
      if (looks.some((l) => l[trigger.property] === at[trigger.property])) break;
      looks.push(at);
      if (trigger.on !== "click") break;
    }
    return looks.length > 1 ? [{ layerId, on: trigger.on, values: looks.map((l) => l[trigger.property]), looks }] : [];
  });
}

/** The layers of `doc` with an instance in the look of another variant. Where the instance sits stays its own. */
export function layersShowing(doc: MotionDocument, layerId: string, values: Record<string, string>): Record<string, Layer> | null {
  const look = variantLook(doc, layerId, values);
  if (!look) return null;
  const layers = { ...doc.layers };
  for (const [id, properties] of look) {
    let props: Record<string, unknown> = properties;
    if (id === layerId) {
      props = Object.fromEntries(Object.entries(properties).filter(([k]) => !VARIANT_OWN_PROPS.test(k)));
      for (const [k, v] of Object.entries(doc.layers[id].properties)) if (VARIANT_OWN_PROPS.test(k)) props[k] = v;
    }
    layers[id] = { ...doc.layers[id], properties: props } as Layer;
  }
  return layers;
}

const declsOf = (n: ENode): Decl[] => [...n.style, ...Object.entries(n.attrs).filter(([a]) => PRESENTATION_ATTRS.has(a)).map(([a, v]): Decl => [`@attr:${a}`, v])];
const plainAttrs = (n: ENode): Record<string, string> => Object.fromEntries(Object.entries(n.attrs).filter(([a]) => !PRESENTATION_ATTRS.has(a) && a !== "class" && a !== "style" && !EDITOR_ONLY_ATTRIBUTES.includes(a) && !a.startsWith("data-")));
const textOf = (n: ENode): string | null => (n.children.length > 0 && n.children.every((c) => c.tag === "#text") ? n.children.map((c) => c.text ?? "").join("") : null);
const decode = (s: string): string => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&");

/** Pairs each element of `base` with the one that draws the same thing in `other`: a layer by its id, the inside of one by its place. */
function pair(base: ENode, other: ENode, out: Map<ENode, ENode>, missing?: (parent: ENode, child: ENode, after: ENode | null) => void): void {
  out.set(base, other);
  const key = (n: ENode, counts: Map<string, number>): string => {
    const id = n.attrs["data-element-id"];
    if (id) return `#${id}`;
    const i = counts.get(n.tag) ?? 0;
    counts.set(n.tag, i + 1);
    return `${n.tag}[${i}]`;
  };
  const mine = new Map<string, ENode>();
  const a = new Map<string, number>();
  for (const c of base.children) if (c.tag !== "#text") mine.set(key(c, a), c);
  const b = new Map<string, number>();
  let after: ENode | null = null;
  for (const c of other.children) {
    if (c.tag === "#text") continue;
    const hit = mine.get(key(c, b));
    if (hit) {
      pair(hit, c, out, missing);
      after = hit;
    } else if (missing) {
      const copy = structuredClone(c);
      missing(base, copy, after);
      pair(copy, c, out);
      after = copy;
    }
  }
}

const overlay = (under: readonly Decl[], over: readonly Decl[]): Decl[] => {
  const m = new Map(under);
  for (const [k, v] of over) m.set(k, v);
  return [...m];
};

export interface VariantViews {
  /** Draws the instance alone at a breakpoint and mode (null: the base one), at rest or in the look of `values`. */
  draw: (bpId: string | null, modeId: string | null, values: Record<string, string> | null) => ENode | null;
  breakpoints: readonly { id: string; width: number }[];
  /** The modes besides the first. */
  modes: readonly string[];
  /** The CSS transition of one property, on the instance's own transition. */
  ease: (property: string) => string;
}

/** An instance whose other variants have been drawn. The elements only they have are already in `node`, hidden. */
export interface DrawnVariants {
  states: VariantStates;
  node: ENode;
  drawn: Map<ENode, ENode>[];
  hidden: Map<ENode, string>;
}

/** Draws the other variants of the instance at `node`, and puts the elements that only they have into it, hidden. */
export function drawVariants(node: ENode, states: VariantStates, views: VariantViews): DrawnVariants {
  const hidden = new Map<ENode, string>();
  const trees = states.looks.map((values, i) => (i === 0 ? null : views.draw(null, null, values)));
  const add = (parent: ENode, child: ENode, after: ENode | null) => {
    parent.children.splice(after ? parent.children.indexOf(after) + 1 : 0, 0, child);
    hidden.set(child, child.style.find(([k]) => k === "display")?.[1] ?? "revert");
    child.style = [...child.style.filter(([k]) => k !== "display"), ["display", "none"]];
  };
  // first every element any variant needs, then each variant against the whole
  for (const tree of trees) if (tree) pair(node, tree, new Map(), add);
  const drawn = trees.map((tree) => {
    const m = new Map<ENode, ENode>();
    if (tree) pair(node, tree, m);
    return m;
  });
  return { states, node, drawn, hidden };
}

/** The CSS of an instance's variants. `nameOf` gives each element's name (its class), which becomes its `data-part`. */
export function planVariants(v: DrawnVariants, views: VariantViews, nameOf: (n: ENode) => string): VariantSwitch {
  const { states, node, drawn, hidden } = v;
  const root = nameOf(node);
  const swaps: VariantSwaps = {};
  const nodes: ENode[] = [];
  walk([node], (n) => {
    if (n.tag !== "#text") nodes.push(n);
  });
  const restOf = (tree: ENode | null): Map<ENode, ENode> => {
    const m = new Map<ENode, ENode>();
    if (tree) pair(node, tree, m);
    return m;
  };
  const rest = restOf(views.draw(null, null, null));
  const parts = new Set<ENode>();
  const eased = new Map<ENode, Set<string>>();
  const said = states.values.map(() => new Map<ENode, Decl[]>());

  const rules = (at: number, prefix: string, under: Map<ENode, ENode>, now: Map<ENode, ENode>): Rule[] => {
    const out: Rule[] = [];
    for (const n of nodes) {
      const was = under.get(n);
      const is = now.get(n);
      const before = overlay(was ? declsOf(was) : hidden.has(n) ? n.style : is ? declsOf(n) : [], said[at].get(n) ?? []);
      let decls: Decl[];
      if (!is) decls = !was || before.some(([k, x]) => k === "display" && x === "none") ? [] : [["display", "none"]];
      else {
        const next = declsOf(is);
        // an element this variant alone has shows with the display it is drawn with
        decls = diffDecls(before, next.some(([k]) => k === "display") || !before.some(([k, x]) => k === "display" && x === "none") ? next : [...next, ["display", hidden.get(n) ?? "revert"]]);
      }
      if (decls.length === 0) continue;
      parts.add(n);
      said[at].set(n, overlay(said[at].get(n) ?? [], decls));
      const css = decls.map(toCss);
      const names = eased.get(n) ?? new Set<string>();
      for (const [k] of css) if (k !== "display") names.add(k);
      eased.set(n, names);
      const self = `[data-variant-root="${root}"][data-variant=${JSON.stringify(states.values[at])}]`;
      out.push({ selector: `${prefix}${n === node ? self : `${self} [data-part="${nameOf(n)}"]`}`, decls: css });
    }
    return out;
  };

  const blocks: CssBlock[] = [];
  states.looks.forEach((values, i) => {
    if (i === 0) return;
    blocks.push({ wrapper: null, rules: rules(i, "", rest, drawn[i]) });
    for (const n of nodes) {
      const is = drawn[i].get(n);
      if (!is) continue;
      const text = textOf(is);
      const mine = textOf(n);
      const a = plainAttrs(n);
      const b = plainAttrs(is);
      const changed = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]);
      if ((text === null || mine === null || text === mine) && changed.length === 0) continue;
      parts.add(n);
      const entry = (swaps[nameOf(n)] ??= {});
      const back = (entry[states.values[0]] ??= {});
      const here = (entry[states.values[i]] ??= {});
      if (text !== null && mine !== null && text !== mine) {
        here.text = decode(text);
        back.text = decode(mine);
      }
      for (const k of changed) {
        (here.attrs ??= {})[k] = b[k] ?? null;
        (back.attrs ??= {})[k] = a[k] ?? null;
      }
    }
  });
  const wide = said.map((m) => new Map(m));
  for (const bp of views.breakpoints) {
    const under = restOf(views.draw(bp.id, null, null));
    states.looks.forEach((values, i) => {
      if (i > 0) blocks.push({ wrapper: `@media (max-width: ${bp.width}px)`, rules: rules(i, "", under, restOf(views.draw(bp.id, null, values))) });
    });
  }
  for (const mode of views.modes) {
    wide.forEach((m, i) => (said[i] = new Map(m))); // a mode's rules lie over the widest screen's
    const under = restOf(views.draw(null, mode, null));
    states.looks.forEach((values, i) => {
      if (i > 0) blocks.push({ wrapper: null, rules: rules(i, `[data-mode="${mode}"] `, under, restOf(views.draw(null, mode, values))) });
    });
  }
  const selectorOf = (n: ENode) => (n === node ? `[data-variant-root="${root}"]` : `[data-variant-root="${root}"] [data-part="${nameOf(n)}"]`);
  const easing = [...eased].filter(([, props]) => props.size > 0).map(([n, props]): Rule => ({ selector: selectorOf(n), decls: [["transition", [...props].map(views.ease).join(", ")]] }));
  blocks.unshift({ wrapper: "@media (prefers-reduced-motion: no-preference)", rules: easing });

  node.attrs["data-variant-root"] = root;
  node.attrs["data-variant"] = states.values[0];
  node.attrs["data-variants"] = JSON.stringify(states.values);
  node.attrs["data-variant-on"] = states.on;
  for (const n of parts) if (n !== node) n.attrs["data-part"] = nameOf(n);
  // the same part can hold a text that a later variant leaves as it was: every variant says it
  for (const entry of Object.values(swaps)) for (const value of states.values) entry[value] ??= entry[states.values[0]];
  return { root, blocks, swaps };
}

/** The variant switches that ended up in the files: their style sheet and what the script swaps. */
export function variantsIn(trees: readonly ENode[], switches: readonly VariantSwitch[]): { css: string; swaps: VariantSwaps; used: boolean } {
  const roots = new Set<string>();
  walk(trees, (n) => {
    if (n.attrs["data-variant-root"]) roots.add(n.attrs["data-variant-root"]);
  });
  const kept = switches.filter((s) => roots.has(s.root));
  return {
    css: kept.length > 0 ? `/* Components that switch on click, hover or press: one set of rules for each variant. */\n${kept.map((s) => cssText(s.blocks)).join("\n")}` : "",
    swaps: Object.assign({}, ...kept.map((s) => s.swaps)) as VariantSwaps,
    used: kept.length > 0,
  };
}
