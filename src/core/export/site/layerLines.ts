/**
 * Where each layer is written in the exported files. The plan marks every element with its layer, the target writes
 * the files as usual, and the marks are then read for their lines and taken out, so the files are exactly what an
 * export without marks writes. This works for every target, because it looks at the written text and not at how it
 * was written.
 */

import { isVoid, walk, type ENode } from "./markup";
import type { SitePlan } from "./plan";
import type { SiteFile } from "./targets";

const MARK = "data-ll-layer-mark";

/** A layer's place in a file. Lines count from 0 and `end` is included. */
export interface LayerLines {
  path: string;
  start: number;
  end: number;
}

export function markLayers(plan: SitePlan): void {
  const mark = (n: ENode) => {
    if (!n.layerId || n.tag === "#text") return;
    if (n.component) n.component = { ...n.component, props: { ...n.component.props, [MARK]: n.layerId } };
    else n.attrs = { ...n.attrs, [MARK]: n.layerId };
  };
  for (const p of plan.pages) walk(p.tree, mark);
  for (const c of plan.components) for (const v of c.variants) walk(v.tree, mark);
}

/** Where the element whose opening tag starts at `at` ends: the index of the last character of its closing tag. */
function closeOf(text: string, at: number): number {
  const tag = /^<([A-Za-z][\w.-]*)/.exec(text.slice(at, at + 80))?.[1];
  if (!tag) return at;
  const tags = new RegExp(`<(/?)${tag}(?=[\\s>/])((?:"[^"]*"|[^>"])*)>`, "g");
  tags.lastIndex = at;
  let depth = 0;
  for (let m = tags.exec(text); m; m = tags.exec(text)) {
    if (m[1]) depth--;
    else if (!m[2].endsWith("/") && !isVoid(tag)) depth++;
    if (depth <= 0) return m.index + m[0].length - 1;
  }
  return at;
}

/** Reads the marks of every text file and takes them out of it. A layer drawn more than once keeps its first place. */
export function takeLayerLines(files: SiteFile[]): Record<string, LayerLines> {
  const found: Record<string, LayerLines> = {};
  const marked = new RegExp(` ${MARK}="([^"]*)"`, "g");
  for (const f of files) {
    if (typeof f.content !== "string" || !f.content.includes(MARK)) continue;
    const marks: { id: string; at: number }[] = [];
    let removed = 0;
    const text = f.content.replace(marked, (whole: string, id: string, at: number) => {
      marks.push({ id, at: at - removed });
      removed += whole.length;
      return "";
    });
    const starts = [0];
    for (let i = text.indexOf("\n"); i >= 0; i = text.indexOf("\n", i + 1)) starts.push(i + 1);
    let line = 0;
    for (const m of marks) {
      while (line + 1 < starts.length && starts[line + 1] <= m.at) line++;
      if (found[m.id]) continue;
      let end = line;
      const close = closeOf(text, text.lastIndexOf("<", m.at - 1));
      while (end + 1 < starts.length && starts[end + 1] <= close) end++;
      found[m.id] = { path: f.path, start: line, end };
    }
    f.content = text;
  }
  return found;
}
