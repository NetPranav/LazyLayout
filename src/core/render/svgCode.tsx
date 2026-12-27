/**
 * SVG code: a drawing written as SVG markup, kept on an `svgGroup` layer (`svg.code`) and drawn inline. A picture made from an
 * SVG file is a picture: it can't use the page's fonts, take the layer's colour or have one of its lines moved. This can.
 *
 * The markup is cleaned by the same allow-list as an imported file (decision record 0008, R5) on every read, then built as
 * elements, never as an HTML string (R1). Ids get the layer's own prefix, so two copies on a page don't share a gradient.
 */
import React from "react";
import { trySanitizeSvg } from "../assets/svgSanitize";
import { decodeText, parseMarkup, type ENode } from "../export/site/markup";

export const MAX_SVG_CODE_CHARS = 200_000;

export interface SvgCode {
  viewBox?: string;
  preserveAspectRatio?: string;
  children: React.ReactNode;
}

const camel = (name: string) => name.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());

function toElement(n: ENode, key: number, prefix: string): React.ReactNode {
  if (n.tag === "#text") return decodeText(n.text ?? "");
  const props: Record<string, unknown> = { key };
  for (const [name, value] of Object.entries(n.attrs)) {
    if (name === "xmlns" || name === "class") continue;
    if (name === "id") props.id = prefix + value;
    else if (name === "href" && value.startsWith("#")) props.href = `#${prefix}${value.slice(1)}`;
    else props[name.startsWith("aria-") || name.startsWith("data-") ? name : camel(name)] = value.replace(/url\(\s*#/g, `url(#${prefix}`);
  }
  if (n.style.length > 0) props.style = Object.fromEntries(n.style.map(([k, v]) => [k.startsWith("--") ? k : camel(k), v]));
  const children = n.children.map((c, i) => toElement(c, i, prefix));
  return React.createElement(n.tag, props, ...children);
}

const cache = new Map<string, SvgCode | null>();

/** The drawing for stored SVG code, or null when there is none (or nothing of it may be drawn). */
export function svgCodeOf(stored: unknown, layerId: string): SvgCode | null {
  if (typeof stored !== "string" || stored.trim() === "" || stored.length > MAX_SVG_CODE_CHARS) return null;
  const key = `${layerId}\n${stored}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  let code: SvgCode | null = null;
  const clean = trySanitizeSvg(stored);
  if (clean) {
    const root = parseMarkup(clean).find((n) => n.tag === "svg");
    const prefix = `${layerId.replace(/[^A-Za-z0-9_-]/g, "_")}-`;
    if (root) code = { viewBox: root.attrs.viewBox, preserveAspectRatio: root.attrs.preserveAspectRatio, children: <>{root.children.map((c, i) => toElement(c, i, prefix))}</> };
  }
  if (cache.size > 2000) cache.clear();
  cache.set(key, code);
  return code;
}
