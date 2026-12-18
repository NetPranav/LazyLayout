/**
 * ============================================================================
 * UNIFIED INTERACTION GRAPH RUNTIME ENGINE
 * ============================================================================
 * Deterministic execution runtime for canonical `InteractionGraph` objects
 * (`src/core/document/graph.ts`). Runs directly on `InteractionGraph` without
 * converting to legacy `BlueprintGraph`:
 *   - Demand-driven, per-frame memoized, cycle-safe pure node evaluation
 *   - Event matching with `self` / `ownerLayerId` & `target`/`layer` resolution
 *   - Stateful flow control (`Branch`, `Sequence`, `FlipFlop`, `DoOnce`, `Gate`, `ForEach`)
 *   - Immediate & latent actions (`Show`, `Hide`, `Set`, `SpringTo`, `SetVar`,
 *     `Emit`, `Wait`, `SetState`, transport commands, `ScrollTo`, `FocusLayer`, `OpenURL`)
 *   - Bounded execution budget (`maxNodesPerFrame`), loop cap (`maxLoopIterations`),
 *     and ring-buffered trace log (`maxTraceEntries`)
 * ============================================================================
 */

import type { GraphNode, InteractionGraph } from "@/core/document/graph";
import {
  evaluateSpring,
  perceptualToPhysical,
  springSettlingTime,
  type PhysicalSpring,
} from "@/core/kernel/springs";

export interface InteractionRuntimeEvent {
  readonly type: string;
  readonly target?: string;
  readonly name?: string;
  readonly key?: string;
  readonly down?: boolean;
  readonly value?: unknown;
  readonly payload?: Readonly<Record<string, unknown>>;
  readonly x?: number;
  readonly y?: number;
  readonly elapsed?: number;
  readonly graphId?: string;
}

export interface InteractionTraceEntry {
  readonly frame: number;
  readonly timeSec: number;
  readonly graphId: string;
  readonly nodeId: string;
  readonly nodeKind: GraphNode["kind"];
  readonly nodeType: string;
  readonly viaPin: string;
}

export type TransportCommandType = "Play" | "Pause" | "Resume" | "Reverse" | "Seek";

export interface TransportCommand {
  readonly frame: number;
  readonly timeSec: number;
  readonly graphId: string;
  readonly nodeId: string;
  readonly command: TransportCommandType;
  readonly clip: string;
  readonly time?: number;
}

export interface EmittedInteractionAction {
  readonly frame: number;
  readonly timeSec: number;
  readonly graphId: string;
  readonly nodeId: string;
  readonly actionType: string;
  readonly layer?: string;
  readonly params: Readonly<Record<string, unknown>>;
}

export interface InteractionLatentContinuation {
  readonly continuationId: string;
  readonly graphId: string;
  readonly nodeId: string;
  readonly nodeType: "Wait" | "SpringTo";
  readonly nextExecPin: string;
  readonly elapsedSec: number;
  readonly totalSec: number;
  readonly layer?: string;
  readonly path?: string;
  readonly startValue?: number;
  readonly targetValue?: number;
  readonly startVelocity?: number;
  readonly spring?: PhysicalSpring;
}

export interface InteractionRuntimeSnapshot {
  readonly frame: number;
  readonly timeSec: number;
  readonly visibility: Readonly<Record<string, boolean>>;
  readonly properties: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly variables: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
  readonly states: Readonly<Record<string, string>>;
  readonly activeContinuations: readonly InteractionLatentContinuation[];
  readonly transportCommands: readonly TransportCommand[];
  readonly emittedActions: readonly EmittedInteractionAction[];
  readonly trace: readonly InteractionTraceEntry[];
  readonly budgetExceededCount: number;
}

export interface InteractionRuntimeOptions {
  readonly maxNodesPerFrame?: number;
  readonly maxLoopIterations?: number;
  readonly maxTraceEntries?: number;
  readonly seed?: number;
  readonly readProperty?: (layerId: string, path: string) => unknown;
  readonly readAttribute?: (layerId: string, name: string) => unknown;
  readonly onTransportCommand?: (command: TransportCommand) => void;
  readonly onOpenUrl?: (url: string) => void;
}

export interface InteractionGraphRuntime {
  enqueueEvent(event: InteractionRuntimeEvent): void;
  stepFrame(dtSec: number): InteractionRuntimeSnapshot;
  syncGraphs(graphs: readonly InteractionGraph[]): void;
  snapshot(): InteractionRuntimeSnapshot;
  reset(): void;
}

interface CompiledGraph {
  readonly graph: InteractionGraph;
  readonly nodeById: ReadonlyMap<string, GraphNode>;
  readonly execOutWires: ReadonlyMap<string, readonly { targetNodeId: string; targetPinId: string }[]>;
  readonly dataInWire: ReadonlyMap<string, { sourceNodeId: string; sourcePinId: string }>;
}

const DEFAULT_MAX_NODES_PER_FRAME = 1000;
const DEFAULT_MAX_LOOP_ITERATIONS = 256;
const DEFAULT_MAX_TRACE_ENTRIES = 200;

function compileGraph(graph: InteractionGraph): CompiledGraph {
  const nodeById = new Map<string, GraphNode>(graph.nodes.map((n) => [n.id, n]));
  const execOutMap = new Map<string, { targetNodeId: string; targetPinId: string }[]>();
  const dataInWire = new Map<string, { sourceNodeId: string; sourcePinId: string }>();

  for (const wire of graph.wires) {
    const fromNode = nodeById.get(wire.from.node);
    const fromPin = fromNode?.pins.find((p) => p.id === wire.from.pin);
    if (fromPin?.kind === "exec") {
      const key = `${wire.from.node}.${wire.from.pin}`;
      const list = execOutMap.get(key) ?? [];
      list.push({ targetNodeId: wire.to.node, targetPinId: wire.to.pin });
      execOutMap.set(key, list);
    } else if (fromPin?.kind === "data") {
      dataInWire.set(`${wire.to.node}.${wire.to.pin}`, {
        sourceNodeId: wire.from.node,
        sourcePinId: wire.from.pin,
      });
    }
  }

  return { graph, nodeById, execOutWires: execOutMap, dataInWire };
}

function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((v, i) => deepEqual(v, b[i]));
  }
  if (typeof a === "object" && typeof b === "object") {
    const ka = Object.keys(a as Record<string, unknown>);
    const kb = Object.keys(b as Record<string, unknown>);
    if (ka.length !== kb.length) return false;
    return ka.every(
      (k) =>
        Object.prototype.hasOwnProperty.call(b, k) &&
        deepEqual((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]),
    );
  }
  return false;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolveEventTarget(graph: InteractionGraph, node: GraphNode): string | undefined {
  const raw =
    typeof node.params.target === "string"
      ? node.params.target
      : typeof node.params.layer === "string"
        ? node.params.layer
        : undefined;
  if (!raw || raw === "self") {
    return graph.ownerLayerId ?? undefined;
  }
  return raw;
}

function firstExecOutPin(node: GraphNode, preferred: readonly string[] = ["out", "exec"]): string {
  for (const candidate of preferred) {
    if (node.pins.some((p) => p.id === candidate && p.kind === "exec" && p.direction === "out")) {
      return candidate;
    }
  }
  const first = node.pins.find((p) => p.kind === "exec" && p.direction === "out");
  return first?.id ?? "out";
}

function eventMatchesNode(
  graph: InteractionGraph,
  node: GraphNode,
  evt: InteractionRuntimeEvent,
): boolean {
  if (evt.graphId !== undefined && evt.graphId !== graph.id) return false;
  if (node.type !== evt.type) return false;

  const nodeTarget = resolveEventTarget(graph, node);

  if (node.type === "Mount") {
    if (evt.target !== undefined && nodeTarget !== undefined && evt.target !== nodeTarget) {
      return false;
    }
    return true;
  }

  if (node.type === "VarChanged") {
    const expectedName = typeof node.params.name === "string" ? node.params.name : "";
    const incomingName =
      evt.name ?? (typeof evt.payload?.name === "string" ? evt.payload.name : undefined);
    if (expectedName && incomingName !== expectedName) return false;
    if (evt.target !== undefined && nodeTarget !== undefined && evt.target !== nodeTarget) {
      return false;
    }
    return true;
  }

  if (node.type === "Custom") {
    const expectedName = typeof node.params.name === "string" ? node.params.name : "";
    const incomingName =
      evt.name ?? (typeof evt.payload?.name === "string" ? evt.payload.name : undefined);
    if (expectedName && incomingName !== expectedName) return false;
    if (evt.target !== undefined && nodeTarget !== undefined && evt.target !== nodeTarget) {
      return false;
    }
    return true;
  }

  if (node.type === "Key") {
    const expectedKey = typeof node.params.key === "string" ? node.params.key : "";
    const incomingKey =
      evt.key ?? evt.name ?? (typeof evt.payload?.key === "string" ? evt.payload.key : undefined);
    if (expectedKey && incomingKey !== expectedKey) return false;
    if (nodeTarget !== undefined && evt.target !== undefined && evt.target !== nodeTarget) {
      return false;
    }
    return true;
  }

  if (node.type === "Timer") {
    if (nodeTarget !== undefined && evt.target !== undefined && evt.target !== nodeTarget) {
      return false;
    }
    return true;
  }

  if (nodeTarget !== undefined) {
    const incomingTarget =
      evt.target ?? (typeof evt.payload?.self === "string" ? evt.payload.self : undefined);
    return incomingTarget === nodeTarget;
  }
  return true;
}

function buildEventOutputs(
  node: GraphNode,
  evt: InteractionRuntimeEvent,
  resolvedTarget: string | undefined,
): Record<string, unknown> {
  const base: Record<string, unknown> = evt.payload ? { ...evt.payload } : {};
  const targetVal = evt.target ?? resolvedTarget ?? null;

  switch (node.type) {
    case "Click":
    case "DoubleClick":
    case "PointerDown":
    case "PointerUp":
    case "PointerEnter":
    case "PointerLeave":
    case "LongPress":
      return {
        ...base,
        target: targetVal,
        x: evt.x ?? toNumber(base.x, 0),
        y: evt.y ?? toNumber(base.y, 0),
      };
    case "HoverStart":
    case "HoverEnd":
    case "Focus":
    case "Blur":
    case "MediaEnded":
      return { ...base, target: targetVal };
    case "Key":
      return {
        ...base,
        key: evt.key ?? evt.name ?? base.key ?? "",
        down: evt.down ?? Boolean(base.down ?? true),
        target: targetVal,
      };
    case "VarChanged":
      return {
        ...base,
        name: evt.name ?? base.name ?? node.params.name ?? "",
        value: evt.value !== undefined ? evt.value : base.value,
      };
    case "Custom":
      return {
        ...base,
        name: evt.name ?? base.name ?? node.params.name ?? "",
        payload: evt.value !== undefined ? evt.value : evt.payload ?? null,
      };
    case "Timer":
      return {
        ...base,
        elapsed: evt.elapsed ?? toNumber(base.elapsed, 0),
      };
    default:
      return { ...base, target: targetVal };
  }
}

function compareValues(a: unknown, b: unknown, op: string): boolean {
  switch (op) {
    case "==":
    case "===":
    case "eq":
      return deepEqual(a, b);
    case "!=":
    case "!==":
    case "neq":
      return !deepEqual(a, b);
    case "<":
    case "lt":
      return typeof a === "string" && typeof b === "string"
        ? a < b
        : toNumber(a) < toNumber(b);
    case "<=":
    case "lte":
      return typeof a === "string" && typeof b === "string"
        ? a <= b
        : toNumber(a) <= toNumber(b);
    case ">":
    case "gt":
      return typeof a === "string" && typeof b === "string"
        ? a > b
        : toNumber(a) > toNumber(b);
    case ">=":
    case "gte":
      return typeof a === "string" && typeof b === "string"
        ? a >= b
        : toNumber(a) >= toNumber(b);
    default:
      return deepEqual(a, b);
  }
}

function resolveSpringFromNode(node: GraphNode): {
  spring: PhysicalSpring;
  totalSec: number;
  immediate: boolean;
} {
  const stiffness = node.params.stiffness;
  const damping = node.params.damping;
  const mass = node.params.mass;
  const durationParam = node.params.duration ?? node.params.time;
  const bounceParam = node.params.bounce;

  if (typeof durationParam === "number" && durationParam <= 1e-6) {
    return {
      spring: perceptualToPhysical(0, 0.01),
      totalSec: 0,
      immediate: true,
    };
  }

  let spring: PhysicalSpring;
  if (typeof stiffness === "number" && typeof damping === "number") {
    spring = {
      stiffness: Math.max(1, stiffness),
      damping: Math.max(0.1, damping),
      mass: typeof mass === "number" && mass > 0 ? mass : 1,
    };
  } else {
    const bounce = typeof bounceParam === "number" ? Math.max(0, Math.min(1, bounceParam)) : 0.15;
    const time = typeof durationParam === "number" && durationParam > 0 ? durationParam : 0.35;
    spring = perceptualToPhysical(bounce, time);
  }

  const settled = springSettlingTime(spring, 0.002, 5);
  return {
    spring,
    totalSec: Math.max(0.01, settled),
    immediate: false,
  };
}

/**
 * Creates a deterministic, frame-stepped runtime for canonical `InteractionGraph[]`.
 */
export function createInteractionGraphRuntime(
  initialGraphs: readonly InteractionGraph[],
  options: InteractionRuntimeOptions = {},
): InteractionGraphRuntime {
  const maxNodesPerFrame = Math.max(1, options.maxNodesPerFrame ?? DEFAULT_MAX_NODES_PER_FRAME);
  const maxLoopIterations = Math.max(1, options.maxLoopIterations ?? DEFAULT_MAX_LOOP_ITERATIONS);
  const maxTraceEntries = Math.max(1, options.maxTraceEntries ?? DEFAULT_MAX_TRACE_ENTRIES);

  let compiledGraphs: CompiledGraph[] = initialGraphs.map(compileGraph);
  let compiledById = new Map<string, CompiledGraph>(compiledGraphs.map((c) => [c.graph.id, c]));

  let rng = options.seed !== undefined ? createMulberry32(options.seed) : Math.random;

  let frame = 0;
  let timeSec = 0;
  let nextContinuationSeq = 1;
  let budgetExceededCount = 0;

  let eventQueue: InteractionRuntimeEvent[] = [];
  let continuations: InteractionLatentContinuation[] = [];
  let transportCommands: TransportCommand[] = [];
  let emittedActions: EmittedInteractionAction[] = [];
  let traceLog: InteractionTraceEntry[] = [];

  const visibility = new Map<string, boolean>();
  const properties = new Map<string, Record<string, unknown>>();
  const variables = new Map<string, Record<string, unknown>>();
  const states = new Map<string, string>();

  // Stateful flow tracking keyed by `${graphId}::${nodeId}`
  const doOnceFired = new Set<string>();
  const flipFlopState = new Map<string, boolean>();
  const gateOpen = new Map<string, boolean>();
  const timerElapsed = new Map<string, number>();

  // Per-frame / per-epoch memoization for pure nodes and stateful node outputs
  const pureCache = new Map<string, Record<string, unknown>>();
  const evaluatingPure = new Set<string>();
  const nodeOutputs = new Map<string, Record<string, unknown>>();
  let activeContactPayload: Record<string, unknown> | null = null;

  const initVariables = (preserveExisting: boolean): void => {
    const prev = preserveExisting ? new Map(variables) : new Map<string, Record<string, unknown>>();
    variables.clear();
    for (const { graph } of compiledGraphs) {
      const prevGraphVars = prev.get(graph.id) ?? {};
      const nextGraphVars: Record<string, unknown> = {};
      for (const v of graph.variables) {
        if (preserveExisting && Object.prototype.hasOwnProperty.call(prevGraphVars, v.name)) {
          nextGraphVars[v.name] = prevGraphVars[v.name];
        } else {
          nextGraphVars[v.name] = structuredClone(v.default);
        }
      }
      variables.set(graph.id, nextGraphVars);
    }
  };

  initVariables(false);

  const pushTrace = (
    graphId: string,
    node: GraphNode,
    viaPin: string,
  ): void => {
    traceLog.push({
      frame,
      timeSec,
      graphId,
      nodeId: node.id,
      nodeKind: node.kind,
      nodeType: node.type,
      viaPin,
    });
    if (traceLog.length > maxTraceEntries) {
      traceLog.splice(0, traceLog.length - maxTraceEntries);
    }
  };

  const resolveLayerRef = (graph: InteractionGraph, raw: unknown): string | undefined => {
    if (typeof raw !== "string" || raw.length === 0 || raw === "self") {
      return graph.ownerLayerId ?? undefined;
    }
    return raw;
  };

  const readPureOrOutputPin = (
    compiled: CompiledGraph,
    nodeId: string,
    pinId: string,
  ): unknown => {
    const targetNode = compiled.nodeById.get(nodeId);
    if (!targetNode) return undefined;
    const nodeKey = `${compiled.graph.id}::${nodeId}`;

    if (targetNode.kind === "pure") {
      const outputs = evaluatePureNode(compiled, targetNode);
      return outputs[pinId];
    }

    const outputs = nodeOutputs.get(nodeKey);
    if (outputs && pinId in outputs) {
      return outputs[pinId];
    }
    if (targetNode.kind === "flow" && targetNode.type === "FlipFlop" && pinId === "isA") {
      return flipFlopState.get(nodeKey) ?? false;
    }
    return undefined;
  };

  const readInput = (
    compiled: CompiledGraph,
    node: GraphNode,
    pinId: string,
    fallback?: unknown,
  ): unknown => {
    const wire = compiled.dataInWire.get(`${node.id}.${pinId}`);
    if (wire) {
      const wiredVal = readPureOrOutputPin(compiled, wire.sourceNodeId, wire.sourcePinId);
      if (wiredVal !== undefined) return wiredVal;
    }
    if (Object.prototype.hasOwnProperty.call(node.params, pinId) && node.params[pinId] !== undefined) {
      return node.params[pinId];
    }
    const pinDef = node.pins.find((p) => p.id === pinId && p.direction === "in");
    if (pinDef?.default !== undefined) {
      return pinDef.default;
    }
    return fallback;
  };

  const readLayerInput = (
    compiled: CompiledGraph,
    node: GraphNode,
    primaryPin = "layer",
    secondaryPin = "target",
  ): string | undefined => {
    const wire =
      compiled.dataInWire.get(`${node.id}.${primaryPin}`) ??
      compiled.dataInWire.get(`${node.id}.${secondaryPin}`);
    if (wire) {
      const wired = readPureOrOutputPin(compiled, wire.sourceNodeId, wire.sourcePinId);
      if (wired !== undefined) return resolveLayerRef(compiled.graph, wired);
    }
    if (typeof node.params[primaryPin] === "string") {
      return resolveLayerRef(compiled.graph, node.params[primaryPin]);
    }
    if (typeof node.params[secondaryPin] === "string") {
      return resolveLayerRef(compiled.graph, node.params[secondaryPin]);
    }
    const pinDef = node.pins.find(
      (p) => (p.id === primaryPin || p.id === secondaryPin) && p.direction === "in",
    );
    if (pinDef?.default !== undefined) {
      return resolveLayerRef(compiled.graph, pinDef.default);
    }
    return compiled.graph.ownerLayerId ?? undefined;
  };

  const readCurrentProperty = (layerId: string, path: string): unknown => {
    const layerProps = properties.get(layerId);
    if (layerProps && Object.prototype.hasOwnProperty.call(layerProps, path)) {
      return layerProps[path];
    }
    return options.readProperty?.(layerId, path);
  };

  const evaluatePureNode = (
    compiled: CompiledGraph,
    node: GraphNode,
  ): Record<string, unknown> => {
    const nodeKey = `${compiled.graph.id}::${node.id}`;
    const cached = pureCache.get(nodeKey);
    if (cached) return cached;
    if (evaluatingPure.has(nodeKey)) return {};

    evaluatingPure.add(nodeKey);
    let result: Record<string, unknown> = {};
    try {
      switch (node.type) {
        case "Literal": {
          const val = node.params.value !== undefined ? node.params.value : node.params.literal ?? null;
          result = { value: val };
          break;
        }
        case "GetVar": {
          const varName = String(node.params.name ?? "");
          const graphVars = variables.get(compiled.graph.id);
          result = { value: graphVars ? graphVars[varName] : undefined };
          break;
        }
        case "GetProperty": {
          const layerId = readLayerInput(compiled, node, "layer", "target");
          const path = String(readInput(compiled, node, "path", ""));
          const value = layerId && path ? readCurrentProperty(layerId, path) : undefined;
          result = { value };
          break;
        }
        case "GetAttribute": {
          const layerId = readLayerInput(compiled, node, "layer", "target");
          const name = String(readInput(compiled, node, "name", ""));
          const value =
            layerId && name
              ? (options.readAttribute?.(layerId, name) ?? readCurrentProperty(layerId, name))
              : undefined;
          result = { value };
          break;
        }
        case "GetContact": {
          result = {
            other: activeContactPayload?.other ?? null,
            point: activeContactPayload?.point ?? [0, 0],
            normal: activeContactPayload?.normal ?? [0, 1],
          };
          break;
        }
        case "Add": {
          const a = toNumber(readInput(compiled, node, "a", 0));
          const b = toNumber(readInput(compiled, node, "b", 0));
          result = { result: a + b };
          break;
        }
        case "Subtract": {
          const a = toNumber(readInput(compiled, node, "a", 0));
          const b = toNumber(readInput(compiled, node, "b", 0));
          result = { result: a - b };
          break;
        }
        case "Multiply": {
          const a = toNumber(readInput(compiled, node, "a", 0));
          const b = toNumber(readInput(compiled, node, "b", 0));
          result = { result: a * b };
          break;
        }
        case "Divide": {
          const a = toNumber(readInput(compiled, node, "a", 0));
          const b = toNumber(readInput(compiled, node, "b", 1));
          result = { result: b === 0 ? 0 : a / b };
          break;
        }
        case "Min": {
          const a = toNumber(readInput(compiled, node, "a", 0));
          const b = toNumber(readInput(compiled, node, "b", 0));
          result = { result: Math.min(a, b) };
          break;
        }
        case "Max": {
          const a = toNumber(readInput(compiled, node, "a", 0));
          const b = toNumber(readInput(compiled, node, "b", 0));
          result = { result: Math.max(a, b) };
          break;
        }
        case "Clamp": {
          const value = toNumber(readInput(compiled, node, "value", 0));
          const min = toNumber(readInput(compiled, node, "min", 0));
          const max = toNumber(readInput(compiled, node, "max", 1));
          const lo = Math.min(min, max);
          const hi = Math.max(min, max);
          result = { result: Math.min(hi, Math.max(lo, value)) };
          break;
        }
        case "RandomRange": {
          const min = toNumber(readInput(compiled, node, "min", 0));
          const max = toNumber(readInput(compiled, node, "max", 1));
          result = { result: min + rng() * (max - min) };
          break;
        }
        case "Compare": {
          const a = readInput(compiled, node, "a", undefined);
          const b = readInput(compiled, node, "b", undefined);
          const op = String(readInput(compiled, node, "op", "=="));
          result = { result: compareValues(a, b, op) };
          break;
        }
        case "And": {
          const a = Boolean(readInput(compiled, node, "a", false));
          const b = Boolean(readInput(compiled, node, "b", false));
          result = { result: a && b };
          break;
        }
        case "Or": {
          const a = Boolean(readInput(compiled, node, "a", false));
          const b = Boolean(readInput(compiled, node, "b", false));
          result = { result: a || b };
          break;
        }
        case "Not": {
          const value = Boolean(readInput(compiled, node, "value", false));
          result = { result: !value };
          break;
        }
        default: {
          result = {};
          break;
        }
      }
      pureCache.set(nodeKey, result);
    } finally {
      evaluatingPure.delete(nodeKey);
    }

    return result;
  };

  const getExecTargets = (
    compiled: CompiledGraph,
    nodeId: string,
    outPinId: string,
  ): readonly { targetNodeId: string; targetPinId: string }[] =>
    compiled.execOutWires.get(`${nodeId}.${outPinId}`) ?? [];

  const followExecPins = (
    compiled: CompiledGraph,
    node: GraphNode,
    candidates: readonly string[],
    frameBudget: { used: number },
  ): void => {
    for (const candidate of candidates) {
      const hasPin = node.pins.some(
        (p) => p.id === candidate && p.kind === "exec" && p.direction === "out",
      );
      const targets = getExecTargets(compiled, node.id, candidate);
      if (hasPin || targets.length > 0) {
        for (const edge of targets) {
          executeExecNode(compiled, edge.targetNodeId, edge.targetPinId, frameBudget);
          if (frameBudget.used >= maxNodesPerFrame) return;
        }
        return;
      }
    }
    const fallbackPin = firstExecOutPin(node);
    for (const edge of getExecTargets(compiled, node.id, fallbackPin)) {
      executeExecNode(compiled, edge.targetNodeId, edge.targetPinId, frameBudget);
      if (frameBudget.used >= maxNodesPerFrame) return;
    }
  };

  const followSpecificPin = (
    compiled: CompiledGraph,
    nodeId: string,
    outPinId: string,
    frameBudget: { used: number },
  ): void => {
    for (const edge of getExecTargets(compiled, nodeId, outPinId)) {
      executeExecNode(compiled, edge.targetNodeId, edge.targetPinId, frameBudget);
      if (frameBudget.used >= maxNodesPerFrame) return;
    }
  };

  const executeExecNode = (
    compiled: CompiledGraph,
    nodeId: string,
    inPin: string,
    frameBudget: { used: number },
  ): void => {
    if (frameBudget.used >= maxNodesPerFrame) {
      budgetExceededCount++;
      return;
    }

    const node = compiled.nodeById.get(nodeId);
    if (!node) return;

    frameBudget.used++;
    pushTrace(compiled.graph.id, node, inPin);

    const nodeKey = `${compiled.graph.id}::${node.id}`;

    if (node.kind === "flow") {
      switch (node.type) {
        case "Branch": {
          const cond = Boolean(readInput(compiled, node, "condition", false));
          followExecPins(compiled, node, cond ? ["then", "true"] : ["else", "false"], frameBudget);
          return;
        }
        case "Sequence": {
          const execPins = node.pins.filter((p) => p.kind === "exec" && p.direction === "out");
          for (const pin of execPins) {
            followSpecificPin(compiled, node.id, pin.id, frameBudget);
            if (frameBudget.used >= maxNodesPerFrame) return;
          }
          return;
        }
        case "FlipFlop": {
          const nextIsA = !(flipFlopState.get(nodeKey) ?? false);
          flipFlopState.set(nodeKey, nextIsA);
          nodeOutputs.set(nodeKey, { isA: nextIsA });
          followExecPins(compiled, node, [nextIsA ? "a" : "b"], frameBudget);
          return;
        }
        case "DoOnce": {
          if (inPin === "reset") {
            doOnceFired.delete(nodeKey);
            return;
          }
          if (!doOnceFired.has(nodeKey)) {
            doOnceFired.add(nodeKey);
            followExecPins(compiled, node, ["completed", "out"], frameBudget);
          }
          return;
        }
        case "Gate": {
          const initialOpen =
            node.params.startOpen !== undefined
              ? Boolean(node.params.startOpen)
              : node.params.initiallyOpen !== undefined
                ? Boolean(node.params.initiallyOpen)
                : true;
          if (inPin === "open") {
            gateOpen.set(nodeKey, true);
            return;
          }
          if (inPin === "close") {
            gateOpen.set(nodeKey, false);
            return;
          }
          if (inPin === "toggle") {
            gateOpen.set(nodeKey, !(gateOpen.get(nodeKey) ?? initialOpen));
            return;
          }
          if (gateOpen.get(nodeKey) ?? initialOpen) {
            followExecPins(compiled, node, ["exit", "out"], frameBudget);
          }
          return;
        }
        case "ForEach": {
          const rawItems = readInput(compiled, node, "items", undefined);
          const items = Array.isArray(rawItems) ? rawItems : undefined;
          const rawCount = items
            ? items.length
            : Math.max(0, Math.floor(toNumber(readInput(compiled, node, "count", 0))));
          const limit = Math.min(rawCount, maxLoopIterations);

          for (let idx = 0; idx < limit; idx++) {
            if (frameBudget.used >= maxNodesPerFrame) {
              budgetExceededCount++;
              return;
            }
            nodeOutputs.set(nodeKey, {
              index: idx,
              ...(items ? { item: items[idx] } : {}),
            });
            pureCache.clear();
            followSpecificPin(compiled, node.id, "loopBody", frameBudget);
            if (frameBudget.used >= maxNodesPerFrame) return;
          }
          followExecPins(compiled, node, ["completed", "out"], frameBudget);
          return;
        }
        default: {
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
      }
    }

    if (node.kind === "action") {
      switch (node.type) {
        case "Show": {
          const layer = readLayerInput(compiled, node, "layer", "target");
          if (layer) visibility.set(layer, true);
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "Hide": {
          const layer = readLayerInput(compiled, node, "layer", "target");
          if (layer) visibility.set(layer, false);
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "Set": {
          const layer = readLayerInput(compiled, node, "layer", "target");
          const path = String(readInput(compiled, node, "path", ""));
          const value = readInput(compiled, node, "value", undefined);
          if (layer && path && value !== undefined) {
            let layerProps = properties.get(layer);
            if (!layerProps) {
              layerProps = {};
              properties.set(layer, layerProps);
            }
            layerProps[path] = value;
            pureCache.clear();
          }
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "SpringTo": {
          const layer = readLayerInput(compiled, node, "layer", "target");
          const path = String(readInput(compiled, node, "path", "transform.y"));
          const targetValue = toNumber(readInput(compiled, node, "value", 0));

          if (!layer || !path) {
            followExecPins(compiled, node, ["out", "exec"], frameBudget);
            return;
          }

          // Velocity handoff if an active SpringTo is already targeting this (layer, path)
          let startVelocity = 0;
          const existingIdx = continuations.findIndex(
            (c) => c.nodeType === "SpringTo" && c.layer === layer && c.path === path,
          );
          if (existingIdx >= 0) {
            const prev = continuations[existingIdx];
            if (prev.spring && prev.startValue !== undefined && prev.targetValue !== undefined) {
              const sample = evaluateSpring(
                prev.spring,
                prev.elapsedSec,
                prev.startValue,
                prev.targetValue,
                prev.startVelocity ?? 0,
              );
              startVelocity = sample.velocity;
              let layerProps = properties.get(layer);
              if (!layerProps) {
                layerProps = {};
                properties.set(layer, layerProps);
              }
              layerProps[path] = sample.value;
            }
            continuations.splice(existingIdx, 1);
          }

          const existingVal = readCurrentProperty(layer, path);
          const startValue = typeof existingVal === "number" && Number.isFinite(existingVal) ? existingVal : 0;
          const { spring, totalSec, immediate } = resolveSpringFromNode(node);

          if (immediate) {
            let layerProps = properties.get(layer);
            if (!layerProps) {
              layerProps = {};
              properties.set(layer, layerProps);
            }
            layerProps[path] = targetValue;
            pureCache.clear();
            followExecPins(compiled, node, ["out", "exec"], frameBudget);
            return;
          }

          continuations.push({
            continuationId: `cont_${nextContinuationSeq++}`,
            graphId: compiled.graph.id,
            nodeId: node.id,
            nodeType: "SpringTo",
            nextExecPin: firstExecOutPin(node),
            elapsedSec: 0,
            totalSec,
            layer,
            path,
            startValue,
            targetValue,
            startVelocity,
            spring,
          });
          return;
        }
        case "Wait": {
          const seconds = Math.max(
            0,
            toNumber(readInput(compiled, node, "seconds", node.params.duration ?? 0.5)),
          );
          if (seconds <= 1e-6) {
            followExecPins(compiled, node, ["out", "exec"], frameBudget);
            return;
          }
          continuations.push({
            continuationId: `cont_${nextContinuationSeq++}`,
            graphId: compiled.graph.id,
            nodeId: node.id,
            nodeType: "Wait",
            nextExecPin: firstExecOutPin(node),
            elapsedSec: 0,
            totalSec: seconds,
          });
          return;
        }
        case "SetVar": {
          const varName = String(node.params.name ?? "");
          const nextValue = readInput(compiled, node, "value", undefined);
          let graphVars = variables.get(compiled.graph.id);
          if (!graphVars) {
            graphVars = {};
            variables.set(compiled.graph.id, graphVars);
          }
          const prevValue = graphVars[varName];
          if (varName && nextValue !== undefined) {
            graphVars[varName] = nextValue;
            pureCache.clear();
            if (!deepEqual(prevValue, nextValue)) {
              eventQueue.push({
                type: "VarChanged",
                graphId: compiled.graph.id,
                name: varName,
                value: nextValue,
                payload: { name: varName, value: nextValue },
              });
            }
          }
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "Emit": {
          const eventName = String(node.params.name ?? "");
          const payload = readInput(compiled, node, "payload", node.params.payload ?? null);
          if (eventName) {
            eventQueue.push({
              type: "Custom",
              name: eventName,
              target: compiled.graph.ownerLayerId ?? undefined,
              value: payload,
              payload: isRecord(payload)
                ? { ...payload, name: eventName }
                : { name: eventName, payload },
            });
          }
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "SetState": {
          const layer = readLayerInput(compiled, node, "layer", "machineId");
          const state = String(readInput(compiled, node, "state", node.params.stateId ?? ""));
          if (layer && state) {
            states.set(layer, state);
          }
          emittedActions.push({
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            actionType: "SetState",
            layer,
            params: { layer, state },
          });
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "Play":
        case "Pause":
        case "Resume":
        case "Reverse":
        case "Seek": {
          const clip = String(readInput(compiled, node, "clip", ""));
          const seekTime =
            node.type === "Seek" ? toNumber(readInput(compiled, node, "time", 0)) : undefined;
          const cmd: TransportCommand = {
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            command: node.type,
            clip,
            ...(seekTime !== undefined ? { time: seekTime } : {}),
          };
          transportCommands.push(cmd);
          emittedActions.push({
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            actionType: node.type,
            params: { clip, ...(seekTime !== undefined ? { time: seekTime } : {}) },
          });
          options.onTransportCommand?.(cmd);
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "ScrollTo": {
          const layer = readLayerInput(compiled, node, "layer", "target");
          const offset = toNumber(readInput(compiled, node, "offset", 0));
          emittedActions.push({
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            actionType: "ScrollTo",
            layer,
            params: { layer, offset },
          });
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "FocusLayer": {
          const layer = readLayerInput(compiled, node, "layer", "target");
          emittedActions.push({
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            actionType: "FocusLayer",
            layer,
            params: { layer },
          });
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        case "OpenURL": {
          const url = String(readInput(compiled, node, "url", ""));
          emittedActions.push({
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            actionType: "OpenURL",
            params: { url },
          });
          if (url) options.onOpenUrl?.(url);
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
        default: {
          const resolvedParams: Record<string, unknown> = { ...node.params };
          for (const pin of node.pins) {
            if (pin.kind === "data" && pin.direction === "in") {
              resolvedParams[pin.id] = readInput(compiled, node, pin.id, pin.default);
            }
          }
          const layer =
            typeof resolvedParams.layer === "string"
              ? resolveLayerRef(compiled.graph, resolvedParams.layer)
              : typeof resolvedParams.target === "string"
                ? resolveLayerRef(compiled.graph, resolvedParams.target)
                : undefined;
          emittedActions.push({
            frame,
            timeSec,
            graphId: compiled.graph.id,
            nodeId: node.id,
            actionType: node.type,
            ...(layer ? { layer } : {}),
            params: resolvedParams,
          });
          followExecPins(compiled, node, ["out", "exec"], frameBudget);
          return;
        }
      }
    }
  };

  const buildSnapshot = (): InteractionRuntimeSnapshot => {
    const visOut: Record<string, boolean> = {};
    for (const [k, v] of visibility.entries()) visOut[k] = v;

    const propsOut: Record<string, Record<string, unknown>> = {};
    for (const [layerId, map] of properties.entries()) {
      propsOut[layerId] = { ...map };
    }

    const varsOut: Record<string, Record<string, unknown>> = {};
    for (const [graphId, map] of variables.entries()) {
      varsOut[graphId] = { ...map };
    }

    const statesOut: Record<string, string> = {};
    for (const [k, v] of states.entries()) statesOut[k] = v;

    return {
      frame,
      timeSec,
      visibility: visOut,
      properties: propsOut,
      variables: varsOut,
      states: statesOut,
      activeContinuations: continuations.map((c) => ({ ...c })),
      transportCommands: [...transportCommands],
      emittedActions: [...emittedActions],
      trace: [...traceLog],
      budgetExceededCount,
    };
  };

  return {
    enqueueEvent(event: InteractionRuntimeEvent): void {
      eventQueue.push(event);
    },

    syncGraphs(graphs: readonly InteractionGraph[]): void {
      compiledGraphs = graphs.map(compileGraph);
      compiledById = new Map<string, CompiledGraph>(compiledGraphs.map((c) => [c.graph.id, c]));
      initVariables(true);

      continuations = continuations.filter((c) => {
        const compiled = compiledById.get(c.graphId);
        return compiled ? compiled.nodeById.has(c.nodeId) : false;
      });
    },

    stepFrame(dtSec: number): InteractionRuntimeSnapshot {
      const dt = Number.isFinite(dtSec) && dtSec > 0 ? dtSec : 0;
      frame++;
      timeSec += dt;

      pureCache.clear();
      const frameBudget = { used: 0 };

      // 1) Advance auto-ticking Timer event nodes that specify an interval/seconds > 0
      if (dt > 0) {
        for (const compiled of compiledGraphs) {
          for (const node of compiled.graph.nodes) {
            if (node.kind !== "event" || node.type !== "Timer") continue;
            const interval = toNumber(node.params.interval ?? node.params.seconds, 0);
            if (interval <= 0) continue;
            const nodeKey = `${compiled.graph.id}::${node.id}`;
            const prev = timerElapsed.get(nodeKey) ?? 0;
            if (prev < 0) continue; // one-shot timer already completed
            const next = prev + dt;
            if (next + 1e-9 >= interval) {
              const repeat = node.params.repeat !== false;
              timerElapsed.set(nodeKey, repeat ? next % interval : -1);
              eventQueue.push({
                type: "Timer",
                graphId: compiled.graph.id,
                target: resolveEventTarget(compiled.graph, node),
                elapsed: timeSec,
              });
            } else {
              timerElapsed.set(nodeKey, next);
            }
          }
        }
      }

      // 2) Advance active latent continuations (Wait / SpringTo)
      const stillPending: InteractionLatentContinuation[] = [];
      for (const cont of continuations) {
        const nextElapsed = cont.elapsedSec + dt;
        const compiled = compiledById.get(cont.graphId);

        if (cont.nodeType === "SpringTo" && cont.layer && cont.path && cont.spring) {
          const done = nextElapsed + 1e-9 >= cont.totalSec;
          const value = done
            ? (cont.targetValue ?? 0)
            : evaluateSpring(
                cont.spring,
                nextElapsed,
                cont.startValue ?? 0,
                cont.targetValue ?? 0,
                cont.startVelocity ?? 0,
              ).value;
          let layerProps = properties.get(cont.layer);
          if (!layerProps) {
            layerProps = {};
            properties.set(cont.layer, layerProps);
          }
          layerProps[cont.path] = value;
          pureCache.clear();
        }

        if (nextElapsed + 1e-9 >= cont.totalSec) {
          if (compiled && frameBudget.used < maxNodesPerFrame) {
            const contNode = compiled.nodeById.get(cont.nodeId);
            if (contNode) {
              for (const edge of getExecTargets(compiled, cont.nodeId, cont.nextExecPin)) {
                executeExecNode(compiled, edge.targetNodeId, edge.targetPinId, frameBudget);
                if (frameBudget.used >= maxNodesPerFrame) break;
              }
            }
          }
        } else {
          stillPending.push({ ...cont, elapsedSec: nextElapsed });
        }
      }
      continuations = stillPending;

      // 3) Drain event queue (including VarChanged / Custom events emitted during this frame)
      while (eventQueue.length > 0) {
        if (frameBudget.used >= maxNodesPerFrame) {
          budgetExceededCount++;
          eventQueue = [];
          break;
        }
        const batch = eventQueue.splice(0, eventQueue.length);
        for (const evt of batch) {
          if (frameBudget.used >= maxNodesPerFrame) {
            budgetExceededCount++;
            eventQueue = [];
            break;
          }
          for (const compiled of compiledGraphs) {
            for (const node of compiled.graph.nodes) {
              if (node.kind !== "event") continue;
              if (!eventMatchesNode(compiled.graph, node, evt)) continue;
              if (frameBudget.used >= maxNodesPerFrame) {
                budgetExceededCount++;
                eventQueue = [];
                break;
              }

              frameBudget.used++;
              const nodeKey = `${compiled.graph.id}::${node.id}`;
              const resolvedTarget = resolveEventTarget(compiled.graph, node);
              nodeOutputs.set(nodeKey, buildEventOutputs(node, evt, resolvedTarget));
              pushTrace(compiled.graph.id, node, "event");

              if (isRecord(evt.payload)) {
                activeContactPayload = evt.payload;
              }
              const outPin = firstExecOutPin(node);
              for (const edge of getExecTargets(compiled, node.id, outPin)) {
                executeExecNode(compiled, edge.targetNodeId, edge.targetPinId, frameBudget);
                if (frameBudget.used >= maxNodesPerFrame) break;
              }
              activeContactPayload = null;
            }
          }
        }
      }

      return buildSnapshot();
    },

    snapshot: buildSnapshot,

    reset(): void {
      frame = 0;
      timeSec = 0;
      nextContinuationSeq = 1;
      budgetExceededCount = 0;
      eventQueue = [];
      continuations = [];
      transportCommands = [];
      emittedActions = [];
      traceLog = [];
      visibility.clear();
      properties.clear();
      states.clear();
      doOnceFired.clear();
      flipFlopState.clear();
      gateOpen.clear();
      timerElapsed.clear();
      pureCache.clear();
      evaluatingPure.clear();
      nodeOutputs.clear();
      activeContactPayload = null;
      rng = options.seed !== undefined ? createMulberry32(options.seed) : Math.random;
      initVariables(false);
    },
  };
}
