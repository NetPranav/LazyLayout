"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useFocusScope } from "@/core/commands/useFocusScope";
import { transport } from "@/core/time/transport";
import { useTimelineUiStore } from "@/core/store/useTimelineUiStore";
import { useSelectionStore } from "@/core/store/useSelectionStore";
import { getDocument } from "@/core/store/documentState";
import { useProjectStore } from "@/core/store/useProjectStore";
import { installAutoKey } from "@/core/timeline/keyframeOps";
import {
  useMotionModel,
  motionActions,
  X,
  Fx,
  majorOf,
} from "@/editor/motion-model";
import { TimelineTransport } from "./TimelineTransport";
import { TimelineRuler } from "./TimelineRuler";
import { TimelineLane } from "./TimelineLane";
import { LazyRow } from "./LazyRow";
import { TimelineCompositionTabs, TimelineNestedRows } from "./TimelineCompositions";
import { useBottomCollapsed } from "@/editor/shell/shellFx";

/** Phase 64: past this many layers, rows out of view are not built. */
const LAZY_ROWS_FROM = 40;
import { TimelineCurveGraph } from "./TimelineCurveGraph";
import { TimelineFooter } from "./TimelineFooter";
import { TimelinePlayhead } from "./TimelinePlayhead";
import { TimelineMenus } from "./TimelineMenus";
import { TimelineGhostBanner } from "./TimelineGhostBanner";
import type { TimelinePanelProps, ContextMenuState } from "./types";
import {
  TIMELINE_TRACK_COLUMN_DEFAULT_PX,
  TIMELINE_TRACK_COLUMN_MIN_PX,
  TIMELINE_TRACK_COLUMN_MAX_PX,
  TIMELINE_ZOOM_STEP_FACTOR,
  TIMELINE_PADDING_PX,
} from "./constants";

/** How long the panel's width must stay the same before the timeline is redrawn to fit it. */
const WIDTH_REST_MS = 90;

export const TimelinePanel: React.FC<TimelinePanelProps> = ({
  fullWidth,
  onToggleFullWidth,
  height = "var(--ll-size-bottom-motion-h)",
  className = "",
  style,
  onExport,
  onOpenPresets: _onOpenPresets,
}) => {
  // Motion store subscriptions
  const comp = useMotionModel((s) => s.comp);
  const playing = useMotionModel((s) => s.playing);
  const speed = useMotionModel((s) => s.speed);
  const fps = useMotionModel((s) => s.fps);
  const zoom = useMotionModel((s) => s.zoom);
  const t0 = useMotionModel((s) => s.t0);
  const wa = useMotionModel((s) => s.wa);
  const view = useMotionModel((s) => s.view);
  const storeTrackWidth = useMotionModel((s) => s.trackWidth);

  // Selection store subscription
  const selectedIds = useSelectionStore((s) => s.selectedIds);
  const selectElement = useSelectionStore((s) => s.select);
  const clearSelection = useSelectionStore((s) => s.clearSelection);

  // Local interaction states
  const [trackWidth, setTrackWidth] = useState<number>(storeTrackWidth || TIMELINE_TRACK_COLUMN_DEFAULT_PX);
  const [containerWidth, setContainerWidth] = useState<number>(1000);
  const [localHeight, setLocalHeight] = useState<number | string>(height);
  const [isSplitterDragging, setIsSplitterDragging] = useState(false);
  const [isHwDragging, setIsHwDragging] = useState(false);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [hoverFrame, setHoverFrame] = useState<number | null>(null);
  const [snapFlashFrame, setSnapFlashFrame] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const onSelectLayer = useCallback((id: string) => selectElement(id, "element"), [selectElement]);
  const [isDropOver, setIsDropOver] = useState(false);
  const isCollapsed = useBottomCollapsed("motion");

  const panelRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useFocusScope("timeline", panelRef);

  // Auto-key (record mode): the core hook turns changed properties into keyframes at the playhead, in the same undo step.
  useEffect(() => installAutoKey(), []);

  // Synchronize track width with localStorage on mount (hydration-safe)
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const stored = localStorage.getItem("ll-tlhw");
        if (stored) {
          const parsed = parseInt(stored, 10);
          if (parsed >= TIMELINE_TRACK_COLUMN_MIN_PX && parsed <= TIMELINE_TRACK_COLUMN_MAX_PX) {
            setTrackWidth(parsed);
            motionActions.setTrackWidth(parsed);
          }
        }
      } catch {
        // ignore
      }
    });
  }, []);

  // Update container width observer
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;

    // The width sets the scale of every lane, tick and keyframe, so a new width redraws the whole timeline. While the
    // panel is being animated or dragged to a new size its width changes every frame; redrawing 200 layers on each of
    // those frames took longer than a frame, which stretched the workspace's opening animation to many seconds
    // (WebKit: 400 ms a frame; Phase 64). The first change of a burst is applied at once, the rest when the width rests.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastApplied = -Infinity;
    const apply = () => {
      timer = undefined;
      lastApplied = performance.now();
      setContainerWidth(el.clientWidth);
    };
    const updateWidth = () => {
      if (timer !== undefined) clearTimeout(timer);
      if (performance.now() - lastApplied > WIDTH_REST_MS) apply();
      else timer = setTimeout(apply, WIDTH_REST_MS);
    };
    apply();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(updateWidth) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);

  // Calculate pixels per second (pps)
  const laneAvailableWidth = Math.max(300, containerWidth - trackWidth);
  const pps = ((laneAvailableWidth - 2 * TIMELINE_PADDING_PX) / (comp.dur / fps)) * zoom;

  // Phase 63: the engine's zoom (useTimelineUiStore.pixelsPerSecond, set by = - \ and Ctrl+wheel commands) and this
  // panel's zoom are the same zoom. The panel reports its view width (so "zoom to the work area" knows what to fill),
  // keeps the engine's value in step with its own, and follows the engine's value and scroll requests.
  const basePps = (laneAvailableWidth - 2 * TIMELINE_PADDING_PX) / (comp.dur / fps);
  const basePpsRef = useRef(basePps);
  useEffect(() => {
    basePpsRef.current = basePps;
    useTimelineUiStore.getState().setViewportWidth(Math.max(0, laneAvailableWidth - 2 * TIMELINE_PADDING_PX));
  }, [basePps, laneAvailableWidth]);
  useEffect(() => {
    const ui = useTimelineUiStore.getState();
    if (Math.abs(ui.pixelsPerSecond - pps) > 0.5) ui.setZoom(pps);
  }, [pps]);
  useEffect(
    () =>
      useTimelineUiStore.subscribe((next, prev) => {
        if (next.pixelsPerSecond === prev.pixelsPerSecond && next.scrollRequest === prev.scrollRequest) return;
        const base = basePpsRef.current;
        if (base > 0) motionActions.setZoom(next.pixelsPerSecond / base);
        if (next.scrollRequest !== null) {
          motionActions.setT0(next.scrollRequest / next.pixelsPerSecond);
          next.clearScrollRequest();
        }
      }),
    [],
  );

  // Auto-scroll when zoomed during playback
  // Subscribed imperatively (not through a hook) so the whole panel does not re-render on every playback frame.
  useEffect(() => {
    if (!playing || zoom <= 1) return;
    const follow = (playhead: number) => {
      const x = X(playhead, pps, t0, 24, fps);
      if (x > laneAvailableWidth - 24 || x < 24) {
        motionActions.setT0(playhead / fps - 0.1 * ((laneAvailableWidth - 48) / pps));
      }
    };
    follow(useMotionModel.getState().playhead);
    return useMotionModel.subscribe((state, prev) => {
      if (state.playhead !== prev.playhead) follow(state.playhead);
    });
  }, [playing, zoom, pps, t0, fps, laneAvailableWidth]);

  // Panel Height Splitter Drag Handle (#bsplit)
  const handleSplitterPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setIsSplitterDragging(true);

    const startY = e.clientY;
    const initialH = panelRef.current?.offsetHeight ?? 360;

    const onPointerMove = (ev: PointerEvent) => {
      const deltaY = startY - ev.clientY;
      const nextH = Math.max(
        160,
        Math.min(Math.round(window.innerHeight * 0.7), initialH + deltaY)
      );
      setLocalHeight(nextH);
    };

    const onPointerUp = () => {
      setIsSplitterDragging(false);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  // Double click on splitter glides back to 40% window height (matching P line 5181)
  const handleSplitterDoubleClick = () => {
    const nextH = Math.round(window.innerHeight * 0.4);
    setLocalHeight(nextH);
  };

  // Track Column Resize Drag Handle
  const handleSeparatorPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();
    setIsHwDragging(true);

    const startX = e.clientX;
    const initialW = trackWidth;

    const onPointerMove = (ev: PointerEvent) => {
      const deltaX = ev.clientX - startX;
      const nextW = Math.max(
        TIMELINE_TRACK_COLUMN_MIN_PX,
        Math.min(TIMELINE_TRACK_COLUMN_MAX_PX, initialW + deltaX)
      );
      setTrackWidth(nextW);
      motionActions.setTrackWidth(nextW);
    };

    const onPointerUp = () => {
      setIsHwDragging(false);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };

    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
  };

  // Double click on column separator resets to 264px
  const handleSeparatorDoubleClick = () => {
    setTrackWidth(TIMELINE_TRACK_COLUMN_DEFAULT_PX);
    motionActions.setTrackWidth(TIMELINE_TRACK_COLUMN_DEFAULT_PX);
  };

  // Hover Line & Tooltip over Lane Area
  const handleLanePointerMove = (e: React.PointerEvent) => {
    if (!scrollRef.current) return;
    const rect = scrollRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left - trackWidth;

    if (x < 0) {
      setHoverX(null);
      setHoverFrame(null);
      return;
    }

    setHoverX(x);
    const f = Math.round(Fx(x, pps, t0, 24, fps));
    setHoverFrame(Math.max(0, Math.min(comp.dur, f)));
  };

  const handleLanePointerLeave = () => {
    setHoverX(null);
    setHoverFrame(null);
  };

  // Zoom on Ctrl/Cmd + Wheel
  const handleWheel = useCallback(
    (e: React.WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? TIMELINE_ZOOM_STEP_FACTOR : 1 / TIMELINE_ZOOM_STEP_FACTOR;
        const rect = scrollRef.current?.getBoundingClientRect();
        const anchorX = rect ? e.clientX - rect.left - trackWidth : 0;
        motionActions.zoomAt(factor, anchorX, pps, 24);
      } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        const delta = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
        motionActions.setT0(t0 + delta / pps);
      }
    },
    [pps, t0, trackWidth]
  );

  // Keyboard Shortcuts (Space, J K L, Home, End, Arrows, I O, U, M, V, C, Delete)
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select") return;

      const key = e.key;
      const mod = e.ctrlKey || e.metaKey;

      // Space, Home, End, the arrows, J K L, I O, B N, U, = - \ and Page Up / Down are the timeline's commands
      // (src/core/timeline/timelineCommands.ts, src/core/time/transportCommands.ts), run by the command bus while the
      // pointer is over the timeline. Only what the panel alone does stays here.
      if (e.altKey && (key === "ArrowLeft" || key === "ArrowRight")) {
        e.preventDefault();
        motionActions.jumpKey(key === "ArrowLeft" ? -1 : 1);
      } else if (e.shiftKey && (key === "ArrowLeft" || key === "ArrowRight")) {
        e.preventDefault();
        transport.stepFrame(key === "ArrowLeft" ? -10 : 10);
      } else if (mod && (key === "d" || key === "D")) {
        e.preventDefault();
        motionActions.duplicateKeys();
      } else if (key === "m" || key === "M") {
        e.preventDefault();
        motionActions.addMarker(useMotionModel.getState().playhead);
      } else if (key === "v" || key === "V") {
        motionActions.setTool("select");
      } else if (key === "c" || key === "C") {
        motionActions.setTool("split");
      } else if (key === "Delete" || key === "Backspace") {
        const selIds = Object.keys(useMotionModel.getState().selectedKeys);
        if (selIds.length > 0) {
          e.preventDefault();
          motionActions.deleteKeys(selIds);
        }
      } else if (key === "Escape") {
        motionActions.clearKeySelection();
        clearSelection();
      }
    },
    [clearSelection]
  );

  // Split layers into hierarchical tree matching Layers panel (hero -> headline, subtitle, button, image)
  // With more than one page, only the layers of the page being edited, like the Layers list.
  const pageRootId = useProjectStore((s) => (Object.keys(s.pages).length > 1 ? s.pages[s.activePageId]?.rootElementId : undefined));
  const treeLayers = useMemo(() => {
    const all = getDocument().layers;
    const onPage = (id: string) => {
      if (!pageRootId || !all[pageRootId]) return true;
      let up: string | null | undefined = id;
      while (up && up !== pageRootId) up = all[up]?.parentId;
      return up === pageRootId;
    };
    const shown = comp.layers.filter((l) => onPage(l.id));
    const heroLayer = shown.find((l) => l.id === "hero");
    const childLayers = shown.filter((l) => l.id !== "hero");

    return {
      hero: heroLayer,
      children: childLayers,
    };
  }, [comp.layers, pageRootId]);

  // Focus Dimming: if a layer is selected, others dim to 45%
  const hasSelection = selectedIds.length > 0;

  return (
    <section
      id="bottom"
      ref={panelRef}
      data-pps={Math.round(pps * 100) / 100}
      tabIndex={0}
      role="region"
      aria-label="Motion Timeline"
      data-testid="bottom-panel"
      onKeyDown={handleKeyDown}
      style={
        {
          height: localHeight,
          "--hw": `${trackWidth}px`,
          ...style,
        } as React.CSSProperties
      }
      className={`ll-timeline ll-bottom ll:flex ll:flex-col ll:border-t ll:border-border ll:bg-surface-panel ll:overflow-hidden ll:select-none ll:min-w-0 ll:outline-none ll:relative ${className}`}
    >
      {/* 0. Top Height Splitter (#bsplit). Hosts that size the panel at 100% (the editor shell) own the resize, so it is skipped there. */}
      {height !== "100%" && <div
        id="bsplit"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Resize timeline"
        title="Drag to resize, double click to reset"
        onPointerDown={handleSplitterPointerDown}
        onDoubleClick={handleSplitterDoubleClick}
        className={`ll-bsplit ll:absolute ll:left-0 ll:right-0 ll:top-0 ll:h-1.5 ll:z-30 ll:cursor-row-resize ll:touch-none ${
          isSplitterDragging ? "on" : ""
        }`}
      />}

      {/* Phase 65: the composition tabs and breadcrumbs (hidden when collapsed so the 44px transport bar & expand button remain visible) */}
      {!isCollapsed && <TimelineCompositionTabs />}

      {/* 1. Header Toolbar (44px) */}
      <TimelineTransport
        onExport={onExport}
        fullWidth={fullWidth}
        onToggleFullWidth={onToggleFullWidth}
      />

      {/* 2. Combined Timeline Scroller Area */}
      <div
        id="tl"
        role="group"
        aria-label="Timeline"
        data-focus={hasSelection ? "" : undefined}
        onWheel={handleWheel}
        onPointerMove={handleLanePointerMove}
        onPointerLeave={handleLanePointerLeave}
        className={`ll-tl ${view === "graph" ? "gv" : ""} ll:flex-1 ll:min-h-0 ll:relative ll:select-none ${hoverX !== null ? "ll-hv" : ""}`}
      >
        {/* Track Column Resizer Divider Handle */}
        <div
          id="hwsizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize track column"
          title="Drag to resize, double click to reset"
          onPointerDown={handleSeparatorPointerDown}
          onDoubleClick={handleSeparatorDoubleClick}
          style={{ left: `${trackWidth - 4}px` }}
          className={`ll-hwsizer ll:absolute ll:top-0 ll:bottom-0 ll:w-2 ll:cursor-col-resize ll:z-30 ${
            isHwDragging ? "drag" : ""
          }`}
        />

        {/* Tracks Scroller (.ll-tls) */}
        <div
          ref={scrollRef}
          className="ll-tls ll:absolute ll:inset-0 ll:overflow-y-auto ll:overflow-x-hidden ll:overscroll-contain"
        >
          {/* Content Container */}
          <div
            id="tlc"
            style={
              {
                "--gp": `${(majorOf(pps, fps) / fps) * pps}px`,
                "--go": `${X(0, pps, t0, 24, fps)}px`,
              } as React.CSSProperties
            }
            className="ll-tlc ll:relative ll:min-h-full ll:flex ll:flex-col"
          >
            {/* Sticky Ruler Row (32px) */}
            <TimelineRuler
              laneWidth={laneAvailableWidth}
              pps={pps}
              trackWidth={trackWidth}
              onSnapFlash={(f) => {
                setSnapFlashFrame(f);
                setTimeout(() => setSnapFlashFrame(null), 600);
              }}
              onContextMenu={(e, frame) => {
                setContextMenu({
                  kind: "ruler",
                  x: e.clientX,
                  y: e.clientY,
                  frame,
                });
              }}
            />

            {/* Phase 243: Pending AI Ghost Diff strip */}
            <TimelineGhostBanner />

            {/* Main Content: Graph View or Tracks View */}
            {view === "graph" ? (
              <TimelineCurveGraph
                trackWidth={trackWidth}
                laneWidth={laneAvailableWidth}
                pps={pps}
                selectedLayerId={selectedIds[0]}
              />
            ) : (
              <div role="rowgroup" className="ll:flex ll:flex-col ll:flex-1">
                {/* Group: Hero frame track */}
                {treeLayers.hero && (
                  <TimelineLane
                    key={treeLayers.hero.id}
                    layer={treeLayers.hero}
                    childLayers={treeLayers.children}
                    trackWidth={trackWidth}
                    pps={pps}
                    laneWidth={laneAvailableWidth}
                    isSelected={selectedIds.includes("hero")}
                    onSelectLayer={onSelectLayer}
                    onOpenContextMenu={setContextMenu}
                  />
                )}

                {/* Children rows (if hero group is expanded) */}
                {(!treeLayers.hero || treeLayers.hero.gopen) &&
                  treeLayers.children.map((layer) => {
                    const isSelected =
                      selectedIds.includes(layer.id) ||
                      (layer.id === "button" && selectedIds.includes("el_buy_button")) ||
                      (layer.id === "el_buy_button" && selectedIds.includes("button"));

                    return (
                      <LazyRow key={layer.id} root={scrollRef} id={layer.id} lazy={treeLayers.children.length > LAZY_ROWS_FROM}>
                        <TimelineLane
                          layer={layer}
                          isChild={true}
                          trackWidth={trackWidth}
                          pps={pps}
                          laneWidth={laneAvailableWidth}
                          isSelected={isSelected}
                          onSelectLayer={onSelectLayer}
                          onOpenContextMenu={setContextMenu}
                        />
                      </LazyRow>
                    );
                  })}

                {/* Phase 65: precomps placed in the composition shown */}
                <TimelineNestedRows trackWidth={trackWidth} pps={pps} />

                {/* Drop zone: empty target that fills the rest of the panel height */}
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDropOver(true);
                  }}
                  onDragLeave={() => setIsDropOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDropOver(false);
                    const layerId = e.dataTransfer.getData("text/plain");
                    if (layerId) {
                      motionActions.addProperty(layerId, "opacity");
                      selectElement(layerId, "element");
                    }
                  }}
                  style={{ gridTemplateColumns: `${trackWidth}px minmax(0, 1fr)` }}
                  className="ll-tldz ll:grid ll:min-h-14 ll:flex-1"
                >
                  <div />
                  <div
                    className={`ll-dzr ll:m-2 ll:flex ll:items-center ll:justify-center ll:border ll:border-dashed ll:rounded-md ll:font-sans ll:text-xs ll:transition-colors ${
                      isDropOver
                        ? "ll:border-primary ll:bg-surface-hover ll:text-primary"
                        : "ll:border-transparent ll:text-muted"
                    }`}
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Spring-Driven Playhead and Needle Overlay (Direct sibling of .ll-tls, sticky across vertical scrolling) */}
        <TimelinePlayhead
          laneWidth={laneAvailableWidth}
          trackWidth={trackWidth}
          pps={pps}
          hoverX={hoverX}
          hoverFrame={hoverFrame}
          snapFlashFrame={snapFlashFrame}
        />
      </div>

      {/* 3. Footer (28px) */}
      <TimelineFooter trackWidth={trackWidth} />

      {/* 4. Timeline Context Menus */}
      <TimelineMenus
        ctx={contextMenu}
        onClose={() => setContextMenu(null)}
      />
    </section>
  );
};

export default TimelinePanel;
