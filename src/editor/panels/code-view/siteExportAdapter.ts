"use client";

import { buildSiteExportSync, type SiteFile, type Styling, type Target } from "@/core/export/site";
import { exportCurrentSite } from "@/core/export/site/editorExport";
import { GSAPAnimationEmitter } from "@/compiler/emitters/GSAPAnimationEmitter";
import { samplesFromClips } from "@/core/animation/clipSamples";
import { ZipPacker } from "@/compiler/export/ZipPacker";
import type { MotionDocument } from "@/core/document/schema";
import type { PageDefinition } from "@/core/store/useProjectStore";
import type { AnimationSample } from "@/core/types/animations";
import type { EmittedFile } from "@/core/types/compiler";
import { effectiveStyling } from "./codeExportConfigStore";

export type CompiledLang = "tsx" | "ts" | "js" | "css" | "html" | "vue" | "svelte" | "json" | "md";

export interface CompiledFile {
  /** The file's path is its id (unique in the project). */
  id: string;
  name: string;
  dir: string;
  path: string;
  content: string;
  lang: CompiledLang;
  cat: "Pages" | "Components" | "Styles" | "Config";
  type: EmittedFile["type"];
  bytes?: number;
  isBinary?: boolean;
}

export interface CompiledSiteResult {
  files: CompiledFile[];
  warnings: string[];
  deps: string[];
  totalBytes: number;
  durationMs: number;
  target: Target;
  styling: Styling;
}

const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

export function langOfPath(path: string): CompiledLang {
  if (/\.tsx$/.test(path)) return "tsx";
  if (/\.css$/.test(path)) return "css";
  if (/\.html?$/.test(path)) return "html";
  if (/\.vue$/.test(path)) return "vue";
  if (/\.svelte$/.test(path)) return "svelte";
  if (/\.json$/.test(path)) return "json";
  if (/\.(js|mjs|cjs)$/.test(path)) return "js";
  if (/\.md$/.test(path)) return "md";
  return "ts";
}

export function categoryOfPath(path: string): CompiledFile["cat"] {
  if (
    /^app\/(.*\/)?(page|loading|layout)\.tsx$/.test(path) ||
    /^src\/pages\/.*\.(tsx|vue|svelte)$/.test(path) ||
    /^src\/App\.(tsx|vue|svelte)$/.test(path) ||
    /\.html?$/.test(path)
  ) {
    return "Pages";
  }
  if (/^(src\/)?components\//.test(path)) {
    return "Components";
  }
  if (/\.css$/.test(path)) {
    return "Styles";
  }
  return "Config";
}

/** Picks the primary entry page/component file to show first in CodePanel, CodeInspector, and ExportDialog. */
export function primaryEntryFile<T extends { path: string }>(files: readonly T[]): T | null {
  return (
    files.find((f) => f.path === "app/page.tsx") ??
    files.find((f) => /^src\/pages\/.*\.(tsx|vue|svelte)$/.test(f.path)) ??
    files.find((f) => /^src\/App\.(tsx|vue|svelte)$/.test(f.path)) ??
    files.find((f) => f.path === "index.html") ??
    files[0] ??
    null
  );
}

export function emittedTypeOfPath(path: string): EmittedFile["type"] {
  if (/\.css$/.test(path)) return "styles";
  if (/^(src\/)?components\//.test(path)) return "component";
  return "page";
}

export function extractPackageDeps(files: readonly SiteFile[]): string[] {
  const pkg = files.find((f) => f.path === "package.json");
  if (!pkg || typeof pkg.content !== "string") return [];
  try {
    const parsed = JSON.parse(pkg.content) as { dependencies?: Record<string, string> };
    return Object.entries(parsed.dependencies ?? {}).map(([name, version]) => `${name}@${version}`);
  } catch {
    return [];
  }
}

export function loadingSpecsOf(pages?: Record<string, PageDefinition>): { rootId: string; toRootId: string | null }[] {
  if (!pages) return [];
  return Object.values(pages)
    .filter((p) => p.kind === "loading")
    .map((p) => ({
      rootId: p.rootElementId,
      toRootId: (p.transition?.to ? pages[p.transition.to]?.rootElementId : undefined) ?? null,
    }));
}

export function toCompiledFiles(siteFiles: readonly SiteFile[]): { files: CompiledFile[]; totalBytes: number } {
  const seen = new Set<string>();
  const out: CompiledFile[] = [];
  let totalBytes = 0;

  for (const f of siteFiles) {
    if (seen.has(f.path)) continue;
    seen.add(f.path);
    const cut = f.path.lastIndexOf("/");
    const isBinary = typeof f.content !== "string";
    const bytes = typeof f.content === "string"
      ? (encoder ? encoder.encode(f.content).length : f.content.length)
      : f.content.byteLength;
    const content = typeof f.content === "string"
      ? f.content
      : bytes > 0
        ? `(Binary asset: ${bytes} bytes)`
        : "(Binary asset — included in ZIP export)";

    totalBytes += bytes;
    out.push({
      id: f.path,
      name: cut < 0 ? f.path : f.path.slice(cut + 1),
      dir: cut < 0 ? "" : f.path.slice(0, cut),
      path: f.path,
      content,
      lang: langOfPath(f.path),
      cat: categoryOfPath(f.path),
      type: emittedTypeOfPath(f.path),
      bytes,
      ...(isBinary ? { isBinary: true } : {}),
    });
  }

  return { files: out, totalBytes };
}

/** Synchronous site compilation for live Code mode preview using the real `RenderTree` site exporter. */
export function compileSitePreview(input: {
  doc: MotionDocument;
  target: Target;
  styling: Styling;
  projectName?: string;
  pages?: Record<string, PageDefinition>;
  animationSamples?: Record<string, AnimationSample>;
}): CompiledSiteResult {
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const resolvedStyling = effectiveStyling(input.target, input.styling);
  const site = buildSiteExportSync(input.doc, {
    target: input.target,
    styling: resolvedStyling,
    projectName: input.projectName || "LazyLayout site",
    loading: loadingSpecsOf(input.pages),
    warnMissingAssets: false,
  });
  const siteFiles: SiteFile[] = [...site.files];
  if (input.target === "next" || input.target === "vite") {
    const samples = input.animationSamples ?? samplesFromClips({ clips: input.doc.clips, layers: input.doc.layers });
    const existing = new Set(siteFiles.map((f) => f.path));
    for (const sample of Object.values(samples)) {
      const emitted = GSAPAnimationEmitter.emitHook(sample);
      if (!existing.has(emitted.path)) {
        existing.add(emitted.path);
        siteFiles.push({ path: emitted.path, content: emitted.content });
      }
    }
  }
  const { files, totalBytes } = toCompiledFiles(siteFiles);
  const deps = extractPackageDeps(siteFiles);
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();

  return {
    files,
    warnings: site.warnings,
    deps,
    totalBytes,
    durationMs: Math.max(1, Math.round(now - t0)),
    target: input.target,
    styling: resolvedStyling,
  };
}

/** Packs the async `exportCurrentSite` output (including binary assets from IndexedDB) into a downloadable `.zip`. */
export async function downloadSiteArchive(options: {
  target: Target;
  styling: Styling;
  projectName?: string;
  include?: ReadonlySet<string>;
}): Promise<{ filename: string; fileCount: number; warnings: string[] }> {
  const resolvedStyling = effectiveStyling(options.target, options.styling);
  const site = await exportCurrentSite({
    target: options.target,
    styling: resolvedStyling,
    ...(options.projectName ? { projectName: options.projectName } : {}),
  });
  const packer = new ZipPacker();
  let fileCount = 0;
  for (const f of site.files) {
    if (options.include && !options.include.has(f.path)) continue;
    if (typeof f.content === "string") packer.addFile(f.path, f.content);
    else packer.addBinary(f.path, f.content);
    fileCount++;
  }
  const slug = (options.projectName || "lazy-layout-site")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "site";
  const filename = `${slug}-${options.target}.zip`;
  packer.download(filename);
  return { filename, fileCount, warnings: site.warnings };
}
