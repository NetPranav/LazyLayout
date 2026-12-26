"use client";

/**
 * Static export from the editor (ROADMAP Phase 49): the open document as a site, its pictures and fonts read from the
 * asset store, packed as a ZIP the browser downloads.
 */

import { ZipPacker } from "@/compiler/export/ZipPacker";
import { getAssetStore } from "../../assets/AssetStore";
import { getDocument } from "../../store/documentState";
import { useProjectMetaStore } from "../../store/useProjectMetaStore";
import { useProjectStore } from "../../store/useProjectStore";
import { withProjectPages } from "../../pages/sitePages";
import { buildSiteExport, type SiteExport, type SiteExportOptions } from "./index";
import type { AssetBytes, SiteFile } from "./targets";
import { buildSectionExport, type SectionExport, type SectionExportOptions } from "../section";

export async function exportCurrentSite(options: Omit<SiteExportOptions, "readAsset" | "projectName"> & { projectName?: string }): Promise<SiteExport> {
  const store = getAssetStore();
  const pages = useProjectStore.getState().pages;
  const loading = Object.values(pages)
    .filter((p) => p.kind === "loading")
    .map((p) => ({ rootId: p.rootElementId, toRootId: (p.transition?.to ? pages[p.transition.to]?.rootElementId : undefined) ?? null }));
  return buildSiteExport(withProjectPages(getDocument(), pages), {
    ...options,
    loading: options.loading ?? loading,
    projectName: options.projectName ?? useProjectMetaStore.getState().projectName,
    readRuntime: async () => {
      const r = await fetch("/runtime/scene3d.js");
      return r.ok ? r.text() : null;
    },
    readAsset: async (id) => {
      const r = await store.get(id);
      return r ? { bytes: new Uint8Array(await r.blob.arrayBuffer()), mime: r.mime, name: r.name } : null;
    },
  });
}

/** The open document's layers as sections (one file each), with their pictures and fonts read from the asset store. */
export async function exportCurrentSections(ids: readonly string[], options: Omit<SectionExportOptions, "assets">): Promise<SectionExport> {
  const doc = withProjectPages(getDocument(), useProjectStore.getState().pages);
  // the assets the sections draw: a first pass names them, then their bytes are read
  const wanted = buildSectionExport(doc, ids, options).assetIds;
  const store = getAssetStore();
  const assets = new Map<string, AssetBytes>();
  for (const id of wanted) {
    const r = await store.get(id);
    if (r) assets.set(id, { bytes: new Uint8Array(await r.blob.arrayBuffer()), mime: r.mime, name: r.name });
  }
  return buildSectionExport(doc, ids, { ...options, assets });
}

export function zipOf(files: readonly SiteFile[]): Blob {
  const zip = new ZipPacker();
  for (const f of files) {
    if (typeof f.content === "string") zip.addFile(f.path, f.content);
    else zip.addBinary(f.path, f.content);
  }
  return zip.toBlob();
}

/** Builds the site and downloads it as `<name>.zip`. Returns what was built. */
export async function downloadSite(options: Parameters<typeof exportCurrentSite>[0]): Promise<SiteExport> {
  const site = await exportCurrentSite(options);
  const name = (options.projectName ?? useProjectMetaStore.getState().projectName).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "site";
  const url = URL.createObjectURL(zipOf(site.files));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}-${options.target}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return site;
}

/** Base64 of any size (spreading a big picture's bytes into one call overflows the stack). */
function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(s);
}

/**
 * Test seam: with `window.__LL_TEST__` set before load, `window.__LL_EXPORT__.build(options)` returns the export's files
 * as text (binary files as base64), so a browser test can serve and look at the exported site.
 */
if (typeof window !== "undefined" && (window as unknown as { __LL_TEST__?: boolean }).__LL_TEST__) {
  (window as unknown as Record<string, unknown>).__LL_EXPORT__ = {
    build: async (options: Parameters<typeof exportCurrentSite>[0]) => {
      const site = await exportCurrentSite(options);
      return {
        warnings: site.warnings,
        pages: site.pages,
        files: site.files.map((f) => (typeof f.content === "string" ? { path: f.path, text: f.content } : { path: f.path, base64: toBase64(f.content) })),
      };
    },
  };
}
