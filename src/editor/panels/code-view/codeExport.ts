"use client";

import type { EmittedFile } from "@/core/types/compiler";
import { useProjectStore } from "@/core/store/useProjectStore";
import { useProjectMetaStore } from "@/core/store/useProjectMetaStore";
import { getDocument } from "@/core/store/useDocumentStore";
import { consoleStore } from "@/editor/panels/console/consoleStore";
import { useCodeFilesStore } from "./codeFilesStore";
import { useCodeExportConfigStore } from "./codeExportConfigStore";
import { compileSitePreview, downloadSiteArchive, type CompiledSiteResult } from "./siteExportAdapter";

/** The stage-accurate compiler output for the document as it is right now (for menu and toolbar actions). */
export function compileNow(): CompiledSiteResult {
  const project = useProjectStore.getState();
  const projectName = useProjectMetaStore.getState().projectName;
  const { target, styling } = useCodeExportConfigStore.getState();
  return compileSitePreview({
    doc: getDocument(),
    target,
    styling,
    projectName,
    pages: project.pages,
  });
}

/** What the generated repository holds right now: file count, size, dependencies, and warnings. */
export function repoSummary(): { files: number; bytes: number; deps: string[]; name: string; warnings: string[] } {
  const res = compileNow();
  const name = useProjectMetaStore.getState().projectName || "lazy-layout-app";
  return {
    files: res.files.length,
    bytes: res.totalBytes,
    deps: res.deps,
    name,
    warnings: res.warnings,
  };
}

/** Every file of the generated repository as `EmittedFile[]`. */
export function repoFiles(): EmittedFile[] {
  const res = compileNow();
  return res.files.map((f) => ({
    path: f.path,
    content: f.content,
    language: f.lang === "css" ? "css" : f.lang === "json" ? "json" : "typescript",
    type: f.type,
  }));
}

/** Downloads the generated repository as a `.zip` (including binary assets): all of it, or only paths in `include`. */
export async function exportRepoZip(include?: ReadonlySet<string>, frames?: readonly string[] | null): Promise<string> {
  const { target, styling } = useCodeExportConfigStore.getState();
  const projectName = useProjectMetaStore.getState().projectName || "lazy-layout-app";
  const { filename } = await downloadSiteArchive({
    target,
    styling,
    projectName,
    include,
    frames,
  });
  return filename;
}

/** Downloads one generated file: the given repo path, else the one open in the Code page, else the first non-binary file. */
export function exportCurrentFile(path?: string): { name: string; ok: boolean } {
  const { files } = compileNow();
  const activeId = path ?? useCodeFilesStore.getState().activeFileId;
  const file =
    files.find((f) => f.path === activeId && !f.isBinary) ??
    files.find((f) => !f.isBinary) ??
    files[0];
  if (!file || file.isBinary || typeof document === "undefined") return { name: "", ok: false };
  const name = file.path.split("/").pop() || "file.txt";
  const url = URL.createObjectURL(new Blob([file.content], { type: "text/plain;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
  return { name, ok: true };
}

/** The `npm install` line for the generated repository's dependencies (or a static HTML note when none are needed). */
export function npmInstallCommand(): string {
  const { deps } = repoSummary();
  const { target } = useCodeExportConfigStore.getState();
  if (deps.length > 0) return `npm install ${deps.join(" ")}`;
  return target === "html" ? "No npm packages required (static HTML)" : "npm install";
}

export async function copyNpmInstall(): Promise<{ cmd: string; ok: boolean }> {
  const cmd = npmInstallCommand();
  try {
    await navigator.clipboard.writeText(cmd);
    return { cmd, ok: true };
  } catch {
    return { cmd, ok: false }; // the browser refused clipboard access
  }
}

/** Run: compiles the document now and logs the real result (file count, time, warnings, and any error) to the Console. */
export function logCompileRun(): void {
  try {
    const { files, durationMs, target, styling, warnings } = compileNow();
    consoleStore.appendLog(
      "info",
      "compiler",
      `Compiling ${files.length} file${files.length === 1 ? "" : "s"} (${target} / ${styling})`,
    );
    for (const warning of warnings) {
      consoleStore.appendLog("warn", "compiler", warning);
    }
    consoleStore.appendLog("info", "compiler", `Compiled in ${durationMs} ms`);
  } catch (err) {
    consoleStore.appendLog("error", "compiler", `Compile failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}
