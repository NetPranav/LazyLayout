"use client";

import { create } from "zustand";
import type { InteractionTraceEntry } from "../../nodescript/interactionRuntime";

export interface GraphRuntimeStoreState {
  active: boolean;
  visibility: Record<string, boolean>;
  variables: Record<string, Record<string, unknown>>;
  trace: readonly InteractionTraceEntry[];
  resetToken: number;
  setRuntimeState: (
    next: Partial<Pick<GraphRuntimeStoreState, "active" | "visibility" | "variables" | "trace">>,
  ) => void;
  resetGraphRuntime: () => void;
}

const EMPTY_VISIBILITY: Record<string, boolean> = {};
const EMPTY_VARIABLES: Record<string, Record<string, unknown>> = {};
const EMPTY_TRACE: readonly InteractionTraceEntry[] = [];

/**
 * Ephemeral Preview runtime state for InteractionGraphs (`Show`/`Hide` visibility overrides,
 * runtime variables, and execution trace). Never touches persisted `documentStore` or undo history.
 */
export const useGraphRuntimeStore = create<GraphRuntimeStoreState>((set) => ({
  active: false,
  visibility: EMPTY_VISIBILITY,
  variables: EMPTY_VARIABLES,
  trace: EMPTY_TRACE,
  resetToken: 0,
  setRuntimeState: (next) => set(next),
  resetGraphRuntime: () =>
    set((s) => ({
      active: false,
      visibility: EMPTY_VISIBILITY,
      variables: EMPTY_VARIABLES,
      trace: EMPTY_TRACE,
      resetToken: s.resetToken + 1,
    })),
}));
