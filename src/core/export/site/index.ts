/**
 * Static export v1 (ROADMAP Phase 49): a document as a site. `buildSiteExport` draws every page with the stage's render
 * definitions at every breakpoint and mode, turns the result into classes and responsive CSS, and lays files out for
 * plain HTML, Vite + React or Next.js (App Router), with one stylesheet, CSS Modules or Tailwind utilities.
 */

import type { MotionDocument } from "../../document/schema";
import { creditsHtml, creditsMarkdown, designDepthWarnings, photoCredits } from "./designDepth";
import { buildPlan, type SitePlan, type Styling } from "./plan";
import { assetFileName, withAssetPaths, writeTarget, type AssetBytes, type SiteFile, type Target } from "./targets";
import { cssText } from "./css";
import { toHtml, toJsx } from "./serialize";
import { markLayers, takeLayerLines, type LayerLines } from "./layerLines";
import { toSvelteMarkup } from "./serializeSvelte";
import { toVueTemplate } from "./serializeVue";
import { buildDriversExport } from "../runtime/drivers";
import { buildScrollClipsSource, exportableScrollClips } from "../runtime/scrollClips";
import { buildTextMotionSource } from "../runtime/textMotion";
import { buildSmoothScrollSource } from "../runtime/smoothScroll";
import { buildVariantsSource } from "../runtime/variants";
import { buildEffectsSource } from "../runtime/effects";
import { buildBehaviourSource, type BehaviourPlan } from "../runtime/behaviour";
import { pageTransitionsScript } from "../runtime/pageTransitions";
import { chosenPages } from "./plan";

export type { LayerLines, SiteFile, Styling, Target, SitePlan };
export { buildPlan, chosenPages, exportedPages } from "./plan";

export interface SiteExportOptions {
  target: Target;
  styling: Styling;
  projectName?: string;
  /** The bytes of an imported file by its id; null when it is missing. */
  readAsset?: (id: string) => Promise<AssetBytes | null>;
  /** The 3D runtime's source (`public/runtime/scene3d.js`), asked for only when a page's behaviour code uses 3D. */
  readRuntime?: () => Promise<string | null>;
  /** The project's loading pages (see `PlanOptions.loading`). Only the Next.js target writes them, as `loading.tsx`. */
  loading?: { rootId: string; toRootId: string | null }[];
  /** Write a grid of identical plain dots as one element (default true); false draws every dot, for a test to compare the two. */
  dotGrids?: boolean;
  /** Only these pages (frame ids); null or left out: every page (see `PlanOptions.frames`). */
  frames?: readonly string[] | null;
}

export interface SiteExport {
  files: SiteFile[];
  warnings: string[];
  pages: { route: string; title: string }[];
}

export interface SiteExportSyncOptions extends Omit<SiteExportOptions, "readAsset"> {
  /** Preloaded asset bytes keyed by asset SHA-256 id. */
  assets?: ReadonlyMap<string, AssetBytes>;
  /** Emit missing-asset warnings for unprovided asset ids (default true). */
  warnMissingAssets?: boolean;
  /** Also say where each layer is written (`layerLines`). The files are the same either way. */
  layerLines?: boolean;
}

function prepareSiteExport(doc: MotionDocument, options: Omit<SiteExportOptions, "readAsset">) {
  const styling: Styling = options.target === "html" ? "css" : options.styling;
  const plan = buildPlan(doc, { dotGrids: options.dotGrids, styling: options.styling, hrefs: options.target === "html" ? "files" : "routes", components: options.target !== "html", loading: options.loading, frames: options.frames });
  const warnings = [...plan.warnings];
  if (options.target !== "next" && (options.loading?.length ?? 0) > 0) warnings.push("Loading pages are written for the Next.js target only (as loading.tsx); this export leaves them out.");
  const loadingRoutes = plan.pages.filter((p) => p.kind === "loading").map((p) => p.route);
  const twice = loadingRoutes.filter((r, i) => loadingRoutes.indexOf(r) !== i);
  if (twice.length > 0) warnings.push(`More than one loading page leads to ${[...new Set(twice)].join(", ")}; only the last is written.`);
  if (options.target === "html" && options.styling !== "css") warnings.push("Plain HTML is written with one stylesheet; Tailwind and CSS Modules are for component framework targets.");
  // Phase 130: what the design-depth features can't do exactly in an exported page
  for (const w of designDepthWarnings(doc)) if (!warnings.includes(w)) warnings.push(w);
  return { styling, plan, warnings };
}

/** Adds a script to the site: beside the pages of a plain site, in `public/` for a framework app, and linked from the HTML. */
function linkScript(files: SiteFile[], target: Target, name: string, source: string, inHead: boolean): void {
  files.push({ path: target === "html" ? name : `public/${name}`, content: source });
  for (const f of files) {
    if (typeof f.content !== "string") continue;
    if (target === "html" && f.path.endsWith("index.html")) {
      const up = "../".repeat(f.path.split("/").length - 1);
      f.content = inHead ? f.content.replace("</head>", `  <script src="${up}${name}"></script>\n  </head>`) : f.content.replace("</body>", `    <script src="${up}${name}" defer></script>\n  </body>`);
    } else if (target === "next" && f.path === "app/layout.tsx") {
      // `next/script` starts it once React has taken the page over: a script that changes an element before that makes React
      // draw the page again from nothing, and the script is left holding elements that are gone
      if (!f.content.includes('from "next/script"')) f.content = `import Script from "next/script";\n${f.content}`;
      f.content = f.content.replace("<body>{children}</body>", "<body>\n        {children}\n      </body>").replace("</body>", `  <Script src="/${name}" />\n      </body>`);
    } else if (target !== "html" && target !== "next" && f.path === "index.html") {
      f.content = f.content.replace("</body>", `    <script src="/${name}" defer></script>\n  </body>`);
    }
  }
}

function finalizeSiteExport(
  doc: MotionDocument,
  options: Omit<SiteExportOptions, "readAsset">,
  styling: Styling,
  plan: SitePlan,
  warnings: string[],
  assets: Map<string, AssetBytes>,
  behaviour: BehaviourPlan,
  runtime3d: string | null,
): SiteExport {
  const drivers = buildDriversExport(doc);
  const scroll = exportableScrollClips(doc);
  warnings.push(...drivers.warnings, ...scroll.warnings);
  const files = writeTarget(options.target, {
    plan: { ...plan, warnings },
    styling,
    projectName: options.projectName ?? "LazyLayout site",
    entries: doc.assets ?? {},
    assets,
  });
  const addScript = (name: string, source: string, inHead = false) => linkScript(files, options.target, name, source, inHead);
  // Drivers (Design track D4): a standalone script with only the operators the project uses. It finds its layers by `data-ll`
  // each frame, so it also works for elements a framework draws after it has loaded.
  if (drivers.source) addScript("lazylayout-drivers.js", drivers.source);
  if (plan.textMotion?.length) addScript("lazylayout-text.js", buildTextMotionSource(plan.textMotion));
  // Scroll animations (Design track D11): one script for the clips that scrub, reveal or pin
  if (scroll.clips.length > 0) addScript("lazylayout-scroll.js", buildScrollClipsSource(scroll.clips));
  // Smooth scrolling (Design track D14): one small script for the site, when a page frame asks for it
  const tau = Math.max(0, ...chosenPages(doc, options.frames).map((p) => { const v = doc.layers[p.id]?.properties["scroll.smooth"]; return typeof v === "number" && Number.isFinite(v) ? v : 0; }));
  if (tau > 0) addScript("lazylayout-smooth.js", buildSmoothScrollSource({ tau }));
  // Components that switch on click, hover or press
  if (plan.variantSwaps) {
    const source = withAssetPaths(buildVariantsSource(plan.variantSwaps), "assets/", new Map([...assets].map(([id, a]) => [id, assetFileName(id, a.mime)])));
    addScript("lazylayout-variants.js", source);
  }
  // The pointer halftone and lenses
  const effects = buildEffectsSource(plan.effects);
  if (effects) addScript("lazylayout-effects.js", effects);
  // Behaviour code: the scripts written for layers, last, so everything the others set up is there
  const code = buildBehaviourSource(behaviour, (entry) => `assets/${assetFileName(entry.id, entry.mime)}`);
  if (code) addScript("lazylayout-code.js", code);
  if (behaviour.three) {
    if (runtime3d) files.push({ path: options.target === "html" ? "lazylayout-3d.js" : "public/lazylayout-3d.js", content: runtime3d });
    else warnings.push("The 3D runtime (lazylayout-3d.js) could not be read and is missing from this export.");
  }
  // Page transitions: a framework app has them in its own code (`targets.ts`), a plain site in a script of the head
  if (options.target === "html" && plan.transitions) addScript("lazylayout-pages.js", pageTransitionsScript(plan.transitions), true);
  // Phase 130: stock photos' credits, as their licences ask (Phase 126 kept them with each photo)
  const credits = photoCredits(doc, plan.assets);
  if (credits.length > 0) {
    files.push({ path: "CREDITS.md", content: creditsMarkdown(credits) });
    if (options.target === "html") {
      for (const f of files) if (f.path.endsWith("index.html") && typeof f.content === "string") f.content = f.content.replace("</body>", `    ${creditsHtml(credits)}\n  </body>`);
    } else warnings.push(`This site uses ${credits.length} openly licensed photo${credits.length === 1 ? "" : "s"}: show the credits in CREDITS.md where they are used.`);
  }
  return { files, warnings, pages: plan.pages.filter((p) => p.kind !== "loading").map((p) => ({ route: p.route, title: p.title })) };
}

export async function buildSiteExport(doc: MotionDocument, options: SiteExportOptions): Promise<SiteExport> {
  const { styling, plan, warnings } = prepareSiteExport(doc, options);
  const assets = new Map<string, AssetBytes>();
  const behaviour = plan.behaviour;
  for (const id of plan.assets) {
    const bytes = options.readAsset ? await options.readAsset(id) : null;
    if (bytes) assets.set(id, bytes);
    else warnings.push(`A picture or font (${id.slice(0, 8)}) is missing from this browser's asset store and was left out.`);
  }
  return finalizeSiteExport(doc, options, styling, plan, warnings, assets, behaviour, behaviour.three && options.readRuntime ? await options.readRuntime() : null);
}

/** Synchronous site export for live Code mode preview; resolves asset filenames from `doc.assets` metadata when raw bytes aren't preloaded. */
export function buildSiteExportSync(doc: MotionDocument, options: SiteExportSyncOptions): SiteExport & { layerLines: Record<string, LayerLines> } {
  const { styling, plan, warnings } = prepareSiteExport(doc, options);
  if (options.layerLines) markLayers(plan);
  const assets = new Map<string, AssetBytes>(options.assets);
  for (const id of plan.assets) {
    if (assets.has(id)) continue;
    const entry = doc.assets?.[id];
    if (entry) {
      assets.set(id, { bytes: new Uint8Array(0), mime: entry.mime, name: entry.name });
    } else if (options.warnMissingAssets !== false) {
      warnings.push(`A picture or font (${id.slice(0, 8)}) is missing from this browser's asset store and was left out.`);
    }
  }
  const site = finalizeSiteExport(doc, options, styling, plan, warnings, assets, plan.behaviour, "/* The 3D runtime: three.js with the parts a page uses. The downloaded site has it whole. */\n");
  return { ...site, layerLines: options.layerLines ? takeLayerLines(site.files) : {} };
}

/** The files as text, for a viewer (binary files are named, not shown). */
export const textOf = (f: SiteFile): string => (typeof f.content === "string" ? f.content : `(${f.content.byteLength} bytes)`);

/** What the Code tab shows for a layer: its markup as HTML and as JSX, and its CSS (base rules, narrower breakpoints, other modes). */
export interface LayerCode {
  html: string;
  jsx: string;
  vue: string;
  svelte: string;
  css: string;
  tailwind: string;
  warnings: string[];
}

export function exportLayerCode(doc: MotionDocument, layerId: string): LayerCode | null {
  if (!doc.layers[layerId]) return null;
  const plain = buildPlan(doc, { styling: "css", hrefs: "routes", only: layerId });
  const tw = buildPlan(doc, { styling: "tailwind", hrefs: "routes", only: layerId });
  const page = plain.pages[0];
  if (!page) return null;
  const strip = (t: string) => t.replace(/\{\{asset:([0-9a-f]{64})\}\}/g, (_m, id: string) => `assets/${id.slice(0, 12)}`);
  return {
    html: strip(toHtml(page.tree)),
    jsx: strip(toJsx(page.tree, { classExpr: (c) => `"${c}"`, classValue: (c) => `"${c}"` }, "  ")),
    vue: strip(toVueTemplate(page.tree, "  ")),
    svelte: strip(toSvelteMarkup(page.tree, "")),
    css: strip([cssText(page.blocks), plain.motionCss].filter(Boolean).join("\n")),
    tailwind: strip(toJsx(tw.pages[0].tree, { classExpr: (c) => `"${c}"`, classValue: (c) => `"${c}"` }, "  ")),
    warnings: plain.warnings,
  };
}
