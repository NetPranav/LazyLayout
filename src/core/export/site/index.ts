/**
 * Static export v1 (ROADMAP Phase 49): a document as a site. `buildSiteExport` draws every page with the stage's render
 * definitions at every breakpoint and mode, turns the result into classes and responsive CSS, and lays files out for
 * plain HTML, Vite + React or Next.js (App Router), with one stylesheet, CSS Modules or Tailwind utilities.
 */

import type { MotionDocument } from "../../document/schema";
import { creditsHtml, creditsMarkdown, designDepthWarnings, photoCredits } from "./designDepth";
import { buildPlan, type SitePlan, type Styling } from "./plan";
import { writeTarget, type AssetBytes, type SiteFile, type Target } from "./targets";
import { cssText } from "./css";
import { toHtml, toJsx } from "./serialize";
import { markLayers, takeLayerLines, type LayerLines } from "./layerLines";
import { toSvelteMarkup } from "./serializeSvelte";
import { toVueTemplate } from "./serializeVue";
import { buildDriversExport } from "../runtime/drivers";
import { buildScrollClipsSource, exportableScrollClips } from "../runtime/scrollClips";
import { buildSmoothScrollSource } from "../runtime/smoothScroll";
import { exportedPages } from "./plan";

export type { LayerLines, SiteFile, Styling, Target, SitePlan };
export { buildPlan, exportedPages } from "./plan";

export interface SiteExportOptions {
  target: Target;
  styling: Styling;
  projectName?: string;
  /** The bytes of an imported file by its id; null when it is missing. */
  readAsset?: (id: string) => Promise<AssetBytes | null>;
  /** The project's loading pages (see `PlanOptions.loading`). Only the Next.js target writes them, as `loading.tsx`. */
  loading?: { rootId: string; toRootId: string | null }[];
  /** Write a grid of identical plain dots as one element (default true); false draws every dot, for a test to compare the two. */
  dotGrids?: boolean;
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
  const plan = buildPlan(doc, { dotGrids: options.dotGrids, styling: options.styling, hrefs: options.target === "html" ? "files" : "routes", components: options.target !== "html", loading: options.loading });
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

function finalizeSiteExport(
  doc: MotionDocument,
  options: Omit<SiteExportOptions, "readAsset">,
  styling: Styling,
  plan: SitePlan,
  warnings: string[],
  assets: Map<string, AssetBytes>,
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
  // Drivers (Design track D4): a standalone script for the plain HTML target, with only the operators the project uses.
  if (drivers.source) {
    if (options.target === "html") {
      files.push({ path: "lazylayout-drivers.js", content: drivers.source });
      for (const f of files) {
        if (!f.path.endsWith("index.html") || typeof f.content !== "string") continue;
        const up = f.path === "index.html" ? "" : "../".repeat(f.path.split("/").length - 1);
        f.content = f.content.replace("</body>", `    <script src="${up}lazylayout-drivers.js" defer></script>\n  </body>`);
      }
    } else {
      // The React targets serve the same standalone script from `public/`, linked from the app's HTML. The script finds its layers by
      // `data-ll` each frame, so it also works for elements React draws after it has loaded. (Not run in a Vite or Next build here.)
      files.push({ path: "public/lazylayout-drivers.js", content: drivers.source });
      for (const f of files) {
        if (typeof f.content !== "string") continue;
        if ((options.target === "vite" || options.target === "vue" || options.target === "svelte") && f.path === "index.html") f.content = f.content.replace("</body>", `    <script src="/lazylayout-drivers.js" defer></script>\n  </body>`);
        if (options.target === "next" && f.path === "app/layout.tsx") f.content = f.content.replace("<body>{children}</body>", `<body>\n        {children}\n        <script src="/lazylayout-drivers.js" defer />\n      </body>`);
      }
    }
  }
  // Scroll animations (Design track D11): one script for the clips that scrub, reveal or pin
  if (scroll.clips.length > 0) {
    const place = options.target === "html" ? "" : "public/";
    files.push({ path: `${place}lazylayout-scroll.js`, content: buildScrollClipsSource(scroll.clips) });
    for (const f of files) {
      if (typeof f.content !== "string") continue;
      if (options.target === "html" && f.path.endsWith("index.html")) {
        const up = f.path === "index.html" ? "" : "../".repeat(f.path.split("/").length - 1);
        f.content = f.content.replace("</body>", `    <script src="${up}lazylayout-scroll.js" defer></script>\n  </body>`);
      }
      if ((options.target === "vite" || options.target === "vue" || options.target === "svelte") && f.path === "index.html") f.content = f.content.replace("</body>", `    <script src="/lazylayout-scroll.js" defer></script>\n  </body>`);
      if (options.target === "next" && f.path === "app/layout.tsx") f.content = f.content.replace("</body>", `  <script src="/lazylayout-scroll.js" defer />\n      </body>`);
    }
  }
  // Smooth scrolling (Design track D14): one small script for the site, when a page frame asks for it
  const tau = Math.max(0, ...exportedPages(doc).map((p) => { const v = doc.layers[p.id]?.properties["scroll.smooth"]; return typeof v === "number" && Number.isFinite(v) ? v : 0; }));
  if (tau > 0) {
    const place = options.target === "html" ? "" : "public/";
    const href = options.target === "html" ? null : "/lazylayout-smooth.js";
    files.push({ path: `${place}lazylayout-smooth.js`, content: buildSmoothScrollSource({ tau }) });
    for (const f of files) {
      if (typeof f.content !== "string") continue;
      if (options.target === "html" && f.path.endsWith("index.html")) {
        const up = f.path === "index.html" ? "" : "../".repeat(f.path.split("/").length - 1);
        f.content = f.content.replace("</body>", `    <script src="${up}lazylayout-smooth.js" defer></script>\n  </body>`);
      }
      if ((options.target === "vite" || options.target === "vue" || options.target === "svelte") && f.path === "index.html") f.content = f.content.replace("</body>", `    <script src="${href}" defer></script>\n  </body>`);
      if (options.target === "next" && f.path === "app/layout.tsx") f.content = f.content.replace("</body>", `  <script src="${href}" defer />\n      </body>`);
    }
  }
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
  for (const id of plan.assets) {
    const bytes = options.readAsset ? await options.readAsset(id) : null;
    if (bytes) assets.set(id, bytes);
    else warnings.push(`A picture or font (${id.slice(0, 8)}) is missing from this browser's asset store and was left out.`);
  }
  return finalizeSiteExport(doc, options, styling, plan, warnings, assets);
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
  const site = finalizeSiteExport(doc, options, styling, plan, warnings, assets);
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
