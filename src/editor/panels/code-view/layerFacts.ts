/** What the Code inspector says about the selected layer, read from the document and from the exported code. */

import { resolveNamePath } from "@/core/components/instances";
import { getPropertyDefinition } from "@/core/document/properties";
import type { Clip, MotionDocument } from "@/core/document/schema";
import type { LayerLines } from "@/core/export/site";
import { propertyLabel } from "@/core/inspector/proModel";

export type Fact = [label: string, value: string];

export interface RuleGroup {
  /** Where the rules apply: "" at rest, "Hover", "Up to 768px", "Dark mode". */
  when: string;
  decls: Fact[];
}

const STATE_NAMES: Record<string, string> = { ":hover": "Hover", ":active": "Pressed", ":focus-within": "Focus" };

const sentence = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * The rules of the layer itself (not of the layers inside it), by where they apply. `css` is what `exportLayerCode`
 * writes: one declaration to a line, the layer's own rule first.
 */
export function layerRules(css: string): RuleGroup[] {
  const groups = new Map<string, Map<string, string>>();
  let own: string | null = null;
  let current: Map<string, string> | null = null;
  const wrappers: string[] = [];
  for (const raw of css.split("\n")) {
    const line = raw.trim();
    if (line.endsWith("{")) {
      const head = line.slice(0, -1).trim();
      if (head.startsWith("@")) {
        wrappers.push(head);
        continue;
      }
      wrappers.push("");
      const m = /^(?:\[data-mode="([^"]+)"\] )?\.([\w-]+)(:[\w-]+)?$/.exec(head);
      const around = wrappers.filter(Boolean);
      const narrow = around.map((w) => /^@media \(max-width: (.+)\)$/.exec(w)?.[1]);
      if (!m || narrow.some((w) => !w)) continue;
      own ??= m[2];
      if (m[2] !== own) continue;
      const when = [
        m[3] ? (STATE_NAMES[m[3]] ?? m[3]) : "",
        m[1] ? `${sentence(m[1])} mode` : "",
        ...narrow.map((w) => `Up to ${w}`),
      ].filter(Boolean).join(", ");
      current = groups.get(when) ?? new Map();
      groups.set(when, current);
    } else if (line === "}") {
      wrappers.pop();
      current = null;
    } else if (current) {
      const at = line.indexOf(":");
      if (at > 0) current.set(line.slice(0, at).trim(), line.slice(at + 1).replace(/;$/, "").trim());
    }
  }
  return [...groups].map(([when, decls]) => ({ when, decls: [...decls] }));
}

/** The attributes the layer's own element is written with, besides its class and the marks the export's scripts use. */
export function rootAttributes(html: string): Fact[] {
  const tag = /^\s*<[\w-]+((?:\s+[\w:-]+(?:="[^"]*")?)*)/.exec(html)?.[1] ?? "";
  return [...tag.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)]
    .filter(([, name]) => name !== "class" && name !== "style" && !name.startsWith("data-ll"))
    .map(([, name, value]): Fact => [name, value || "on"]);
}

/** The component properties that set this layer: "Label (text)". */
export function boundProperties(doc: Pick<MotionDocument, "layers" | "designComponents">, layerId: string): string[] {
  const out = new Set<string>();
  const above: string[] = [];
  for (let id: string | null | undefined = layerId; id && !above.includes(id); id = doc.layers[id]?.parentId) above.push(id);
  for (const comp of Object.values(doc.designComponents ?? {})) {
    const mains = new Set([comp.mainId, ...(comp.variants ?? []).map((v) => v.mainId)]);
    const root = above.find((id) => mains.has(id) || (doc.layers[id]?.instance?.root && doc.layers[id].instance?.component === comp.id));
    if (!root) continue;
    for (const p of comp.properties ?? []) if (resolveNamePath(doc.layers, root, p.path)?.id === layerId) out.add(`${p.name} (${p.type})`);
  }
  return [...out];
}

const TRIGGER_WORDS: Record<string, string> = {
  mount: "On load",
  hover: "On hover",
  press: "On press",
  click: "On click",
  focus: "On focus",
  inView: "When in view",
  scrollProgress: "With scrolling",
  pointerMove: "With the pointer",
  drag: "On drag",
  time: "On the timeline",
  unmount: "On leaving",
  layoutChange: "On layout change",
};

const UNITS: Record<string, string> = { deg: "\u00b0" };

function shown(property: string, value: unknown): string {
  if (typeof value !== "number") return String(value);
  const unit = getPropertyDefinition(property)?.unit ?? "";
  return `${Number(value.toFixed(3))}${UNITS[unit] ?? unit}`;
}

/** A clip as rows: when it plays, how long, its easing, and each animated property's first and last value. */
export function clipFacts(clip: Clip): Fact[] {
  const rows: Fact[] = [
    ["Plays", clip.trigger === "custom" ? `On ${clip.event ?? "an event"}` : (TRIGGER_WORDS[clip.trigger] ?? clip.trigger)],
    ["Timing", `${clip.duration} s${clip.delay ? `, delay ${clip.delay} s` : ""}`],
    ["Easing", clip.easing],
  ];
  if (clip.repeat) rows.push(["Repeat", clip.repeat === -1 ? "Forever" : `${clip.repeat} more time${clip.repeat === 1 ? "" : "s"}`]);
  for (const track of clip.tracks) {
    const keys = track.keyframes;
    if (track.muted || keys.length === 0) continue;
    const first = shown(track.property, keys[0].value);
    const last = shown(track.property, keys[keys.length - 1].value);
    rows.push([propertyLabel(track.property), keys.length === 1 ? first : `${first} to ${last}${keys.length > 2 ? ` (${keys.length} keys)` : ""}`]);
  }
  return rows;
}

/** Where a layer is in the code. A layer inside a component call is not written there itself: the call around it is. */
export function placeOfLayer(
  layers: MotionDocument["layers"],
  lines: Readonly<Record<string, LayerLines>>,
  layerId: string,
): { layerId: string; lines: LayerLines } | null {
  const seen = new Set<string>();
  for (let id: string | null | undefined = layerId; id && !seen.has(id); id = layers[id]?.parentId) {
    if (lines[id]) return { layerId: id, lines: lines[id] };
    seen.add(id);
  }
  return null;
}
