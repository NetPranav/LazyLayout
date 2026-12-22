"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronLeft,
  GitFork,
  Database,
  Plus,
  CopyPlus,
  Trash2,
  Play,
  Undo2,
  Redo2,
  Activity,
} from "lucide-react";
import type { InteractionGraph } from "@/core/document/graph";
import { useDocument, historyCommands } from "@/core/store/useDocumentStore";
import { useHistoryStore } from "@/core/store/useHistoryStore";
import { useSelectionStore } from "@/core/store/useSelectionStore";
import { useCanvasViewStore } from "@/core/store/useCanvasViewStore";
import { useGraphRuntimeStore } from "@/core/engine/stage/graphRuntimeStore";
import { tryRunCommand } from "@/core/commands";
import {
  addGraph,
  createStarterGraphForLayer,
  duplicateGraph,
  removeGraph,
  updateGraph,
  type StarterGraphPreset,
} from "@/core/nodescript/graphCommands";
import { Button } from "@/editor/components/Button";
import { Icon } from "@/editor/components/Icon";
import { SegmentedControl } from "@/editor/components/SegmentedControl";
import { TextField } from "@/editor/components/TextField";
import { BlueprintFlowView } from "./BlueprintFlowView";
import { NodeScriptEditor } from "./NodeScriptEditor";
import { useLogicWorkspaceStore, type LogicWorkspaceView } from "./useLogicWorkspaceStore";

export interface BlueprintCanvasProps {
  /** Mode: Logic workspace or Data coming-soon workspace */
  mode?: "Logic" | "Data";
  /** Back button handler */
  onBack?: () => void;
  /** Legacy back handler */
  onBackToViewport?: () => void;
  focusedNodeId?: string | null;
  className?: string;
  style?: React.CSSProperties;
}

const PRESET_ITEMS: readonly { preset: StarterGraphPreset; label: string; desc: string }[] = [
  { preset: "click-show-hide", label: "Click -> Show / Hide", desc: "Click triggers Hide then Show" },
  { preset: "click-toggle", label: "Click Toggle", desc: "FlipFlop toggles Show and Hide" },
  { preset: "hover-opacity", label: "Hover Opacity", desc: "HoverStart/End dims & restores" },
  { preset: "empty", label: "Empty Graph", desc: "Blank graph with no nodes" },
];

const VIEW_OPTIONS: readonly { value: LogicWorkspaceView; label: string }[] = [
  { value: "visual", label: "Visual" },
  { value: "split", label: "Split" },
  { value: "nls", label: ".nls" },
];

export const BlueprintCanvas: React.FC<BlueprintCanvasProps> = ({
  mode = "Logic",
  onBack,
  onBackToViewport,
  focusedNodeId = null,
  className = "",
  style,
}) => {
  const doc = useDocument((d) => d);
  const canUndo = useHistoryStore((s) => s.past.length > 0);
  const canRedo = useHistoryStore((s) => s.future.length > 0);
  const trace = useGraphRuntimeStore((s) => s.trace);
  const runtimeActive = useGraphRuntimeStore((s) => s.active);

  const activeGraphId = useLogicWorkspaceStore((s) => s.activeGraphId);
  const activeView = useLogicWorkspaceStore((s) => s.activeView);
  const targetLayerId = useLogicWorkspaceStore((s) => s.targetLayerId);
  const setActiveGraph = useLogicWorkspaceStore((s) => s.setActiveGraph);
  const setActiveView = useLogicWorkspaceStore((s) => s.setActiveView);
  const closeLogic = useLogicWorkspaceStore((s) => s.closeLogic);

  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [titleEdit, setTitleEdit] = useState<{ graphId: string; value: string } | null>(null);

  const handleBack = () => {
    if (onBack) onBack();
    else if (onBackToViewport) onBackToViewport();
    else if (typeof window !== "undefined" && window.history.length > 1) {
      window.history.back();
    }
  };

  const graphs: InteractionGraph[] = useMemo(
    () => Object.values(doc.graphs ?? {}),
    [doc.graphs],
  );

  const activeGraph: InteractionGraph | null = useMemo(() => {
    if (graphs.length === 0) return null;
    if (activeGraphId && doc.graphs?.[activeGraphId]) {
      return doc.graphs[activeGraphId];
    }
    if (targetLayerId) {
      const owned = graphs.find((g) => g.ownerLayerId === targetLayerId);
      if (owned) return owned;
    }
    return graphs[0];
  }, [activeGraphId, doc.graphs, graphs, targetLayerId]);

  const titleDraft =
    activeGraph && titleEdit?.graphId === activeGraph.id
      ? titleEdit.value
      : activeGraph?.name ?? "";

  if (mode === "Data") {
    return (
      <div
        role="dialog"
        aria-label="Data"
        className={`ll-csoon ll:flex ll:flex-col ll:h-full ll:w-full ll:bg-surface-canvas ll:select-none ${className}`}
        style={style}
      >
        <header className="ll-csh ll:h-13 ll:shrink-0 ll:flex ll:items-center ll:gap-3 ll:px-4 ll:bg-surface-panel ll:border-b ll:border-border">
          <button
            type="button"
            data-soon="back"
            onClick={handleBack}
            aria-label="Back"
            className="ll-btn ll:flex ll:items-center ll:gap-1.5 ll:h-7 ll:px-2.5 ll:bg-surface-bar ll:border ll:border-border ll:hover:border-muted ll:rounded-sm ll:font-sans ll:text-small ll:font-medium ll:text-primary ll:cursor-pointer ll:transition-colors"
          >
            <Icon icon={ChevronLeft} size={14} />
            <span>Back</span>
          </button>
          <span className="ll-cst ll:font-sans ll:text-body ll:font-medium ll:text-primary">
            Data
          </span>
        </header>

        <div className="ll-csb ll:flex-1 ll:flex ll:flex-col ll:items-center ll:justify-center ll:gap-3 ll:text-center ll:p-6">
          <Icon icon={Database} size={32} className="ll-csi ll:text-muted ll:mb-1" />
          <h2 className="ll:font-sans ll:text-2xl ll:font-semibold ll:text-primary ll:m-0">
            Data is coming soon
          </h2>
          <p className="ll:font-sans ll:text-small ll:text-muted ll:max-w-md ll:m-0 ll:leading-relaxed">
            A full-page workspace for sources, tables and bindings. It opens here once it is built.
          </p>
        </div>
      </div>
    );
  }

  const commitTitleRename = () => {
    if (!activeGraph) return;
    const trimmed = titleDraft.trim();
    setTitleEdit(null);
    if (!trimmed || trimmed === activeGraph.name) return;
    updateGraph(activeGraph.id, (prev) => ({ ...prev, name: trimmed }), "Rename interaction graph");
  };

  const handleCreatePreset = (preset: StarterGraphPreset) => {
    const ownerId = targetLayerId ?? useSelectionStore.getState().selectedIds[0] ?? null;
    const nextGraph = createStarterGraphForLayer(ownerId, preset);
    const id = addGraph(nextGraph, `Create ${nextGraph.name} graph`);
    setActiveGraph(id);
    setPresetMenuOpen(false);
  };

  const handleDuplicate = (graphId: string) => {
    const newId = duplicateGraph(graphId);
    if (newId) setActiveGraph(newId);
  };

  const handleRemove = (graphId: string) => {
    removeGraph(graphId);
    if (activeGraph?.id === graphId) {
      const remaining = graphs.filter((g) => g.id !== graphId);
      setActiveGraph(remaining[0]?.id ?? null);
    }
  };

  const handleTestInPreview = () => {
    closeLogic();
    onBack?.();
    if (!tryRunCommand("layouts.preview", {})) {
      useCanvasViewStore.getState().setMode("preview");
    }
  };

  const latestStep = trace.length > 0 ? trace[trace.length - 1] : null;

  return (
    <div
      role="dialog"
      aria-label="Logic Workspace"
      data-testid="logic-workspace"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          const target = e.target as HTMLElement | null;
          const isEditingText =
            target instanceof HTMLInputElement ||
            target instanceof HTMLTextAreaElement ||
            Boolean(target?.isContentEditable);
          if (!isEditingText) {
            e.preventDefault();
            e.stopPropagation();
            handleBack();
          }
        }
      }}
      className={`ll:flex ll:flex-col ll:h-full ll:w-full ll:bg-surface-canvas ll:text-primary ll:select-none ${className}`}
      style={style}
    >
      {/* Top Header */}
      <header className="ll:h-topbar ll:shrink-0 ll:flex ll:items-center ll:justify-between ll:gap-3 ll:px-3 ll:bg-surface-panel ll:border-b ll:border-border">
        <div className="ll:flex ll:items-center ll:gap-2.5 ll:min-w-0">
          <button
            type="button"
            data-soon="back"
            data-testid="logic-back-btn"
            onClick={handleBack}
            aria-label="Back"
            className="ll:flex ll:items-center ll:gap-1.5 ll:h-7 ll:px-2.5 ll:bg-surface-bar ll:border ll:border-border ll:hover:bg-surface-hover ll:rounded-sm ll:font-sans ll:text-small ll:font-medium ll:text-primary ll:cursor-pointer ll:focus-visible:outline-2 ll:focus-visible:outline-primary"
          >
            <Icon icon={ChevronLeft} size={14} />
            <span>Back</span>
          </button>

          <div className="ll:flex ll:items-center ll:gap-1.5 ll:shrink-0">
            <Icon icon={GitFork} size={15} className="ll:text-muted" />
            <span className="ll:font-sans ll:text-body ll:font-semibold ll:text-primary">
              Logic
            </span>
          </div>

          {activeGraph && (
            <div className="ll:w-52 ll:min-w-0">
              <TextField
                size="sm"
                aria-label="Active graph name"
                data-testid="logic-graph-title-input"
                value={titleDraft}
                onChange={(e) => setTitleEdit({ graphId: activeGraph.id, value: e.target.value })}
                onBlur={commitTitleRename}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    commitTitleRename();
                    (e.currentTarget as HTMLInputElement).blur();
                  }
                }}
              />
            </div>
          )}
        </div>

        <div className="ll:flex ll:items-center ll:gap-2">
          <SegmentedControl
            size="sm"
            fullWidth={false}
            ariaLabel="Logic workspace view"
            options={VIEW_OPTIONS}
            value={activeView}
            onChange={setActiveView}
          />
        </div>

        <div className="ll:flex ll:items-center ll:gap-2">
          {/* Live Preview Trace Indicator */}
          <div
            data-testid="logic-preview-trace-badge"
            className="ll:hidden ll:md:inline-flex ll:items-center ll:gap-1.5 ll:h-7 ll:px-2 ll:rounded-sm ll:border ll:border-border ll:bg-surface-bar ll:font-mono ll:text-nano ll:text-secondary"
            title={
              latestStep
                ? `Last step: ${latestStep.nodeType} (${latestStep.viaPin}) on ${latestStep.graphId}`
                : "No Preview trace events recorded yet"
            }
          >
            <Icon
              icon={Activity}
              size={12}
              className={runtimeActive ? "ll:text-label-2" : "ll:text-muted"}
            />
            <span>Trace: {trace.length}</span>
            {latestStep && <span className="ll:text-primary ll:truncate ll:max-w-28">{latestStep.nodeType}</span>}
          </div>

          <Button
            size="sm"
            variant="default"
            iconOnly
            aria-label="Undo"
            title="Undo"
            disabled={!canUndo}
            onClick={() => historyCommands.undo()}
            data-testid="logic-undo-btn"
          >
            <Icon icon={Undo2} size={14} />
          </Button>
          <Button
            size="sm"
            variant="default"
            iconOnly
            aria-label="Redo"
            title="Redo"
            disabled={!canRedo}
            onClick={() => historyCommands.redo()}
            data-testid="logic-redo-btn"
          >
            <Icon icon={Redo2} size={14} />
          </Button>

          <Button
            size="sm"
            variant="primary"
            leftIcon={<Icon icon={Play} size={13} />}
            onClick={handleTestInPreview}
            data-testid="logic-test-preview-btn"
          >
            Test in Preview
          </Button>
        </div>
      </header>

      {/* Main Split Body: Left Graph List + Active Workspace */}
      <div className="ll:flex ll:flex-1 ll:min-h-0 ll:w-full">
        {/* Left Sidebar: Graphs List + New Graph Preset Menu */}
        <aside
          aria-label="Interaction graphs"
          className="ll:w-64 ll:shrink-0 ll:border-r ll:border-border ll:bg-surface-panel ll:flex ll:flex-col ll:min-h-0"
        >
          <div className="ll:relative ll:p-2.5 ll:border-b ll:border-border ll:flex ll:items-center ll:justify-between ll:gap-2">
            <span className="ll:font-sans ll:text-small ll:font-semibold ll:text-primary">
              Graphs ({graphs.length})
            </span>
            <Button
              size="sm"
              variant={presetMenuOpen ? "strong" : "default"}
              leftIcon={<Icon icon={Plus} size={13} />}
              onClick={() => setPresetMenuOpen((v) => !v)}
              aria-expanded={presetMenuOpen}
              data-testid="logic-new-graph-btn"
            >
              New Graph
            </Button>

            {presetMenuOpen && (
              <div
                role="menu"
                aria-label="New graph presets"
                data-testid="logic-new-graph-menu"
                className="ll:absolute ll:left-2 ll:right-2 ll:top-11 ll:z-30 ll:bg-surface-panel ll:border ll:border-border ll:rounded-md ll:shadow-soft ll:p-1.5 ll:flex ll:flex-col ll:gap-1"
              >
                {PRESET_ITEMS.map((item) => (
                  <button
                    key={item.preset}
                    type="button"
                    role="menuitem"
                    data-testid={`logic-preset-${item.preset}`}
                    onClick={() => handleCreatePreset(item.preset)}
                    className="ll:w-full ll:text-left ll:px-2 ll:py-1.5 ll:rounded-sm ll:bg-surface-bar ll:border ll:border-border ll:hover:bg-surface-hover ll:cursor-pointer ll:focus-visible:outline-2 ll:focus-visible:outline-primary"
                  >
                    <div className="ll:font-sans ll:text-small ll:font-medium ll:text-primary">
                      {item.label}
                    </div>
                    <div className="ll:font-sans ll:text-nano ll:text-muted">{item.desc}</div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="ll:flex-1 ll:overflow-y-auto ll:p-2 ll:flex ll:flex-col ll:gap-1.5">
            {graphs.length === 0 ? (
              <p className="ll:font-sans ll:text-small ll:text-muted ll:p-2 ll:m-0">
                No interaction graphs yet. Create one using New Graph.
              </p>
            ) : (
              graphs.map((g) => {
                const isSelected = activeGraph?.id === g.id;
                const ownerLabel = g.ownerLayerId
                  ? doc.layers?.[g.ownerLayerId]?.name || g.ownerLayerId
                  : "Frame";
                return (
                  <div
                    key={g.id}
                    data-testid={`logic-graph-item-${g.id}`}
                    className={`ll:group ll:flex ll:items-center ll:justify-between ll:gap-1.5 ll:p-2 ll:rounded-sm ll:border ${
                      isSelected
                        ? "ll:bg-surface-raised ll:border-primary"
                        : "ll:bg-surface-bar ll:border-border ll:hover:bg-surface-hover"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveGraph(g.id)}
                      className="ll:flex-1 ll:min-w-0 ll:text-left ll:bg-transparent ll:border-0 ll:p-0 ll:cursor-pointer ll:outline-none ll:focus-visible:ring-1 ll:focus-visible:ring-primary"
                    >
                      <div className="ll:font-sans ll:text-small ll:font-medium ll:text-primary ll:truncate">
                        {g.name}
                      </div>
                      <div className="ll:flex ll:items-center ll:gap-1.5 ll:mt-0.5">
                        <span className="ll:px-1 ll:py-0.5 ll:rounded-xs ll:bg-surface-panel ll:border ll:border-border ll:font-mono ll:text-nano ll:text-secondary ll:truncate ll:max-w-28">
                          {ownerLabel}
                        </span>
                        <span className="ll:font-mono ll:text-nano ll:text-muted">
                          {g.nodes.length}n · {g.wires.length}w
                        </span>
                      </div>
                    </button>

                    <div className="ll:flex ll:items-center ll:gap-0.5 ll:shrink-0">
                      <button
                        type="button"
                        aria-label={`Duplicate ${g.name}`}
                        title="Duplicate graph"
                        onClick={() => handleDuplicate(g.id)}
                        className="ll:w-6 ll:h-6 ll:grid ll:place-items-center ll:rounded-xs ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:hover:bg-surface-hover ll:cursor-pointer"
                      >
                        <Icon icon={CopyPlus} size={13} />
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${g.name}`}
                        title="Delete graph"
                        onClick={() => handleRemove(g.id)}
                        className="ll:w-6 ll:h-6 ll:grid ll:place-items-center ll:rounded-xs ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:hover:bg-surface-hover ll:cursor-pointer"
                      >
                        <Icon icon={Trash2} size={13} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Main Editor Area */}
        <main className="ll:flex ll:flex-1 ll:min-w-0 ll:min-h-0">
          {!activeGraph ? (
            <div className="ll:flex-1 ll:flex ll:flex-col ll:items-center ll:justify-center ll:gap-3 ll:p-6 ll:text-center">
              <Icon icon={GitFork} size={28} className="ll:text-muted" />
              <h2 className="ll:font-sans ll:text-title ll:font-semibold ll:text-primary ll:m-0">
                Create your first interaction graph
              </h2>
              <p className="ll:font-sans ll:text-small ll:text-muted ll:max-w-md ll:m-0">
                Author interactive clicks, hover transitions, variables, and state flows visually or in .nls.
              </p>
              <div className="ll:flex ll:flex-wrap ll:items-center ll:justify-center ll:gap-2 ll:pt-1">
                {PRESET_ITEMS.map((item) => (
                  <Button
                    key={item.preset}
                    size="sm"
                    variant={item.preset === "click-show-hide" ? "primary" : "default"}
                    onClick={() => handleCreatePreset(item.preset)}
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>
          ) : activeView === "visual" ? (
            <BlueprintFlowView
              graph={activeGraph}
              layers={doc.layers}
              focusedNodeId={focusedNodeId}
            />
          ) : activeView === "nls" ? (
            <NodeScriptEditor graph={activeGraph} doc={doc} />
          ) : (
            <div className="ll:grid ll:grid-cols-2 ll:flex-1 ll:min-w-0 ll:min-h-0">
              <div className="ll:flex ll:min-w-0 ll:min-h-0 ll:border-r ll:border-border">
                <BlueprintFlowView
                  graph={activeGraph}
                  layers={doc.layers}
                  focusedNodeId={focusedNodeId}
                />
              </div>
              <div className="ll:flex ll:min-w-0 ll:min-h-0">
                <NodeScriptEditor graph={activeGraph} doc={doc} />
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

export default BlueprintCanvas;
