"use client";

import React, { useState, useMemo } from "react";
import {
  Code,
  FileCode,
  Download,
  Film,
  Type,
  Square,
  Image as ImageIcon,
} from "lucide-react";
import { Icon } from "@/editor/components/Icon";
import { Select } from "@/editor/components/Select";
import { SegmentedControl } from "@/editor/components/SegmentedControl";
import { invokeCommand } from "@/core/commands";
import { useSelectionStore } from "@/core/store/useSelectionStore";
import { useDocument } from "@/core/store/useDocumentStore";
import { useProjectMetaStore } from "@/core/store/useProjectMetaStore";
import { exportLayerCode, type LayerCode, type Styling, type Target } from "@/core/export/site";
import { propReader } from "@/core/document/properties";
import { useCodeExportConfigStore, effectiveStyling } from "./codeExportConfigStore";
import { useCodeFilesStore } from "./codeFilesStore";
import { useCompiledFiles } from "./useCompiledFiles";
import { CodeExportSection } from "./CodeExportSection";
import type { CodeInspectorProps } from "./types";

const TARGET_OPTIONS: Array<"React" | "HTML"> = ["React", "HTML"];

const TARGETS_BY_OUTPUT: Record<"React" | "HTML", Array<{ value: Target; label: string }>> = {
  React: [
    { value: "next", label: "Next.js (App Router)" },
    { value: "vite", label: "React (Vite)" },
  ],
  HTML: [{ value: "html", label: "HTML & CSS" }],
};

const STYLING_OPTIONS: Array<{ value: Styling; label: string }> = [
  { value: "css", label: "Plain CSS" },
  { value: "modules", label: "CSS Modules" },
  { value: "tailwind", label: "Tailwind" },
];

function sentenceCase(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function parseRootTag(html: string): string {
  const m = /^\s*<([a-zA-Z0-9-]+)/.exec(html);
  return m ? m[1] : "div";
}

function parseClassList(jsxOrHtml: string): string[] {
  const m = /className="([^"]*)"|class="([^"]*)"/.exec(jsxOrHtml);
  const raw = m?.[1] ?? m?.[2] ?? "";
  if (raw) return raw.split(/\s+/).filter(Boolean);
  const mod = /className=\{styles\["([^"]+)"\]\}/.exec(jsxOrHtml);
  return mod ? [mod[1]] : [];
}

function parseCssDeclarations(css: string): Array<[string, string]> {
  const block = /\{([^{}]*)\}/.exec(css);
  if (!block) return [];
  const out: Array<[string, string]> = [];
  for (const line of block[1].split("\n")) {
    const m = /^\s*([a-zA-Z-]+)\s*:\s*(.+?);?\s*$/.exec(line);
    if (m) out.push([m[1], m[2].replace(/;$/, "")]);
  }
  return out;
}

const CodeRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="ll-crow ll:flex ll:items-baseline ll:justify-between ll:gap-3 ll:min-h-5 ll:font-sans ll:text-small ll:leading-snug ll:text-muted">
    <span className="ll:shrink-0">{label}</span>
    <span className="ll:font-mono ll:text-micro ll:leading-snug ll:text-primary ll:text-right ll:min-w-0 ll:truncate">{value}</span>
  </div>
);

export const CodeInspector: React.FC<CodeInspectorProps> = ({
  targetLib: propTargetLib,
  onTargetLibChange,
  onStyleTypeChange,
  className = "",
  style,
}) => {
  const selectedElementId = useSelectionStore((s) => s.selectedId);
  const doc = useDocument((d) => d);
  const elements = doc.layers;
  const projectName = useProjectMetaStore((s) => s.projectName);

  const target = useCodeExportConfigStore((s) => s.target);
  const styling = useCodeExportConfigStore((s) => s.styling);
  const setTarget = useCodeExportConfigStore((s) => s.setTarget);
  const setStyling = useCodeExportConfigStore((s) => s.setStyling);

  const activeFileId = useCodeFilesStore((s) => s.activeFileId);
  const openFile = useCodeFilesStore((s) => s.openFile);
  const compiled = useCompiledFiles();

  const [inspectingFileId, setInspectingFileId] = useState<string | null>(null);

  const currentOutput: "React" | "HTML" =
    propTargetLib === "HTML" ? "HTML" : propTargetLib === "React" ? "React" : target === "html" ? "HTML" : "React";
  const resolvedStyling = effectiveStyling(target, styling);

  const primaryPageFile = useMemo(() => {
    return (
      compiled.files.find((f) => f.path === "app/page.tsx") ??
      compiled.files.find((f) => f.path === "index.html") ??
      compiled.files.find((f) => f.path === "src/App.tsx") ??
      compiled.files[0] ??
      null
    );
  }, [compiled.files]);

  const activeFile = useMemo(() => {
    if (inspectingFileId) {
      return compiled.files.find((f) => f.id === inspectingFileId) ?? primaryPageFile;
    }
    return (activeFileId ? compiled.files.find((f) => f.id === activeFileId) : undefined) ?? primaryPageFile;
  }, [inspectingFileId, activeFileId, compiled.files, primaryPageFile]);

  const selectedLayer = selectedElementId ? elements[selectedElementId] : undefined;
  const inspectorKind: "layer" | "file" | "project" = selectedLayer
    ? "layer"
    : inspectingFileId && activeFile
      ? "file"
      : "project";

  const layerCode: LayerCode | null = useMemo(() => {
    if (!selectedElementId || !selectedLayer) return null;
    return exportLayerCode(doc, selectedElementId);
  }, [doc, selectedElementId, selectedLayer]);

  const layerClips = useMemo(() => {
    if (!selectedElementId) return [];
    return Object.values(doc.clips).filter((c) => c.layerId === selectedElementId && c.enabled !== false);
  }, [doc.clips, selectedElementId]);

  const handleOutputChange = (next: "React" | "HTML") => {
    onTargetLibChange?.(next);
    if (next === "HTML") {
      setTarget("html");
    } else if (target === "html") {
      setTarget("next");
    }
  };

  const handleStyleChange = (next: Styling) => {
    setStyling(next);
    onStyleTypeChange?.(next === "tailwind" ? "Tailwind" : next === "modules" ? "CSS modules" : "Inline");
  };

  // 1. RENDER: LAYER STATE (When a layer is selected on the canvas)
  if (inspectorKind === "layer" && selectedElementId && selectedLayer) {
    const tag = layerCode ? parseRootTag(layerCode.html) : "div";
    const classSource = layerCode
      ? resolvedStyling === "tailwind"
        ? layerCode.tailwind
        : layerCode.jsx
      : "";
    const classList = parseClassList(classSource);
    const decls = layerCode ? parseCssDeclarations(layerCode.css) : [];
    const get = propReader(selectedLayer.properties);
    const textVal = get("content.text") ?? get("content.label");
    const layerTitle = selectedLayer.name || sentenceCase(selectedElementId);
    const layerIcon =
      selectedLayer.archetype === "text"
        ? Type
        : selectedLayer.archetype === "image"
          ? ImageIcon
          : Square;

    return (
      <div
        id="ins-code"
        role="region"
        aria-label="Code Inspector"
        data-k="layer"
        className={`ll-code-inspector ll:flex ll:flex-col ll:w-full ll:bg-surface-panel ll:box-border ll:select-none ${className}`}
        style={style}
      >
        {/* Header */}
        <div className="ll-rtop ll:h-11 ll:shrink-0 ll:flex ll:items-center ll:gap-2 ll:px-4 ll:border-b ll:border-border">
          <Icon icon={layerIcon} size={16} className="ll:text-secondary ll:shrink-0" />
          <span className="ll-rname ll:font-sans ll:text-heading ll:leading-snug ll:tracking-normal ll:font-semibold ll:text-primary ll:truncate ll:min-w-0">
            {layerTitle}
          </span>
          <div className="ll:flex-1" />
          <span className="ll-rsub ll:font-mono ll:text-micro ll:text-muted ll:whitespace-nowrap">
            {primaryPageFile?.name ?? target}
          </span>
        </div>

        {/* Section 1: Element */}
        <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:px-4 ll:py-3 ll:border-b ll:border-border">
          <div className="ll-dtitle ll:flex ll:items-center ll:min-h-6">
            <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">Element</h3>
          </div>
          <div className="ll-dbody ll:flex ll:flex-col ll:gap-2">
            <CodeRow label="Tag" value={`<${tag}>`} />
            <CodeRow label="Archetype" value={selectedLayer.archetype} />
            <CodeRow label="Output" value={`${target} · ${resolvedStyling}`} />

            <div className="ll-csub2 ll:font-sans ll:text-micro ll:leading-snug ll:text-muted ll:mt-1">
              {resolvedStyling === "tailwind" ? "Utilities" : resolvedStyling === "modules" ? "Module class" : "Classes"}
            </div>
            <code className="ll-cclass ll:block ll:font-mono ll:text-micro ll:leading-4.5 ll:text-secondary ll:break-all">
              {classList.length > 0 ? (
                classList.map((c) => (
                  <span
                    key={c}
                    className="ll:inline-block ll:mr-1 ll:mb-1 ll:px-1 ll:border ll:border-border ll:rounded-sm ll:bg-surface-bar"
                  >
                    {c}
                  </span>
                ))
              ) : (
                <span className="ll:text-muted">None</span>
              )}
            </code>

            <div className="ll-csub2 ll:font-sans ll:text-micro ll:leading-snug ll:text-muted ll:mt-1">Declarations</div>
            <div className="ll-cdecl ll:flex ll:flex-col ll:gap-0.5 ll:font-mono ll:text-micro ll:leading-snug">
              {decls.length > 0 ? (
                decls.map(([prop, val]) => (
                  <div key={prop} className="ll-cdl ll:flex ll:justify-between ll:gap-3 ll:text-secondary">
                    <span className="ll:text-muted ll:shrink-0">{prop}</span>
                    <span className="ll:text-right ll:min-w-0 ll:truncate">{val}</span>
                  </div>
                ))
              ) : (
                <span className="ll:text-muted">No CSS declarations.</span>
              )}
            </div>
          </div>
        </section>

        {/* Section 2: Content & Notes */}
        <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:px-4 ll:py-3 ll:border-b ll:border-border">
          <div className="ll-dtitle ll:flex ll:items-center ll:min-h-6">
            <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">Content</h3>
          </div>
          <div className="ll-dbody ll:flex ll:flex-col ll:gap-2">
            <CodeRow
              label="Text"
              value={typeof textVal === "string" && textVal.length > 0 ? `"${textVal}"` : "None"}
            />
            {selectedLayer.link && (
              <CodeRow label="Link" value={`${selectedLayer.link.kind}: ${selectedLayer.link.target}`} />
            )}
            {layerCode && layerCode.warnings.length > 0 && (
              <div className="ll:font-sans ll:text-micro ll:text-muted ll:leading-snug">
                {layerCode.warnings[0]}
              </div>
            )}
          </div>
        </section>

        {/* Section 3: Animation */}
        <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:px-4 ll:py-3 ll:border-b ll:border-border">
          <div className="ll-dtitle ll:flex ll:items-center ll:min-h-6">
            <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">Animation</h3>
          </div>
          <div className="ll-dbody ll:flex ll:flex-col ll:gap-2">
            {layerClips.length > 0 ? (
              layerClips.slice(0, 3).map((clip) => (
                <CodeRow
                  key={clip.id}
                  label={clip.name || clip.trigger}
                  value={`${clip.duration}s · ${clip.tracks.length} track${clip.tracks.length === 1 ? "" : "s"}`}
                />
              ))
            ) : (
              <p className="ll:m-0 ll:font-sans ll:text-small ll:text-muted">No animation clips on this layer.</p>
            )}
            <button
              type="button"
              onClick={() => invokeCommand("layouts.animate")}
              className="ll-btn ll:w-full ll:h-7 ll:flex ll:items-center ll:justify-center ll:gap-1.5 ll:bg-surface-bar ll:border ll:border-border ll:hover:border-muted ll:rounded-sm ll:font-sans ll:text-body ll:font-medium ll:text-primary ll:cursor-pointer"
            >
              <Icon icon={Film} size={13} className="ll:text-muted" />
              <span>Open in Motion</span>
            </button>
          </div>
        </section>

        {/* Section 4: Actions */}
        <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:p-4">
          <button
            type="button"
            onClick={() => {
              if (primaryPageFile) {
                openFile(primaryPageFile.id);
              }
            }}
            className="ll-btn ll:w-full ll:h-8 ll:flex ll:items-center ll:justify-center ll:gap-1.5 ll:bg-control-primary-bg ll:text-control-primary-fg ll:border-0 ll:rounded-sm ll:font-sans ll:text-small ll:font-medium ll:cursor-pointer"
          >
            <Icon icon={Code} size={14} />
            <span>Jump to code</span>
          </button>
        </section>

        <CodeExportSection topBorder />
      </div>
    );
  }

  // 2. RENDER: FILE STATE (When explicitly inspecting an individual compiled file)
  if (inspectorKind === "file" && activeFile) {
    const lineCount = activeFile.content ? activeFile.content.split(/\r?\n/).length : 0;
    const sizeBytes = activeFile.bytes ?? new Blob([activeFile.content]).size;

    return (
      <div
        id="ins-code"
        role="region"
        aria-label="Code Inspector"
        data-k="file"
        className={`ll-code-inspector ll:flex ll:flex-col ll:w-full ll:bg-surface-panel ll:box-border ll:select-none ${className}`}
        style={style}
      >
        <div className="ll-rtop ll:h-11 ll:shrink-0 ll:flex ll:items-center ll:gap-2 ll:px-4 ll:border-b ll:border-border">
          <Icon icon={FileCode} size={16} className="ll:text-primary" />
          <span className="ll-rname ll:font-sans ll:text-body ll:font-semibold ll:text-primary ll:truncate">
            {activeFile.name}
          </span>
          <div className="ll:flex-1" />
          <button
            type="button"
            data-ca="toproj"
            onClick={() => setInspectingFileId(null)}
            className="ll-rback ll:font-mono ll:text-micro ll:text-muted ll:hover:text-primary ll:hover:bg-surface-bar ll:px-2 ll:py-1 ll:rounded-xs ll:border-0 ll:bg-transparent ll:cursor-pointer"
          >
            Project
          </button>
        </div>

        <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:p-4 ll:border-b ll:border-border">
          <div className="ll-dtitle ll:flex ll:items-center ll:justify-between">
            <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">File</h3>
          </div>
          <div className="ll-dbody ll:flex ll:flex-col ll:gap-1.5 ll:font-mono ll:text-micro">
            <CodeRow label="Name" value={activeFile.name} />
            <CodeRow label="Path" value={activeFile.path} />
            <CodeRow label="Category" value={activeFile.cat} />
            <CodeRow label="Lines" value={String(lineCount)} />
            <CodeRow label="Size" value={`${(sizeBytes / 1024).toFixed(1)} KB`} />
          </div>
        </section>

        <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:p-4">
          <button
            type="button"
            onClick={() => {
              if (navigator.clipboard) {
                void navigator.clipboard.writeText(activeFile.path).catch(() => {});
              }
            }}
            className="ll-btn ll:w-full ll:h-7 ll:px-2 ll:bg-surface-bar ll:border ll:border-border ll:hover:border-muted ll:rounded-sm ll:font-sans ll:text-small ll:font-medium ll:text-primary ll:cursor-pointer"
          >
            Copy path
          </button>
          {!activeFile.isBinary && (
            <button
              type="button"
              onClick={() => {
                const blob = new Blob([activeFile.content], { type: "text/plain;charset=utf-8" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = activeFile.name;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="ll-btn ll:w-full ll:h-7 ll:flex ll:items-center ll:justify-center ll:gap-1.5 ll:bg-surface-bar ll:border ll:border-border ll:hover:border-muted ll:rounded-sm ll:font-sans ll:text-small ll:font-medium ll:text-primary ll:cursor-pointer"
            >
              <Icon icon={Download} size={13} className="ll:text-muted" />
              <span>Download {activeFile.name}</span>
            </button>
          )}
        </section>

        <CodeExportSection topBorder />
      </div>
    );
  }

  // 3. RENDER: PROJECT STATE (Default when no layer is selected)
  return (
    <div
      id="ins-code"
      role="region"
      aria-label="Code Inspector"
      data-k="project"
      className={`ll-code-inspector ll:flex ll:flex-col ll:w-full ll:bg-surface-panel ll:box-border ll:select-none ${className}`}
      style={style}
    >
      {/* Header */}
      <div className="ll-rtop ll:h-11 ll:shrink-0 ll:flex ll:items-center ll:gap-2 ll:px-4 ll:border-b ll:border-border">
        <Icon icon={Code} size={16} className="ll:text-primary" />
        <span className="ll-rname ll:font-sans ll:text-body ll:font-semibold ll:text-primary">
          Project
        </span>
        <div className="ll:flex-1" />
        <span className="ll-rsub ll:font-mono ll:text-micro ll:text-muted ll:truncate">
          {projectName || "MyProject"}
        </span>
      </div>

      {/* Section 1: Framework & Styling */}
      <section className="ll-dsec ll:flex ll:flex-col ll:gap-3 ll:p-4 ll:border-b ll:border-border">
        <div className="ll-dtitle ll:flex ll:items-center ll:justify-between">
          <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">Framework</h3>
        </div>
        <div className="ll-dbody ll:flex ll:flex-col ll:gap-2.5">
          <div className="ll:flex ll:items-center ll:gap-2">
            <span className="ll:font-sans ll:text-small ll:text-muted ll:w-20">Output</span>
            <div className="ll:flex-1">
              <SegmentedControl<(typeof TARGET_OPTIONS)[number]>
                size="compact"
                options={TARGET_OPTIONS.map((t) => ({ value: t, label: t }))}
                value={currentOutput}
                onChange={handleOutputChange}
                ariaLabel="Output format"
              />
            </div>
          </div>

          <div className="ll:flex ll:items-center ll:gap-2">
            <span className="ll:font-sans ll:text-small ll:text-muted ll:w-20">Framework</span>
            <div className="ll:flex-1">
              <Select
                size="sm"
                variant="floating"
                aria-label="Framework"
                value={target}
                options={TARGETS_BY_OUTPUT[currentOutput]}
                onChange={(next) => setTarget(next as Target)}
                className="ll:w-full"
              />
            </div>
          </div>

          <div className="ll:flex ll:items-center ll:gap-2">
            <span className="ll:font-sans ll:text-small ll:text-muted ll:w-20">Styling</span>
            <div className="ll:flex-1">
              <Select
                size="sm"
                variant="floating"
                aria-label="Styling"
                value={resolvedStyling}
                disabled={target === "html"}
                options={STYLING_OPTIONS}
                onChange={(next) => handleStyleChange(next as Styling)}
                className="ll:w-full"
              />
            </div>
          </div>
          {target === "html" && (
            <p className="ll:m-0 ll:font-sans ll:text-micro ll:text-muted">
              HTML &amp; CSS exports a single stylesheet.
            </p>
          )}
        </div>
      </section>

      {/* Section 2: Output */}
      <section className="ll-dsec ll:flex ll:flex-col ll:gap-2 ll:p-4 ll:border-b ll:border-border">
        <div className="ll-dtitle ll:flex ll:items-center ll:justify-between">
          <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">Output</h3>
          {activeFile && (
            <button
              type="button"
              onClick={() => setInspectingFileId(activeFile.id)}
              className="ll:font-mono ll:text-micro ll:text-muted ll:hover:text-primary ll:bg-transparent ll:border-0 ll:p-0 ll:cursor-pointer"
            >
              Inspect file
            </button>
          )}
        </div>
        <div className="ll-dbody ll:flex ll:flex-col ll:gap-1.5 ll:font-mono ll:text-micro">
          <CodeRow label="Files" value={String(compiled.files.length)} />
          <CodeRow label="Total size" value={`${(compiled.totalBytes / 1024).toFixed(1)} KB`} />
          <CodeRow label="Dependencies" value={String(compiled.deps.length)} />
          <div className="ll-cdeps ll:text-muted ll:font-mono ll:text-micro ll:break-words ll:mt-1">
            {compiled.deps.length > 0
              ? compiled.deps.map((d) => d.replace(/@[^@]+$/, "")).join(", ")
              : target === "html"
                ? "None (static HTML)"
                : "None"}
          </div>
        </div>
      </section>

      {compiled.warnings.length > 0 && (
        <section className="ll-dsec ll:flex ll:flex-col ll:gap-1.5 ll:p-4 ll:border-b ll:border-border">
          <div className="ll-dtitle ll:flex ll:items-center ll:justify-between">
            <h3 className="ll:text-body ll:font-medium ll:text-primary ll:m-0">Notes</h3>
          </div>
          <ul className="ll:m-0 ll:pl-4 ll:flex ll:flex-col ll:gap-1 ll:font-sans ll:text-micro ll:text-muted">
            {compiled.warnings.slice(0, 4).map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Section 3: Export */}
      <CodeExportSection />
    </div>
  );
};

export default CodeInspector;
