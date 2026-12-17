import { createDocumentFromLayers, createLayer } from "../document/factories";
import { getDefaultProps, type LayerProps } from "../document/registry";
import type { Layer, MotionDocument } from "../document/schema";
import { cssText, type CssBlock, type Rule } from "../export/site/css";
import { buildPlan } from "../export/site/plan";
import { walk } from "../export/site/markup";

export const MAX_HTML_IMPORT_CHARS = 100_000;
const PREVIEW_WIDTH = 1440;
const PREVIEW_HEIGHT = 900;
const ROOT = "elem_canvas_root";
const HTML_ID = /^[a-zA-Z_][a-zA-Z0-9_-]*$/;
const TAGS = new Set("main article aside section header footer nav div span p h1 h2 h3 h4 h5 h6 ul ol li a button strong em b i small figure figcaption blockquote table thead tbody tr td th br hr".split(" "));
const POLICY = "default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'";

export interface HtmlMotionImport {
  document: MotionDocument;
  targets: Record<string, string>;
}

async function createMeasurementFrame(): Promise<HTMLIFrameElement> {
  const frame = document.createElement("iframe");
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.style.cssText = `position:fixed;left:-10000px;top:0;width:${PREVIEW_WIDTH}px;height:${PREVIEW_HEIGHT}px;border:0;pointer-events:none`;
  frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="${POLICY}"><body></body>`;
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("The HTML preview could not be opened.")), 5000);
      frame.addEventListener("load", () => { window.clearTimeout(timer); resolve(); }, { once: true });
      document.body.append(frame);
    });
    return frame;
  } catch (error) {
    frame.remove();
    throw error;
  }
}

/** Copy static content into a script-disabled measurement document. The original source is never adopted. */
function copyStatic(source: Node, into: Node, doc: Document) {
  if (source.nodeType === Node.TEXT_NODE) {
    into.appendChild(doc.createTextNode(source.textContent ?? ""));
  } else if (source instanceof Element) {
    const tag = source.localName;
    if (tag === "style") {
      const sheet = doc.createElement("style");
      sheet.textContent = source.textContent;
      doc.head.append(sheet);
    } else if (TAGS.has(tag)) {
      const element = doc.createElement(tag);
      for (const name of ["id", "class", "style", "dir", "lang"]) {
        const value = source.getAttribute(name);
        if (value !== null) element.setAttribute(name, value);
      }
      into.appendChild(element);
      for (const child of source.childNodes) copyStatic(child, element, doc);
    }
  }
}

export async function importHtmlForMotion(source: string): Promise<HtmlMotionImport> {
  if (source.length > MAX_HTML_IMPORT_CHARS) throw new Error("Use an HTML sample under 100 KB.");
  const inert = document.createElement("template");
  inert.innerHTML = source;
  if (inert.content.querySelectorAll("*").length > 500) throw new Error("Use an HTML sample with at most 500 elements.");
  const frame = await createMeasurementFrame();
  try {
    const doc = frame.contentDocument!;
    for (const child of inert.content.childNodes) copyStatic(child, doc.body, doc);
    const ids = new Map<string, number>();
    for (const element of inert.content.querySelectorAll("[id]")) ids.set(element.id, (ids.get(element.id) ?? 0) + 1);

    const targets: Record<string, string> = {};
    const layers: Layer[] = [];
    for (const element of doc.querySelectorAll("[id]")) {
      if (!HTML_ID.test(element.id) || ids.get(element.id) !== 1) continue;
      const box = element.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) continue;
      const computed = frame.contentWindow!.getComputedStyle(element);
      // Overwriting an existing CSS transform, filter or animation would change behavior in the original app.
      if (computed.transform !== "none" || computed.filter !== "none" || computed.animationName !== "none") continue;
      const text = element.querySelector("[id]") ? "" : (element.textContent ?? "").trim();
      const archetype = element.localName === "button" ? "button" : text ? "text" : "container";
      const id = `html_${layers.length + 1}`;
      const props: LayerProps = {
        ...getDefaultProps(archetype),
        positioning: "absolute",
        "frame.x": box.x,
        "frame.y": box.y,
        "frame.width": box.width,
        "frame.height": box.height,
        "appearance.background.color": computed.backgroundColor,
        "appearance.opacity": Number(computed.opacity),
        "appearance.radius": Number.parseFloat(computed.borderTopLeftRadius) || 0,
      };
      if (archetype !== "container") {
        props["typography.fontSize"] = Number.parseFloat(computed.fontSize);
        props["typography.fontWeight"] = computed.fontWeight;
        props["typography.color"] = computed.color;
        props[archetype === "button" ? "content.label" : "content.text"] = text;
      }
      targets[id] = element.id;
      layers.push(createLayer({ id, archetype, parentId: ROOT, name: element.id, properties: props }));
    }
    if (layers.length === 0) throw new Error("Give a visible static element a unique ID such as id=\"hero\". Elements with an existing transform, filter or animation are skipped.");
    const root = createLayer({
      id: ROOT,
      archetype: "container",
      name: "Imported HTML",
      children: layers.map((layer) => layer.id),
      properties: {
        "frame.width": PREVIEW_WIDTH, "frame.widthUnit": "px",
        "frame.height": Math.max(PREVIEW_HEIGHT, doc.documentElement.scrollHeight), "frame.heightUnit": "px",
        "appearance.background.color": "#ffffff",
      },
    });
    return { document: createDocumentFromLayers([root, ...layers]), targets };
  } finally {
    frame.remove();
  }
}

/** Emit a stylesheet for the original HTML's IDs. Only source-owned elements can be patched. */
export function exportHtmlMotion(doc: MotionDocument, targets: Record<string, string>) {
  const owns = (id: string) => Object.hasOwn(targets, id);
  const plan = buildPlan({
    ...doc,
    clips: Object.fromEntries(Object.entries(doc.clips).filter(([, clip]) => owns(clip.layerId))),
    states: Object.fromEntries(Object.entries(doc.states).filter(([, state]) => owns(state.layerId))),
  }, { styling: "css", hrefs: "files" });
  const ids = new Map<string, string>();
  const classes = new Map<string, string>();
  for (const page of plan.pages) {
    walk(page.tree, (node) => {
      const id = node.layerId ? targets[node.layerId] : undefined;
      if (typeof id !== "string" || !HTML_ID.test(id)) return;
      const motion = node.attrs["data-ll-motion"];
      if (motion) ids.set(motion, id);
      if (node.attrs.class) classes.set(node.attrs.class, id);
    });
  }
  const stateBlocks: CssBlock[] = [];
  for (const page of plan.pages) for (const block of page.blocks) {
    const rules: Rule[] = [];
    if (block.wrapper && !block.wrapper.includes("prefers-reduced-motion")) continue;
    for (const rule of block.rules) {
      const match = /^\.([\w-]+)(:hover|:active|:focus-within)?$/.exec(rule.selector);
      const id = match && classes.get(match[1]);
      if (!id || !match) continue;
      const decls = match[2] ? rule.decls : rule.decls.filter(([property]) => property === "transition");
      if (decls.length) rules.push({ selector: `#${id}${match[2] ?? ""}`, decls });
    }
    if (rules.length) stateBlocks.push({ wrapper: block.wrapper, rules });
  }
  const timed = plan.motionCss?.replace(/^  \[data-ll-motion="(\d+)"\] (.*)$/gm, (_rule, id: string, body: string) => {
    const selector = ids.get(id);
    return selector ? `  #${selector} ${body}` : "";
  }) ?? "";
  const warnings = plan.warnings.filter((warning) => warning.startsWith("Animation ") || warning.startsWith("State "));
  for (const clip of Object.values(doc.clips)) {
    if (clip.enabled && owns(clip.layerId) && (clip.trigger === "inView" || clip.trigger === "scrollProgress")) {
      warnings.push(`Animation "${clip.name}" needs the site scroll runtime. It is not in the source CSS download.`);
    }
  }
  for (const binding of Object.values(doc.bindings ?? {})) {
    if (binding.enabled && owns(binding.ownerLayerId)) {
      warnings.push(`Driver "${binding.name ?? binding.id}" needs the site driver runtime. It is not in the source CSS download.`);
    }
  }
  if (stateBlocks.length === 0 && ids.size === 0) return { source: "", warnings };
  return { source: [timed, cssText(stateBlocks)].filter(Boolean).join("\n"), warnings };
}
