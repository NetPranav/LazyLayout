/**
 * ============================================================================
 * EXPORT A SECTION: ONE FILE TO DROP INTO ANOTHER SITE
 * ============================================================================
 * A site export writes a whole app (pages, routing, a package file). A section export writes one layer (a footer, a
 * hero, one of several designs) as a single file to use in a site that already exists:
 *
 * - **One file per section.** Its markup, its CSS and the scripts its motion needs are all inside it; it imports nothing
 *   but its framework, so there is nothing to install. React (`.tsx`, for Next.js and Vite), Vue (`.vue`), Svelte
 *   (`.svelte`) or an HTML snippet.
 * - **Nothing global.** Every rule sits under the section's own class; there is no page reset and nothing on `body`.
 * - **It fits its space.** Breakpoints follow the section's own width (container queries), not the window's, so it lays
 *   out right in a column as well as across the page.
 * - **Its texts, pictures and links are props** with the design's values as defaults (`<Footer email="…" />`).
 * - **Pictures and fonts** go in `public/lazylayout/<section>/` (an HTML snippet: `lazylayout/<section>/`) and are linked
 *   from the site root, so they cannot overwrite the site's own files.
 * - **Left out:** what belongs to a whole site (routing, page transitions, smooth scrolling, loading pages). Links to
 *   other pages of the design keep their routes.
 * ============================================================================
 */

import type { Layer, MotionDocument } from "../../document/schema";
import { isEditorOnlyLayer } from "../../document/editorOnly";
import { buildDriversExport } from "../runtime/drivers";
import { buildEffectsSource } from "../runtime/effects";
import { buildScrollClipsSource, exportableScrollClips } from "../runtime/scrollClips";
import { buildVariantsSource } from "../runtime/variants";
import { assetFamily } from "../../fonts/families";
import { buildPlan } from "../site/plan";
import { cssText, type CssBlock } from "../site/css";
import { decodeText, walk, type ENode } from "../site/markup";
import { toHtml, toJsx } from "../site/serialize";
import { toVueTemplate } from "../site/serializeVue";
import { toSvelteMarkup } from "../site/serializeSvelte";
import { assetFileName, withAssetPaths, type AssetBytes, type SiteFile } from "../site/targets";

export type SectionTarget = "react" | "vue" | "svelte" | "html";

export interface SectionInfo {
  /** The layer exported. */
  id: string;
  name: string;
  /** The component's name (PascalCase), and the folder name of its pictures (kebab-case). */
  component: string;
  slug: string;
  /** The section's file. */
  file: string;
  /** The props it takes, with their defaults. */
  props: { name: string; kind: "text" | "image" | "link"; fallback: string }[];
}

export interface SectionExport {
  files: SiteFile[];
  /** Every asset id the sections draw (pictures and fonts), so a caller can read their bytes and build again. */
  assetIds: string[];
  warnings: string[];
  sections: SectionInfo[];
}

export interface SectionExportOptions {
  target: SectionTarget;
  /** Where the component file goes in the zip: `components/lazylayout` (Next.js) or `src/components/lazylayout` (Vite). */
  folder?: string;
  /** React only: start the file with `"use client"` (Next.js App Router; default true). Vite has no use for it. */
  useClient?: boolean;
  /** The bytes of each asset the sections use, by id (missing ones are named in the warnings). */
  assets?: ReadonlyMap<string, AssetBytes>;
}

const words = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, " ").trim().split(" ").filter(Boolean);
const pascal = (s: string) => {
  const name = words(s).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Section";
  return /^[0-9]/.test(name) ? `Section${name}` : name;
};
const camel = (s: string) => {
  const name = words(s).map((w) => (/^[A-Z0-9]+$/.test(w) ? w.toLowerCase() : w)).map((w, i) => (i === 0 ? w[0].toLowerCase() + w.slice(1) : w[0].toUpperCase() + w.slice(1))).join("") || "text";
  return /^[0-9]/.test(name) ? `t${name}` : name;
};
const kebab = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
const RESERVED = new Set(["class", "className", "key", "ref", "children", "default", "function", "return", "new", "delete", "in", "if", "for", "var", "let", "const", "props", "style"]);

function unique(base: string, used: Set<string>): string {
  let name = RESERVED.has(base) ? `${base}Text` : base;
  for (let n = 2; used.has(name); n++) name = `${base}${n}`;
  used.add(name);
  return name;
}

/** The layers in a layer's subtree (itself included). */
function subtreeOf(layers: Record<string, Layer>, id: string): Set<string> {
  const out = new Set<string>();
  const visit = (at: string, depth: number) => {
    const layer = layers[at];
    if (!layer || out.has(at) || depth > 256) return;
    out.add(at);
    for (const c of layer.children) visit(c, depth + 1);
  };
  visit(id, 0);
  return out;
}

/**
 * The document as the section sees it: its own layers (the section a top-level, responsive root), the site's pages as
 * empty frames (so links to them keep their routes), and only the motion of its own layers.
 */
export function sectionDocument(doc: MotionDocument, id: string): MotionDocument {
  const own = subtreeOf(doc.layers, id);
  const layers: Record<string, Layer> = {};
  for (const l of Object.values(doc.layers)) {
    if (own.has(l.id)) layers[l.id] = l;
    else if (l.parentId === null && l.page) layers[l.id] = { ...l, children: [], properties: { "frame.x": l.properties["frame.x"] ?? 0 } } as Layer;
  }
  const root = doc.layers[id];
  layers[id] = { ...root, parentId: null, properties: { ...root.properties, "breakpoints.responsive": true } } as Layer;
  const mentions = (value: unknown) => {
    const text = JSON.stringify(value ?? null);
    for (const layerId of own) if (text.includes(`"${layerId}"`)) return true;
    return false;
  };
  const bindings = Object.fromEntries(
    Object.entries(doc.bindings ?? {})
      .filter(([, b]) => mentions((b as { target?: unknown }).target))
      .map(([k, b]) => {
        const owner = (b as { ownerLayerId?: string | null }).ownerLayerId;
        return [k, owner && !own.has(owner) ? { ...b, ownerLayerId: id } : b];
      }),
  ) as MotionDocument["bindings"];
  const clips = Object.fromEntries(Object.entries(doc.clips ?? {}).filter(([, c]) => own.has(c.layerId))) as MotionDocument["clips"];
  const states = Object.fromEntries(Object.entries(doc.states ?? {}).filter(([, s]) => own.has(s.layerId))) as MotionDocument["states"];
  return { ...doc, layers, bindings, clips, states };
}

/**
 * What a person can export as a section: the selected layers first, then every top-level frame (each of several designs)
 * and the sections inside them. Layers that exist only in the editor are left out.
 */
export function sectionCandidates(doc: MotionDocument, selected: readonly string[] = []): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = [];
  const seen = new Set<string>();
  const add = (layer: Layer | undefined, label: string) => {
    if (!layer || seen.has(layer.id) || isEditorOnlyLayer(layer)) return;
    seen.add(layer.id);
    out.push({ id: layer.id, label });
  };
  for (const id of selected) add(doc.layers[id], `${doc.layers[id]?.name ?? id} (selected)`);
  const frames = Object.values(doc.layers)
    .filter((l) => l.parentId === null && !isEditorOnlyLayer(l))
    .sort((a, b) => (Number(a.properties["frame.x"]) || 0) - (Number(b.properties["frame.x"]) || 0));
  for (const f of frames) {
    add(f, f.name);
    for (const c of f.children) if (doc.layers[c]?.section) add(doc.layers[c], `${f.name} › ${doc.layers[c].name}`);
  }
  return out;
}

/** Template-literal text: backslashes, backticks and `${` kept as they are. */
const literal = (s: string) => s.replace(/\\/g, "\\\\").replace(/`/g, "\\`").replace(/\$\{/g, "\\${");

/** Turns the text, picture and link values of the markup into props, and returns them with their defaults. */
function propsOf(tree: ENode[], layers: Record<string, Layer>): SectionInfo["props"] {
  const used = new Set<string>();
  const props: SectionInfo["props"] = [];
  walk(tree, (n) => {
    if (n.tag === "#text") return;
    const layer = n.layerId ? layers[n.layerId] : undefined;
    // a text layer drawn as one run of text (a text whose words are animated is drawn by its script, and stays as it is)
    if (layer && n.children.length === 1 && n.children[0].tag === "#text" && !n.attrs["data-ll-fx"]) {
      const text = decodeText(n.children[0].text ?? "");
      if (text.trim()) {
        const generic = /^(text|label|heading|title|paragraph|caption|link|button)(\s*\d+)?$/i.test(layer.name.trim());
        const name = unique(camel(generic ? words(text).slice(0, 3).join(" ") || layer.name : layer.name), used);
        n.children[0] = { ...n.children[0], expr: name };
        props.push({ name, kind: "text", fallback: text });
      }
    }
    if (n.tag === "img" && n.attrs.src) {
      const name = unique(`${camel(layer?.name ?? "picture")}Src`, used);
      n.attrExprs = { ...(n.attrExprs ?? {}), src: name };
      props.push({ name, kind: "image", fallback: n.attrs.src });
    }
    if (n.tag === "a" && n.attrs.href) {
      const inner = n.children[0]?.layerId ? layers[n.children[0].layerId] : undefined;
      const name = unique(`${camel(inner?.name ?? "link")}Href`, used);
      n.attrExprs = { ...(n.attrExprs ?? {}), href: name };
      props.push({ name, kind: "link", fallback: n.attrs.href });
    }
  });
  return props;
}

/** A breakpoint follows the section's width: `@media (max-width: N)` becomes a container query on the section. */
function containerBlocks(blocks: readonly CssBlock[], scope: string): CssBlock[] {
  return blocks.map((b) => (b.wrapper && b.wrapper.startsWith("@media (max-width:") ? { ...b, wrapper: b.wrapper.replace("@media", `@container ${scope}`) } : b));
}

/** Every rule of the section's CSS under its own class: `.a` is `.ll-footer .a`, `[data-mode] .a` is `.ll-footer[data-mode] .a`. */
function scopeRules(blocks: readonly CssBlock[], scope: string): CssBlock[] {
  return blocks.map((b) => ({
    ...b,
    rules: b.rules.map((r) => ({
      ...r,
      selector: r.selector
        .split(",")
        .map((sel) => {
          const s = sel.trim();
          const mode = /^(\[data-mode="[^"]*"\])\s+(.*)$/.exec(s);
          return mode ? `.${scope}${mode[1]} ${mode[2]}` : `.${scope} ${s}`;
        })
        .join(", "),
    })),
  }));
}

/** The section's CSS and scripts, its markup (props in place) and its pictures, from the document. */
function planSection(doc: MotionDocument, id: string, slug: string, assets: ReadonlyMap<string, AssetBytes>, warnings: string[], withProps: boolean) {
  const sdoc = sectionDocument(doc, id);
  const plan = buildPlan(sdoc, { styling: "css", hrefs: "routes", only: id, onlyAs: "section", components: false });
  const page = plan.pages[0];
  if (!page) return null;
  for (const w of plan.warnings) if (!warnings.includes(w)) warnings.push(w);
  const scope = `ll-${slug}`;
  const names = new Map<string, string>();
  const files: SiteFile[] = [];
  const base = `/lazylayout/${slug}/`;
  for (const assetId of plan.assets) {
    const a = assets.get(assetId) ?? (sdoc.assets?.[assetId] ? { bytes: new Uint8Array(0), mime: sdoc.assets[assetId].mime, name: sdoc.assets[assetId].name } : null);
    if (!a) {
      warnings.push(`A picture or font (${assetId.slice(0, 8)}) is missing from this browser's asset store and was left out.`);
      continue;
    }
    const name = assetFileName(assetId, a.mime);
    names.set(assetId, name);
    files.push({ path: `__ASSETS__/${slug}/${name}`, content: a.bytes });
  }
  const urls = (text: string) => withAssetPaths(text, base, names);

  // A design whose layers are placed at fixed spots in its frame cannot reflow: in a narrower space it is drawn smaller as
  // a whole (never larger), in steps of 1% of its width, with CSS alone (no script, nothing moves on load)
  const rootLayer = sdoc.layers[id];
  const designWidth = Number(rootLayer.properties["frame.width"]) || 0;
  const rootClass = page.tree[0]?.tag !== "#text" ? (page.tree[0]?.attrs.class ?? "") : "";
  const placed = rootLayer.children.some((c) => sdoc.layers[c]?.properties.positioning === "absolute");
  // a design with its own tablet or phone layout keeps it: only one with no breakpoint changes of its own is scaled
  const ownBreakpoints = page.blocks.some((b) => b.wrapper && b.rules.some((r) => !r.selector.trim().endsWith(`.${rootClass}`)));
  const fit = designWidth > 0 && rootClass && placed && !ownBreakpoints ? { rootClass, width: designWidth } : null;
  // a section never draws outside its own box (a layer pushed past the frame's edge would cover the host page)
  const clipCss = rootClass ? `.${scope} > .${rootClass} {\n  overflow: clip;\n}` : "";
  const fitCss = fit
    ? [
        clipCss,
        `.${scope} > .${fit.rootClass} {\n  width: ${fit.width}px;\n  max-width: none;\n}`,
        ...Array.from({ length: 80 }, (_, i) => {
          const z = (99 - i) / 100;
          return `@container ${scope} (max-width: ${Math.round(fit.width * (z + 0.01) * 100) / 100 - 0.02}px) {\n  .${scope} > .${fit.rootClass} { zoom: ${z}; }\n}`;
        }),
      ].join("\n")
    : clipCss;
  // the CSS: fonts, the section's own box and reset, its rules (breakpoints as container queries), its timed motion
  const fontFaces = plan.fonts.uploads.map((u) => {
    const entry = sdoc.assets?.[u.id];
    const family = entry ? assetFamily(entry) : u.family;
    const format = u.mime === "font/woff2" ? "woff2" : u.mime === "font/woff" ? "woff" : u.mime === "font/otf" ? "opentype" : "truetype";
    return `@font-face {\n  font-family: "${family}";\n  src: url("${base}${names.get(u.id) ?? "missing.bin"}") format("${format}");\n  font-weight: 100 900;\n  font-display: ${plan.fonts.display};\n}`;
  });
  const own = `.${scope} {\n  display: block;\n  width: 100%;\n  container-type: inline-size;\n  container-name: ${scope};\n}\n\n.${scope},\n.${scope} *,\n.${scope} *::before,\n.${scope} *::after {\n  box-sizing: border-box;\n}\n\n.${scope} .lnk {\n  display: contents;\n  color: inherit;\n  text-decoration: none;\n}`;
  const css = urls(
    [
      plan.fonts.googleUrl ? `@import url("${plan.fonts.googleUrl}");` : "",
      ...fontFaces,
      own,
      cssText(scopeRules(containerBlocks(page.blocks, scope), scope)),
      fitCss,
      plan.motionCss ?? "",
    ]
      .filter(Boolean)
      .join("\n\n"),
  );

  // the scripts the motion needs, each only when used; the pointer is measured from the section
  const root = `[data-ll-section="${slug}"] > ${fit ? `.${fit.rootClass}` : ":not(style)"}`;
  const drivers = buildDriversExport(sdoc, { root });
  const scroll = exportableScrollClips(sdoc);
  for (const w of [...drivers.warnings, ...scroll.warnings]) if (!warnings.includes(w)) warnings.push(w);
  const scripts = [
    drivers.source,
    scroll.clips.length > 0 ? buildScrollClipsSource(scroll.clips) : null,
    plan.variantSwaps ? urls(buildVariantsSource(plan.variantSwaps)) : null,
    buildEffectsSource(plan.effects),
  ].filter((s): s is string => !!s);
  // once per page, however often the section is drawn (each script finds its elements as they come and go)
  const script = scripts.length > 0 ? `(function () {\n  var started = (window.__lazylayout = window.__lazylayout || {});\n  if (started[${JSON.stringify(slug)}]) return;\n  started[${JSON.stringify(slug)}] = true;\n${scripts.join("\n")}\n})();` : null;

  if (typeof doc.layers[id]?.properties["scroll.smooth"] === "number" && Number(doc.layers[id].properties["scroll.smooth"]) > 0) warnings.push("Smooth scrolling belongs to a whole page and is left out of a section.");

  // the markup: the section's root inside its own box, the values as props
  const tree: ENode[] = JSON.parse(JSON.stringify(page.tree));
  const props = withProps ? propsOf(tree, sdoc.layers) : [];
  for (const p of props) p.fallback = urls(p.fallback);
  walk(tree, (n) => {
    if (n.tag === "#text") {
      if (n.text) n.text = urls(n.text);
      return;
    }
    for (const [k, v] of Object.entries(n.attrs)) n.attrs[k] = urls(v);
  });
  const wrapper: ENode = { tag: "div", attrs: { class: scope, ...(plan.extraModes.length > 0 ? { "data-mode": "light" } : {}), "data-ll-section": slug }, style: [], children: tree };
  return { css, script, wrapper, props, files, assetIds: [...plan.assets] };
}

const header = (name: string, slug: string, use: string, hasAssets: boolean, folder: string) =>
  [
    `${name}: exported from LazyLayout as one section.`,
    "",
    `Use it: ${use}`,
    hasAssets ? `Pictures and fonts: put the ${folder}lazylayout/${slug}/ folder from the zip in your ${folder || "site's root "}folder (unzip the whole zip in your project's root and it lands there).` : "It has no pictures or fonts of its own.",
    "Nothing to install: it needs only its framework. Its styles are scoped to it, and its breakpoints follow its own width.",
  ].join("\n");

function reactFile(info: SectionInfo, s: NonNullable<ReturnType<typeof planSection>>, useClient: boolean): string {
  const n = info.component;
  const propType = info.props.length > 0 ? `export interface ${n}Props {\n${info.props.map((p) => `  ${p.name}?: string;`).join("\n")}\n}\n\n` : "";
  const args = info.props.length > 0 ? `{\n${info.props.map((p) => `  ${p.name} = ${JSON.stringify(p.fallback)},`).join("\n")}\n}: ${n}Props` : "";
  const body = toJsx([s.wrapper], { classExpr: (c) => `"${c}"`, classValue: (c) => `"${c}"` }, "    ").replace(`data-ll-section="${info.slug}">\n`, `data-ll-section="${info.slug}">\n      <style dangerouslySetInnerHTML={{ __html: CSS }} />\n`);
  const effect = s.script
    ? `  useEffect(() => {\n    // the section's motion: started once per page\n    if ((window as unknown as { __lazylayout?: Record<string, boolean> }).__lazylayout?.[${JSON.stringify(info.slug)}]) return;\n    const el = document.createElement("script");\n    el.textContent = SCRIPT;\n    document.body.appendChild(el);\n  }, []);\n`
    : "";
  return [
    useClient ? `"use client";` : "",
    `/*\n${header(n, info.slug, `import ${n} from "./${n}"; then <${n} /> anywhere in your page.`, s.files.length > 0, "public/").replace(/^/gm, " * ").replace(/^ \* $/gm, " *")}\n */`,
    s.script ? `import { useEffect } from "react";\n` : "",
    `const CSS = \`\n${literal(s.css)}\n\`;\n`,
    s.script ? `const SCRIPT = \`\n${literal(s.script)}\n\`;\n` : "",
    `${propType}export default function ${n}(${args}) {\n${effect}  return (\n${body}  );\n}\n`,
  ]
    .filter(Boolean)
    .join("\n");
}

function vueFile(info: SectionInfo, s: NonNullable<ReturnType<typeof planSection>>): string {
  const props = info.props.length > 0 ? `defineProps({\n${info.props.map((p) => `  ${p.name}: { type: String, default: ${JSON.stringify(p.fallback)} },`).join("\n")}\n});\n` : "";
  const mount = s.script ? `import { onMounted } from "vue";\n\nconst SCRIPT = \`\n${literal(s.script)}\n\`;\nonMounted(() => {\n  if (window.__lazylayout && window.__lazylayout[${JSON.stringify(info.slug)}]) return;\n  const el = document.createElement("script");\n  el.textContent = SCRIPT;\n  document.body.appendChild(el);\n});\n` : "";
  return `<!--\n${header(info.component, info.slug, `import ${info.component} from "./${info.component}.vue"; then <${info.component} /> in a template.`, s.files.length > 0, "public/")}\n-->\n<script setup>\n${mount}${props}</script>\n\n<template>\n${toVueTemplate([s.wrapper], "  ")}</template>\n\n<style>\n${s.css}\n</style>\n`;
}

function svelteFile(info: SectionInfo, s: NonNullable<ReturnType<typeof planSection>>): string {
  const props = info.props.length > 0 ? `  let { ${info.props.map((p) => `${p.name} = ${JSON.stringify(p.fallback)}`).join(", ")} } = $props();\n` : "";
  const mount = s.script ? `  import { onMount } from "svelte";\n  const SCRIPT = \`\n${literal(s.script)}\n\`;\n  onMount(() => {\n    if (window.__lazylayout && window.__lazylayout[${JSON.stringify(info.slug)}]) return;\n    const el = document.createElement("script");\n    el.textContent = SCRIPT;\n    document.body.appendChild(el);\n  });\n` : "";
  // the CSS is written as it is (Svelte would scope it to this file's markup and drop the rules it cannot see used)
  const style = `  const STYLE = ${JSON.stringify(`<style>\n${s.css}\n</style>`)};\n`;
  return `<!--\n${header(info.component, info.slug, `import ${info.component} from "./${info.component}.svelte"; then <${info.component} /> in your markup.`, s.files.length > 0, "public/")}\n-->\n<script>\n${mount}${props}${style}</script>\n\n<svelte:head>{@html STYLE}</svelte:head>\n${toSvelteMarkup([s.wrapper], "")}`;
}

function htmlFile(info: SectionInfo, s: NonNullable<ReturnType<typeof planSection>>): string {
  return `<!--\n${header(info.component, info.slug, "paste this where the section should go in your page.", s.files.length > 0, "")}\n-->\n<style>\n${s.css}\n</style>\n${toHtml([s.wrapper])}${s.script ? `<script>\n${s.script}\n</script>\n` : ""}`;
}

/** Each layer as one section file (and its pictures), for the target asked for. Layers that are missing are skipped. */
export function buildSectionExport(doc: MotionDocument, ids: readonly string[], options: SectionExportOptions): SectionExport {
  const warnings: string[] = [];
  const files: SiteFile[] = [];
  const sections: SectionInfo[] = [];
  const assetIds = new Set<string>();
  const usedNames = new Set<string>();
  const usedSlugs = new Set<string>();
  const ext = { react: "tsx", vue: "vue", svelte: "svelte", html: "html" }[options.target];
  const folder = options.target === "html" ? "lazylayout" : (options.folder ?? "components/lazylayout");
  const assetRoot = options.target === "html" ? "lazylayout" : "public/lazylayout";
  for (const id of ids) {
    const layer = doc.layers[id];
    if (!layer) continue;
    const component = unique(pascal(layer.name), usedNames);
    const slug = unique(kebab(layer.name), usedSlugs);
    const s = planSection(doc, id, slug, options.assets ?? new Map(), warnings, options.target !== "html");
    if (!s) continue;
    const file = options.target === "html" ? `${folder}/${slug}.html` : `${folder}/${component}.${ext}`;
    const info: SectionInfo = { id, name: layer.name, component, slug, file, props: s.props };
    const content = options.target === "react" ? reactFile(info, s, options.useClient !== false) : options.target === "vue" ? vueFile(info, s) : options.target === "svelte" ? svelteFile(info, s) : htmlFile(info, s);
    files.push({ path: file, content });
    for (const f of s.files) files.push({ path: f.path.replace("__ASSETS__", assetRoot), content: f.content });
    sections.push(info);
    for (const a of s.assetIds) assetIds.add(a);
  }
  return { files, assetIds: [...assetIds], warnings, sections };
}
