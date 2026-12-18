/** Writing a markup tree and CSS as a Svelte 5 component (Runes syntax). */

import { decodeText, escapeAttr, isVoid, type ENode } from "./markup";

const SVG_TEXT = new Set(["text", "textPath", "tspan"]);
const BOOLEAN_ATTRS = new Set([
  "disabled",
  "checked",
  "readonly",
  "required",
  "autofocus",
  "multiple",
  "selected",
  "hidden",
  "controls",
  "autoplay",
  "loop",
  "muted",
  "open",
]);

function attrText(n: ENode): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(n.attrs)) {
    if (n.attrExprs?.[k]) {
      parts.push(` ${k}={${n.attrExprs[k]}}`);
      continue;
    }
    if (k === "class" && n.mergeClass) {
      parts.push(` class={[${JSON.stringify(v)}, props.class].filter(Boolean).join(" ")}`);
      continue;
    }
    if (v === "" && (BOOLEAN_ATTRS.has(k) || k.startsWith("data-"))) {
      parts.push(` ${k}`);
      continue;
    }
    parts.push(` ${k}="${staticSvelteText(escapeAttr(v))}"`);
  }
  if (n.attrExprs) {
    for (const [k, expr] of Object.entries(n.attrExprs)) {
      if (!(k in n.attrs)) {
        parts.push(` ${k}={${expr}}`);
      }
    }
  }
  return parts.join("");
}

/** Static HTML/text carried safely inside a Svelte template without evaluating `{` or `}`. */
function staticSvelteText(raw: string): string {
  // an asset's placeholder keeps its braces: the target swaps it for the file's path (`withAssetPaths`)
  return raw.replace(/\{\{asset:[0-9a-f]{64}\}\}|[{}]/g, (m) => (m === "{" ? "&#123;" : m === "}" ? "&#125;" : m));
}

function propSvelte(name: string, val: string | number | boolean): string {
  if (typeof val === "string") {
    if (!val.includes("\n")) return ` ${name}="${staticSvelteText(escapeAttr(val))}"`;
    return ` ${name}={${JSON.stringify(val)}}`;
  }
  return ` ${name}={${JSON.stringify(val)}}`;
}

function wrapShowIf(markup: string, showIf: string | undefined, indent: string): string {
  if (!showIf) return markup;
  const indented = markup.replace(/^(?!$)/gm, "  ");
  return `${indent}{#if ${showIf}}\n${indented}${indent}{/if}\n`;
}

function inlineSvelte(n: ENode): string {
  if (n.tag === "#text") {
    return n.expr ? `{${n.expr}}` : staticSvelteText(n.text ?? "");
  }
  if (n.tag === "#component" && n.component) {
    const cls = n.attrs.class ? ` class="${staticSvelteText(escapeAttr(n.attrs.class))}"` : "";
    const props = Object.entries(n.component.props)
      .map(([k, v]) => propSvelte(k, v))
      .join("");
    const call = `<${n.component.name}${cls}${props} />`;
    return n.showIf ? `{#if ${n.showIf}}${call}{/if}` : call;
  }
  const attrs = attrText(n);
  const el = isVoid(n.tag) ? `<${n.tag}${attrs} />` : `<${n.tag}${attrs}>${n.children.map(inlineSvelte).join("")}</${n.tag}>`;
  return n.showIf ? `{#if ${n.showIf}}${el}{/if}` : el;
}

function nodeSvelte(n: ENode, indent: string): string {
  if (n.tag === "#text") {
    return n.expr ? `{${n.expr}}` : staticSvelteText(n.text ?? "");
  }
  if (n.tag === "#component" && n.component) {
    const cls = n.attrs.class ? ` class="${staticSvelteText(escapeAttr(n.attrs.class))}"` : "";
    const props = Object.entries(n.component.props)
      .map(([k, v]) => propSvelte(k, v))
      .join("");
    return wrapShowIf(`${indent}<${n.component.name}${cls}${props} />\n`, n.showIf, indent);
  }
  const attrs = attrText(n);
  if (isVoid(n.tag)) {
    return wrapShowIf(`${indent}<${n.tag}${attrs} />\n`, n.showIf, indent);
  }
  if (n.tag === "style" || n.tag === "script") {
    const raw = n.children.map((c) => (c.tag === "#text" ? decodeText(c.text ?? "") : "")).join("");
    return wrapShowIf(`${indent}<${n.tag}${attrs}>${raw}</${n.tag}>\n`, n.showIf, indent);
  }
  if (n.children.length === 0 || SVG_TEXT.has(n.tag) || n.children.some((c) => c.tag === "#text")) {
    return wrapShowIf(`${indent}<${n.tag}${attrs}>${n.children.map(inlineSvelte).join("")}</${n.tag}>\n`, n.showIf, indent);
  }
  const inner = `${indent}<${n.tag}${attrs}>\n${toSvelteMarkup(n.children, `${indent}  `)}${indent}</${n.tag}>\n`;
  return wrapShowIf(inner, n.showIf, indent);
}

/**
 * Adapts page/component CSS rules for a Svelte 5 `<style>` block so external ancestor mode
 * attributes (`[data-mode="dark"]`) and child component placement classes compile with zero
 * unused-selector warnings.
 */
export function scopeSvelteCss(css: string, placementClasses: ReadonlySet<string> = new Set()): string {
  let out = css.replace(/\[data-mode="([^"]+)"\]/g, ':global([data-mode="$1"])');
  if (placementClasses.size > 0) {
    for (const cls of placementClasses) {
      const escaped = cls.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp(`(^|[^:A-Za-z0-9_-])(\\.${escaped})(?![A-Za-z0-9_-])`, "gm");
      out = out.replace(re, "$1:global($2)");
    }
  }
  return out;
}

/** Serializes an `ENode[]` forest as Svelte 5 template markup. */
export function toSvelteMarkup(nodes: readonly ENode[], indent = ""): string {
  return nodes.map((n) => nodeSvelte(n, indent)).join("");
}
