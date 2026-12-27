"use client";

import { recordCommit } from "@/editor/diagnostics/commitCounter";
import { useCanvasEngine } from "./useCanvasEngine";
import { ScreencastKeys } from "@/editor/components/ScreencastKeys";
import { requestTextEdit } from "./textEditRequest";
import React, { useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";
import { useSelectionStore, type SelectionView } from "@/core/store/useSelectionStore";
import { useDocument, useDocumentAt, documentCommands } from "@/core/store/useDocumentStore";
import { framesOfPage } from "@/core/frames/devices";
import { useFramePreviewStore } from "@/core/store/useFramePreviewStore";
import "./measureLetters"; // lets Split into letters measure the drawn text
import { useCameraStore } from "@/core/store/useCameraStore";
import { clampZoom, wheelZoomFactor } from "@/core/viewport/camera";
import { panKeeping, reportStagePan, reportStagePointer, stageArtboardBase, usePanRequestStore } from "./panRequest";
import { invokeCommand, useFocusScope } from "@/core/commands";
import type { LayerMenuAction } from "@/editor/shell/left-panel/types";
import { Artboard } from "./Artboard";
import { CanvasCursor } from "./CanvasCursor";
import { GhostDiffOverlay } from "./GhostDiffOverlay";
import { TransitionReferences, TRANSITION_GAP } from "./TransitionReferences";
import { isLoadingPage } from "@/core/pages/loadingPages";
import { useStageTransform } from "./useStageTransform";
import {
  STAGE_CONSTANTS,
  STAGE_PRESETS,
} from "./constants";
import type { StageProps, StageElement, StagePreset, DrawPreview } from "./types";
import { createLayerFromBox, creationSpecFor, drawBox, frameAt, pictureHome, type CreationSpec } from "./createFromDrag";
import { useDraftPathStore } from "@/core/store/useDraftPathStore";
import { EMPTY_PEN, penClose, penDrag, penFinishable, penNearFirst, penPress, penUndo, type PenState } from "@/core/paths/penModel";
import { fitStroke } from "@/core/paths/pathFit";
import { markPenFinished, registerDraftControls } from "./pen/penAdapter";
import { createBrushStroke, createPathLayer, pencilStrokeProps, PENCIL_STYLE, PEN_STYLE } from "@/core/paths/createPath";
import type { PenSample } from "@/core/paths/penInput";
import { useBrushToolStore } from "./brushToolStore";
import { BrushToolBar } from "./BrushToolBar";
import { MediaLibraryDialog } from "./MediaLibraryDialog";
import { importFiles, placeImage } from "@/core/assets/assetImport";
import { placeReferenceFiles } from "@/core/assets/reference";
import { getDocument } from "@/core/store/documentState";
import { documentOrder } from "@/core/selection/selectionOps";
import { setLayerProps } from "@/core/editing/editOps";
import { registerFrameRenderer, type StageRenderer } from "@/core/render/StageRenderer";
import { measurePage, pageMeasurer } from "./pageMeasure";
import { afterEngineWrites, measureAtRest } from "@/core/engine/stage/StageEngine";
import { frameScheduler } from "@/core/time/scheduler";
import { activePageRootId } from "./activePage";
import { marqueeHits } from "./marquee";
import { useProjectStore } from "@/core/store/useProjectStore";
import { useStageOriginStore } from "@/editor/shell/canvas-chrome/stageOrigin";
import { executeStagePreset, presetForBreakpoint } from "./presetBreakpoints";
import { useBreakpointStore } from "@/core/store/useBreakpointStore";
import { breakpointsOf } from "@/core/breakpoints/breakpoints";

/** The page's size in pixels, or nothing when it is stored as a share of its parent (a project that never set one). */
function pagePixels(root: { properties: Record<string, unknown> } | undefined, side: "width" | "height"): number | undefined {
  const v = root?.properties[`frame.${side}`];
  if (typeof v !== "number" || v <= 0) return undefined;
  return root?.properties[`frame.${side}Unit`] === "%" && v <= 100 ? undefined : v;
}

/** Choosing Desktop, Tablet or Mobile resizes the page itself. */
function resizePageToPreset(preset: StagePreset): void {
  const def = STAGE_PRESETS.find((p) => p.id === preset);
  const rootLayerId = activePageRootId();
  const root = rootLayerId ? getDocument().layers[rootLayerId] : undefined;
  if (!def || !root) return;
  if (root.properties["frame.width"] === def.artboardWidth && root.properties["frame.height"] === def.artboardHeight && root.properties["frame.widthUnit"] === "px") return;
  setLayerProps([root.id], { "frame.width": def.artboardWidth, "frame.widthUnit": "px", "frame.height": def.artboardHeight, "frame.heightUnit": "px" }, "Page size");
}

export const Stage: React.FC<StageProps> = ({
  zoom = STAGE_CONSTANTS.defaultZoom,
  pan: controlledPan,
  selectedIds: controlledSelectedIds,
  onSelect: controlledOnSelect,
  frames: _frames,
  elements: controlledElements,
  activeTool = "select",
  activeShape = "box",
  onToolDone,
  snapObjects = true,
  snapGuides = false,
  smartGuides = true,
  snapThreshold = STAGE_CONSTANTS.defaultSnapThreshold,
  preset: controlledPreset,
  onPresetChange: controlledOnPresetChange,
  title = "LazyLayout",
  empty = false,
  onAddFrame,
  onInsert,
  onAskAi,
  mode = "design",
  checkerboard = false,
  pixelGrid = false,
  gridStyle = "dots",
  gridSize = 24,
  className = "",
}) => {
  // Store-backed selection
  const storeSelectedIds = useSelectionStore((s) => s.selectedIds);
  const selectStore = useSelectionStore((s) => s.select);
  const toggleStore = useSelectionStore((s) => s.toggleSelection);
  const clearStore = useSelectionStore((s) => s.clearSelection);

  const selectedIds = useMemo(
    () => (controlledSelectedIds !== undefined ? controlledSelectedIds : storeSelectedIds),
    [controlledSelectedIds, storeSelectedIds]
  );

  // Prototype parity: Open at 59% zoom (0.59) centered. If camera has default 1.0 zoom and untouched, set to 0.59
  useEffect(() => {
    const cam = useCameraStore.getState();
    if (cam.camera.zoom === 1 && !cam.touched) {
      cam.setCamera({ x: 0, y: 0, zoom: STAGE_CONSTANTS.defaultZoom });
    }

    if (typeof window !== "undefined") {
      (window as unknown as { __clearAllLayers?: () => void }).__clearAllLayers = () => {
        try {
          const doc = getDocument();
          if (doc?.layers) {
            const ids = Object.keys(doc.layers);
            ids.forEach((id) => {
              documentCommands.removeLayer(id, "Delete all layers");
            });
          }
        } catch {
          // ignore
        }
      };
    }
  }, []);

  // The Hand tool moves the artboard in the viewport; the offset is a view setting, not document content.
  const [dragPan, setDragPan] = useState({ x: 0, y: 0 });
  const pan = controlledPan ?? dragPan;

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [internalPreset, setInternalPreset] = useState<StagePreset>("1440");
  const activeBreakpointId = useBreakpointStore((s) => s.activeId);
  const docBreakpoints = useDocument((d) => d.breakpoints);
  const bpPreset = presetForBreakpoint(breakpointsOf({ breakpoints: docBreakpoints }), activeBreakpointId);
  const activePreset = controlledPreset !== undefined ? controlledPreset : (activeBreakpointId !== null ? bpPreset : internalPreset);

  const handlePresetChange = useCallback(
    (newPreset: StagePreset) => {
      setInternalPreset(newPreset);
      executeStagePreset(newPreset, { onPresetChange: controlledOnPresetChange });
    },
    [controlledOnPresetChange]
  );

  // A preset chosen from the menu or a command (Tablet, Mobile) triggers preset logic
  const lastPreset = useRef(activePreset);
  useEffect(() => {
    if (lastPreset.current === activePreset) return;
    lastPreset.current = activePreset;
    if (useSelectionStore.getState().selectedMirrorId) return;
    executeStagePreset(activePreset);
  }, [activePreset]);

  // Document store layers mapping directly from engine document
  // the canvas draws the breakpoint being viewed; a mirror frame draws its own (see useMirrorViews)
  const storeLayers = useDocumentAt((d) => d.layers, undefined);

  const pageRef = useRef<HTMLDivElement>(null);
  // the animation engine on the drawn page (Phase 57)
  useCanvasEngine(pageRef);
  const activePageRoot = useProjectStore((p) => p.pages[p.activePageId]?.rootElementId);
  const rootId = useMemo(
    () => (activePageRoot && storeLayers?.[activePageRoot] ? activePageRoot : (Object.values(storeLayers ?? {}).find((l) => l.parentId === null)?.id ?? null)),
    [storeLayers, activePageRoot],
  );

  // What is on the page, read from what the engine drew (see pageMeasure.ts).
  const [measured, setMeasured] = useState<Record<string, StageElement>>({});
  const [rootHeight, setRootHeight] = useState(0);
  const storeLayersRef = useRef(storeLayers);
  const isGesturingRef = useRef(false);
  const measuringRef = useRef(false);
  // watches the page for layout changes the document doesn't announce (see the effect below)
  const pageWatchRef = useRef<MutationObserver | null>(null);
  const measuredJsonRef = useRef("{}");
  const isControlled = Boolean(controlledElements);
  const isControlledRef = useRef(isControlled);

  const elementsFromStore = controlledElements ?? measured;

  // Local elements state for direct interactive dragging / manipulation
  const [elements, setElements] = useState<Record<string, StageElement>>(elementsFromStore);
  const [prevElementsFromStore, setPrevElementsFromStore] = useState(elementsFromStore);

  if (elementsFromStore !== prevElementsFromStore) {
    setPrevElementsFromStore(elementsFromStore);
    setElements(elementsFromStore);
  }

  // a frame previewed or not changes its drawn size with no document change: re-measured (see `previewing` below)
  const remeasure = useCallback(() => {
    const page = pageRef.current;
    if (!page || !storeLayersRef.current || measuringRef.current) return;
    measuringRef.current = true;
    recordCommit("stageMeasure");
    let next: Record<string, StageElement> = {};
    try {
      // measured at rest: the hit boxes add the animated pose themselves, so a box read mid-move would be moved twice
      const layersNow = storeLayersRef.current;
      next = measureAtRest(() => measurePage(page, layersNow));
    } finally {
      measuringRef.current = false;
      // Resting the animation wrote styles on the page and put them back. Those writes are this reading's own, not a
      // change to measure: left queued, the page watcher would start another reading, which writes again, without end
      // (the page froze as soon as anything was animated).
      pageWatchRef.current?.takeRecords();
    }
    // applied at once, so a selection box never lags a frame behind what it surrounds
    const rootNode = page.firstElementChild as HTMLElement | null;
    const json = JSON.stringify(next);
    const changed = json !== measuredJsonRef.current;
    measuredJsonRef.current = json;
    flushSync(() => {
      if (changed) setMeasured(next);
      if (!isGesturingRef.current && !isControlledRef.current) {
        setElements((prev) => (JSON.stringify(prev) === json ? prev : next));
      }
      setRootHeight(rootNode?.offsetHeight ?? 0);
    });
  }, []);
  // Measure when what is drawn has changed: the document, controlled mode, a frame preview or the root changed, or the
  // page watcher (below) saw the drawn page change since the last reading.
  // Performance (2026-11-18): this used to measure after EVERY render of the stage (selection, hover, tool, camera...);
  // each reading measures every layer at rest, about 20% of the time a duplicate took. A render that changed nothing
  // drawn now skips it.
  const previewing = useFramePreviewStore((p) => p.previewing);
  const measuredForRef = useRef<{ layers: unknown; controlled: boolean; previewing: unknown; rootId: string | null } | null>(null);
  useLayoutEffect(() => {
    storeLayersRef.current = storeLayers;
    isControlledRef.current = isControlled;
    const last = measuredForRef.current;
    const inputsChanged =
      !last || last.layers !== storeLayers || last.controlled !== isControlled || last.previewing !== previewing || last.rootId !== rootId;
    // records the watcher holds are drawn changes not yet measured (the engine's own writes are already dropped)
    const pageChanged = (pageWatchRef.current?.takeRecords().length ?? 0) > 0;
    if (!inputsChanged && !pageChanged) return;
    measuredForRef.current = { layers: storeLayers, controlled: isControlled, previewing, rootId };
    queueMicrotask(remeasure);
  });
  // Things that change sizes or child layout without the page box resizing: images, fonts, auto-layout, grid, CSS transforms.
  useEffect(() => {
    const page = pageRef.current;
    if (!page) return undefined;
    let live = true;
    // At most one reading a frame, in the frame's overlay step (after the engine has drawn, when layout can be read).
    // A burst of changes costs one reading, and nothing here can keep the page from painting.
    let pending: (() => void) | null = null;
    const scheduleRemeasure = () => {
      if (!live || pending) return;
      pending = frameScheduler.register("overlay", () => {
        pending?.();
        pending = null;
        if (live && !isGesturingRef.current) remeasure();
      });
    };
    page.addEventListener("load", remeasure, true);
    const observer = new ResizeObserver(remeasure);
    observer.observe(page);
    const pageWatch = new MutationObserver(() => {
      // a drag moves its boxes itself and is measured when it ends (below)
      if (measuringRef.current || isGesturingRef.current) return;
      scheduleRemeasure();
    });
    pageWatch.observe(page, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class"],
    });
    pageWatchRef.current = pageWatch;
    // The animation engine restyles layers every frame of playback, of a scrub and of a live driver or state. That
    // moves the animated pose, which the hit boxes add themselves, never where a layer rests: those changes are dropped.
    const offEngine = afterEngineWrites(() => {
      pageWatch.takeRecords();
    });
    void document.fonts?.ready.then(() => live && remeasure());
    // align, group and reparent ask the same reading
    const off = rootId ? registerFrameRenderer(rootId, pageMeasurer(() => pageRef.current) as unknown as StageRenderer) : undefined;
    return () => {
      live = false;
      pending?.();
      pending = null;
      page.removeEventListener("load", remeasure, true);
      observer.disconnect();
      offEngine();
      pageWatch.disconnect();
      if (pageWatchRef.current === pageWatch) pageWatchRef.current = null;
      off?.();
    };
  }, [remeasure, rootId]);

  const handleElementChange = useCallback(
    (id: string, patch: Partial<StageElement>) => {
      setElements((prev) => {
        const target = prev[id];
        if (!target) return prev;
        return {
          ...prev,
          [id]: {
            ...target,
            ...patch,
          },
        };
      });
    },
    []
  );

  const handleSelect = useCallback(
    (id: string | null, multi = false, view?: SelectionView) => {
      if (controlledOnSelect) {
        controlledOnSelect(id, multi);
        return;
      }

      if (!id) {
        clearStore();
      } else if (multi) {
        toggleStore(id, "element", view);
      } else {
        selectStore(id, "element", view);
      }
    },
    [controlledOnSelect, clearStore, toggleStore, selectStore]
  );

  // The page is as big as its own layer says (the Page block writes it). A size in % (a project that never set one) follows the preset.
  const rootSized = rootId ? storeLayers?.[rootId] : undefined;
  const maxRight = useMemo(() => {
    if (!storeLayers) return 0;
    let r = 0;
    // only this page's frames: other pages' roots also have no parent, and are not on this canvas
    for (const l of framesOfPage(storeLayers, rootId)) {
      const x = Number(l.properties["frame.x"] ?? 0);
      const w = Number(l.properties["frame.width"] ?? 0);
      r = Math.max(r, x + w);
    }
    return r;
  }, [storeLayers, rootId]);
  const presetDef0 =
    STAGE_PRESETS.find((p) => p.id === activePreset) || STAGE_PRESETS[0];
  const presetDef = {
    ...presetDef0,
    artboardWidth: Math.max(pagePixels(rootSized, "width") ?? presetDef0.artboardWidth, maxRight),
    // a page of stacked sections grows with them
    artboardHeight: Math.max(pagePixels(rootSized, "height") ?? presetDef0.artboardHeight, rootSized?.properties["sizing.vertical"] === "hug" ? rootHeight : 0),
  };

  const handleLayerAction = useCallback(
    (action: LayerMenuAction, targetId: string) => {
      switch (action) {
        case "copy":
          invokeCommand("edit.copy");
          break;
        case "duplicate":
          invokeCommand("edit.duplicate");
          break;
        case "paste":
          invokeCommand("edit.paste");
          break;
        case "paste-in-place":
          invokeCommand("edit.pasteInPlace");
          break;
        case "delete":
          invokeCommand("edit.delete");
          break;
        case "group":
          invokeCommand("edit.group");
          break;
        case "ungroup":
          invokeCommand("edit.ungroup");
          break;
        case "frame-selection":
          invokeCommand("edit.frameSelection");
          break;
        case "bring-forward":
          invokeCommand("layer.bringForward");
          break;
        case "send-backward":
          invokeCommand("layer.sendBackward");
          break;
        case "bring-to-front":
          invokeCommand("layer.bringToFront");
          break;
        case "send-to-back":
          invokeCommand("layer.sendToBack");
          break;
        case "align-left":
          invokeCommand("align.left");
          break;
        case "align-center":
          invokeCommand("align.center");
          break;
        case "align-right":
          invokeCommand("align.right");
          break;
        case "align-top":
          invokeCommand("align.top");
          break;
        case "align-middle":
          invokeCommand("align.middle");
          break;
        case "align-bottom":
          invokeCommand("align.bottom");
          break;
        case "distribute-horizontally":
          invokeCommand("distribute.horizontal");
          break;
        case "distribute-vertically":
          invokeCommand("distribute.vertical");
          break;
        case "tidy-up":
          invokeCommand("layer.tidy");
          break;
        case "rename":
          invokeCommand("layer.rename");
          break;
        case "split-letters":
          invokeCommand("text.splitLetters");
          break;
        case "make-3d-extrude":
          invokeCommand("3d.make3d.from_layer", { layerId: targetId, mode: "extrude" });
          break;
        case "make-3d-inflate":
          invokeCommand("3d.make3d.from_layer", { layerId: targetId, mode: "inflate" });
          break;
        case "make-3d-lathe":
          invokeCommand("3d.make3d.from_layer", { layerId: targetId, mode: "lathe" });
          break;
        case "make-3d-plane":
          invokeCommand("3d.make3d.from_layer", { layerId: targetId, mode: "plane" });
          break;
        default:
          break;
      }
    },
    []
  );

  const handleToggleHidden = useCallback((id: string) => {
    invokeCommand("layer.setVisible", { ids: [id], visible: getDocument().layers[id]?.visible === false });
  }, []);

  const handleToggleLocked = useCallback((id: string) => {
    invokeCommand("layer.setLocked", { ids: [id], locked: getDocument().layers[id]?.locked !== true });
  }, []);

  // Snapping and Transform Gestures
  const { isGesturing, isNudging, snapLines, spacingMarks, startMove, startResize } = useStageTransform({
    elements,
    selectedIds,
    artboardWidth: presetDef.artboardWidth,
    artboardHeight: presetDef.artboardHeight,
    zoom,
    snapObjects,
    snapGuides,
    smartGuides,
    snapThreshold,
    onElementChange: handleElementChange,
    onSelect: handleSelect,
  });

  const wasGesturingRef = useRef(false);
  useEffect(() => {
    isGesturingRef.current = isGesturing;
    if (wasGesturingRef.current && !isGesturing) {
      queueMicrotask(remeasure);
    }
    wasGesturingRef.current = isGesturing;
  }, [isGesturing, remeasure]);

  // A loading page shows the page it comes from and the one it leads to beside it, so the view zooms out to hold all three.
  const activePageDef = useProjectStore((p) => p.pages[p.activePageId]);
  const allPages = useProjectStore((p) => p.pages);
  const onLoadingPage = isLoadingPage(activePageDef);
  const wasLoadingPage = useRef(false);
  const pageW = presetDef.artboardWidth;
  const pageH = presetDef.artboardHeight;
  useEffect(() => {
    const camera = useCameraStore.getState();
    if (onLoadingPage) {
      wasLoadingPage.current = true;
      camera.fitToRect({ x: -(pageW + TRANSITION_GAP), y: 0, width: 3 * pageW + 2 * TRANSITION_GAP, height: pageH }, { padding: 64, maxZoom: 1, bottomInset: 56 });
    } else if (wasLoadingPage.current) {
      wasLoadingPage.current = false;
      camera.fitToRect({ x: 0, y: 0, width: pageW, height: pageH }, { padding: 48, maxZoom: 1, bottomInset: 56 });
    }
  }, [onLoadingPage, activePageDef?.id, pageW, pageH]);

  // Report the stage size to the camera store so fit, zoom to selection and the other camera actions know the viewport.
  const viewportRef = useRef<HTMLDivElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const onToolDoneRef = useRef(onToolDone);
  useEffect(() => {
    onToolDoneRef.current = onToolDone;
  });
  // The canvas owns the keyboard while the pointer is over it: this is what Select All, Delete, Duplicate, Group and arrow-nudging check.
  useFocusScope("canvas", viewportRef);
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const syncSize = () => useCameraStore.getState().setViewport({ width: el.clientWidth, height: el.clientHeight });
    syncSize();
    const observer = new ResizeObserver(syncSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Tell the rulers where the page's corner is on screen; and re-centre when a camera action (fit, 100%) asks for a new view.
  const reportOrigin = useCallback(() => {
    const view = viewportRef.current;
    const art = view?.querySelector<HTMLElement>('[data-stage="artboard"]');
    if (!view || !art) return;
    const hRuler = document.querySelector<HTMLElement>('[data-ruler="horizontal"]')?.getBoundingClientRect();
    const vRuler = document.querySelector<HTMLElement>('[data-ruler="vertical"]')?.getBoundingClientRect();
    const a = art.getBoundingClientRect();
    const v = view.getBoundingClientRect();
    useStageOriginStore.getState().setOrigin({ x: a.left - (hRuler?.left ?? v.left), y: a.top - (vRuler?.top ?? v.top), width: hRuler?.width ?? v.width, height: vRuler?.height ?? v.height });
  }, []);
  const cameraX = useCameraStore((c) => c.camera.x);
  const cameraY = useCameraStore((c) => c.camera.y);
  // Only when the page's corner can have moved on screen: the camera, the pan, the zoom, the page's height. It stays a
  // layout effect so the rulers never lag the canvas by a frame.
  // Performance (2026-11-18): this ran after EVERY render with four getBoundingClientRect calls, forcing a layout each
  // time; it was 32% of the time a duplicate took. Size changes of the viewport and the artboard are caught below.
  useLayoutEffect(reportOrigin, [reportOrigin, cameraX, cameraY, zoom, pan.x, pan.y, rootHeight]);
  useEffect(() => {
    const view = viewportRef.current;
    if (!view) return undefined;
    const observer = new ResizeObserver(reportOrigin);
    observer.observe(view);
    const art = view.querySelector<HTMLElement>('[data-stage="artboard"]');
    if (art) observer.observe(art);
    return () => observer.disconnect();
  }, [reportOrigin, rootId]);
  const panReq = usePanRequestStore((s) => s.req);
  const [seenCamera, setSeenCamera] = useState({ x: cameraX, y: cameraY });
  const [seenPanReq, setSeenPanReq] = useState(panReq);
  if (seenCamera.x !== cameraX || seenCamera.y !== cameraY || seenPanReq !== panReq) {
    setSeenCamera({ x: cameraX, y: cameraY });
    setSeenPanReq(panReq);
    // a camera action re-centres; zoom to selection also asks for the pan that puts the selection in the middle
    setDragPan(panReq && panReq !== seenPanReq ? panReq.pan : { x: 0, y: 0 });
  }
  useEffect(() => reportStagePan(pan), [pan]);

  // The wheel, as on the old canvas: a plain wheel or trackpad scroll pans, Ctrl or Cmd with the wheel (a pinch sends the same) zooms.
  // A native listener, because React's wheel listener is passive and could not stop the page from scrolling or zooming itself.
  const wheelPans = controlledPan === undefined;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const onWheel = (e: WheelEvent) => {
      // over a previewed frame the wheel scrolls that frame (with Ctrl/Cmd it still zooms the canvas)
      if (!e.ctrlKey && !e.metaKey && (e.target as Element | null)?.closest?.('[data-testid="frame-preview-scroller"]')) return;
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        // zoom around the mouse: the page point under it stays under it
        const { camera, setCamera } = useCameraStore.getState();
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
        const to = clampZoom(camera.zoom * wheelZoomFactor(dy, 0.65));
        setCamera({ ...camera, zoom: to });
        const base = wheelPans ? stageArtboardBase(el.querySelector<HTMLElement>('[data-stage="artboard"]')) : null;
        if (base) setDragPan((p) => panKeeping({ x: e.clientX, y: e.clientY }, base, p, camera.zoom, to));
      } else if (wheelPans) {
        // Shift with the wheel moves sideways (browsers that send it as a vertical wheel are turned around here)
        const sideways = e.shiftKey && e.deltaX === 0;
        setDragPan((p) => ({ x: p.x - (sideways ? e.deltaY : e.deltaX), y: p.y - (sideways ? 0 : e.deltaY) }));
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wheelPans]);

  // Where the mouse is over the stage, so Cmd/Ctrl + / - zooms around it (and around the middle once it has left)
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return undefined;
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "mouse") reportStagePointer({ x: e.clientX, y: e.clientY });
    };
    const onLeave = () => reportStagePointer(null);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    return () => {
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      reportStagePointer(null);
    };
  }, []);

  // The active tool at work (the old editor's tools, on this stage): Hand moves the artboard; Frame, Shape and Text draw a layer by dragging
  // (click for the default size, Shift constrains, Alt draws from the centre) and then hand back to Select. Select is the stage's own
  // move and resize, below.
  const gesture = useRef<
    | { kind: "create"; spec: CreationSpec; start: { x: number; y: number } }
    | { kind: "pan"; startX: number; startY: number; from: { x: number; y: number } }
    | { kind: "marquee"; start: { x: number; y: number }; moved: boolean; pointerId: number; /** The frame it started in: it selects that frame's layers. */ scope: string | null; additive: boolean }
    | null
  >(null);
  const justDragged = useRef(false);
  // A right-button drag pans the canvas (LA-032); a right-click without a drag still opens the menu. The menu is held back
  // while the button is down (macOS fires it on press, Windows and Linux on release) and dropped after a drag.
  const rightPan = useRef<{ startX: number; startY: number; from: { x: number; y: number }; moved: boolean; held: EventTarget | null } | null>(null);
  const dropMenu = useRef(false);
  const [drawPreview, setDrawPreview] = useState<DrawPreview | null>(null);
  const toolCursor = activeTool === "hand" ? "grab" : activeTool === "pen" || activeTool === "pencil" || activeTool === "brush" ? "crosshair" : creationSpecFor(activeTool, activeShape) ? "crosshair" : undefined;

  // Vector Pen & Pencil tool state
  const penStateRef = useRef<PenState>(EMPTY_PEN);
  const penParentRef = useRef<{ id: string; origin: { x: number; y: number } } | null>(null);
  const penDownRef = useRef<{ x: number; y: number } | null>(null);
  const pencilSamplesRef = useRef<PenSample[]>([]);
  const pencilParentRef = useRef<{ id: string; origin: { x: number; y: number } } | null>(null);
  const pencilT0Ref = useRef<number>(0);

  const finishPen = useCallback(() => {
    const state = penStateRef.current;
    const parent = penParentRef.current;
    penStateRef.current = EMPTY_PEN;
    penParentRef.current = null;
    penDownRef.current = null;
    useDraftPathStore.getState().clear();
    if (penFinishable(state) && parent) {
      const newId = createPathLayer(state.nodes, state.closed, parent, PEN_STYLE, "Path");
      if (newId) {
        selectStore(newId, "element");
        markPenFinished();
      }
    }
    onToolDone?.();
  }, [onToolDone, selectStore]);

  const cancelPen = useCallback(() => {
    penStateRef.current = EMPTY_PEN;
    penParentRef.current = null;
    penDownRef.current = null;
    useDraftPathStore.getState().clear();
    onToolDone?.();
  }, [onToolDone]);

  // Clean up draft path on tool change
  useEffect(() => {
    if (activeTool !== "pen" && activeTool !== "pencil" && activeTool !== "brush") {
      penStateRef.current = EMPTY_PEN;
      penParentRef.current = null;
      penDownRef.current = null;
      pencilSamplesRef.current = [];
      pencilParentRef.current = null;
      useDraftPathStore.getState().clear();
    }
  }, [activeTool]);

  // The pen's context bar and keys (Close path, Delete point, Done; Enter, Esc, Backspace) drive the draft through these
  useEffect(
    () =>
      registerDraftControls({
        finish: finishPen,
        cancel: cancelPen,
        close: () => {
          penStateRef.current = penClose(penStateRef.current);
          if (penStateRef.current.closed) finishPen();
        },
        removeLast: () => {
          const next = penUndo(penStateRef.current);
          penStateRef.current = next;
          if (next.nodes.length === 0) cancelPen();
          else useDraftPathStore.getState().setPen(next.nodes, next.closed, null);
        },
      }),
    [finishPen, cancelPen]
  );

  /** A screen point in the artboard's own pixels, and how many screen px one artboard px is. */
  const toArtboard = useCallback((clientX: number, clientY: number) => {
    const art = viewportRef.current?.querySelector<HTMLElement>('[data-stage="artboard"]');
    if (!art) return null;
    const r = art.getBoundingClientRect();
    const scale = art.offsetWidth > 0 ? r.width / art.offsetWidth : 1;
    return { x: (clientX - r.left) / scale - art.clientLeft, y: (clientY - r.top) / scale - art.clientTop, scale };
  }, []);

  const handleToolPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // a bar over the canvas (the brush settings) is not the canvas, and neither is a list it opens (portaled
    // elsewhere in the page, but React still passes its events through here): their presses aren't strokes
    const target = e.target as Element | null;
    if (target?.closest?.("[data-stage-chrome]") || (target && !e.currentTarget.contains(target))) return;
    // A press on the canvas takes focus from whatever outside it had it, as a click anywhere does. The canvas's own
    // handlers prevent the press's default, which also keeps focus where it was: a tool button kept it, and the arrow
    // keys then moved along the toolbar instead of nudging the selected layer.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== document.body && !e.currentTarget.contains(focused)) focused.blur();
    justDragged.current = false;
    dropMenu.current = false; // a menu event from an earlier drag has come by now, if the system sends one
    if (e.button === 2) {
      // the right button never switches tools or draws: a drag pans, a click opens the menu (on release)
      rightPan.current = { startX: e.clientX, startY: e.clientY, from: pan, moved: false, held: null };
      return;
    }
    if (e.button !== 0) return;
    if (activeTool === "hand") {
      gesture.current = { kind: "pan", startX: e.clientX, startY: e.clientY, from: pan };
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (activeTool === "pencil" || activeTool === "brush") {
      const at = toArtboard(e.clientX, e.clientY);
      if (!at) return;
      const inside = frameAt({ x: at.x, y: at.y }, undefined, elements);
      const parentId = inside?.id ?? activePageRootId();
      const parentOrigin = inside ? { x: inside.x, y: inside.y } : { x: 0, y: 0 };
      pencilParentRef.current = parentId ? { id: parentId, origin: parentOrigin } : null;
      pencilT0Ref.current = Date.now();
      pencilSamplesRef.current = [penSample(at, e, 0)];
      useDraftPathStore.getState().setPencil([{ x: at.x, y: at.y }]);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (activeTool === "pen") {
      const at = toArtboard(e.clientX, e.clientY);
      if (!at) return;
      let s = penStateRef.current;
      if (s.nodes.length === 0) {
        const inside = frameAt({ x: at.x, y: at.y }, undefined, elements);
        const parentId = inside?.id ?? activePageRootId();
        const parentOrigin = inside ? { x: inside.x, y: inside.y } : { x: 0, y: 0 };
        penParentRef.current = parentId ? { id: parentId, origin: parentOrigin } : null;
      }
      if (penNearFirst(s, at, 12 / at.scale)) {
        penStateRef.current = penClose(s);
        finishPen();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      s = penPress(s, at, Date.now(), e.pressure || 0.5);
      penStateRef.current = s;
      penDownRef.current = { x: at.x, y: at.y };
      useDraftPathStore.getState().setPen(s.nodes, s.closed, at);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const spec = creationSpecFor(activeTool, activeShape);
    if (!spec) {
      // Select on empty canvas: a drag selects what it touches
      const pressedOn = e.target as HTMLElement;
      if (activeTool !== "select" || pressedOn.closest('[data-testid="selection-handle"],[data-layout-grab],button,[role=menu]')) return;
      const from = toArtboard(e.clientX, e.clientY);
      if (!from) return;
      const box = pressedOn.closest<HTMLElement>('[data-testid="stage-element"]');
      let scope: string | null = null;
      if (box) {
        // A drag on a frame that holds layers selects inside it, or nothing could be marquee-selected on a page of frames.
        // A selected frame still moves, and a plain click still selects the frame (its click handler reads this press).
        const id = box.dataset.elementId ?? "";
        const pressed = getDocument().layers[id];
        if (!pressed || pressed.archetype !== "container" || pressed.children.length === 0 || pressed.locked || selectedIds.includes(id) || e.shiftKey || e.altKey) return;
        scope = id;
        box.dataset.press = `${e.clientX},${e.clientY},0`;
        e.stopPropagation();
      }
      gesture.current = { kind: "marquee", start: { x: from.x, y: from.y }, moved: false, pointerId: e.pointerId, scope, additive: e.shiftKey };
      return;
    }
    if ((e.target as HTMLElement).closest("button,[role=menu]")) return; // the canvas size label and its menu keep working
    const at = toArtboard(e.clientX, e.clientY);
    if (!at) return; // anywhere on the canvas: a frame or shape can start outside the page too
    gesture.current = { kind: "create", spec, start: { x: at.x, y: at.y } };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    e.stopPropagation();
  };

  const handleToolPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rp = rightPan.current;
    if (rp && (e.buttons & 2) !== 0) {
      if (!rp.moved && Math.hypot(e.clientX - rp.startX, e.clientY - rp.startY) < 4) return;
      if (!rp.moved) {
        rp.moved = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      setDragPan({ x: rp.from.x + e.clientX - rp.startX, y: rp.from.y + e.clientY - rp.startY });
      return;
    }
    if (activeTool === "pencil" || activeTool === "brush") {
      if (pencilSamplesRef.current.length > 0) {
        // every sample the pen made since the last event (a fast pen sends several per frame)
        const native = e.nativeEvent as PointerEvent;
        const all = native.getCoalescedEvents?.() ?? [];
        for (const ev of all.length > 0 ? all : [native]) {
          const at = toArtboard(ev.clientX, ev.clientY);
          if (at) pencilSamplesRef.current.push(penSample(at, ev, Date.now() - pencilT0Ref.current));
        }
        useDraftPathStore.getState().setPencil(pencilSamplesRef.current.map((pt) => ({ x: pt.x, y: pt.y })));
      }
      return;
    }
    if (activeTool === "pen") {
      const at = toArtboard(e.clientX, e.clientY);
      if (at) {
        if (penDownRef.current) {
          const s = penDrag(penStateRef.current, at, e.altKey);
          penStateRef.current = s;
          useDraftPathStore.getState().setPen(s.nodes, s.closed, at);
        } else if (penStateRef.current.nodes.length > 0) {
          useDraftPathStore.getState().setPen(penStateRef.current.nodes, penStateRef.current.closed, at);
        }
      }
      return;
    }
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pan") {
      setDragPan({ x: g.from.x + e.clientX - g.startX, y: g.from.y + e.clientY - g.startY });
      return;
    }
    const at = toArtboard(e.clientX, e.clientY);
    if (!at) return;
    if (g.kind === "marquee") {
      if (!g.moved && Math.hypot(at.x - g.start.x, at.y - g.start.y) * at.scale < 4) return;
      if (!g.moved) e.currentTarget.setPointerCapture(g.pointerId);
      g.moved = true;
      setDrawPreview({ x: Math.min(g.start.x, at.x), y: Math.min(g.start.y, at.y), width: Math.abs(at.x - g.start.x), height: Math.abs(at.y - g.start.y), rotation: 0, archetype: "marquee" });
      return;
    }
    const b = drawBox(g.spec, g.start, { x: at.x, y: at.y }, { shift: e.shiftKey, alt: e.altKey }, at.scale);
    setDrawPreview({ x: b.x, y: b.y, width: b.width, height: b.height, rotation: b.rotation, archetype: g.spec.archetype });
  };

  const handleToolPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const rp = rightPan.current;
    if (rp && e.button === 2) {
      rightPan.current = null;
      if (rp.moved) {
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
        dropMenu.current = true; // Windows and Linux send the menu event after the release
        return;
      }
      if (rp.held) {
        // macOS asked for the menu on press: it is a click after all, so open it now, where the button was let go
        const at = document.elementFromPoint(e.clientX, e.clientY) ?? (rp.held as Element);
        at.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, button: 2 }));
      }
      return;
    }
    if (activeTool === "pencil" || activeTool === "brush") {
      const samples = pencilSamplesRef.current;
      const parent = pencilParentRef.current;
      pencilSamplesRef.current = [];
      pencilParentRef.current = null;
      useDraftPathStore.getState().clear();
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      if (samples.length >= 2 && parent) {
        const at = toArtboard(e.clientX, e.clientY);
        const scale = at?.scale ?? 1;
        let newId: string | null;
        if (activeTool === "brush") newId = createBrushStroke(samples, parent, useBrushToolStore.getState());
        else {
          const { nodes, closed } = fitStroke(samples, {}, 8 / scale);
          newId = createPathLayer(nodes, closed, parent, PENCIL_STYLE, "Pencil", closed ? {} : pencilStrokeProps(samples));
        }
        if (newId) selectStore(newId, "element");
      }
      // the brush stays the tool, stroke after stroke; the pencil draws one
      if (activeTool !== "brush") onToolDone?.();
      return;
    }
    if (activeTool === "pen") {
      penDownRef.current = null;
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      return;
    }
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (g.kind === "marquee" && !g.moved) return; // a plain click: the click handler deselects
    justDragged.current = true; // the click that follows a drag must not deselect what the drag just made
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (g.kind === "pan") return;
    setDrawPreview(null);
    const at = toArtboard(e.clientX, e.clientY);
    if (!at) return;
    if (g.kind === "marquee") {
      const x0 = Math.min(g.start.x, at.x);
      const x1 = Math.max(g.start.x, at.x);
      const y0 = Math.min(g.start.y, at.y);
      const y1 = Math.max(g.start.y, at.y);
      const layersNow = getDocument().layers;
      // every element it touches, at any depth (a frame only when nothing in it is touched)
      const hit = marqueeHits(layersNow, Object.values(elements), { x0, y0, x1, y1 }, g.scope);
      useSelectionStore.getState().selectMultiple(g.additive ? [...new Set([...selectedIds, ...hit])] : hit, "element");
      return;
    }
    const box = drawBox(g.spec, g.start, { x: at.x, y: at.y }, { shift: e.shiftKey, alt: e.altKey }, at.scale);
    const made = createLayerFromBox(g.spec, box, elements);
    selectStore(made, "element");
    onToolDone?.();
    // a new text opens for typing straight away
    if (g.spec.archetype === "text" && made) requestTextEdit(made);
  };

  // The Image tool asks for a picture as soon as it is chosen, then puts it in the middle of the page, at its own size (up to 600px a side).
  useEffect(() => {
    if (activeTool === "image") imageInput.current?.click();
  }, [activeTool]);
  // Closing the file dialog without a choice hands the tool back too.
  useEffect(() => {
    const input = imageInput.current;
    if (!input) return undefined;
    const cancelled = () => onToolDoneRef.current?.();
    input.addEventListener("cancel", cancelled);
    return () => input.removeEventListener("cancel", cancelled);
  }, []);

  const placePicked = async (files: FileList | null) => {
    const list = files ? Array.from(files) : [];
    if (list.length === 0) {
      onToolDone?.(); // cancelled
      return;
    }
    const outcomes = await importFiles(list);
    let last: string | null = null;
    const home = pictureHome({ x: presetDef.artboardWidth / 2, y: presetDef.artboardHeight / 2 }, elements);
    outcomes.forEach((o, i) => {
      if (!o.entry || !home) return;
      last = placeImage(o.entry, { ...home, x: home.x + i * 24, y: home.y + i * 24 }) ?? last;
    });
    if (last) selectStore(last, "element");
    onToolDone?.();
  };

  /** Pictures dropped on the canvas are stored in the assets and placed where they were dropped, in the frame under the drop. */
  const dropPictures = async (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer.files);
    if (files.length === 0) return;
    e.preventDefault();
    const at = toArtboard(e.clientX, e.clientY) ?? { x: presetDef.artboardWidth / 2, y: presetDef.artboardHeight / 2 };
    const under = frameAt(at, undefined, elements);
    const parentId = under?.id ?? activePageRootId();
    if (!parentId) return;
    // Alt+drop: a reference image (behind everything, half transparent, locked, never exported; S1)
    if (e.altKey) {
      const placed = await placeReferenceFiles(files, { x: at.x, y: at.y, parentId, parentOrigin: under ? { x: under.x, y: under.y } : { x: 0, y: 0 } });
      if (placed.length) selectStore(placed[placed.length - 1], "element");
      return;
    }
    const outcomes = await importFiles(files);
    let last: string | null = null;
    outcomes.forEach((o, i) => {
      if (!o.entry || o.entry.kind === "font" || o.entry.kind === "model") return; // a font or a model is only stored
      last = placeImage(o.entry, { x: at.x + i * 24, y: at.y + i * 24, parentId, parentOrigin: under ? { x: under.x, y: under.y } : { x: 0, y: 0 } }) ?? last;
    });
    if (last) selectStore(last, "element");
  };

  const handleToolPointerCancel = () => {
    gesture.current = null;
    rightPan.current = null; // or the next menu event (the keyboard's menu key) would be held for a release that never comes
    setDrawPreview(null);
  };

  return (
    <div
      ref={viewportRef}
      data-stage="workspace"
      data-testid="stage-viewport"
      data-checkerboard={checkerboard ? "true" : undefined}
      className={`ll-stage-viewport ll:relative ll:w-full ll:h-full ll:overflow-hidden ${className}`}
      style={{
        cursor: toolCursor,
        ...(checkerboard
          ? {
              backgroundImage:
                "linear-gradient(45deg, var(--ll-border-color) 25%, transparent 25%), linear-gradient(-45deg, var(--ll-border-color) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--ll-border-color) 75%), linear-gradient(-45deg, transparent 75%, var(--ll-border-color) 75%)",
              backgroundSize: "20px 20px",
              backgroundPosition: "0 0, 0 10px, 10px -10px, -10px 0",
            }
          : {}),
      }}
      onPointerDownCapture={handleToolPointerDown}
      onContextMenuCapture={(e) => {
        const rp = rightPan.current;
        if (rp && e.nativeEvent.isTrusted) {
          // still pressed: wait for the release to tell a click from a drag
          e.preventDefault();
          e.stopPropagation();
          rp.held = e.target;
          return;
        }
        if (dropMenu.current) {
          dropMenu.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
      onPointerMove={handleToolPointerMove}
      onPointerUp={handleToolPointerUp}
      onPointerCancel={handleToolPointerCancel}
      onDoubleClick={(e) => {
        if (activeTool === "pen" && penStateRef.current.nodes.length >= 2) {
          e.preventDefault();
          e.stopPropagation();
          finishPen();
        }
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => void dropPictures(e)}
      onClick={(e) => {
        if (justDragged.current) {
          justDragged.current = false;
          return;
        }
        // Clicking on blank canvas space deselects
        if (e.target === e.currentTarget) {
          handleSelect(null);
        }
      }}
    >
      <CanvasCursor viewportRef={viewportRef} />
      <input
        ref={imageInput}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Image file"
        data-testid="image-tool-input"
        onChange={(e) => {
          void placePicked(e.target.files);
          e.target.value = "";
        }}
      />
      <React.Profiler id="artboard" onRender={() => recordCommit("artboard")}>
        <Artboard
          title={title}
          preset={activePreset}
          onPresetChange={handlePresetChange}
          width={presetDef.artboardWidth}
          height={presetDef.artboardHeight}
          background={typeof rootSized?.properties["appearance.background.color"] === "string" && rootSized.properties["appearance.background.color"] !== "transparent" ? (rootSized.properties["appearance.background.color"] as string) : undefined}
          zoom={zoom}
          pan={pan}
          elements={elements}
          layers={controlledElements ? undefined : storeLayers}
          pageRef={pageRef}
          rootId={controlledElements ? null : rootId}
          drawPreview={drawPreview}
          selectedIds={selectedIds}
          hoveredId={hoveredId}
          onSelect={handleSelect}
          onHover={setHoveredId}
          activeTool={activeTool}
          snapGuides={snapGuides && (isGesturing || isNudging)}
          empty={empty}
          references={
            onLoadingPage && activePageDef && !controlledElements && storeLayers ? (
              <TransitionReferences loading={activePageDef} pages={allPages} layers={storeLayers} width={pageW} height={pageH} zoom={zoom > 0 ? zoom : 1} />
            ) : undefined
          }
          onAddFrame={onAddFrame}
          onInsert={onInsert}
          onAskAi={onAskAi}
          onElementChange={handleElementChange}
          onLayerAction={handleLayerAction}
          onToggleHidden={handleToggleHidden}
          onToggleLocked={handleToggleLocked}
          mode={mode}
          snapLines={snapLines}
          spacingMarks={spacingMarks}
          onStartMove={startMove}
          onStartResize={startResize}
          isGesturing={isGesturing}
        />
      </React.Profiler>
      {/* Phase 243: Pending AI Ghost Diff overlay */}
      <GhostDiffOverlay />
      {/* View > Show keystrokes: keys, mouse buttons and the command that ran, bottom left (Blender's Screencast Keys) */}
      <ScreencastKeys />
      {activeTool === "brush" && <BrushToolBar />}
      <MediaLibraryDialog />
    </div>
  );
};

/**
 * One drawn sample (Phase 120): where, when, and what the pen reported. A mouse reports pressure 0.5 while pressed
 * (0 for some pens at first contact, which counts as the lightest touch, not as no pressure).
 */
function penSample(at: { x: number; y: number }, e: { pressure: number; tiltX?: number; tiltY?: number; pointerType?: string; timeStamp?: number }, t: number): PenSample {
  const pen = e.pointerType === "pen";
  const p = pen ? Math.max(0.02, Math.min(1, e.pressure)) : e.pressure || 0.5;
  return { x: at.x, y: at.y, t, p, ...(pen && (e.tiltX || e.tiltY) ? { tiltX: e.tiltX ?? 0, tiltY: e.tiltY ?? 0 } : {}) };
}
