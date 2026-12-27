/**
 * What makes an exported page light, without changing a pixel of it:
 * - `leanDecls`: a declaration that says what the browser does anyway is left out of a base rule;
 * - `groupRules`: rules with the same body are written once, with all their selectors;
 * - `firstScreen`: which pictures and fonts the first screen needs. The other pictures load as the visitor gets near them.
 */

import type { Layer } from "../../document/schema";
import type { CssBlock, Decl, Rule } from "./css";
import { walk, type ENode } from "./markup";

/** Initial values (with the reset every export carries), each with the properties that could have set something before it in the same rule. */
const NO_OPS: Record<string, { value: RegExp; family: RegExp }> = {
  "box-sizing": { value: /^border-box$/, family: /^box-sizing$/ },
  position: { value: /^static$/, family: /^position$/ },
  gap: { value: /^0(px)?$/, family: /gap$|^column/ },
  padding: { value: /^0(px)?$/, family: /^padding/ },
  "border-radius": { value: /^0(px)?$/, family: /^border.*radius$/ },
  "background-color": { value: /^transparent$/, family: /^background/ },
  "flex-direction": { value: /^row$/, family: /^flex/ },
  opacity: { value: /^1$/, family: /^opacity$/ },
};
/** Boxes the browser gives no text style of their own, so `inherit` says nothing on them. */
const PLAIN = new Set(["div", "span", "section", "main", "article", "aside", "header", "footer", "nav", "p", "a", "figure"]);
const INHERITED: Record<string, RegExp> = {
  color: /^color$/,
  "font-family": /^font/,
  "font-size": /^font/,
  "font-style": /^font/,
  "font-weight": /^font/,
  "line-height": /^(font|line-height)/,
  "letter-spacing": /^letter-spacing$/,
  "text-align": /^text-align/,
  "text-transform": /^text-transform$/,
  "white-space": /^(white-space|text-wrap)/,
  "overflow-wrap": /^(overflow|word)-wrap$/,
};
/** Tags the browser gives a padding (or a background) of their own: a zero there says something. */
const OWN_BOX = new Set(["button", "ul", "ol", "input", "textarea", "select", "td", "th", "fieldset", "iframe", "video", "progress", "meter"]);

/** `decls` without the ones that change nothing on an element of this tag. Only for a base rule: a narrower breakpoint may be setting a value back. */
export function leanDecls(decls: readonly Decl[], tag: string): Decl[] {
  if (OWN_BOX.has(tag)) return [...decls];
  return decls.filter(([property, value], at) => {
    const noOp = NO_OPS[property];
    const family = noOp?.value.test(value) ? noOp.family : value === "inherit" && PLAIN.has(tag) ? INHERITED[property] : undefined;
    return !family || decls.some(([other], i) => i < at && family.test(other)); // what comes after it wins anyway
  });
}

const ONE_CLASS = /^\.[A-Za-z_][\w-]*$/;

/**
 * Rules with the same body as one rule. An element has one class of its own here, so the order of the rules of a block says
 * nothing, as long as each of them is a single class written once; a block with anything else is left as it is.
 */
export function groupRules(blocks: readonly CssBlock[]): CssBlock[] {
  return blocks.map((block) => {
    const seen = new Set<string>();
    if (block.rules.some((r) => !ONE_CLASS.test(r.selector) || seen.size === seen.add(r.selector).size)) return block;
    const byBody = new Map<string, Rule>();
    for (const rule of block.rules) {
      if (rule.decls.length === 0) continue;
      const body = JSON.stringify(rule.decls);
      const same = byBody.get(body);
      if (same) same.selector += `,\n${block.wrapper ? "  " : ""}${rule.selector}`;
      else byBody.set(body, { selector: rule.selector, decls: rule.decls });
    }
    return { wrapper: block.wrapper, rules: [...byBody.values()] };
  });
}

/** A tall desktop window: what starts below it is not on the first screen. */
const FOLD = 900;

export interface FirstScreen {
  /** Pictures below the first screen: they load when the visitor gets near them. */
  later: Set<ENode>;
  /** The largest picture of the first screen, which the browser should fetch before the others. */
  main: ENode | null;
  /** The font families of the first screen's text, most used first. */
  families: string[];
}

/** Reads a page's base rendering. In a page that flows, its first two parts count as the first screen (a bar, then the opening). */
export function firstScreen(roots: readonly ENode[], layers: Record<string, Layer>): FirstScreen {
  let parts = roots.filter((n) => n.tag !== "#text");
  let parent: Layer | undefined;
  while (parts.length === 1 && parts[0].children.some((c) => c.tag !== "#text") && parts[0].tag !== "svg") {
    parent = layers[parts[0].attrs["data-element-id"]] ?? parent;
    parts = parts[0].children.filter((n) => n.tag !== "#text");
  }
  const layout = parent?.properties["layout.display"];
  const flows = layout === "flex" || layout === "grid";
  const later = new Set<ENode>();
  const fonts = new Map<string, number>();
  let main: ENode | null = null;
  let largest = 0;
  parts.forEach((part, i) => {
    const y = Number(layers[part.attrs["data-element-id"]]?.properties["frame.y"]);
    const below = flows ? i > 1 : y >= FOLD;
    walk([part], (n) => {
      if (n.tag === "img" && below) later.add(n);
      if (below) return;
      if (n.tag === "img") {
        const box = layers[n.attrs["data-element-id"]]?.properties ?? {};
        const area = (Number(box["frame.width"]) || 0) * (Number(box["frame.height"]) || 0);
        if (area > largest) [main, largest] = [n, area];
      }
      const family = n.style.find(([k]) => k === "font-family")?.[1].split(",")[0].trim().replace(/^["']|["']$/g, "");
      if (family && family !== "inherit") fonts.set(family, (fonts.get(family) ?? 0) + 1);
    });
  });
  return { later, main, families: [...fonts].sort((a, b) => b[1] - a[1]).map(([f]) => f) };
}
