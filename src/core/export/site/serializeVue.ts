/** Writing a markup tree as a Vue 3 Single-File Component `<template>` block. */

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
  if (n.showIf) {
    parts.push(` v-if="${escapeAttr(n.showIf)}"`);
  }
  for (const [k, v] of Object.entries(n.attrs)) {
    if (n.attrExprs?.[k]) {
      parts.push(` :${k}="${escapeAttr(n.attrExprs[k])}"`);
      continue;
    }
    if (v === "" && (BOOLEAN_ATTRS.has(k) || k.startsWith("data-"))) {
      parts.push(` ${k}`);
      continue;
    }
    parts.push(` ${k}="${escapeAttr(v)}"`);
  }
  if (n.attrExprs) {
    for (const [k, expr] of Object.entries(n.attrExprs)) {
      if (!(k in n.attrs)) {
        parts.push(` :${k}="${escapeAttr(expr)}"`);
      }
    }
  }
  return parts.join("");
}

/** Static HTML/text carried safely inside a Vue template without triggering `{{ }}` interpolation. */
function staticVueText(raw: string): string {
  // Vue's compiler joins lines and runs of spaces in a template's text; in an expression the text is kept as it is
  if (raw.trim() !== "" && /\n|\s{2,}/.test(raw)) {
    const literal = JSON.stringify(decodeText(raw)).replace(/[<>&{}]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
    return `{{ ${literal} }}`;
  }
  return raw.replace(/\{\{/g, "&#123;&#123;").replace(/\}\}/g, "&#125;&#125;");
}

function propVue(name: string, val: string | number | boolean): string {
  if (typeof val === "string") {
    if (!val.includes("\n")) return ` ${name}="${escapeAttr(val)}"`;
    return ` :${name}="${escapeAttr(JSON.stringify(val))}"`;
  }
  return ` :${name}="${escapeAttr(JSON.stringify(val))}"`;
}

function inlineVue(n: ENode): string {
  if (n.tag === "#text") {
    return n.expr ? `{{ ${n.expr} }}` : staticVueText(n.text ?? "");
  }
  if (n.tag === "#component" && n.component) {
    const cls = n.attrs.class ? ` class="${escapeAttr(n.attrs.class)}"` : "";
    const props = Object.entries(n.component.props)
      .map(([k, v]) => propVue(k, v))
      .join("");
    const vIf = n.showIf ? ` v-if="${escapeAttr(n.showIf)}"` : "";
    return `<${n.component.name}${vIf}${cls}${props} />`;
  }
  const open = `<${n.tag}${attrText(n)}>`;
  return isVoid(n.tag) ? `<${n.tag}${attrText(n)} />` : `${open}${n.children.map(inlineVue).join("")}</${n.tag}>`;
}

function nodeVue(n: ENode, indent: string): string {
  if (n.tag === "#text") {
    return n.expr ? `{{ ${n.expr} }}` : staticVueText(n.text ?? "");
  }
  if (n.tag === "#component" && n.component) {
    const cls = n.attrs.class ? ` class="${escapeAttr(n.attrs.class)}"` : "";
    const props = Object.entries(n.component.props)
      .map(([k, v]) => propVue(k, v))
      .join("");
    const vIf = n.showIf ? ` v-if="${escapeAttr(n.showIf)}"` : "";
    return `${indent}<${n.component.name}${vIf}${cls}${props} />\n`;
  }
  const attrs = attrText(n);
  if (isVoid(n.tag)) return `${indent}<${n.tag}${attrs} />\n`;
  if (n.children.length === 0 || SVG_TEXT.has(n.tag) || n.children.some((c) => c.tag === "#text")) {
    return `${indent}<${n.tag}${attrs}>${n.children.map(inlineVue).join("")}</${n.tag}>\n`;
  }
  return `${indent}<${n.tag}${attrs}>\n${toVueTemplate(n.children, `${indent}  `)}${indent}</${n.tag}>\n`;
}

/** Serializes an `ENode[]` forest as Vue 3 `<template>` markup. */
export function toVueTemplate(nodes: readonly ENode[], indent = "  "): string {
  return nodes.map((n) => nodeVue(n, indent)).join("");
}
