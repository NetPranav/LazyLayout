/**
 * ============================================================================
 * UNDOABLE INTERACTION GRAPH COMMANDS
 * ============================================================================
 * Canonical CRUD and preset factories for `doc.graphs` (`InteractionGraph`)
 * built on `documentCommands.mutate(...)` (`src/core/store/useDocumentStore.ts`).
 * Every mutation validates with `InteractionGraphSchema.parse()` inside the
 * commit callback so Undo/Redo work cleanly in a single history step.
 * ============================================================================
 */

import { current } from "immer";
import {
  InteractionGraphSchema,
  type InteractionGraph,
} from "@/core/document/graph";
import { createUniqueId } from "@/core/ids";
import { documentCommands, getDocument } from "@/core/store/useDocumentStore";
import { defaultPinsForNode } from "./graphSchemaAdapter";

export type StarterGraphPreset =
  | "click-show-hide"
  | "click-toggle"
  | "hover-opacity"
  | "empty";

/**
 * Adds a new `InteractionGraph` to `doc.graphs` in a single undoable step.
 * Throws if validation fails or a graph with `graph.id` already exists.
 */
export function addGraph(
  graph: InteractionGraph,
  label = "Add interaction graph",
): string {
  const validated = InteractionGraphSchema.parse(graph);
  documentCommands.mutate(label, (draft) => {
    if (draft.graphs[validated.id]) {
      throw new Error(`Graph "${validated.id}" already exists.`);
    }
    draft.graphs[validated.id] = InteractionGraphSchema.parse(validated);
  });
  return validated.id;
}

/**
 * Inserts or replaces an `InteractionGraph` in `doc.graphs` in a single undoable step.
 */
export function upsertGraph(
  graph: InteractionGraph,
  label = "Save interaction graph",
): void {
  documentCommands.mutate(label, (draft) => {
    const validated = InteractionGraphSchema.parse(graph);
    draft.graphs[validated.id] = validated;
  });
}

/**
 * Updates an existing `InteractionGraph` via a pure updater callback in one undo step.
 */
export function updateGraph(
  graphId: string,
  updater: (prev: InteractionGraph) => InteractionGraph,
  label = "Update interaction graph",
): void {
  documentCommands.mutate(label, (draft) => {
    const prev = draft.graphs[graphId];
    if (!prev) {
      throw new Error(`Graph "${graphId}" does not exist.`);
    }
    const next = updater(structuredClone(current(prev)) as InteractionGraph);
    const validated = InteractionGraphSchema.parse(next);
    if (validated.id !== graphId) {
      if (draft.graphs[validated.id]) {
        throw new Error(`Graph "${validated.id}" already exists.`);
      }
      delete draft.graphs[graphId];
    }
    draft.graphs[validated.id] = validated;
  });
}

/**
 * Removes an `InteractionGraph` from `doc.graphs` in a single undoable step.
 */
export function removeGraph(
  graphId: string,
  label = "Remove interaction graph",
): void {
  documentCommands.mutate(label, (draft) => {
    if (!draft.graphs[graphId]) return;
    delete draft.graphs[graphId];
  });
}

/**
 * Duplicates an existing `InteractionGraph` under a fresh unique ID and returns it,
 * or `null` if `graphId` does not exist.
 */
export function duplicateGraph(
  graphId: string,
  label = "Duplicate interaction graph",
): string | null {
  const existing = getDocument().graphs[graphId];
  if (!existing) return null;

  const taken = new Set(Object.keys(getDocument().graphs));
  const newId = createUniqueId("graph", taken);

  documentCommands.mutate(label, (draft) => {
    const source = draft.graphs[graphId];
    if (!source) return;
    const copy = structuredClone(current(source)) as InteractionGraph;
    copy.id = newId;
    copy.name = `${source.name} Copy`;
    draft.graphs[newId] = InteractionGraphSchema.parse(copy);
  });

  return newId;
}

/**
 * Builds a validated starter `InteractionGraph` for a layer (or frame-wide if `layerId` is `null`).
 */
export function createStarterGraphForLayer(
  layerId: string | null,
  preset: StarterGraphPreset,
  name?: string,
): InteractionGraph {
  const taken = new Set(Object.keys(getDocument().graphs));
  const id = createUniqueId("graph", taken);
  const targetRef = layerId ?? "self";

  if (preset === "empty") {
    return InteractionGraphSchema.parse({
      id,
      name: name ?? "New Interaction",
      ownerLayerId: layerId,
      variables: [],
      customEvents: [],
      nodes: [],
      wires: [],
    });
  }

  if (preset === "click-show-hide") {
    return InteractionGraphSchema.parse({
      id,
      name: name ?? "Click Show / Hide",
      ownerLayerId: layerId,
      variables: [],
      customEvents: [],
      nodes: [
        {
          id: "on_click",
          kind: "event",
          type: "Click",
          params: { target: targetRef },
          pins: defaultPinsForNode("event", "Click"),
          position: [80, 120],
        },
        {
          id: "hide_layer",
          kind: "action",
          type: "Hide",
          params: { layer: targetRef },
          pins: defaultPinsForNode("action", "Hide"),
          position: [360, 120],
        },
        {
          id: "show_layer",
          kind: "action",
          type: "Show",
          params: { layer: targetRef },
          pins: defaultPinsForNode("action", "Show"),
          position: [640, 120],
        },
      ],
      wires: [
        {
          id: "w_click_hide",
          from: { node: "on_click", pin: "out" },
          to: { node: "hide_layer", pin: "in" },
        },
        {
          id: "w_hide_show",
          from: { node: "hide_layer", pin: "out" },
          to: { node: "show_layer", pin: "in" },
        },
      ],
    });
  }

  if (preset === "click-toggle") {
    return InteractionGraphSchema.parse({
      id,
      name: name ?? "Click Toggle",
      ownerLayerId: layerId,
      variables: [],
      customEvents: [],
      nodes: [
        {
          id: "on_click",
          kind: "event",
          type: "Click",
          params: { target: targetRef },
          pins: defaultPinsForNode("event", "Click"),
          position: [80, 120],
        },
        {
          id: "flip",
          kind: "flow",
          type: "FlipFlop",
          params: {},
          pins: defaultPinsForNode("flow", "FlipFlop"),
          position: [340, 120],
        },
        {
          id: "show_layer",
          kind: "action",
          type: "Show",
          params: { layer: targetRef },
          pins: defaultPinsForNode("action", "Show"),
          position: [600, 60],
        },
        {
          id: "hide_layer",
          kind: "action",
          type: "Hide",
          params: { layer: targetRef },
          pins: defaultPinsForNode("action", "Hide"),
          position: [600, 200],
        },
      ],
      wires: [
        {
          id: "w_click_flip",
          from: { node: "on_click", pin: "out" },
          to: { node: "flip", pin: "in" },
        },
        {
          id: "w_flip_show",
          from: { node: "flip", pin: "a" },
          to: { node: "show_layer", pin: "in" },
        },
        {
          id: "w_flip_hide",
          from: { node: "flip", pin: "b" },
          to: { node: "hide_layer", pin: "in" },
        },
      ],
    });
  }

  // hover-opacity
  return InteractionGraphSchema.parse({
    id,
    name: name ?? "Hover Opacity",
    ownerLayerId: layerId,
    variables: [],
    customEvents: [],
    nodes: [
      {
        id: "hover_start",
        kind: "event",
        type: "HoverStart",
        params: { target: targetRef },
        pins: defaultPinsForNode("event", "HoverStart"),
        position: [80, 80],
      },
      {
        id: "set_hover",
        kind: "action",
        type: "Set",
        params: { layer: targetRef, path: "appearance.opacity", value: 0.8 },
        pins: defaultPinsForNode("action", "Set"),
        position: [360, 80],
      },
      {
        id: "hover_end",
        kind: "event",
        type: "HoverEnd",
        params: { target: targetRef },
        pins: defaultPinsForNode("event", "HoverEnd"),
        position: [80, 220],
      },
      {
        id: "set_rest",
        kind: "action",
        type: "Set",
        params: { layer: targetRef, path: "appearance.opacity", value: 1 },
        pins: defaultPinsForNode("action", "Set"),
        position: [360, 220],
      },
    ],
    wires: [
      {
        id: "w_enter_set",
        from: { node: "hover_start", pin: "out" },
        to: { node: "set_hover", pin: "in" },
      },
      {
        id: "w_leave_set",
        from: { node: "hover_end", pin: "out" },
        to: { node: "set_rest", pin: "in" },
      },
    ],
  });
}
