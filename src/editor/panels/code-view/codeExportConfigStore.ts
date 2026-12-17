"use client";

import { create } from "zustand";
import type { Styling, Target } from "@/core/export/site";

export type { Styling, Target };

/** Plain HTML always exports a single stylesheet; React targets support all three styling strategies. */
export function effectiveStyling(target: Target, styling: Styling): Styling {
  return target === "html" ? "css" : styling;
}

interface CodeExportConfigState {
  target: Target;
  styling: Styling;
  setTarget: (target: Target) => void;
  setStyling: (styling: Styling) => void;
  reset: () => void;
}

export const useCodeExportConfigStore = create<CodeExportConfigState>((set) => ({
  target: "next",
  styling: "css",
  setTarget: (target) => set({ target }),
  setStyling: (styling) => set({ styling }),
  reset: () => set({ target: "next", styling: "css" }),
}));
