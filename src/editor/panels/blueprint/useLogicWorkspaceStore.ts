"use client";

import { create } from "zustand";

export type LogicWorkspaceView = "visual" | "nls" | "split";

export interface LogicWorkspaceState {
  open: boolean;
  activeGraphId: string | null;
  activeView: LogicWorkspaceView;
  targetLayerId: string | null;
  openLogic: (graphId?: string | null, layerId?: string | null) => void;
  closeLogic: () => void;
  setActiveGraph: (id: string | null) => void;
  setActiveView: (view: LogicWorkspaceView) => void;
}

export const useLogicWorkspaceStore = create<LogicWorkspaceState>((set) => ({
  open: false,
  activeGraphId: null,
  activeView: "visual",
  targetLayerId: null,
  openLogic: (graphId, layerId) =>
    set((state) => ({
      open: true,
      activeGraphId: graphId !== undefined ? graphId : state.activeGraphId,
      targetLayerId: layerId !== undefined ? layerId : state.targetLayerId,
    })),
  closeLogic: () => set({ open: false }),
  setActiveGraph: (activeGraphId) => set({ activeGraphId }),
  setActiveView: (activeView) => set({ activeView }),
}));
