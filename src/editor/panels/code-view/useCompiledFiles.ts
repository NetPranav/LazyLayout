"use client";

import { useMemo } from "react";
import { useProjectStore } from "@/core/store/useProjectStore";
import { useProjectMetaStore } from "@/core/store/useProjectMetaStore";
import { useDocument } from "@/core/store/useDocumentStore";
import type { FileItem } from "@/editor/shell/left-panel/types";
import { useCodeExportConfigStore } from "./codeExportConfigStore";
import { compileSitePreview, type CompiledFile, type CompiledLang, type CompiledSiteResult } from "./siteExportAdapter";
import { useExportSamples } from "./useExportSamples";

export type { CompiledFile, CompiledLang, CompiledSiteResult };

/** The real stage-accurate site compiler output for the current document and selected target/styling. */
export function useCompiledFiles(): CompiledSiteResult {
  const doc = useDocument((d) => d);
  const pages = useProjectStore((s) => s.pages);
  const projectName = useProjectMetaStore((s) => s.projectName);
  const target = useCodeExportConfigStore((s) => s.target);
  const styling = useCodeExportConfigStore((s) => s.styling);
  const animationSamples = useExportSamples();

  return useMemo(
    () => compileSitePreview({ doc, target, styling, projectName, pages, animationSamples }),
    [doc, target, styling, projectName, pages, animationSamples],
  );
}

/** Builds the files tree (folders and files) from the compiled files. */
export function compiledFilesToTree(files: CompiledFile[]): FileItem[] {
  const roots: FileItem[] = [];
  const folders = new Map<string, FileItem>();
  for (const f of files) {
    const parts = f.dir ? f.dir.split("/") : [];
    let siblings = roots;
    let parentId: string | null = null;
    let acc = "";
    parts.forEach((part, depth) => {
      acc = acc ? `${acc}/${part}` : part;
      let folder = folders.get(acc);
      if (!folder) {
        folder = { id: `dir:${acc}`, name: part, isFolder: true, level: depth, hasChildren: true, expanded: true, parentId, children: [] };
        folders.set(acc, folder);
        siblings.push(folder);
      }
      siblings = folder.children as FileItem[];
      parentId = folder.id;
    });
    siblings.push({ id: f.id, name: f.name, isFolder: false, level: parts.length, parentId, cat: f.cat, dir: f.dir });
  }
  return roots;
}
