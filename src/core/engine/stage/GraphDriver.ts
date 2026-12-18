/**
 * Phase 3.3: the stage's driver for canonical `InteractionGraph[]` (`doc.graphs`).
 *
 * Follows the architecture of `StateDriver` and `VariantDriver`:
 *   - Reads `InputSource` (`pointer()`, `presses()`, `layerRect(id)`, `keysDown()`) plus optional window `keydown` while `live()`
 *   - Hit-tests currently visible layers in reverse paint order (`selectRenderable` with active `visibilityOverrides` + non-null `layerRect`)
 *   - Emits `Mount`, hover (`HoverStart`/`PointerEnter`, `HoverEnd`/`PointerLeave`), press (`PointerDown`, `PointerUp`, `Click`, `DoubleClick`), and `Key`
 *   - Steps `InteractionGraphRuntime`, syncs changed visibility/variables/trace to ephemeral `useGraphRuntimeStore`,
 *     produces `propOverrides` (`Set`, `SpringTo`) and `states` (`SetState`) for `StageEngine`, and forwards transport commands
 *   - Resets runtime state and clears all overrides cleanly on Preview exit or `dispose()`
 */
import type { InteractionGraph } from "../../document/graph";
import type { PropValue } from "../../document/registry";
import type { Layer, MotionDocument } from "../../document/schema";
import { insideRect, type InputSource } from "../../bindings/inputBus";
import { selectRenderable, type RenderPlan } from "../../render/RenderLayer";
import { getTransport, transport as defaultTransport } from "../../time/transport";
import { subscribeKeyEvents } from "../../commands/dispatcher";
import {
  createInteractionGraphRuntime,
  type EmittedInteractionAction,
  type InteractionGraphRuntime,
  type InteractionRuntimeEvent,
  type InteractionRuntimeSnapshot,
  type InteractionTraceEntry,
  type TransportCommand,
} from "../../nodescript/interactionRuntime";
import { useGraphRuntimeStore } from "./graphRuntimeStore";

export interface GraphTransportHost {
  play(): void;
  pause(): void;
  resume?(): void;
  reverse?(): void;
  seek(time: number): void;
}

export interface GraphDriverHost {
  getDocument(): MotionDocument;
  source: InputSource;
  /** Whether interaction graphs are live (Preview, Playground, or Frame Preview). */
  live(): boolean;
  reducedMotion?(): boolean;
  /** Optional transport controls; defaults to the studio transport. */
  transport?: GraphTransportHost;
  /** Attach a window `keydown` listener while live (default: true when `window` exists). */
  listenKeyboard?: boolean;
  /** Optional handler for `OpenURL` actions. */
  onOpenUrl?: (url: string) => void;
  /** Optional hook for non-engine emitted actions (`ScrollTo`, `FocusLayer`, etc.). */
  onAction?: (action: EmittedInteractionAction) => void;
}

export interface GraphFrame {
  readonly properties: Readonly<Record<string, Readonly<Record<string, PropValue>>>>;
  readonly propLayers: ReadonlyMap<string, ReadonlySet<string>>;
  readonly states: Readonly<Record<string, string>>;
  readonly visibility: Readonly<Record<string, boolean>>;
}

export type GraphDriverSnapshot = InteractionRuntimeSnapshot & {
  readonly active: boolean;
};

interface EventListenersForType {
  readonly targeted: Set<string>;
  hasUntargeted: boolean;
}

const DOUBLE_CLICK_WINDOW_SEC = 0.4;

const EMPTY_FRAME: GraphFrame = {
  properties: {},
  propLayers: new Map(),
  states: {},
  visibility: {},
};

const EMPTY_SNAPSHOT: GraphDriverSnapshot = {
  active: false,
  frame: 0,
  timeSec: 0,
  visibility: {},
  properties: {},
  variables: {},
  states: {},
  activeContinuations: [],
  transportCommands: [],
  emittedActions: [],
  trace: [],
  budgetExceededCount: 0,
};

/**
 * Collects layer IDs targeted by `Set`, `SpringTo`, `SetState`, etc. in `doc.graphs`,
 * so `StageAdapters` keeps them routed through `KernelAdapter` rather than WAAPI.
 */
export function graphLayerIds(doc: Pick<MotionDocument, "graphs" | "layers">): Set<string> {
  const out = new Set<string>();
  for (const graph of Object.values(doc.graphs ?? {})) {
    for (const node of graph.nodes) {
      if (node.kind !== "action") continue;
      if (node.type !== "Set" && node.type !== "SpringTo" && node.type !== "SetState") continue;
      const raw =
        typeof node.params.layer === "string"
          ? node.params.layer
          : typeof node.params.target === "string"
            ? node.params.target
            : undefined;
      const resolved = !raw || raw === "self" ? graph.ownerLayerId : raw;
      if (resolved && doc.layers[resolved]) out.add(resolved);
    }
  }
  return out;
}

function buildReversePaintOrder(
  layers: Readonly<Record<string, Layer>>,
  rootIds: readonly string[],
  plan: RenderPlan,
): string[] {
  const order: string[] = [];
  const visit = (id: string): void => {
    const children = plan.get(id);
    if (!children) return;
    order.push(id);
    const reverseZ = layers[id]?.properties["layout.reverseZ"] === true;
    const ordered = reverseZ ? [...children].reverse() : children;
    for (const childId of ordered) visit(childId);
  };
  for (const rootId of rootIds) visit(rootId);
  order.reverse();
  return order;
}

function buildListenerIndex(graphs: readonly InteractionGraph[]): Map<string, EventListenersForType> {
  const index = new Map<string, EventListenersForType>();
  for (const graph of graphs) {
    for (const node of graph.nodes) {
      if (node.kind !== "event") continue;
      let entry = index.get(node.type);
      if (!entry) {
        entry = { targeted: new Set<string>(), hasUntargeted: false };
        index.set(node.type, entry);
      }
      const raw =
        typeof node.params.target === "string"
          ? node.params.target
          : typeof node.params.layer === "string"
            ? node.params.layer
            : undefined;
      const resolved = !raw || raw === "self" ? (graph.ownerLayerId ?? undefined) : raw;
      if (resolved) entry.targeted.add(resolved);
      else entry.hasUntargeted = true;
    }
  }
  return index;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
}

export class GraphDriver {
  private runtime: InteractionGraphRuntime | null = null;
  private syncedGraphs: Readonly<Record<string, InteractionGraph>> | undefined = undefined;
  private listenerIndex = new Map<string, EventListenersForType>();

  private hoveredLayers = new Set<string>();
  private downTargets = new Set<string>();
  private wasDown = false;
  private presses = -1;
  private wasLive = false;
  private elapsedSec = 0;
  private lastClickTarget: string | null = null;
  private lastClickTimeSec = Number.NEGATIVE_INFINITY;
  private pendingEvents: InteractionRuntimeEvent[] = [];
  private prevKeysDown = new Set<string>();
  private windowKeysQueuedThisFrame = new Set<string>();
  private emittedActionCount = 0;

  private unsubKeys: (() => void) | null = null;
  private storeSynced = false;
  private lastStoreActive = false;
  private lastStoreVisKey = "";
  private lastStoreVarKey = "";
  private lastTraceLen = 0;
  private lastTraceFirst: InteractionTraceEntry | undefined = undefined;
  private lastTraceLast: InteractionTraceEntry | undefined = undefined;

  private lastPropsKey = "";
  private lastStatesKey = "";
  private lastVisKey = "";
  private lastVisibility: Readonly<Record<string, boolean>> = {};

  propsChanged = false;
  statesChanged = false;
  visibilityChanged = false;
  changed = false;

  constructor(private readonly host: GraphDriverHost) {}

  /** True when nothing needs stepping and no live runtime state remains active. */
  get idle(): boolean {
    if (this.wasLive || this.storeSynced) return false;
    const doc = this.host.getDocument();
    if (!this.host.live()) return true;
    const graphs = doc.graphs;
    if (!graphs) return true;
    for (const _ in graphs) return false;
    return true;
  }

  enqueueEvent(event: InteractionRuntimeEvent): void {
    this.pendingEvents.push(event);
  }

  update(dt: number): GraphFrame {
    const doc = this.host.getDocument();
    const live = this.host.live();
    const graphsRecord = doc.graphs ?? {};
    let hasGraphs = false;
    for (const _ in graphsRecord) {
      hasGraphs = true;
      break;
    }

    if (!live || !hasGraphs) {
      this.detachKeyListener();
      if (this.wasLive || this.storeSynced) {
        this.propsChanged = this.lastPropsKey !== "";
        this.statesChanged = this.lastStatesKey !== "";
        this.visibilityChanged = this.lastVisKey !== "";
        this.resetInternalState();
        this.changed = this.propsChanged || this.statesChanged || this.visibilityChanged;
      } else {
        this.propsChanged = false;
        this.statesChanged = false;
        this.visibilityChanged = false;
        this.changed = false;
      }
      return EMPTY_FRAME;
    }

    const runtime = this.ensureRuntime(graphsRecord);
    this.attachKeyListener();

    const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
    this.elapsedSec += safeDt;

    if (!this.wasLive) {
      this.wasLive = true;
      runtime.enqueueEvent({ type: "Mount" });
    }

    // Drain externally queued events (such as window keydown)
    if (this.pendingEvents.length > 0) {
      for (const evt of this.pendingEvents) runtime.enqueueEvent(evt);
      this.pendingEvents = [];
    }

    // Also detect newly pressed keys from InputSource.keysDown() for headless/test sources
    const keysDown = this.host.source.keysDown?.();
    if (keysDown) {
      for (const key of keysDown) {
        if (!this.prevKeysDown.has(key) && !this.windowKeysQueuedThisFrame.has(key)) {
          runtime.enqueueEvent({ type: "Key", key, down: true });
        }
      }
      this.prevKeysDown = new Set(keysDown);
    } else if (this.prevKeysDown.size > 0) {
      this.prevKeysDown.clear();
    }
    this.windowKeysQueuedThisFrame.clear();

    // Pointer hit-testing in live visible paint order
    this.processPointer(doc, runtime);

    const snap = runtime.stepFrame(safeDt);

    // Forward any newly emitted non-transport actions (`ScrollTo`, `FocusLayer`, etc.)
    if (snap.emittedActions.length > this.emittedActionCount) {
      for (let i = this.emittedActionCount; i < snap.emittedActions.length; i++) {
        this.host.onAction?.(snap.emittedActions[i]);
      }
      this.emittedActionCount = snap.emittedActions.length;
    } else if (snap.emittedActions.length < this.emittedActionCount) {
      this.emittedActionCount = snap.emittedActions.length;
    }

    this.lastVisibility = snap.visibility;
    this.syncRuntimeStore(snap);

    const propLayers = new Map<string, Set<string>>();
    const properties: Record<string, Readonly<Record<string, PropValue>>> = {};
    for (const [layerId, layerProps] of Object.entries(snap.properties)) {
      const keys = Object.keys(layerProps);
      if (keys.length === 0) continue;
      propLayers.set(layerId, new Set(keys));
      properties[layerId] = layerProps as Readonly<Record<string, PropValue>>;
    }

    const propsKey = JSON.stringify(properties);
    const statesKey = JSON.stringify(snap.states);
    const visKey = JSON.stringify(snap.visibility);

    this.propsChanged = propsKey !== this.lastPropsKey;
    this.statesChanged = statesKey !== this.lastStatesKey;
    this.visibilityChanged = visKey !== this.lastVisKey;
    this.changed = this.propsChanged || this.statesChanged || this.visibilityChanged;

    this.lastPropsKey = propsKey;
    this.lastStatesKey = statesKey;
    this.lastVisKey = visKey;

    return {
      properties,
      propLayers,
      states: snap.states,
      visibility: snap.visibility,
    };
  }

  snapshot(): GraphDriverSnapshot {
    if (!this.runtime) return EMPTY_SNAPSHOT;
    return {
      active: this.wasLive,
      ...this.runtime.snapshot(),
    };
  }

  dispose(): void {
    this.detachKeyListener();
    if (this.wasLive || this.storeSynced || this.runtime !== null) {
      this.resetInternalState();
    }
    this.runtime = null;
    this.syncedGraphs = undefined;
    this.listenerIndex.clear();
  }

  private ensureRuntime(graphsRecord: Readonly<Record<string, InteractionGraph>>): InteractionGraphRuntime {
    if (!this.runtime) {
      const graphs = Object.values(graphsRecord);
      this.syncedGraphs = graphsRecord;
      this.listenerIndex = buildListenerIndex(graphs);
      this.runtime = createInteractionGraphRuntime(graphs, {
        readProperty: (layerId, path) => this.host.getDocument().layers[layerId]?.properties[path],
        onTransportCommand: (cmd) => this.handleTransportCommand(cmd),
        onOpenUrl: (url) => {
          if (this.host.onOpenUrl) this.host.onOpenUrl(url);
          else if (typeof window !== "undefined" && typeof window.open === "function") {
            window.open(url, "_blank", "noopener,noreferrer");
          }
        },
      });
      return this.runtime;
    }

    if (this.syncedGraphs !== graphsRecord) {
      const graphs = Object.values(graphsRecord);
      this.syncedGraphs = graphsRecord;
      this.listenerIndex = buildListenerIndex(graphs);
      this.runtime.syncGraphs(graphs);
    }
    return this.runtime;
  }

  private handleTransportCommand(cmd: TransportCommand): void {
    const target = this.host.transport;
    if (target) {
      switch (cmd.command) {
        case "Play":
          target.play();
          return;
        case "Pause":
          target.pause();
          return;
        case "Resume":
          (target.resume ?? target.play).call(target);
          return;
        case "Reverse":
          target.reverse?.();
          return;
        case "Seek":
          target.seek(cmd.time ?? 0);
          return;
      }
    }

    switch (cmd.command) {
      case "Play":
        if (getTransport().rate < 0) defaultTransport.setRate(Math.abs(getTransport().rate));
        defaultTransport.play();
        return;
      case "Pause":
        defaultTransport.pause();
        return;
      case "Resume":
        defaultTransport.play();
        return;
      case "Reverse": {
        const currentRate = getTransport().rate;
        defaultTransport.setRate(-Math.abs(currentRate || 1));
        defaultTransport.play();
        return;
      }
      case "Seek":
        defaultTransport.seek(cmd.time ?? 0);
        return;
    }
  }

  private processPointer(doc: MotionDocument, runtime: InteractionGraphRuntime): void {
    const p = this.host.source.pointer();
    const down = !!p?.down;
    const presses = this.host.source.presses?.();
    const hitChain = p ? this.hitTest(doc, p.x, p.y) : [];
    const hitSet = new Set(hitChain);

    const px = p?.x ?? 0;
    const py = p?.y ?? 0;

    // 1) Hover enter / leave transitions
    const leftLayers: string[] = [];
    for (const id of this.hoveredLayers) {
      if (!hitSet.has(id)) leftLayers.push(id);
    }
    const enteredLayers: string[] = [];
    for (const id of hitChain) {
      if (!this.hoveredLayers.has(id)) enteredLayers.push(id);
    }
    if (leftLayers.length > 0) {
      this.dispatchChainEvent(runtime, "HoverEnd", leftLayers, px, py);
      this.dispatchChainEvent(runtime, "PointerLeave", leftLayers, px, py);
    }
    if (enteredLayers.length > 0) {
      this.dispatchChainEvent(runtime, "HoverStart", enteredLayers, px, py);
      this.dispatchChainEvent(runtime, "PointerEnter", enteredLayers, px, py);
    }
    this.hoveredLayers = hitSet;

    // 2) Press, release, click, and double-click transitions
    const hasNewPress =
      presses !== undefined ? this.presses >= 0 && presses > this.presses : false;
    if (presses !== undefined) this.presses = presses;

    if (down && !this.wasDown) {
      this.downTargets = hitSet;
      if (hitChain.length > 0) {
        this.dispatchChainEvent(runtime, "PointerDown", hitChain, px, py);
      }
    } else if (!down && this.wasDown) {
      if (hitChain.length > 0) {
        this.dispatchChainEvent(runtime, "PointerUp", hitChain, px, py);
      }
      const clicked = hitChain.filter((id) => this.downTargets.has(id));
      if (clicked.length > 0) {
        this.emitClickAndDoubleClick(runtime, clicked, px, py);
      }
      this.downTargets = new Set();
    } else if (!down && !this.wasDown && hasNewPress && hitChain.length > 0) {
      this.dispatchChainEvent(runtime, "PointerDown", hitChain, px, py);
      this.dispatchChainEvent(runtime, "PointerUp", hitChain, px, py);
      this.emitClickAndDoubleClick(runtime, hitChain, px, py);
    } else if (down && this.wasDown && hasNewPress && hitChain.length > 0) {
      this.dispatchChainEvent(runtime, "PointerUp", hitChain, px, py);
      const clicked = hitChain.filter((id) => this.downTargets.has(id));
      if (clicked.length > 0) {
        this.emitClickAndDoubleClick(runtime, clicked, px, py);
      }
      this.downTargets = hitSet;
      this.dispatchChainEvent(runtime, "PointerDown", hitChain, px, py);
    }
    this.wasDown = down;
  }

  private emitClickAndDoubleClick(
    runtime: InteractionGraphRuntime,
    chain: readonly string[],
    x: number,
    y: number,
  ): void {
    this.dispatchChainEvent(runtime, "Click", chain, x, y);
    const primary = chain[0] ?? null;
    if (
      primary &&
      this.lastClickTarget === primary &&
      this.elapsedSec - this.lastClickTimeSec <= DOUBLE_CLICK_WINDOW_SEC
    ) {
      this.dispatchChainEvent(runtime, "DoubleClick", chain, x, y);
      this.lastClickTarget = null;
      this.lastClickTimeSec = Number.NEGATIVE_INFINITY;
    } else {
      this.lastClickTarget = primary;
      this.lastClickTimeSec = this.elapsedSec;
    }
  }

  private dispatchChainEvent(
    runtime: InteractionGraphRuntime,
    type: string,
    chain: readonly string[],
    x: number,
    y: number,
  ): void {
    const entry = this.listenerIndex.get(type);
    if (!entry || chain.length === 0) return;

    const matched = chain.filter((id) => entry.targeted.has(id));
    if (matched.length > 0) {
      for (const target of matched) {
        runtime.enqueueEvent({ type, target, x, y });
      }
      return;
    }

    if (entry.hasUntargeted) {
      runtime.enqueueEvent({ type, target: chain[0], x, y });
    }
  }

  private hitTest(doc: MotionDocument, x: number, y: number): string[] {
    const layerRect = this.host.source.layerRect;
    if (!layerRect) return [];

    const rootIds = Object.values(doc.layers)
      .filter((l) => l.parentId === null)
      .map((l) => l.id);
    const plan = selectRenderable(doc.layers, rootIds, true, this.lastVisibility);
    const reverseOrder = buildReversePaintOrder(doc.layers, rootIds, plan);

    for (const id of reverseOrder) {
      const rect = layerRect(id);
      if (!rect || rect.width <= 0 || rect.height <= 0) continue;
      if (!insideRect(rect, x, y)) continue;

      const chain: string[] = [];
      let cur: string | null = id;
      const guard = new Set<string>();
      while (cur && plan.has(cur) && !guard.has(cur)) {
        guard.add(cur);
        chain.push(cur);
        cur = doc.layers[cur]?.parentId ?? null;
      }
      return chain;
    }

    return [];
  }

  private syncRuntimeStore(snap: InteractionRuntimeSnapshot): void {
    const visKey = JSON.stringify(snap.visibility);
    const varKey = JSON.stringify(snap.variables);
    const trace = snap.trace;
    const traceChanged =
      trace.length !== this.lastTraceLen ||
      (trace.length > 0 &&
        (trace[0] !== this.lastTraceFirst || trace[trace.length - 1] !== this.lastTraceLast));

    const visChanged = visKey !== this.lastStoreVisKey;
    const varChanged = varKey !== this.lastStoreVarKey;
    const activeChanged = !this.lastStoreActive;

    if (!activeChanged && !visChanged && !varChanged && !traceChanged) return;

    const patch: Partial<{
      active: boolean;
      visibility: Record<string, boolean>;
      variables: Record<string, Record<string, unknown>>;
      trace: readonly InteractionTraceEntry[];
    }> = {};
    if (activeChanged) patch.active = true;
    if (visChanged) patch.visibility = { ...snap.visibility };
    if (varChanged) {
      const varsCopy: Record<string, Record<string, unknown>> = {};
      for (const [gid, vmap] of Object.entries(snap.variables)) {
        varsCopy[gid] = { ...vmap };
      }
      patch.variables = varsCopy;
    }
    if (traceChanged) patch.trace = snap.trace;

    useGraphRuntimeStore.getState().setRuntimeState(patch);
    this.storeSynced = true;
    this.lastStoreActive = true;
    this.lastStoreVisKey = visKey;
    this.lastStoreVarKey = varKey;
    this.lastTraceLen = trace.length;
    this.lastTraceFirst = trace[0];
    this.lastTraceLast = trace[trace.length - 1];
  }

  private attachKeyListener(): void {
    if (this.unsubKeys || this.host.listenKeyboard === false) return;
    this.unsubKeys = subscribeKeyEvents((e: KeyboardEvent) => {
      if (!this.host.live() || isEditableTarget(e.target)) return;
      this.windowKeysQueuedThisFrame.add(e.key);
      if (e.code) this.windowKeysQueuedThisFrame.add(e.code);
      this.pendingEvents.push({
        type: "Key",
        key: e.key,
        down: true,
        payload: { key: e.key, code: e.code },
      });
    });
  }

  private detachKeyListener(): void {
    if (!this.unsubKeys) return;
    this.unsubKeys();
    this.unsubKeys = null;
  }

  private resetInternalState(): void {
    this.runtime?.reset();
    this.hoveredLayers.clear();
    this.downTargets.clear();
    this.wasDown = false;
    this.presses = -1;
    this.wasLive = false;
    this.elapsedSec = 0;
    this.lastClickTarget = null;
    this.lastClickTimeSec = Number.NEGATIVE_INFINITY;
    this.pendingEvents = [];
    this.prevKeysDown.clear();
    this.windowKeysQueuedThisFrame.clear();
    this.emittedActionCount = 0;
    this.lastPropsKey = "";
    this.lastStatesKey = "";
    this.lastVisKey = "";
    this.lastVisibility = {};

    if (this.storeSynced) {
      useGraphRuntimeStore.getState().resetGraphRuntime();
      this.storeSynced = false;
      this.lastStoreActive = false;
      this.lastStoreVisKey = "";
      this.lastStoreVarKey = "";
      this.lastTraceLen = 0;
      this.lastTraceFirst = undefined;
      this.lastTraceLast = undefined;
    }
  }
}
