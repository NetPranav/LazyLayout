"use client";

import { create } from "zustand";

export type ExportFormat = "zip" | "file" | "npm";
/** What is exported: the whole site (its pages, or the frames chosen) or one section as a single file. */
export type ExportScope = "site" | "section";

interface ExportDialogState {
  open: boolean;
  /** The button (or menu anchor) the sheet grows from; focus goes back to it on close. */
  trigger: HTMLElement | null;
  /** Repo paths the person unticked. Everything else is exported. */
  excluded: string[];
  selectedPath: string | null;
  format: ExportFormat;
  scope: ExportScope;
  /** Site: the pages (frame ids) to leave out. */
  skippedFrames: string[];
  /** Section: the layer exported (null: the first candidate, the selection if any). */
  sectionId: string | null;
  openDialog: (trigger?: HTMLElement | null, options?: { scope?: ExportScope; sectionId?: string | null }) => void;
  close: () => void;
  select: (path: string) => void;
  setIncluded: (paths: string[], included: boolean) => void;
  setFormat: (format: ExportFormat) => void;
  setScope: (scope: ExportScope) => void;
  setFrameIncluded: (id: string, included: boolean) => void;
  setSection: (id: string) => void;
}

export const useExportDialogStore = create<ExportDialogState>((set) => ({
  open: false,
  trigger: null,
  excluded: [],
  selectedPath: null,
  format: "zip",
  scope: "site",
  skippedFrames: [],
  sectionId: null,
  openDialog: (trigger, options) =>
    set((s) => ({
      open: true,
      trigger: trigger ?? (typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null),
      excluded: [],
      selectedPath: null,
      format: "zip",
      scope: options?.scope ?? s.scope,
      sectionId: options?.sectionId ?? null,
    })),
  close: () => set({ open: false }),
  select: (path) => set({ selectedPath: path }),
  setIncluded: (paths, included) =>
    set((s) => {
      const rest = s.excluded.filter((p) => !paths.includes(p));
      return { excluded: included ? rest : [...rest, ...paths] };
    }),
  setFormat: (format) => set({ format }),
  setScope: (scope) => set((s) => ({ scope, excluded: [], selectedPath: null, format: scope === "section" && s.format === "npm" ? "zip" : s.format })),
  setFrameIncluded: (id, included) => set((s) => ({ skippedFrames: included ? s.skippedFrames.filter((f) => f !== id) : [...new Set([...s.skippedFrames, id])], excluded: [] })),
  setSection: (id) => set({ sectionId: id, excluded: [], selectedPath: null }),
}));

/** Opens the Export dialog. Pass the button it was opened from so the sheet grows from it and focus returns to it. */
export function openExportDialog(trigger?: HTMLElement | null, options?: { scope?: ExportScope; sectionId?: string | null }): void {
  useExportDialogStore.getState().openDialog(trigger, options);
}
