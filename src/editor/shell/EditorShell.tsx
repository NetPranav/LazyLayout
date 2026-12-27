"use client";

import { bindTransportToDocument } from "@/core/time/transportBinding";
import { usePreviewNavigation } from "@/editor/stage/previewNavigation";
import React, { useEffect, useLayoutEffect } from "react";
import { TopBar } from "@/editor/components";
import { SiteOutputPreview } from "@/editor/components/SiteOutputPreview";
import { CanvasChrome } from "@/editor/shell/canvas-chrome";
import { useAiChat } from "@/editor/shell/right-panel";
import { RightPanelConnected } from "./RightPanelConnected";
import { LeftPanelConnected } from "@/editor/panels/layers";
import { Stage } from "@/editor/stage";
import { LazyCodeFilesPanel as CodeFilesPanel, LazyCodePanel as CodePanel, LazyTimelinePanel as TimelinePanel, startPanelPreloadQueue } from "./lazyPanels";
import { documentStore, useDocument, useLayers } from "@/core/store/useDocumentStore";
import { useSelectionStore } from "@/core/store/useSelectionStore";
import { runCode } from "@/editor/panels/console";
import { useProjectMetaStore } from "@/core/store/useProjectMetaStore";
import { useCollabStore } from "@/core/store/useCollabStore";
import type { CollabUser } from "@/editor/components/AvatarStack";
import { useProjectFiles } from "@/legacy-editor/shell/hooks/useProjectFiles";
import { useProjectLock } from "@/legacy-editor/shell/hooks/useProjectLock";
import { afterDraw } from "./afterDraw";
import { defineCommand } from "@/core/commands";
import { getDocument } from "@/core/store/documentState";
import { registerLayerMeasurer } from "@/core/animate/animateOps";
import { registerAnimateCommands } from "@/core/animate/animateCommands";
import { bindingsOf } from "@/core/bindings/bindingCommands";
import { measureStageLayer } from "@/editor/components/measureStageLayer";
import { useShellCommands } from "@/legacy-editor/shell/hooks/useShellCommands";
import { projectSession } from "@/core/storage/ProjectSession";
import { isUntouchedSeed, seedPrototypeDocument, upgradeSavedProject } from "./prototypeDocument";
import { FontSync } from "@/legacy-editor/fonts/FontSync";
import { insertCatalogItem } from "@/editor/shell/canvas-chrome/insertCommands";
import { ExportDialog as RepoExportDialog, openExportDialog } from "@/editor/shell/export-dialog";
import { sitePreflight } from "@/core/export/site/preflight";
import { useProjectStore } from "@/core/store/useProjectStore";
import { AgentDialog } from "@/legacy-editor/shell/AgentDialog";
import {
  RecoveryPrompt,
  SaveErrorBanner,
  ReadOnlyBanner,
  FileDropOverlay,
} from "./persistence";
import { useEditorActions } from "./useEditorActions";
import { installGestureUndo } from "./gestureUndo";
import {
  useShellFx,
  useBottomCollapsed,
  PANEL_PEEK_WIDTH,
  LEFT_PANEL_MIN,
  LEFT_PANEL_DEFAULT,
  LEFT_PANEL_MAX,
  RIGHT_PANEL_MIN,
  RIGHT_PANEL_DEFAULT,
  RIGHT_PANEL_DEFAULT_COMPACT,
  RIGHT_PANEL_MAX,
} from "./shellFx";
import { useMotionModel, installDocumentMotionSync } from "@/editor/motion-model";
import { installTransportCommands } from "@/core/time/transportCommands";
import { installTransportDriver } from "@/core/time/transportDriver";
import { recordCommit } from "@/editor/diagnostics/commitCounter";
import { transport, transportStore } from "@/core/time/transport";
import { useLlUiDocument } from "./useLlUiDocument";

/** Where the playhead starts when the editor opens (it was the Motion panel's own start before the one clock). */
const OPENING_FRAME = 72;

export interface EditorShellProps {
  left?: React.ReactNode;
  center?: React.ReactNode;
  right?: React.ReactNode;
  saving?: boolean;
  className?: string;
}

export function EditorShell({
  left,
  center,
  right,
  saving: propSaving = false,
  className = "",
}: EditorShellProps) {
  useLlUiDocument();
  const saving = propSaving;
  const projectName = useProjectMetaStore((s) => s.projectName);
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const liveDoc = useDocument((d) => d);

  const aiContext = React.useMemo(() => {
    const validSelected = selectedIds
      .map((id) => liveDoc.layers?.[id])
      .filter((l): l is NonNullable<typeof l> => Boolean(l));
    const taggedLayers = validSelected.map((l) => ({
      id: l.id,
      name: l.name || l.id,
    }));
    if (validSelected.length === 1) {
      return {
        name: validSelected[0].name || validSelected[0].id,
        type: validSelected[0].archetype,
        layers: taggedLayers,
      };
    }
    if (validSelected.length > 1) {
      return {
        name: `${validSelected.length} selected`,
        type: "multi",
        layers: taggedLayers,
      };
    }
    const rootLayer = Object.values(liveDoc.layers ?? {}).find((l) => l.parentId === null);
    return {
      name: rootLayer?.name || "Canvas",
      type: "frame",
      layers: [],
    };
  }, [selectedIds, liveDoc]);

  // Core shell actions and keyboard shortcut layer
  const [aiPanelOpen, setAiPanelOpen] = React.useState(false);
  const [outputPreviewRoute, setOutputPreviewRoute] = React.useState<string | null>(null);
  const [leftWidth, setLeftWidth] = React.useState(LEFT_PANEL_DEFAULT);
  const [rightWidth, setRightWidth] = React.useState(
    typeof window !== "undefined" && window.innerWidth <= 1200
      ? RIGHT_PANEL_DEFAULT_COMPACT
      : RIGHT_PANEL_DEFAULT
  );
  const {
    bindRoot,
    captureMode,
    sync,
    onSplitDown,
    onSplitDouble,
    onLeftSplitDown,
    onLeftSplitDouble,
    onLeftSplitKeyDown,
    onRightSplitDown,
    onRightSplitDouble,
    onRightSplitKeyDown,
    setTargetWidth,
  } = useShellFx();

  // Hydration-safe restore of user-persisted panel widths
  useEffect(() => {
    try {
      const savedL = localStorage.getItem("ll-lw");
      if (savedL) {
        const n = parseFloat(savedL);
        if (!isNaN(n) && n >= LEFT_PANEL_MIN && n <= LEFT_PANEL_MAX) {
          queueMicrotask(() => {
            setLeftWidth(n);
            setTargetWidth("left", n);
          });
        }
      }
      const savedR = localStorage.getItem("ll-rw");
      if (savedR) {
        const n = parseFloat(savedR);
        if (!isNaN(n) && n >= RIGHT_PANEL_MIN && n <= RIGHT_PANEL_MAX) {
          queueMicrotask(() => {
            setRightWidth(n);
            setTargetWidth("right", n);
          });
        }
      } else if (window.innerWidth <= 1200) {
        queueMicrotask(() => {
          setRightWidth(RIGHT_PANEL_DEFAULT_COMPACT);
          setTargetWidth("right", RIGHT_PANEL_DEFAULT_COMPACT);
        });
      }
    } catch (_) {}
  }, [setTargetWidth]);

  const actions = useEditorActions({
    initialMode: "design",
    initialLeftCollapsed: typeof window !== "undefined" && window.innerWidth <= 768,
    initialRightCollapsed: typeof window !== "undefined" && window.innerWidth <= 768,
    onBeforeModeChange: captureMode,
  });
  // Design first: once the editor is up, the Motion, Code and 3D panels download and compile in idle time
  // (lazyPanels.tsx). Opening one of them early still works; it shows a placeholder until it arrives.
  useEffect(() => {
    startPanelPreloadQueue();
  }, []);
  // The panel for the mode being opened is needed now, not in the queue's turn.
  if (actions.mode === "motion") void TimelinePanel.preload();
  else if (actions.mode === "code") {
    void CodePanel.preload();
    void CodeFilesPanel.preload();
  }

  const timelineFullWidth = useMotionModel((s) => s.fullWidth);
  const aiChat = useAiChat({ mode: actions.mode, documentName: projectName });
  const bottomOpen = !actions.isZen && (actions.mode === "motion" || actions.mode === "code");
  // Full width belongs to the Motion timeline only; Code always keeps its side panels.
  const fullWidth = bottomOpen && actions.mode === "motion" && timelineFullWidth;
  const bcMotion = useBottomCollapsed("motion");
  const bcCode = useBottomCollapsed("code");
  const bottomCollapsed = bottomOpen && (actions.mode === "motion" ? bcMotion : bcCode);

  // Panel springs, mode-switch content transitions: runs before paint, after the new attributes are in the DOM.
  useLayoutEffect(() => {
    sync(
      actions.mode,
      actions.isLeftCollapsed,
      actions.isRightCollapsed,
      actions.isZen
    );
  }, [
    sync,
    actions.mode,
    actions.isLeftCollapsed,
    actions.isRightCollapsed,
    actions.isZen,
    fullWidth,
    bottomCollapsed,
  ]);

  // Project persistence, locking and shell commands
  const files = useProjectFiles();
  useProjectLock();

  // The clock plays the project's own length, frame rate and work area (without this it stays at its 5 s start value)
  useEffect(() => bindTransportToDocument(), []);
  // In Preview a click on a linked layer goes to its page, the way that page is entered
  usePreviewNavigation(actions.mode === "design");

  // Single centralized synchronization boundary between MDM v5 documentStore and Motion UI
  useEffect(() => installDocumentMotionSync(), []);
  // A slider, scrub or colour-area drag is one undo step
  useEffect(() => installGestureUndo(window), []);

  // One-clock transport command bindings and master driver
  useEffect(() => installTransportCommands(), []);
  useEffect(() => installTransportDriver(), []);
  // Direct DOM playback optimization for stage elements (ROADMAP Phase 56: <= 10 React commits/sec during playback)
  // The editor opens with the playhead where the Motion panel always put it (frame 72, past the sample entrances), so
  // the canvas shows layers at rest rather than at the first frame of their entrance. Only on a fresh, untouched clock.
  useEffect(() => {
    const t = transportStore.getState();
    if (t.time === 0 && !t.playing) transport.seek(OPENING_FRAME / (t.fps || 60));
  }, []);

  // A brand-new project gets the sample page; one saved by an earlier version is brought up to date when it loads.
  useEffect(() => {
    let upgradedFor: unknown = null;
    const check = () => {
      const doc = documentStore.getState().document;
      if (isUntouchedSeed(doc.layers)) {
        seedPrototypeDocument();
        return;
      }
      if (upgradedFor !== doc.layers) {
        upgradedFor = doc.layers;
        upgradeSavedProject();
      }
    };
    check();
    return documentStore.subscribe(check);
  }, []);

  // Reactive blank page detection (Item 3: when page has no layers, hide rulers and guides)
  const docLayers = useLayers();
  const shipIssues = React.useMemo(() => sitePreflight(docLayers), [docLayers]);
  const fixShipIssue = (id: string) => {
    const issue = shipIssues.find((item) => item.id === id);
    if (!issue) return;
    let root = docLayers[issue.layerId];
    while (root?.parentId && docLayers[root.parentId]) root = docLayers[root.parentId];
    const project = useProjectStore.getState();
    const page = Object.values(project.pages).find((item) => item.rootElementId === root?.id);
    if (page && page.id !== project.activePageId) project.setActivePage(page.id);
    actions.setMode("design");
    actions.togglePanel("rc", true);
    useSelectionStore.getState().select(issue.layerId, "element");
  };
  const isBlankPage = React.useMemo(() => {
    const layerEntries = Object.values(docLayers);
    if (layerEntries.length === 0) return true;
    if (
      layerEntries.length === 1 &&
      (layerEntries[0].id === "elem_canvas_root" || layerEntries[0].id === "el_root_container")
    ) {
      return layerEntries[0].children.length === 0;
    }
    return false;
  }, [docLayers]);

  // Responsive shell auto-collapse on narrow viewports <= 768px (Item 4)
  const { togglePanel } = actions;
  useEffect(() => {
    const handleResize = () => {
      if (typeof window !== "undefined" && window.innerWidth <= 768) {
        togglePanel("lc", false);
        togglePanel("rc", false);
      }
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [togglePanel]);

  useShellCommands({
    // Ctrl+K is handled only by the Spotlight (CanvasChrome). These used to send "antigravity:open_command_palette",
    // which opened the full-screen palette on top of it. Nothing opens that palette any more.
    toggleCommandPalette: () => {
      // no-op: see above
    },
    toggleGlobalSearch: () => {
      // no-op: see above
    },
    toggleAiCoPilot: () => actions.toggleAiBox(),
    dockFullPage: (panelId: string) => {
      if (panelId === "code") actions.setMode("code");
      else if (panelId === "sequencer" || panelId === "timeline") actions.setMode("motion");
      else if (panelId === "blueprint" || panelId === "logic") actions.setMode("design");
      else actions.handleMenuAction("window." + panelId);
    },
    showBottomTab: (tabId: string) => {
      if (tabId === "timeline" || tabId === "sequencer" || tabId === "curves") actions.setMode("motion");
      else if (tabId === "code" || tabId === "console") actions.setMode("code");
      else actions.handleMenuAction("window." + tabId);
    },
    exportProjectFile: () => void files.handleExportProjectFile(),
    openImportPicker: files.handleOpenImportPicker,
    openSettings: () => actions.handleMenuAction("app.settings"),
    selectPreset: (preset: string) => {
      if (preset === "design") actions.setMode("design");
      else if (preset === "animate" || preset === "sequencer") actions.setMode("motion");
      else if (preset === "code") actions.setMode("code");
    },
  });

  // Animate (Front door track, FD1): the button on the canvas opens the card, whatever is folded away
  useEffect(() => {
    registerLayerMeasurer((id) => measureStageLayer(id, getDocument().layers[id], bindingsOf(id)));
    const offLooks = registerAnimateCommands();
    const offOpen = defineCommand({
      id: "animate.open",
      title: "Animate the Selection",
      category: "Animate",
      run: () => {
        setAiPanelOpen(false);
        togglePanel("rc", true);
        afterDraw(() => {
          const card = document.querySelector<HTMLElement>('[data-section-id="animate"]');
          card?.scrollIntoView({ block: "start" });
          card?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
        });
      },
    });
    return () => { registerLayerMeasurer(null); offLooks(); offOpen(); };
  }, [togglePanel]);

  // Real collaborator presence resolution
  const connectedPeers = useCollabStore((s) => s.connectedPeers);
  const localUser = useCollabStore((s) => s.localUser);

  const collabUsers: CollabUser[] = React.useMemo(() => {
    const peers = Object.values(connectedPeers || {});
    if (peers.length === 0) return [];
    return [
      {
        id: localUser.id,
        name: localUser.name,
        initials: localUser.name
          .split(" ")
          .map((n) => n[0])
          .join("")
          .slice(0, 2)
          .toUpperCase(),
        status: "You",
        src: localUser.avatarUrl,
        color: localUser.color,
      },
      ...peers.map((p) => ({
        id: p.id,
        name: p.name,
        initials: p.name
          .split(" ")
          .map((n) => n[0])
          .join("")
          .slice(0, 2)
          .toUpperCase(),
        status: p.role || "Viewing",
        src: p.avatarUrl,
        color: p.color,
      })),
    ];
  }, [connectedPeers, localUser]);

  return (
    <div
      ref={bindRoot}
      data-mode={actions.mode}
      data-lc={actions.isLeftCollapsed ? "" : undefined}
      data-rc={actions.isRightCollapsed ? "" : undefined}
      data-zen={actions.isZen ? "" : undefined}
      data-fw={fullWidth ? "1" : "0"}
      data-bc={bottomCollapsed ? "1" : undefined}
      data-blank={isBlankPage ? "1" : undefined}
      className={`ll-editor-root editor-root app ${isBlankPage ? "blank ll-blank" : ""} ll-shell ll:grid ll:relative ll:h-screen ll:w-screen ll:overflow-hidden ll:bg-surface-canvas ll:font-sans ll:text-primary ll:select-none ${className}`}
    >
      {/* Persistence overlays & banners */}
      {files.recovery && (
        <RecoveryPrompt
          recovery={files.recovery}
          onRestore={() => {
            files.setRecovery(null);
            void projectSession.restoreRecovery();
          }}
          onDiscard={() => {
            files.setRecovery(null);
            void projectSession.discardRecovery();
          }}
        />
      )}
      <SaveErrorBanner
        fileError={files.fileError}
        onDismissFileError={() => files.setFileError(null)}
      />
      <FileDropOverlay visible={files.isFileDragOver} />

      {/* Zen mode hint when interface is hidden (prototype parity) */}
      {actions.isZen && (
        <span
          className="ll-zenhint ll:absolute ll:left-1/2 ll:top-2 ll:-translate-x-1/2 ll:font-mono ll:text-nano ll:font-medium ll:text-muted ll:z-50 ll:pointer-events-none"
        >
          Press Tab to show the interface
        </span>
      )}

      {/* 1. Top bar in "top" grid area */}
      <div
        className={`ll-shell-top ll:w-full ll:flex ll:flex-col ${actions.isZen ? "ll:invisible ll:h-0" : "ll:visible"}`}
      >
        <TopBar
          projectName={projectName}
          saving={saving}
          mode={actions.mode}
          onSelectMode={actions.setMode}
          onModeIntent={(m) => {
            if (m === "motion") void TimelinePanel.preload();
            else if (m === "code") void CodePanel.preload();
          }}
          canUndo={actions.canUndo}
          canRedo={actions.canRedo}
          onUndo={actions.undo}
          onRedo={actions.redo}
          onSearch={actions.handleSearch}
          isLeftCollapsed={actions.isLeftCollapsed}
          isRightCollapsed={actions.isRightCollapsed}
          onTogglePanel={actions.togglePanel}
          onMenuAction={actions.handleMenuAction}
          showRulers={actions.showRulers}
          isZen={actions.isZen}
          users={collabUsers}
          viewportPreset={actions.viewportPreset}
          onSelectPreset={actions.setViewportPreset}
          issues={shipIssues}
          onFixIssue={fixShipIssue}
          onExport={() => openExportDialog()}
          onPreviewExport={() => {
            const project = useProjectStore.getState();
            const page = project.activePageId ? project.pages[project.activePageId] : undefined;
            setOutputPreviewRoute(page?.slug ?? "/");
          }}
        />
        <ReadOnlyBanner />
        {outputPreviewRoute !== null && <SiteOutputPreview route={outputPreviewRoute} onClose={() => setOutputPreviewRoute(null)} />}
      </div>

      <FontSync />
      <RepoExportDialog />
      <AgentDialog />

      {/* 2. Left panel slot in "left" grid area */}
      <div className="ll-shell-left">
        {left ?? (actions.mode === "code" ? <CodeFilesPanel /> : <LeftPanelConnected mode={actions.mode} />)}
        {!actions.isZen && (
          <div
            className="ll-shell-lsplit"
            data-testid="left-panel-drag-handle"
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={actions.isLeftCollapsed ? "Drag to open left panel" : "Resize left panel"}
            aria-valuenow={actions.isLeftCollapsed ? PANEL_PEEK_WIDTH : Math.round(leftWidth)}
            aria-valuemin={PANEL_PEEK_WIDTH}
            aria-valuemax={LEFT_PANEL_MAX}
            title={
              actions.isLeftCollapsed
                ? "Drag right to open left panel"
                : "Drag to resize or close, double click to reset"
            }
            onPointerDown={(e) =>
              onLeftSplitDown(e, setLeftWidth, {
                collapsed: actions.isLeftCollapsed,
                onCollapseChange: (collapsed) => actions.togglePanel("lc", !collapsed),
              })
            }
            onDoubleClick={() => {
              if (actions.isLeftCollapsed) {
                actions.togglePanel("lc", true);
              }
              onLeftSplitDouble(() => setLeftWidth(LEFT_PANEL_DEFAULT));
            }}
            onKeyDown={(e) => {
              if (actions.isLeftCollapsed) {
                if (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  actions.togglePanel("lc", true);
                }
                return;
              }
              onLeftSplitKeyDown(e, setLeftWidth);
            }}
          />
        )}
      </div>

      {/* 3. Center canvas slot in "canvas" grid area */}
      <div
        className="ll-shell-canvas ll:w-full ll:h-full ll:relative ll:overflow-hidden"
      >
        {center ?? (
          <CanvasChrome
            onAiExpand={(prompt) => {
              setAiPanelOpen(true);
              actions.toggleAiBox(false);
              if (prompt.trim()) void aiChat.sendMessage(prompt);
            }}
            onAiSubmit={(prompt) => {
              void aiChat.sendMessage(prompt);
            }}
            onAiStop={aiChat.stop}
            aiState={aiChat.isLoading ? "work" : "idle"}
            aiLoading={aiChat.isLoading}
            aiContext={aiContext}
            aiMessages={aiChat.messages}
            aiError={aiChat.error}
            mode={actions.mode}
            activeTool={actions.activeTool}
            onSelectTool={actions.setActiveTool}
            activeShape={actions.activeShape}
            onSelectShape={actions.setActiveShape}
            zoom={actions.zoom}
            onZoomIn={actions.zoomIn}
            onZoomOut={actions.zoomOut}
            onZoom100={actions.zoom100}
            onZoomFit={actions.zoomFit}
            onZoomSelection={actions.zoomSelection}
            showRulers={!isBlankPage && actions.showRulers}
            onToggleRulers={actions.toggleRulers}
            snapObjects={actions.snapObjects}
            onToggleSnapObjects={actions.toggleSnapObjects}
            snapGuides={actions.snapGuides}
            onToggleSnapGuides={actions.toggleSnapGuides}
            snapToGrid={actions.snapToGrid}
            onToggleSnapToGrid={actions.toggleSnapToGrid}
            gridStyle={actions.gridStyle}
            onGridStyleChange={actions.setGridStyle}
            gridSize={actions.gridSize}
            onGridSizeChange={actions.setGridSize}
            pixelGrid={actions.pixelGrid}
            onTogglePixelGrid={actions.togglePixelGrid}
            checkerboard={actions.checkerboard}
            onToggleCheckerboard={actions.toggleCheckerboard}
            theme={actions.theme}
            onThemeChange={actions.setTheme}
            motionFeel={actions.motionFeel}
            onMotionFeelChange={actions.setMotionFeel}
            dropdownBulge={actions.dropdownBulge}
            onDropdownBulgeChange={actions.setDropdownBulge}
            inspectMode={actions.inspectMode}
            onToggleInspectMode={actions.toggleInspectMode}
            canvasPan={actions.canvasPan}
            onToggleCanvasPan={actions.toggleCanvasPan}
            panMethod={actions.panMethod}
            onPanMethodChange={actions.setPanMethod}
            canvasZoom={actions.canvasZoom}
            onToggleCanvasZoom={actions.toggleCanvasZoom}
            zoomSpeed={actions.zoomSpeed}
            onZoomSpeedChange={actions.setZoomSpeed}
            worldAxes={actions.worldAxes}
            onToggleWorldAxes={actions.toggleWorldAxes}
            elementDragging={actions.elementDragging}
            onToggleElementDragging={actions.toggleElementDragging}
            reparenting={actions.reparenting}
            onToggleReparenting={actions.toggleReparenting}
            collisionMode={actions.collisionMode}
            onCollisionModeChange={actions.setCollisionMode}
            marqueeMode={actions.marqueeMode}
            onMarqueeModeChange={actions.setMarqueeMode}
            smartGuides={actions.smartGuides}
            onToggleSmartGuides={actions.toggleSmartGuides}
            snapThreshold={actions.snapThreshold}
            onSnapThresholdChange={actions.setSnapThreshold}
            isInsertOpen={actions.isInsertOpen}
            onToggleInsert={actions.toggleInsert}
            onInsertItem={insertCatalogItem}
            isAiBoxOpen={actions.isAiBoxOpen}
            onToggleAiBox={actions.toggleAiBox}
            isViewOptionsOpen={actions.isViewOptionsOpen}
            onToggleViewOptions={actions.toggleViewOptions}
            canUndo={actions.canUndo}
            canRedo={actions.canRedo}
            onUndo={actions.undo}
            onRedo={actions.redo}
            panelsCollapsed={actions.isLeftCollapsed && actions.isRightCollapsed}
            onTogglePanels={actions.toggleBothPanels}
            isLeftCollapsed={actions.isLeftCollapsed}
            isRightCollapsed={actions.isRightCollapsed}
            onToggleLeftPanel={() => actions.togglePanel("lc")}
            onToggleRightPanel={() => actions.togglePanel("rc")}
            onRunCode={() => {
              if (actions.mode !== "code") {
                actions.setMode("code");
              }
              void runCode();
            }}
            users={collabUsers}
          >
            <Stage
              zoom={actions.zoom}
              activeTool={actions.activeTool}
              activeShape={actions.activeShape}
              onToolDone={() => actions.setActiveTool("select")}
              onAddFrame={() => {
                insertCatalogItem("Frame");
              }}
              onInsert={actions.toggleInsert}
              onAskAi={actions.toggleAiBox}
              snapObjects={actions.snapObjects}
              snapGuides={actions.snapGuides}
              smartGuides={actions.smartGuides}
              checkerboard={actions.checkerboard}
              pixelGrid={actions.pixelGrid}
              gridStyle={actions.gridStyle}
              gridSize={actions.gridSize}
              preset={actions.viewportPreset}
              onPresetChange={(p) => actions.setViewportPreset(p as "1440" | "768" | "375")}
            />
          </CanvasChrome>
        )}
      </div>

      {/* 4. Right panel slot in "right" grid area */}
      <div className="ll-shell-right">
        {!actions.isZen && (
          <div
            className="ll-shell-rsplit"
            data-testid="right-panel-drag-handle"
            role="separator"
            tabIndex={0}
            aria-orientation="vertical"
            aria-label={actions.isRightCollapsed ? "Drag to open right panel" : "Resize right panel"}
            aria-valuenow={actions.isRightCollapsed ? PANEL_PEEK_WIDTH : Math.round(rightWidth)}
            aria-valuemin={PANEL_PEEK_WIDTH}
            aria-valuemax={RIGHT_PANEL_MAX}
            title={
              actions.isRightCollapsed
                ? "Drag left to open right panel"
                : "Drag to resize or close, double click to reset"
            }
            onPointerDown={(e) =>
              onRightSplitDown(e, setRightWidth, {
                collapsed: actions.isRightCollapsed,
                onCollapseChange: (collapsed) => actions.togglePanel("rc", !collapsed),
              })
            }
            onDoubleClick={() => {
              if (actions.isRightCollapsed) {
                actions.togglePanel("rc", true);
              }
              onRightSplitDouble(() =>
                setRightWidth(
                  typeof window !== "undefined" && window.innerWidth <= 1200
                    ? RIGHT_PANEL_DEFAULT_COMPACT
                    : RIGHT_PANEL_DEFAULT
                )
              );
            }}
            onKeyDown={(e) => {
              if (actions.isRightCollapsed) {
                if (e.key === "ArrowLeft" || e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  actions.togglePanel("rc", true);
                }
                return;
              }
              onRightSplitKeyDown(e, setRightWidth);
            }}
          />
        )}
        {right ?? (
          <RightPanelConnected
            mode={actions.mode}
            aiOpen={aiPanelOpen}
            onAiOpen={() => setAiPanelOpen(true)}
            onAiClose={() => setAiPanelOpen(false)}
            aiMessages={aiChat.messages}
            onAiSendMessage={(msg) => void aiChat.sendMessage(msg)}
            aiProvider={aiChat.provider}
            onAiProviderChange={aiChat.setProvider}
            onAiModelChange={aiChat.setModel}
            aiProviderStatus={aiChat.providerStatus}
            aiUserKeys={aiChat.userKeys}
            aiUseUserKey={aiChat.useUserKey}
            onAiToggleUseUserKey={aiChat.setUseUserKey}
            aiLastKeySource={aiChat.lastMeta?.keySource}
            aiCustomModels={aiChat.customModels}
            onAiSaveCredentials={aiChat.saveCredentials}
            aiLoading={aiChat.isLoading}
            onAiStop={aiChat.stop}
          />
        )}
      </div>

      {/* 5. Bottom area in "bottom" grid area (motion / code modes). The cell stays mounted so its row can spring open and closed. */}
      <div className="ll-shell-bottom">
        {bottomOpen && (
          <>
            {!bottomCollapsed && (
              <div
                className="ll-shell-bsplit"
                role="separator"
                aria-orientation="horizontal"
                aria-label="Resize bottom panel"
                title="Drag to resize, double click to reset"
                onPointerDown={onSplitDown}
                onDoubleClick={onSplitDouble}
              />
            )}
            {actions.mode === "motion" ? (
              <React.Profiler id="timeline" onRender={() => recordCommit("timeline")}>
                <TimelinePanel height="100%" />
              </React.Profiler>
            ) : (
              <CodePanel />
            )}
          </>
        )}
      </div>
    </div>
  );
}
