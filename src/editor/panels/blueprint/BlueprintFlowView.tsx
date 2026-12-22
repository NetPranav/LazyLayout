"use client";

import React, { useMemo, useState, useRef, useCallback } from "react";
import { Plus, Trash2, Link2, Unlink, X } from "lucide-react";
import {
  DATA_TYPES,
  GRAPH_ACTIONS,
  GRAPH_EVENTS,
  GRAPH_FLOW,
  GRAPH_PURE,
  LAYER_PARAMS,
  type GraphNode,
  type InteractionGraph,
  type NodeKind,
} from "@/core/document/graph";
import type { PropValue } from "@/core/document/registry";
import type { MotionDocument } from "@/core/document/schema";
import { defaultPinsForNode, type DataType, type GraphPin, type GraphWire } from "@/core/nodescript/graphSchemaAdapter";
import { updateGraph } from "@/core/nodescript/graphCommands";
import { Button } from "@/editor/components/Button";
import { Icon } from "@/editor/components/Icon";
import { Select } from "@/editor/components/Select";
import { TextField } from "@/editor/components/TextField";

export interface BlueprintFlowViewProps {
  graph: InteractionGraph;
  layers: MotionDocument["layers"];
  focusedNodeId?: string | null;
  onSelectNode?: (nodeId: string | null) => void;
  onMutateGraph?: (label: string, updater: (prev: InteractionGraph) => InteractionGraph) => void;
}

const NODE_WIDTH = 228;
const NODE_HEADER_H = 32;
const PIN_START_Y = 36;
const PIN_ROW_H = 24;
const NODE_BOTTOM_PAD = 10;
const CANVAS_MIN_W = 1200;
const CANVAS_MIN_H = 720;

const VAR_TYPES: readonly DataType[] = ["number", "bool", "string", "color", "layer"];

const KIND_META: Record<
  NodeKind,
  {
    label: string;
    headerClass: string;
    dotClass: string;
    wireColor: string;
  }
> = {
  event: {
    label: "Event",
    headerClass: "ll:bg-label-5-tint ll:text-primary",
    dotClass: "ll:bg-label-5",
    wireColor: "var(--ll-label-5)",
  },
  flow: {
    label: "Flow",
    headerClass: "ll:bg-label-3-tint ll:text-primary",
    dotClass: "ll:bg-label-3",
    wireColor: "var(--ll-label-3)",
  },
  action: {
    label: "Action",
    headerClass: "ll:bg-label-2-tint ll:text-primary",
    dotClass: "ll:bg-label-2",
    wireColor: "var(--ll-label-2)",
  },
  pure: {
    label: "Pure",
    headerClass: "ll:bg-label-6-tint ll:text-primary",
    dotClass: "ll:bg-label-6",
    wireColor: "var(--ll-label-6)",
  },
};

const NODE_CATEGORIES: readonly { kind: NodeKind; label: string; types: readonly string[] }[] = [
  { kind: "event", label: "Event", types: GRAPH_EVENTS },
  { kind: "flow", label: "Flow", types: GRAPH_FLOW },
  { kind: "action", label: "Action", types: GRAPH_ACTIONS },
  { kind: "pure", label: "Pure", types: GRAPH_PURE },
];

interface PendingPin {
  nodeId: string;
  pin: GraphPin;
}

interface DragState {
  nodeId: string;
  startX: number;
  startY: number;
  origX: number;
  origY: number;
  dx: number;
  dy: number;
}

function makeUniqueIdent(prefix: string, taken: ReadonlySet<string>): string {
  const clean = prefix.replace(/[^A-Za-z0-9_]/g, "_").replace(/^[^A-Za-z_]/, "n_");
  if (!taken.has(clean)) return clean;
  let i = 1;
  while (taken.has(`${clean}_${i}`)) i++;
  return `${clean}_${i}`;
}

function getNodePos(node: GraphNode, index: number, drag: DragState | null): [number, number] {
  const baseX = node.position?.[0] ?? 80 + (index % 3) * 280;
  const baseY = node.position?.[1] ?? 80 + Math.floor(index / 3) * 180;
  if (drag && drag.nodeId === node.id) {
    return [Math.max(16, Math.round(drag.origX + drag.dx)), Math.max(16, Math.round(drag.origY + drag.dy))];
  }
  return [baseX, baseY];
}

function splitPins(pins: readonly GraphPin[]): { inPins: GraphPin[]; outPins: GraphPin[] } {
  const inPins: GraphPin[] = [];
  const outPins: GraphPin[] = [];
  for (const p of pins) {
    if (p.direction === "in") inPins.push(p);
    else outPins.push(p);
  }
  return { inPins, outPins };
}

function pinPoint(
  node: GraphNode,
  nodeIndex: number,
  pinId: string,
  drag: DragState | null,
): { x: number; y: number } | null {
  const [nx, ny] = getNodePos(node, nodeIndex, drag);
  const { inPins, outPins } = splitPins(node.pins);
  const inIdx = inPins.findIndex((p) => p.id === pinId);
  if (inIdx >= 0) {
    return {
      x: nx + 10,
      y: ny + PIN_START_Y + inIdx * PIN_ROW_H + PIN_ROW_H / 2,
    };
  }
  const outIdx = outPins.findIndex((p) => p.id === pinId);
  if (outIdx >= 0) {
    return {
      x: nx + NODE_WIDTH - 10,
      y: ny + PIN_START_Y + outIdx * PIN_ROW_H + PIN_ROW_H / 2,
    };
  }
  return null;
}

function wouldCreateDataCycle(graph: InteractionGraph, fromNodeId: string, toNodeId: string): boolean {
  if (fromNodeId === toNodeId) return true;
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  for (const w of graph.wires) {
    const outPin = nodeMap.get(w.from.node)?.pins.find((p) => p.id === w.from.pin);
    if (outPin?.kind === "data") {
      adj.set(w.from.node, [...(adj.get(w.from.node) ?? []), w.to.node]);
    }
  }
  // Check if fromNodeId is reachable from toNodeId
  const visited = new Set<string>();
  const stack = [toNodeId];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (cur === fromNodeId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    for (const next of adj.get(cur) ?? []) {
      stack.push(next);
    }
  }
  return false;
}

function canConnectPins(
  graph: InteractionGraph,
  a: { nodeId: string; pin: GraphPin },
  b: { nodeId: string; pin: GraphPin },
): { ok: true; from: { node: string; pin: string }; to: { node: string; pin: string }; kind: "exec" | "data" } | { ok: false } {
  if (a.nodeId === b.nodeId) return { ok: false };
  if (a.pin.direction === b.pin.direction) return { ok: false };
  if (a.pin.kind !== b.pin.kind) return { ok: false };

  const outSide = a.pin.direction === "out" ? a : b;
  const inSide = a.pin.direction === "in" ? a : b;

  if (outSide.pin.kind === "data") {
    const outType = outSide.pin.dataType ?? "any";
    const inType = inSide.pin.dataType ?? "any";
    if (outType !== inType && outType !== "any" && inType !== "any") {
      return { ok: false };
    }
    if (wouldCreateDataCycle(graph, outSide.nodeId, inSide.nodeId)) {
      return { ok: false };
    }
  }

  return {
    ok: true,
    from: { node: outSide.nodeId, pin: outSide.pin.id },
    to: { node: inSide.nodeId, pin: inSide.pin.id },
    kind: outSide.pin.kind,
  };
}

function defaultParamsForNewNode(
  kind: NodeKind,
  type: string,
  graph: InteractionGraph,
): {
  params: Record<string, PropValue>;
  extraVar?: { name: string; type: DataType; default: PropValue };
  extraEvent?: { name: string };
} {
  const defaultTarget = graph.ownerLayerId ?? "self";
  const pins = defaultPinsForNode(kind, type);
  const params: Record<string, PropValue> = {};

  if (kind === "event") {
    if (type === "Custom") {
      const eventName = graph.customEvents[0]?.name ?? "custom_event";
      params.name = eventName;
      return {
        params,
        ...(graph.customEvents.length === 0 ? { extraEvent: { name: eventName } } : {}),
      };
    }
    if (type === "VarChanged") {
      const varName = graph.variables[0]?.name ?? "flag";
      params.name = varName;
      return {
        params,
        ...(graph.variables.length === 0
          ? { extraVar: { name: varName, type: "bool", default: false } }
          : {}),
      };
    }
    if (type === "Timer") {
      params.interval = 1;
      return { params };
    }
    if (type === "Key") {
      params.key = "Enter";
      return { params };
    }
    if (pins.some((p) => p.id === "target")) {
      params.target = defaultTarget;
    }
    return { params };
  }

  if (kind === "action") {
    if (type === "Emit") {
      const eventName = graph.customEvents[0]?.name ?? "custom_event";
      params.name = eventName;
      return {
        params,
        ...(graph.customEvents.length === 0 ? { extraEvent: { name: eventName } } : {}),
      };
    }
    if (type === "SetVar") {
      const varName = graph.variables[0]?.name ?? "count";
      params.name = varName;
      params.value = 1;
      return {
        params,
        ...(graph.variables.length === 0
          ? { extraVar: { name: varName, type: "number", default: 0 } }
          : {}),
      };
    }
    if (pins.some((p) => p.id === "layer")) {
      params.layer = defaultTarget;
    }
    if (type === "Set" || type === "SpringTo") {
      params.path = "appearance.opacity";
      params.value = 1;
    } else if (type === "Wait") {
      params.seconds = 0.5;
    } else if (type === "SetState") {
      params.state = "active";
    } else if (type === "OpenURL") {
      params.url = "https://example.com";
    }
    return { params };
  }

  if (kind === "pure") {
    if (type === "GetVar") {
      const varName = graph.variables[0]?.name ?? "count";
      params.name = varName;
      return {
        params,
        ...(graph.variables.length === 0
          ? { extraVar: { name: varName, type: "number", default: 0 } }
          : {}),
      };
    }
    if (type === "Literal") {
      params.value = 0;
    } else if (type === "Compare") {
      params.op = "==";
    } else if (type === "GetProperty") {
      params.layer = defaultTarget;
      params.path = "appearance.opacity";
    }
  }

  return { params };
}

function editableParamKeysForNode(node: GraphNode): string[] {
  const keys = new Set<string>(Object.keys(node.params));
  if (node.kind === "event") {
    if (["Click", "DoubleClick", "LongPress", "PointerDown", "PointerUp", "PointerEnter", "PointerLeave", "HoverStart", "HoverEnd", "Focus", "Blur"].includes(node.type)) {
      keys.add("target");
    } else if (node.type === "Key") {
      keys.add("key");
    } else if (node.type === "Timer") {
      keys.add("interval");
    } else if (node.type === "Custom" || node.type === "VarChanged") {
      keys.add("name");
    }
  } else if (node.kind === "action") {
    if (["Show", "Hide", "FocusLayer", "ScrollTo"].includes(node.type)) {
      keys.add("layer");
    } else if (node.type === "Set" || node.type === "SpringTo") {
      keys.add("layer");
      keys.add("path");
      keys.add("value");
    } else if (node.type === "SetState") {
      keys.add("layer");
      keys.add("state");
    } else if (node.type === "SetVar") {
      keys.add("name");
      keys.add("value");
    } else if (node.type === "Emit") {
      keys.add("name");
    } else if (node.type === "Wait") {
      keys.add("seconds");
    } else if (node.type === "OpenURL") {
      keys.add("url");
    } else if (["Play", "Pause", "Resume", "Reverse", "Seek"].includes(node.type)) {
      keys.add("clip");
      if (node.type === "Seek") keys.add("time");
    }
  } else if (node.kind === "pure") {
    if (node.type === "GetVar") keys.add("name");
    else if (node.type === "Literal") keys.add("value");
    else if (node.type === "Compare") keys.add("op");
    else if (node.type === "GetProperty") {
      keys.add("layer");
      keys.add("path");
    }
  }
  return Array.from(keys);
}

function parseParamInput(raw: string, previous: PropValue | undefined): PropValue {
  if (typeof previous === "number") {
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  }
  if (typeof previous === "boolean") {
    return raw === "true";
  }
  if (raw === "true") return true;
  if (raw === "false") return false;
  if (raw.trim() !== "" && !Number.isNaN(Number(raw)) && !/^0\d+/.test(raw.trim())) {
    return Number(raw);
  }
  return raw;
}

export const BlueprintFlowView: React.FC<BlueprintFlowViewProps> = ({
  graph,
  layers,
  focusedNodeId = null,
  onSelectNode,
  onMutateGraph,
}) => {
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(focusedNodeId);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pendingPin, setPendingPin] = useState<PendingPin | null>(null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addCategory, setAddCategory] = useState<NodeKind>("action");
  const [nodeFilter, setNodeFilter] = useState("");
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [newVarName, setNewVarName] = useState("");
  const [newVarType, setNewVarType] = useState<DataType>("number");
  const [newVarDefault, setNewVarDefault] = useState("0");
  const [newEventName, setNewEventName] = useState("");

  const dragRef = useRef<DragState | null>(null);

  const commitGraph = useCallback(
    (label: string, updater: (prev: InteractionGraph) => InteractionGraph) => {
      if (onMutateGraph) {
        onMutateGraph(label, updater);
      } else {
        updateGraph(graph.id, updater, label);
      }
    },
    [graph.id, onMutateGraph],
  );

  const activeNodeId =
    selectedNodeId && graph.nodes.some((n) => n.id === selectedNodeId)
      ? selectedNodeId
      : focusedNodeId && graph.nodes.some((n) => n.id === focusedNodeId)
        ? focusedNodeId
        : null;
  const selectedNode = useMemo(
    () => graph.nodes.find((n) => n.id === activeNodeId) ?? null,
    [graph.nodes, activeNodeId],
  );
  const selectedWire = useMemo(
    () => graph.wires.find((w) => w.id === selectedWireId) ?? null,
    [graph.wires, selectedWireId],
  );

  const nodeIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    graph.nodes.forEach((n, idx) => map.set(n.id, idx));
    return map;
  }, [graph.nodes]);

  const canvasBounds = useMemo(() => {
    let maxX = CANVAS_MIN_W;
    let maxY = CANVAS_MIN_H;
    graph.nodes.forEach((node, idx) => {
      const [x, y] = getNodePos(node, idx, dragState);
      const { inPins, outPins } = splitPins(node.pins);
      const rows = Math.max(inPins.length, outPins.length, 1);
      const h = PIN_START_Y + rows * PIN_ROW_H + NODE_BOTTOM_PAD;
      maxX = Math.max(maxX, x + NODE_WIDTH + 160);
      maxY = Math.max(maxY, y + h + 160);
    });
    return { width: maxX, height: maxY };
  }, [graph.nodes, dragState]);

  const layerOptions = useMemo(() => {
    const list = Object.values(layers).map((l) => ({
      value: l.id,
      label: l.name ? `${l.name} (${l.id})` : l.id,
    }));
    return [
      { value: "self", label: "self (owner layer)" },
      { value: "parent", label: "parent" },
      ...list,
    ];
  }, [layers]);

  const handleSelectNode = useCallback(
    (nodeId: string | null) => {
      setSelectedNodeId(nodeId);
      setSelectedWireId(null);
      onSelectNode?.(nodeId);
    },
    [onSelectNode],
  );

  const handleAddNode = (kind: NodeKind, type: string) => {
    const takenIds = new Set(graph.nodes.map((n) => n.id));
    const nodeId = makeUniqueIdent(`${kind}_${type.toLowerCase()}`, takenIds);
    const { params, extraVar, extraEvent } = defaultParamsForNewNode(kind, type, graph);
    const count = graph.nodes.length;
    const pos: [number, number] = [80 + (count % 4) * 260, 80 + Math.floor(count / 4) * 180];
    const newNode: GraphNode = {
      id: nodeId,
      kind,
      type: type as GraphNode["type"],
      params,
      pins: defaultPinsForNode(kind, type),
      position: pos,
    } as GraphNode;

    commitGraph(`Add ${KIND_META[kind].label}.${type} node`, (prev) => ({
      ...prev,
      variables: extraVar ? [...prev.variables, extraVar] : prev.variables,
      customEvents: extraEvent ? [...prev.customEvents, extraEvent] : prev.customEvents,
      nodes: [...prev.nodes, newNode],
    }));

    setAddMenuOpen(false);
    setNodeFilter("");
    handleSelectNode(nodeId);
  };

  const handleDeleteNode = (nodeId: string) => {
    commitGraph("Delete node", (prev) => ({
      ...prev,
      nodes: prev.nodes.filter((n) => n.id !== nodeId),
      wires: prev.wires.filter((w) => w.from.node !== nodeId && w.to.node !== nodeId),
    }));
    if (activeNodeId === nodeId) handleSelectNode(null);
    if (pendingPin?.nodeId === nodeId) setPendingPin(null);
  };

  const handleDeleteWire = (wireId: string) => {
    commitGraph("Delete wire", (prev) => ({
      ...prev,
      wires: prev.wires.filter((w) => w.id !== wireId),
    }));
    if (selectedWireId === wireId) setSelectedWireId(null);
  };

  const handlePinClick = (e: React.MouseEvent, nodeId: string, pin: GraphPin) => {
    e.stopPropagation();
    if (!pendingPin) {
      setPendingPin({ nodeId, pin });
      return;
    }
    if (pendingPin.nodeId === nodeId && pendingPin.pin.id === pin.id) {
      setPendingPin(null);
      return;
    }
    const check = canConnectPins(graph, pendingPin, { nodeId, pin });
    if (!check.ok) {
      // Allow switching source pin to the newly clicked pin if invalid pair
      setPendingPin({ nodeId, pin });
      return;
    }

    commitGraph("Connect wire", (prev) => {
      const takenWires = new Set(prev.wires.map((w) => w.id));
      const wireId = makeUniqueIdent(`w_${check.from.node}_${check.to.node}`, takenWires);
      // Enforce single wire per exec output or data input cleanly
      const filteredWires = prev.wires.filter((w) => {
        if (check.kind === "exec" && w.from.node === check.from.node && w.from.pin === check.from.pin) {
          return false;
        }
        if (check.kind === "data" && w.to.node === check.to.node && w.to.pin === check.to.pin) {
          return false;
        }
        return true;
      });
      return {
        ...prev,
        wires: [
          ...filteredWires,
          {
            id: wireId,
            from: check.from,
            to: check.to,
          },
        ],
      };
    });
    setPendingPin(null);
  };

  const handleNodePointerDown = (e: React.PointerEvent, node: GraphNode, index: number) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    e.stopPropagation();
    handleSelectNode(node.id);
    const [origX, origY] = getNodePos(node, index, null);
    const nextDrag: DragState = {
      nodeId: node.id,
      startX: e.clientX,
      startY: e.clientY,
      origX,
      origY,
      dx: 0,
      dy: 0,
    };
    dragRef.current = nextDrag;
    setDragState(nextDrag);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handleNodePointerMove = (e: React.PointerEvent) => {
    const cur = dragRef.current;
    if (!cur) return;
    const dx = e.clientX - cur.startX;
    const dy = e.clientY - cur.startY;
    const next = { ...cur, dx, dy };
    dragRef.current = next;
    setDragState(next);
  };

  const handleNodePointerUp = (e: React.PointerEvent) => {
    const cur = dragRef.current;
    if (!cur) return;
    dragRef.current = null;
    setDragState(null);
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture was already released
    }
    if (Math.abs(cur.dx) >= 2 || Math.abs(cur.dy) >= 2) {
      const nextX = Math.max(16, Math.round(cur.origX + cur.dx));
      const nextY = Math.max(16, Math.round(cur.origY + cur.dy));
      commitGraph("Move node", (prev) => ({
        ...prev,
        nodes: prev.nodes.map((n) => (n.id === cur.nodeId ? { ...n, position: [nextX, nextY] } : n)),
      }));
    }
  };

  const handleUpdateParam = (nodeId: string, key: string, value: PropValue) => {
    commitGraph(`Update ${key}`, (prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) =>
        n.id === nodeId
          ? {
              ...n,
              params: {
                ...n.params,
                [key]: value,
              },
            }
          : n,
      ),
    }));
  };

  const handleAddVariable = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newVarName.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(clean)) return;
    if (graph.variables.some((v) => v.name === clean)) return;

    let parsedDefault: PropValue = newVarDefault;
    if (newVarType === "number") {
      const n = Number(newVarDefault);
      parsedDefault = Number.isFinite(n) ? n : 0;
    } else if (newVarType === "bool") {
      parsedDefault = newVarDefault === "true";
    }

    commitGraph("Add variable", (prev) => ({
      ...prev,
      variables: [
        ...prev.variables,
        {
          name: clean,
          type: newVarType,
          default: parsedDefault,
        },
      ],
    }));
    setNewVarName("");
    setNewVarDefault(newVarType === "number" ? "0" : newVarType === "bool" ? "false" : "");
  };

  const handleDeleteVariable = (name: string) => {
    const referenced = graph.nodes.some(
      (n) => ["VarChanged", "SetVar", "GetVar"].includes(n.type) && n.params.name === name,
    );
    if (referenced) return;
    commitGraph("Remove variable", (prev) => ({
      ...prev,
      variables: prev.variables.filter((v) => v.name !== name),
    }));
  };

  const handleAddCustomEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newEventName.trim();
    if (!/^[A-Za-z_][A-Za-z0-9_-]*$/.test(clean)) return;
    if (graph.customEvents.some((ev) => ev.name === clean)) return;

    commitGraph("Add custom event", (prev) => ({
      ...prev,
      customEvents: [...prev.customEvents, { name: clean }],
    }));
    setNewEventName("");
  };

  const handleDeleteCustomEvent = (name: string) => {
    const referenced = graph.nodes.some(
      (n) => ((n.kind === "event" && n.type === "Custom") || (n.kind === "action" && n.type === "Emit")) && n.params.name === name,
    );
    if (referenced) return;
    commitGraph("Remove custom event", (prev) => ({
      ...prev,
      customEvents: prev.customEvents.filter((ev) => ev.name !== name),
    }));
  };

  const activeCategoryTypes = useMemo(() => {
    const cat = NODE_CATEGORIES.find((c) => c.kind === addCategory) ?? NODE_CATEGORIES[0];
    const q = nodeFilter.trim().toLowerCase();
    if (!q) return cat.types;
    return cat.types.filter((t) => t.toLowerCase().includes(q));
  }, [addCategory, nodeFilter]);

  return (
    <div className="ll:flex ll:flex-1 ll:min-h-0 ll:w-full ll:bg-surface-canvas">
      {/* Main Visual Canvas Column */}
      <div className="ll:flex ll:flex-col ll:flex-1 ll:min-w-0 ll:min-h-0">
        {/* Flow Toolbar */}
        <div className="ll:relative ll:shrink-0 ll:flex ll:items-center ll:justify-between ll:gap-2 ll:px-3 ll:py-1.5 ll:bg-surface-panel ll:border-b ll:border-border">
          <div className="ll:flex ll:items-center ll:gap-2 ll:flex-wrap">
            <Button
              size="sm"
              variant={addMenuOpen ? "strong" : "default"}
              leftIcon={<Icon icon={Plus} size={14} />}
              onClick={() => setAddMenuOpen((v) => !v)}
              aria-expanded={addMenuOpen}
              data-testid="logic-add-node-btn"
            >
              Add Node
            </Button>

            {(["event", "flow", "action", "pure"] as const).map((kind) => (
              <span
                key={kind}
                className="ll:inline-flex ll:items-center ll:gap-1.5 ll:px-2 ll:py-0.5 ll:rounded-xs ll:border ll:border-border ll:bg-surface-bar ll:font-sans ll:text-micro ll:text-secondary"
              >
                <span className={`ll:w-2 ll:h-2 ll:rounded-xs ${KIND_META[kind].dotClass}`} />
                {KIND_META[kind].label}
              </span>
            ))}
          </div>

          <div className="ll:flex ll:items-center ll:gap-2">
            {pendingPin && (
              <div className="ll:flex ll:items-center ll:gap-2 ll:px-2 ll:py-0.5 ll:rounded-sm ll:bg-surface-bar ll:border ll:border-border ll:text-micro ll:text-primary">
                <Icon icon={Link2} size={12} />
                <span className="ll:font-mono">
                  {pendingPin.nodeId}.{pendingPin.pin.id}
                </span>
                <button
                  type="button"
                  onClick={() => setPendingPin(null)}
                  aria-label="Cancel pin connection"
                  className="ll:inline-flex ll:items-center ll:justify-center ll:w-5 ll:h-5 ll:rounded-xs ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:cursor-pointer"
                >
                  <Icon icon={X} size={12} />
                </button>
              </div>
            )}

            {selectedWire && (
              <Button
                size="sm"
                variant="default"
                leftIcon={<Icon icon={Trash2} size={14} />}
                onClick={() => handleDeleteWire(selectedWire.id)}
                data-testid="logic-delete-wire-btn"
              >
                Delete Wire
              </Button>
            )}

            {selectedNode && (
              <Button
                size="sm"
                variant="default"
                leftIcon={<Icon icon={Trash2} size={14} />}
                onClick={() => handleDeleteNode(selectedNode.id)}
                data-testid="logic-delete-node-btn"
              >
                Delete Node
              </Button>
            )}
          </div>

          {/* Categorized + Add Node Menu */}
          {addMenuOpen && (
            <div
              role="dialog"
              aria-label="Add node palette"
              data-testid="logic-add-node-menu"
              className="ll:absolute ll:left-3 ll:top-10 ll:z-30 ll:w-80 ll:bg-surface-panel ll:border ll:border-border ll:rounded-md ll:shadow-soft ll:p-2 ll:flex ll:flex-col ll:gap-2"
            >
              <div className="ll:flex ll:items-center ll:gap-1">
                {NODE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.kind}
                    type="button"
                    onClick={() => setAddCategory(cat.kind)}
                    className={`ll:flex-1 ll:h-7 ll:px-2 ll:rounded-sm ll:font-sans ll:text-small ll:font-medium ll:border ll:cursor-pointer ll:focus-visible:outline-2 ll:focus-visible:outline-primary ${
                      addCategory === cat.kind
                        ? "ll:bg-control-primary ll:text-control-primary-fg ll:border-primary"
                        : "ll:bg-surface-bar ll:text-secondary ll:border-border ll:hover:bg-surface-hover"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
              <TextField
                size="sm"
                placeholder={`Filter ${KIND_META[addCategory].label} nodes...`}
                value={nodeFilter}
                onChange={(e) => setNodeFilter(e.target.value)}
                aria-label="Filter node types"
              />
              <div className="ll:max-h-56 ll:overflow-y-auto ll:grid ll:grid-cols-2 ll:gap-1">
                {activeCategoryTypes.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleAddNode(addCategory, type)}
                    className="ll:h-7 ll:px-2 ll:rounded-sm ll:text-left ll:font-mono ll:text-micro ll:text-primary ll:bg-surface-bar ll:border ll:border-border ll:hover:bg-surface-hover ll:cursor-pointer ll:truncate ll:focus-visible:outline-2 ll:focus-visible:outline-primary"
                  >
                    {type}
                  </button>
                ))}
                {activeCategoryTypes.length === 0 && (
                  <span className="ll:col-span-2 ll:py-3 ll:text-center ll:text-small ll:text-muted">
                    No matching nodes
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Scrollable Graph Canvas */}
        <div
          className="ll:relative ll:flex-1 ll:overflow-auto ll:bg-surface-canvas"
          onClick={() => {
            handleSelectNode(null);
            setPendingPin(null);
            setAddMenuOpen(false);
          }}
          data-testid="blueprint-flow-canvas"
        >
          <div
            className="ll:relative"
            style={{ width: canvasBounds.width, height: canvasBounds.height }}
          >
            {/* Empty Graph State */}
            {graph.nodes.length === 0 && (
              <div className="ll:absolute ll:inset-0 ll:flex ll:flex-col ll:items-center ll:justify-center ll:gap-2 ll:text-center ll:pointer-events-none">
                <p className="ll:font-sans ll:text-body ll:font-medium ll:text-primary ll:m-0">
                  This interaction graph has no nodes yet
                </p>
                <p className="ll:font-sans ll:text-small ll:text-muted ll:m-0">
                  Use Add Node above or switch to .nls view to author interaction logic.
                </p>
              </div>
            )}

            {/* SVG Wires */}
            <svg
              width={canvasBounds.width}
              height={canvasBounds.height}
              className="ll:absolute ll:inset-0 ll:pointer-events-none"
              aria-hidden="true"
            >
              {graph.wires.map((wire: GraphWire) => {
                const fromIdx = nodeIndexMap.get(wire.from.node);
                const toIdx = nodeIndexMap.get(wire.to.node);
                if (fromIdx === undefined || toIdx === undefined) return null;
                const fromNode = graph.nodes[fromIdx];
                const toNode = graph.nodes[toIdx];
                const p1 = pinPoint(fromNode, fromIdx, wire.from.pin, dragState);
                const p2 = pinPoint(toNode, toIdx, wire.to.pin, dragState);
                if (!p1 || !p2) return null;

                const outPin = fromNode.pins.find((p) => p.id === wire.from.pin);
                const isExec = outPin?.kind === "exec";
                const isSelected = selectedWireId === wire.id;
                const dx = Math.max(48, Math.abs(p2.x - p1.x) * 0.5);
                const d = `M ${p1.x} ${p1.y} C ${p1.x + dx} ${p1.y}, ${p2.x - dx} ${p2.y}, ${p2.x} ${p2.y}`;
                const stroke = isSelected
                  ? "var(--ll-text-primary)"
                  : isExec
                    ? "var(--ll-text-secondary)"
                    : "var(--ll-label-1)";

                return (
                  <g key={wire.id}>
                    {/* Wide invisible hit target for easy wire selection */}
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      className="ll:pointer-events-auto ll:cursor-pointer"
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setSelectedNodeId(null);
                        setSelectedWireId(wire.id);
                      }}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke={stroke}
                      strokeWidth={isSelected ? 3 : isExec ? 2 : 1.75}
                      strokeDasharray={isExec ? undefined : "4 3"}
                    />
                  </g>
                );
              })}
            </svg>

            {/* Draggable Node Cards */}
            {graph.nodes.map((node, index) => {
              const [nx, ny] = getNodePos(node, index, dragState);
              const { inPins, outPins } = splitPins(node.pins);
              const rowCount = Math.max(inPins.length, outPins.length, 1);
              const meta = KIND_META[node.kind];
              const isSelected = activeNodeId === node.id;

              return (
                <div
                  key={node.id}
                  role="group"
                  aria-label={`${meta.label} ${node.type} (${node.id})`}
                  data-testid={`bp-node-${node.id}`}
                  onPointerDown={(e) => handleNodePointerDown(e, node, index)}
                  onPointerMove={handleNodePointerMove}
                  onPointerUp={handleNodePointerUp}
                  onClick={(e) => e.stopPropagation()}
                  style={{ left: nx, top: ny, width: NODE_WIDTH }}
                  className={`ll:absolute ll:bg-surface-panel ll:rounded-md ll:border ll:shadow-soft ll:select-none ll:cursor-grab ll:active:cursor-grabbing ${
                    isSelected ? "ll:border-primary ll:ring-1 ll:ring-primary" : "ll:border-border"
                  }`}
                >
                  {/* Node Header */}
                  <div
                    className={`ll:flex ll:items-center ll:justify-between ll:gap-2 ll:px-2.5 ll:border-b ll:border-border ll:rounded-t-md ${meta.headerClass}`}
                    style={{ height: NODE_HEADER_H }}
                  >
                    <div className="ll:flex ll:items-center ll:gap-1.5 ll:min-w-0">
                      <span className={`ll:w-2 ll:h-2 ll:rounded-xs ll:shrink-0 ${meta.dotClass}`} />
                      <span className="ll:font-sans ll:text-small ll:font-semibold ll:truncate">
                        {node.type}
                      </span>
                    </div>
                    <span className="ll:font-mono ll:text-nano ll:text-secondary ll:truncate">
                      {node.id}
                    </span>
                  </div>

                  {/* Pin Rows */}
                  <div className="ll:py-1">
                    {Array.from({ length: rowCount }).map((_, rowIdx) => {
                      const inPin = inPins[rowIdx];
                      const outPin = outPins[rowIdx];
                      return (
                        <div
                          key={rowIdx}
                          className="ll:flex ll:items-center ll:justify-between ll:px-1.5"
                          style={{ height: PIN_ROW_H }}
                        >
                          {/* Input Pin */}
                          <div className="ll:flex ll:items-center ll:gap-1.5 ll:min-w-0">
                            {inPin && (() => {
                              const isPending =
                                pendingPin?.nodeId === node.id && pendingPin.pin.id === inPin.id;
                              const isCompatible =
                                pendingPin !== null &&
                                canConnectPins(graph, pendingPin, { nodeId: node.id, pin: inPin }).ok;
                              return (
                                <button
                                  type="button"
                                  data-testid={`pin-${node.id}-${inPin.id}`}
                                  aria-label={`Input pin ${inPin.id} (${inPin.kind}) on ${node.id}`}
                                  onClick={(e) => handlePinClick(e, node.id, inPin)}
                                  className={`ll:inline-flex ll:items-center ll:gap-1.5 ll:bg-transparent ll:border-0 ll:p-0 ll:cursor-pointer ll:outline-none ll:focus-visible:ring-1 ll:focus-visible:ring-primary ll:rounded-xs ${
                                    pendingPin && !isPending && !isCompatible ? "ll:opacity-40" : ""
                                  }`}
                                >
                                  <span
                                    className={`ll:w-2.5 ll:h-2.5 ll:rounded-xs ll:border ll:shrink-0 ${
                                      isPending
                                        ? "ll:bg-control-primary ll:border-primary"
                                        : isCompatible
                                          ? "ll:bg-label-2-tint ll:border-primary"
                                          : inPin.kind === "exec"
                                            ? "ll:bg-surface-bar ll:border-primary"
                                            : "ll:bg-label-1-tint ll:border-border"
                                    }`}
                                  />
                                  <span className="ll:font-mono ll:text-nano ll:text-secondary ll:truncate">
                                    {inPin.id}
                                  </span>
                                </button>
                              );
                            })()}
                          </div>

                          {/* Output Pin */}
                          <div className="ll:flex ll:items-center ll:gap-1.5 ll:min-w-0 ll:justify-end">
                            {outPin && (() => {
                              const isPending =
                                pendingPin?.nodeId === node.id && pendingPin.pin.id === outPin.id;
                              const isCompatible =
                                pendingPin !== null &&
                                canConnectPins(graph, pendingPin, { nodeId: node.id, pin: outPin }).ok;
                              return (
                                <button
                                  type="button"
                                  data-testid={`pin-${node.id}-${outPin.id}`}
                                  aria-label={`Output pin ${outPin.id} (${outPin.kind}) on ${node.id}`}
                                  onClick={(e) => handlePinClick(e, node.id, outPin)}
                                  className={`ll:inline-flex ll:items-center ll:gap-1.5 ll:bg-transparent ll:border-0 ll:p-0 ll:cursor-pointer ll:outline-none ll:focus-visible:ring-1 ll:focus-visible:ring-primary ll:rounded-xs ${
                                    pendingPin && !isPending && !isCompatible ? "ll:opacity-40" : ""
                                  }`}
                                >
                                  <span className="ll:font-mono ll:text-nano ll:text-secondary ll:truncate">
                                    {outPin.id}
                                  </span>
                                  <span
                                    className={`ll:w-2.5 ll:h-2.5 ll:rounded-xs ll:border ll:shrink-0 ${
                                      isPending
                                        ? "ll:bg-control-primary ll:border-primary"
                                        : isCompatible
                                          ? "ll:bg-label-2-tint ll:border-primary"
                                          : outPin.kind === "exec"
                                            ? "ll:bg-surface-bar ll:border-primary"
                                            : "ll:bg-label-1-tint ll:border-border"
                                    }`}
                                  />
                                </button>
                              );
                            })()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Sub-Pane: Node / Wire / Variables / Custom Events Inspector */}
      <aside
        aria-label="Graph properties inspector"
        className="ll:w-72 ll:shrink-0 ll:border-l ll:border-border ll:bg-surface-panel ll:flex ll:flex-col ll:overflow-y-auto"
      >
        {/* Selected Wire */}
        {selectedWire && (
          <section className="ll:p-3 ll:border-b ll:border-border ll:flex ll:flex-col ll:gap-2">
            <div className="ll:flex ll:items-center ll:justify-between">
              <h3 className="ll:font-sans ll:text-small ll:font-semibold ll:text-primary ll:m-0">
                Selected Wire
              </h3>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleDeleteWire(selectedWire.id)}
                leftIcon={<Icon icon={Unlink} size={13} />}
              >
                Unlink
              </Button>
            </div>
            <div className="ll:font-mono ll:text-micro ll:text-secondary ll:bg-surface-bar ll:border ll:border-border ll:rounded-sm ll:p-2">
              {selectedWire.from.node}.{selectedWire.from.pin} -&gt; {selectedWire.to.node}.{selectedWire.to.pin}
            </div>
          </section>
        )}

        {/* Selected Node Params */}
        <section className="ll:p-3 ll:border-b ll:border-border ll:flex ll:flex-col ll:gap-2.5">
          <div className="ll:flex ll:items-center ll:justify-between">
            <h3 className="ll:font-sans ll:text-small ll:font-semibold ll:text-primary ll:m-0">
              {selectedNode ? `${KIND_META[selectedNode.kind].label}.${selectedNode.type}` : "Node Inspector"}
            </h3>
            {selectedNode && (
              <button
                type="button"
                aria-label={`Delete node ${selectedNode.id}`}
                onClick={() => handleDeleteNode(selectedNode.id)}
                className="ll:w-6 ll:h-6 ll:grid ll:place-items-center ll:rounded-sm ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:hover:bg-surface-hover ll:cursor-pointer"
              >
                <Icon icon={Trash2} size={14} />
              </button>
            )}
          </div>

          {!selectedNode ? (
            <p className="ll:font-sans ll:text-small ll:text-muted ll:m-0">
              Click a node to edit its parameters or click pins to wire connections.
            </p>
          ) : (
            <div className="ll:flex ll:flex-col ll:gap-2">
              <div className="ll:text-micro ll:font-mono ll:text-muted">ID: {selectedNode.id}</div>

              {editableParamKeysForNode(selectedNode).map((paramKey) => {
                const rawVal = selectedNode.params[paramKey];
                const isLayerParam = (LAYER_PARAMS as readonly string[]).includes(paramKey);
                const isVarName =
                  paramKey === "name" && ["VarChanged", "SetVar", "GetVar"].includes(selectedNode.type);
                const isEventName =
                  paramKey === "name" &&
                  ((selectedNode.kind === "event" && selectedNode.type === "Custom") ||
                    (selectedNode.kind === "action" && selectedNode.type === "Emit"));

                if (isLayerParam) {
                  const strVal = typeof rawVal === "string" ? rawVal : "self";
                  const inOptions = layerOptions.some((o) => o.value === strVal);
                  const opts = inOptions
                    ? layerOptions
                    : [{ value: strVal, label: strVal }, ...layerOptions];
                  return (
                    <div key={paramKey} className="ll:flex ll:flex-col ll:gap-1">
                      <label className="ll:font-sans ll:text-micro ll:text-secondary">{paramKey}</label>
                      <Select
                        aria-label={`Param ${paramKey}`}
                        size="sm"
                        width="100%"
                        options={opts}
                        value={strVal}
                        onChange={(val) => handleUpdateParam(selectedNode.id, paramKey, val)}
                      />
                    </div>
                  );
                }

                if (isVarName && graph.variables.length > 0) {
                  const strVal = typeof rawVal === "string" ? rawVal : graph.variables[0].name;
                  return (
                    <div key={paramKey} className="ll:flex ll:flex-col ll:gap-1">
                      <label className="ll:font-sans ll:text-micro ll:text-secondary">variable</label>
                      <Select
                        aria-label="Variable name"
                        size="sm"
                        width="100%"
                        options={graph.variables.map((v) => ({ value: v.name, label: `${v.name} (${v.type})` }))}
                        value={strVal}
                        onChange={(val) => handleUpdateParam(selectedNode.id, paramKey, val)}
                      />
                    </div>
                  );
                }

                if (isEventName && graph.customEvents.length > 0) {
                  const strVal = typeof rawVal === "string" ? rawVal : graph.customEvents[0].name;
                  return (
                    <div key={paramKey} className="ll:flex ll:flex-col ll:gap-1">
                      <label className="ll:font-sans ll:text-micro ll:text-secondary">event</label>
                      <Select
                        aria-label="Custom event name"
                        size="sm"
                        width="100%"
                        options={graph.customEvents.map((ev) => ({ value: ev.name, label: ev.name }))}
                        value={strVal}
                        onChange={(val) => handleUpdateParam(selectedNode.id, paramKey, val)}
                      />
                    </div>
                  );
                }

                const displayVal = rawVal === undefined ? "" : String(rawVal);
                return (
                  <div key={paramKey} className="ll:flex ll:flex-col ll:gap-1">
                    <label className="ll:font-sans ll:text-micro ll:text-secondary">{paramKey}</label>
                    <TextField
                      size="sm"
                      mono
                      aria-label={`Param ${paramKey}`}
                      value={displayVal}
                      onChange={(e) =>
                        handleUpdateParam(
                          selectedNode.id,
                          paramKey,
                          parseParamInput(e.target.value, rawVal),
                        )
                      }
                    />
                  </div>
                );
              })}

              {/* Connected wires for this node */}
              {graph.wires.some((w) => w.from.node === selectedNode.id || w.to.node === selectedNode.id) && (
                <div className="ll:pt-1 ll:flex ll:flex-col ll:gap-1">
                  <span className="ll:font-sans ll:text-micro ll:text-secondary">Connections</span>
                  {graph.wires
                    .filter((w) => w.from.node === selectedNode.id || w.to.node === selectedNode.id)
                    .map((w) => (
                      <div
                        key={w.id}
                        className="ll:flex ll:items-center ll:justify-between ll:gap-1 ll:px-2 ll:py-1 ll:rounded-sm ll:bg-surface-bar ll:border ll:border-border"
                      >
                        <span className="ll:font-mono ll:text-nano ll:text-primary ll:truncate">
                          {w.from.node}.{w.from.pin} -&gt; {w.to.node}.{w.to.pin}
                        </span>
                        <button
                          type="button"
                          aria-label={`Remove wire ${w.id}`}
                          onClick={() => handleDeleteWire(w.id)}
                          className="ll:w-5 ll:h-5 ll:grid ll:place-items-center ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:cursor-pointer"
                        >
                          <Icon icon={X} size={12} />
                        </button>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Variables Section */}
        <section className="ll:p-3 ll:border-b ll:border-border ll:flex ll:flex-col ll:gap-2">
          <h3 className="ll:font-sans ll:text-small ll:font-semibold ll:text-primary ll:m-0">
            Variables ({graph.variables.length})
          </h3>
          {graph.variables.map((v) => (
            <div
              key={v.name}
              className="ll:flex ll:items-center ll:justify-between ll:gap-2 ll:px-2 ll:py-1 ll:rounded-sm ll:bg-surface-bar ll:border ll:border-border"
            >
              <div className="ll:flex ll:flex-col ll:min-w-0">
                <span className="ll:font-mono ll:text-micro ll:text-primary ll:truncate">
                  {v.name} : {v.type}
                </span>
                <span className="ll:font-mono ll:text-nano ll:text-muted ll:truncate">
                  = {JSON.stringify(v.default)}
                </span>
              </div>
              <button
                type="button"
                aria-label={`Delete variable ${v.name}`}
                onClick={() => handleDeleteVariable(v.name)}
                className="ll:w-5 ll:h-5 ll:grid ll:place-items-center ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:cursor-pointer"
              >
                <Icon icon={Trash2} size={12} />
              </button>
            </div>
          ))}
          <form onSubmit={handleAddVariable} className="ll:flex ll:flex-col ll:gap-1.5 ll:pt-1">
            <TextField
              size="sm"
              mono
              placeholder="var_name"
              aria-label="New variable name"
              value={newVarName}
              onChange={(e) => setNewVarName(e.target.value)}
            />
            <div className="ll:flex ll:items-center ll:gap-1.5">
              <Select
                size="sm"
                aria-label="New variable type"
                options={VAR_TYPES.filter((t) => (DATA_TYPES as readonly string[]).includes(t)).map((t) => ({
                  value: t,
                  label: t,
                }))}
                value={newVarType}
                onChange={(val) => setNewVarType(val as DataType)}
                width="100%"
              />
              <TextField
                size="sm"
                mono
                placeholder="default"
                aria-label="New variable default"
                value={newVarDefault}
                onChange={(e) => setNewVarDefault(e.target.value)}
              />
            </div>
            <Button type="submit" size="sm" variant="default" leftIcon={<Icon icon={Plus} size={12} />}>
              Add Variable
            </Button>
          </form>
        </section>

        {/* Custom Events Section */}
        <section className="ll:p-3 ll:flex ll:flex-col ll:gap-2">
          <h3 className="ll:font-sans ll:text-small ll:font-semibold ll:text-primary ll:m-0">
            Custom Events ({graph.customEvents.length})
          </h3>
          {graph.customEvents.map((ev) => (
            <div
              key={ev.name}
              className="ll:flex ll:items-center ll:justify-between ll:gap-2 ll:px-2 ll:py-1 ll:rounded-sm ll:bg-surface-bar ll:border ll:border-border"
            >
              <span className="ll:font-mono ll:text-micro ll:text-primary ll:truncate">{ev.name}</span>
              <button
                type="button"
                aria-label={`Delete custom event ${ev.name}`}
                onClick={() => handleDeleteCustomEvent(ev.name)}
                className="ll:w-5 ll:h-5 ll:grid ll:place-items-center ll:bg-transparent ll:border-0 ll:text-muted ll:hover:text-primary ll:cursor-pointer"
              >
                <Icon icon={Trash2} size={12} />
              </button>
            </div>
          ))}
          <form onSubmit={handleAddCustomEvent} className="ll:flex ll:items-center ll:gap-1.5 ll:pt-1">
            <TextField
              size="sm"
              mono
              placeholder="event_name"
              aria-label="New custom event name"
              value={newEventName}
              onChange={(e) => setNewEventName(e.target.value)}
            />
            <Button type="submit" size="sm" variant="default" leftIcon={<Icon icon={Plus} size={12} />}>
              Add
            </Button>
          </form>
        </section>
      </aside>
    </div>
  );
};
