"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Workflow, GripVertical, Minus } from "lucide-react";
import { LAYER_PARAMS, type InteractionGraph } from "@/core/document/graph";
import { useDocument } from "@/core/store/useDocumentStore";
import {
  addGraph,
  createStarterGraphForLayer,
  removeGraph,
  updateGraph,
} from "@/core/nodescript/graphCommands";
import { Icon } from "@/editor/components/Icon";
import { Select } from "@/editor/components/Select";
import { useLogicWorkspaceStore } from "@/editor/panels/blueprint/useLogicWorkspaceStore";
import { RowSettingsPopover } from "../controls/RowSettingsPopover";
import type { InspectorSectionProps } from "../types";

export interface LogicSectionProps extends InspectorSectionProps {
  onOpenBlueprint?: (graphId?: string) => void;
  onAddLogicRef?: { current?: () => void };
}

const PRESET_OPTIONS = [
  { value: "click-show-hide", label: "Click -> Show / Hide" },
  { value: "click-toggle", label: "Click Toggle" },
  { value: "hover-opacity", label: "Hover Opacity" },
  { value: "empty", label: "Empty Graph" },
] as const;

function graphMatchesLayer(graph: InteractionGraph, layerId: string): boolean {
  if (graph.ownerLayerId === layerId) return true;
  return graph.nodes.some((n) => LAYER_PARAMS.some((p) => n.params[p] === layerId));
}

function summarizeGraph(graph: InteractionGraph): string {
  const firstEvent = graph.nodes.find((n) => n.kind === "event");
  if (firstEvent) return `${graph.name} · ${firstEvent.type}`;
  return `${graph.name} (${graph.nodes.length})`;
}

export const LogicSection: React.FC<LogicSectionProps> = ({
  selectedId,
  onOpenBlueprint,
  onAddLogicRef,
  className = "",
}) => {
  const graphsMap = useDocument((d) => d.graphs);
  const [activePopoverId, setActivePopoverId] = useState<string | null>(null);

  const matchingGraphs = useMemo(() => {
    const all = Object.values(graphsMap ?? {});
    if (!selectedId) return [];
    return all.filter((g) => graphMatchesLayer(g, selectedId));
  }, [graphsMap, selectedId]);

  const handleAdd = () => {
    const starter = createStarterGraphForLayer(selectedId ?? null, "click-show-hide");
    addGraph(starter, "Add interaction graph");
  };

  useEffect(() => {
    if (onAddLogicRef) {
      onAddLogicRef.current = handleAdd;
    }
  });

  const handleOpen = (graphId: string) => {
    setActivePopoverId(null);
    if (onOpenBlueprint) {
      onOpenBlueprint(graphId);
    } else {
      useLogicWorkspaceStore.getState().openLogic(graphId, selectedId ?? null);
    }
  };

  const handleApplyPreset = (
    graph: InteractionGraph,
    preset: "click-show-hide" | "click-toggle" | "hover-opacity" | "empty",
  ) => {
    const replacement = createStarterGraphForLayer(graph.ownerLayerId, preset, graph.name);
    updateGraph(
      graph.id,
      (prev) => ({
        ...replacement,
        id: prev.id,
      }),
      "Replace interaction graph preset",
    );
  };

  const handleRemove = (graphId: string) => {
    removeGraph(graphId, "Remove interaction graph");
    if (activePopoverId === graphId) setActivePopoverId(null);
  };

  if (matchingGraphs.length === 0) {
    return null;
  }

  return (
    <div className={`ll-dbody ll:flex ll:flex-col ll:gap-0.5 ll:-mx-1 ${className}`}>
      {matchingGraphs.map((graph, index) => {
        const isOpen = activePopoverId === graph.id;
        const logicNum = index + 1;
        return (
          <div
            key={graph.id}
            data-k="logic"
            data-graph-id={graph.id}
            className={`ll-dr ll-rr ll:group ll:flex ll:items-center ll:gap-1 ll:h-8 ll:py-0.5 ll:px-1 ll:rounded-sm ${
              isOpen ? "ll:bg-surface-raised ll:text-primary" : ""
            }`}
          >
            <button
              type="button"
              data-grip
              aria-label={`Reorder logic ${logicNum}`}
              title={`Reorder logic ${logicNum}`}
              className="ll-ib ll-grip ll:-ml-4 ll:w-3 ll:h-6 ll:grid ll:place-items-center ll:text-muted ll:cursor-grab ll:opacity-0 ll:group-hover:opacity-100 ll:group-focus-within:opacity-100 ll:transition-opacity ll:duration-100 ll:bg-transparent ll:border-0 ll:p-0 ll:outline-none"
            >
              <Icon icon={GripVertical} size={12} />
            </button>

            <button
              type="button"
              data-lead
              aria-label={`Logic ${logicNum} settings`}
              aria-haspopup="dialog"
              aria-expanded={isOpen}
              title={`Logic ${logicNum} settings`}
              onClick={() => setActivePopoverId(isOpen ? null : graph.id)}
              className="ll-lead ll:w-7 ll:h-7 ll:grid ll:place-items-center ll:rounded-sm ll:shrink-0 ll:bg-transparent ll:border-0 ll:p-0 ll:cursor-pointer ll:outline-none ll:hover:bg-surface-hover ll:focus-visible:ring-1 ll:focus-visible:ring-border-active ll:text-muted"
            >
              <Icon icon={Workflow} size={14} />
            </button>

            <div className="ll-sum ll:flex ll:items-center ll:gap-1 ll:flex-1 ll:min-w-0">
              <span className="ll-stx ll:font-mono ll:text-micro ll:text-primary ll:truncate">
                {summarizeGraph(graph)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleOpen(graph.id)}
              data-testid={`logic-open-${graph.id}`}
              className="ll:h-6 ll:px-1.5 ll:rounded-xs ll:bg-surface-bar ll:border ll:border-border ll:font-sans ll:text-nano ll:text-primary ll:hover:bg-surface-hover ll:cursor-pointer ll:shrink-0 ll:outline-none ll:focus-visible:ring-1 ll:focus-visible:ring-primary"
            >
              Open
            </button>

            <button
              type="button"
              data-rm
              aria-label={`Remove logic ${logicNum}`}
              title={`Remove logic ${logicNum}`}
              onClick={() => handleRemove(graph.id)}
              className="ll-ib ll:w-6 ll:h-6 ll:grid ll:place-items-center ll:rounded-sm ll:text-muted ll:hover:text-primary ll:hover:bg-surface-hover ll:cursor-pointer ll:bg-transparent ll:border-0 ll:p-0 ll:outline-none"
            >
              <Icon icon={Minus} size={14} />
            </button>

            <RowSettingsPopover isOpen={isOpen} title="Logic" onClose={() => setActivePopoverId(null)}>
              <Select
                aria-label="Graph preset"
                options={PRESET_OPTIONS}
                value="click-show-hide"
                width="100%"
                size="sm"
                onChange={(value) =>
                  handleApplyPreset(
                    graph,
                    value as "click-show-hide" | "click-toggle" | "hover-opacity" | "empty",
                  )
                }
              />
              <button
                type="button"
                onClick={() => handleOpen(graph.id)}
                className="ll:h-7 ll:w-full ll:rounded-sm ll:bg-surface-bar ll:text-small ll:text-primary ll:hover:bg-surface-hover ll:cursor-pointer ll:border-0 ll:outline-none"
              >
                Open
              </button>
            </RowSettingsPopover>
          </div>
        );
      })}
    </div>
  );
};
