"use client";

import { useEffect, useMemo, useState } from "react";
import { useProjectStore } from "@/core/store/useProjectStore";
import { useProjectMetaStore } from "@/core/store/useProjectMetaStore";
import { useDocument } from "@/core/store/useDocumentStore";
import { exportCurrentSections, exportCurrentSite } from "@/core/export/site/editorExport";
import { buildSectionExport } from "@/core/export/section";
import type { SiteFile } from "@/core/export/site";
import { useCodeExportConfigStore, effectiveStyling } from "@/editor/panels/code-view/codeExportConfigStore";
import { sectionOptionsFor } from "@/editor/panels/code-view/siteExportAdapter";
import {
  categoryOfPath,
  compileSitePreview,
  emittedTypeOfPath,
  langOfPath,
} from "@/editor/panels/code-view/siteExportAdapter";
import { compiledFilesToTree, type CompiledFile } from "@/editor/panels/code-view/useCompiledFiles";
import type { FileItem } from "@/editor/shell/left-panel/types";

export interface ExportFile {
  path: string;
  name: string;
  content: string;
  bytes: number;
  isBinary?: boolean;
  language: "tsx" | "typescript" | "javascript" | "css" | "json" | "prisma" | "markdown" | "html" | "vue" | "svelte";
}

function languageOf(path: string): ExportFile["language"] {
  if (/\.tsx$/.test(path)) return "tsx";
  if (/\.(ts|mts)$/.test(path)) return "typescript";
  if (/\.(js|mjs|cjs)$/.test(path)) return "javascript";
  if (/\.css$/.test(path)) return "css";
  if (/\.html?$/.test(path)) return "html";
  if (/\.vue$/.test(path)) return "vue";
  if (/\.svelte$/.test(path)) return "svelte";
  if (/\.json$/.test(path)) return "json";
  if (/\.prisma$/.test(path)) return "prisma";
  return "markdown";
}

const encoder = typeof TextEncoder !== "undefined" ? new TextEncoder() : null;

function mapSiteFiles(siteFiles: readonly SiteFile[]): { files: ExportFile[]; tree: FileItem[] } {
  const seen = new Set<string>();
  const files: ExportFile[] = [];
  const asCompiled: CompiledFile[] = [];
  for (const f of siteFiles) {
    if (seen.has(f.path)) continue;
    seen.add(f.path);
    const cut = f.path.lastIndexOf("/");
    const name = cut < 0 ? f.path : f.path.slice(cut + 1);
    const isBinary = typeof f.content !== "string";
    const bytes = typeof f.content === "string"
      ? (encoder ? encoder.encode(f.content).length : f.content.length)
      : f.content.byteLength;
    const content = typeof f.content === "string"
      ? f.content
      : bytes > 0
        ? `(Binary asset: ${bytes} bytes)`
        : "(Binary asset — packed from browser asset store on download)";

    files.push({
      path: f.path,
      name,
      content,
      bytes,
      ...(isBinary ? { isBinary: true } : {}),
      language: languageOf(f.path),
    });
    asCompiled.push({
      id: f.path,
      name,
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
  return { files, tree: compiledFilesToTree(asCompiled) };
}

/** What the dialog exports: the whole site (its pages, or only the frames chosen) or one layer as a section file. */
export type ExportRequest = { scope: "site"; frames: readonly string[] | null } | { scope: "section"; sectionId: string | null };

/** The generated files (including IndexedDB assets and warnings), reacting live to document, target, styling and scope changes. */
export function useExportFiles(active: boolean, request: ExportRequest = { scope: "site", frames: null }): {
  files: ExportFile[];
  tree: FileItem[];
  warnings: string[];
  busy: boolean;
} {
  const doc = useDocument((d) => d);
  const pages = useProjectStore((s) => s.pages);
  const projectName = useProjectMetaStore((s) => s.projectName);
  const target = useCodeExportConfigStore((s) => s.target);
  const styling = useCodeExportConfigStore((s) => s.styling);

  const frames = request.scope === "site" ? request.frames : null;
  const sectionId = request.scope === "section" ? request.sectionId : null;
  const preview = useMemo(() => {
    if (!active) return { files: [] as ExportFile[], tree: [] as FileItem[], warnings: [] as string[] };
    if (request.scope === "section") {
      if (!sectionId) return { files: [] as ExportFile[], tree: [] as FileItem[], warnings: [] as string[] };
      const sec = buildSectionExport(doc, [sectionId], sectionOptionsFor(target));
      return { ...mapSiteFiles(sec.files), warnings: sec.warnings };
    }
    const syncRes = compileSitePreview({ doc, target, styling, projectName, pages, frames });
    const asSite: SiteFile[] = syncRes.files.map((f) => ({
      path: f.path,
      content: f.isBinary ? new Uint8Array(f.bytes ?? 0) : f.content,
    }));
    const mapped = mapSiteFiles(asSite);
    return { ...mapped, warnings: syncRes.warnings };
  }, [active, doc, target, styling, projectName, pages, request.scope, frames, sectionId]);

  const [asyncResult, setAsyncResult] = useState<{
    key: string;
    files: ExportFile[];
    tree: FileItem[];
    warnings: string[];
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const requestKey = `${request.scope}:${sectionId ?? ""}:${(frames ?? []).join(",")}:${target}:${effectiveStyling(target, styling)}:${projectName}:${Object.keys(doc.layers).length}`;

  useEffect(() => {
    if (!active) return undefined;
    let live = true;
    /* eslint-disable react-hooks/set-state-in-effect -- async site export reads IndexedDB assets on open/change */
    setBusy(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    const build =
      request.scope === "section"
        ? sectionId
          ? exportCurrentSections([sectionId], sectionOptionsFor(target))
          : Promise.resolve({ files: [], warnings: [] })
        : exportCurrentSite({ target, styling: effectiveStyling(target, styling), projectName, frames });
    void build
      .then((site) => {
        if (!live) return;
        const mapped = mapSiteFiles(site.files);
        setAsyncResult({ key: requestKey, ...mapped, warnings: site.warnings });
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [active, doc, pages, projectName, target, styling, requestKey, request.scope, sectionId, frames]);

  if (!active) return { files: [], tree: [], warnings: [], busy: false };
  if (asyncResult && asyncResult.key === requestKey) {
    return { files: asyncResult.files, tree: asyncResult.tree, warnings: asyncResult.warnings, busy };
  }
  return { ...preview, busy };
}

/** Every file path under a tree item (the item itself when it is a file). */
export function filePathsUnder(item: FileItem): string[] {
  if (!item.isFolder) return [item.id];
  return (item.children ?? []).flatMap(filePathsUnder);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
