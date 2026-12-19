"use client";

import { create } from "zustand";

/** Which generated file the Code page shows. Shared by the files tree (left panel) and the code panel (bottom). */
interface CodeFilesState {
  activeFileId: string | null;
  openTabs: string[];
  /** Goes up with every "Jump to code", so asking again for the same lines scrolls to them again. */
  jumps: number;
  openFile: (id: string) => void;
  jumpTo: (id: string) => void;
  closeFile: (id: string) => void;
}

export const useCodeFilesStore = create<CodeFilesState>((set) => ({
  activeFileId: null,
  openTabs: [],
  jumps: 0,
  jumpTo: (id) =>
    set((s) => ({
      activeFileId: id,
      openTabs: s.openTabs.includes(id) ? s.openTabs : [...s.openTabs, id],
      jumps: s.jumps + 1,
    })),
  openFile: (id) =>
    set((s) => ({
      activeFileId: id,
      openTabs: s.openTabs.includes(id) ? s.openTabs : [...s.openTabs, id],
    })),
  closeFile: (id) =>
    set((s) => {
      const openTabs = s.openTabs.filter((t) => t !== id);
      const activeFileId = s.activeFileId === id ? (openTabs[openTabs.length - 1] ?? null) : s.activeFileId;
      return { openTabs, activeFileId };
    }),
}));
