/**
 * ============================================================================
 * INTERACTION GRAPH <-> NODESCRIPT (.nls v2.0) LOSSLESS ADAPTER
 * ============================================================================
 * Bridges canonical MDM `InteractionGraph` (`src/core/document/graph.ts`)
 * with human-readable, deterministic NodeScript `.nls` v2.0 textual IR,
 * schema/document validation diagnostics, and legacy `BlueprintGraph` interop.
 * ============================================================================
 */

import { z } from "zod";
import {
  DATA_TYPES,
  GRAPH_ACTIONS,
  GRAPH_EVENTS,
  GRAPH_FLOW,
  GRAPH_PURE,
  InteractionGraphSchema,
  LAYER_PARAMS,
  NODE_TYPES,
  type GraphNode,
  type InteractionGraph,
  type NodeKind,
} from "@/core/document/graph";
import type { PropValue } from "@/core/document/registry";
import type { MotionDocument } from "@/core/document/schema";
import type {
  BlueprintGraph,
  BlueprintNodeInstance,
  BlueprintVariable,
  BlueprintWire,
} from "@/core/ast/ASTManager";
import type { PinDataType } from "@/core/types/node-registry";
import type { LanguageDiagnostic, Position, Range } from "./language-server-types";

export type DataType = (typeof DATA_TYPES)[number];
export type GraphPin = GraphNode["pins"][number];
export type GraphVariable = InteractionGraph["variables"][number];
export type GraphWire = InteractionGraph["wires"][number];

const IDENT_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

const execIn = (id = "in"): GraphPin => ({ id, direction: "in", kind: "exec" });
const execOut = (id = "out"): GraphPin => ({ id, direction: "out", kind: "exec" });
const dataIn = (id: string, dataType: DataType, def?: PropValue): GraphPin =>
  def !== undefined
    ? { id, direction: "in", kind: "data", dataType, default: def }
    : { id, direction: "in", kind: "data", dataType };
const dataOut = (id: string, dataType: DataType): GraphPin => ({
  id,
  direction: "out",
  kind: "data",
  dataType,
});

const EVENT_PINS: Record<(typeof GRAPH_EVENTS)[number], readonly GraphPin[]> = {
  PointerEnter: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  PointerLeave: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  PointerDown: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  PointerUp: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  Click: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  DoubleClick: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  LongPress: [execOut(), dataOut("target", "layer"), dataOut("x", "number"), dataOut("y", "number")],
  HoverStart: [execOut(), dataOut("target", "layer")],
  HoverEnd: [execOut(), dataOut("target", "layer")],
  Focus: [execOut(), dataOut("target", "layer")],
  Blur: [execOut(), dataOut("target", "layer")],
  Key: [execOut(), dataOut("key", "string"), dataOut("down", "bool"), dataOut("target", "layer")],
  ViewEnter: [execOut(), dataOut("target", "layer"), dataOut("progress", "number")],
  ViewLeave: [execOut(), dataOut("target", "layer"), dataOut("progress", "number")],
  ScrollCross: [execOut(), dataOut("target", "layer"), dataOut("direction", "string")],
  Breakpoint: [execOut(), dataOut("breakpoint", "string")],
  Mount: [execOut()],
  Marker: [execOut(), dataOut("marker", "string"), dataOut("time", "number")],
  StateEnter: [execOut(), dataOut("target", "layer"), dataOut("state", "string")],
  StateExit: [execOut(), dataOut("target", "layer"), dataOut("state", "string")],
  VarChanged: [execOut(), dataOut("name", "string"), dataOut("value", "any")],
  SignalCross: [execOut(), dataOut("signal", "string"), dataOut("crossed", "bool")],
  Custom: [execOut(), dataOut("name", "string"), dataOut("payload", "any")],
  Timer: [execOut(), dataOut("elapsed", "number")],
  MediaEnded: [execOut(), dataOut("target", "layer")],
  OverlapBegin: [execOut(), dataOut("self", "layer"), dataOut("other", "layer")],
  OverlapStay: [execOut(), dataOut("self", "layer"), dataOut("other", "layer")],
  OverlapEnd: [execOut(), dataOut("self", "layer"), dataOut("other", "layer")],
  Hit: [execOut(), dataOut("self", "layer"), dataOut("other", "layer"), dataOut("impulse", "number")],
  FieldEnter: [execOut(), dataOut("self", "layer"), dataOut("other", "layer")],
  FieldExit: [execOut(), dataOut("self", "layer"), dataOut("other", "layer")],
  DragStart: [execOut(), dataOut("target", "layer"), dataOut("dx", "number"), dataOut("dy", "number")],
  Drag: [execOut(), dataOut("target", "layer"), dataOut("dx", "number"), dataOut("dy", "number")],
  DragEnd: [execOut(), dataOut("target", "layer"), dataOut("dx", "number"), dataOut("dy", "number")],
};

const ACTION_PINS: Record<(typeof GRAPH_ACTIONS)[number], readonly GraphPin[]> = {
  Play: [execIn(), dataIn("clip", "string"), execOut()],
  Seek: [execIn(), dataIn("clip", "string"), dataIn("time", "number", 0), execOut()],
  Reverse: [execIn(), dataIn("clip", "string"), execOut()],
  SetState: [execIn(), dataIn("layer", "layer"), dataIn("state", "string"), execOut()],
  SetInput: [execIn(), dataIn("layer", "layer"), dataIn("name", "string"), dataIn("value", "any"), execOut()],
  SpringTo: [execIn(), dataIn("layer", "layer"), dataIn("path", "string"), dataIn("value", "any"), execOut()],
  Set: [execIn(), dataIn("layer", "layer"), dataIn("path", "string"), dataIn("value", "any"), execOut()],
  SetUniform: [execIn(), dataIn("layer", "layer"), dataIn("uniform", "string"), dataIn("value", "any"), execOut()],
  Burst: [execIn(), dataIn("layer", "layer"), dataIn("count", "number", 12), execOut()],
  Impulse: [execIn(), dataIn("layer", "layer"), dataIn("vector", "vec2", [0, 0]), execOut()],
  Pause: [execIn(), dataIn("clip", "string"), execOut()],
  Resume: [execIn(), dataIn("clip", "string"), execOut()],
  Show: [execIn(), dataIn("layer", "layer"), execOut()],
  Hide: [execIn(), dataIn("layer", "layer"), execOut()],
  SetVar: [execIn(), dataIn("value", "any"), execOut()],
  Emit: [execIn(), dataIn("payload", "any"), execOut()],
  ScrollTo: [execIn(), dataIn("layer", "layer"), dataIn("offset", "number", 0), execOut()],
  FocusLayer: [execIn(), dataIn("layer", "layer"), execOut()],
  Wait: [execIn(), dataIn("seconds", "number", 0.5), execOut()],
  OpenURL: [execIn(), dataIn("url", "string", ""), execOut()],
  KeepOut: [execIn(), dataIn("layer", "layer"), dataIn("margin", "number", 0), execOut()],
  SpringHome: [execIn(), dataIn("layer", "layer"), execOut()],
  AddForce: [execIn(), dataIn("layer", "layer"), dataIn("force", "vec2", [0, 0]), execOut()],
  AddImpulse: [execIn(), dataIn("layer", "layer"), dataIn("force", "vec2", [0, 0]), execOut()],
  AddSpin: [execIn(), dataIn("layer", "layer"), dataIn("torque", "number", 0), execOut()],
  SetVelocity: [execIn(), dataIn("layer", "layer"), dataIn("velocity", "vec2", [0, 0]), execOut()],
  Explode: [execIn(), dataIn("position", "vec2", [0, 0]), dataIn("radius", "number", 100), dataIn("impulse", "number", 10), execOut()],
  SetBody: [execIn(), dataIn("layer", "layer"), dataIn("mode", "string", "dynamic"), execOut()],
  EnableCollider: [execIn(), dataIn("layer", "layer"), dataIn("enabled", "bool", true), execOut()],
  Spawn: [execIn(), dataIn("layer", "layer"), dataIn("position", "vec2", [0, 0]), execOut(), dataOut("spawned", "layer")],
  Despawn: [execIn(), dataIn("layer", "layer"), execOut()],
  PlaySound: [execIn(), dataIn("sound", "string", ""), execOut()],
  StopSound: [execIn(), dataIn("sound", "string", ""), execOut()],
};

const FLOW_PINS: Record<(typeof GRAPH_FLOW)[number], readonly GraphPin[]> = {
  Branch: [execIn(), dataIn("condition", "bool", false), execOut("then"), execOut("else")],
  Sequence: [execIn(), execOut("then0"), execOut("then1")],
  DoOnce: [execIn(), execIn("reset"), execOut("completed")],
  Gate: [execIn("enter"), execIn("open"), execIn("close"), execIn("toggle"), execOut("exit")],
  FlipFlop: [execIn(), execOut("a"), execOut("b"), dataOut("isA", "bool")],
  ForEach: [execIn(), dataIn("count", "number", 0), execOut("loopBody"), dataOut("index", "number"), execOut("completed")],
};

const PURE_PINS: Record<(typeof GRAPH_PURE)[number], readonly GraphPin[]> = {
  Literal: [dataOut("value", "any")],
  GetVar: [dataOut("value", "any")],
  GetProperty: [dataIn("layer", "layer"), dataIn("path", "string"), dataOut("value", "any")],
  GetAttribute: [dataIn("layer", "layer"), dataIn("name", "string"), dataOut("value", "any")],
  GetContact: [dataOut("other", "layer"), dataOut("point", "vec2"), dataOut("normal", "vec2")],
  Add: [dataIn("a", "number", 0), dataIn("b", "number", 0), dataOut("result", "number")],
  Subtract: [dataIn("a", "number", 0), dataIn("b", "number", 0), dataOut("result", "number")],
  Multiply: [dataIn("a", "number", 0), dataIn("b", "number", 0), dataOut("result", "number")],
  Divide: [dataIn("a", "number", 0), dataIn("b", "number", 1), dataOut("result", "number")],
  Min: [dataIn("a", "number", 0), dataIn("b", "number", 0), dataOut("result", "number")],
  Max: [dataIn("a", "number", 0), dataIn("b", "number", 0), dataOut("result", "number")],
  Clamp: [dataIn("value", "number", 0), dataIn("min", "number", 0), dataIn("max", "number", 1), dataOut("result", "number")],
  RandomRange: [dataIn("min", "number", 0), dataIn("max", "number", 1), dataOut("result", "number")],
  Compare: [dataIn("a", "any"), dataIn("b", "any"), dataOut("result", "bool")],
  And: [dataIn("a", "bool", false), dataIn("b", "bool", false), dataOut("result", "bool")],
  Or: [dataIn("a", "bool", false), dataIn("b", "bool", false), dataOut("result", "bool")],
  Not: [dataIn("value", "bool", false), dataOut("result", "bool")],
};

function clonePin(p: GraphPin): GraphPin {
  return {
    id: p.id,
    direction: p.direction,
    kind: p.kind,
    ...(p.dataType !== undefined ? { dataType: p.dataType } : {}),
    ...(p.default !== undefined ? { default: structuredClone(p.default) } : {}),
  };
}

/**
 * Returns the canonical default pin signature for any `(kind, type)` in
 * `GRAPH_EVENTS`, `GRAPH_ACTIONS`, `GRAPH_FLOW`, and `GRAPH_PURE`.
 */
export function defaultPinsForNode(kind: NodeKind, type: string): GraphPin[] {
  let pins: readonly GraphPin[] | undefined;
  if (kind === "event") pins = EVENT_PINS[type as (typeof GRAPH_EVENTS)[number]];
  else if (kind === "action") pins = ACTION_PINS[type as (typeof GRAPH_ACTIONS)[number]];
  else if (kind === "flow") pins = FLOW_PINS[type as (typeof GRAPH_FLOW)[number]];
  else if (kind === "pure") pins = PURE_PINS[type as (typeof GRAPH_PURE)[number]];
  return pins ? pins.map(clonePin) : [];
}

// ----------------------------------------------------------------------------
// Formatting & Serialization
// ----------------------------------------------------------------------------

const KIND_LABEL: Record<NodeKind, string> = {
  event: "Event",
  action: "Action",
  flow: "Flow",
  pure: "Pure",
};

const LABEL_TO_KIND: Record<string, NodeKind> = {
  event: "event",
  action: "action",
  flow: "flow",
  pure: "pure",
};

function escapeString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t");
}

function formatString(value: string): string {
  return `"${escapeString(value)}"`;
}

function formatIdOrString(value: string): string {
  return IDENT_RE.test(value) ? value : formatString(value);
}

function formatPropValue(value: PropValue): string {
  if (value === null) return "null";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "0";
  if (typeof value === "string") return formatString(value);
  if (Array.isArray(value)) {
    return `[${value.map((v) => formatPropValue(v)).join(", ")}]`;
  }
  const keys = Object.keys(value).sort();
  const entries = keys.map((k) => `${formatIdOrString(k)}: ${formatPropValue(value[k])}`);
  return `{ ${entries.join(", ")} }`;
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

function pinsEqual(a: readonly GraphPin[], b: readonly GraphPin[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const pa = a[i];
    const pb = b[i];
    if (
      pa.id !== pb.id ||
      pa.direction !== pb.direction ||
      pa.kind !== pb.kind ||
      pa.dataType !== pb.dataType ||
      !deepEqual(pa.default, pb.default)
    ) {
      return false;
    }
  }
  return true;
}

function formatPinSpec(pin: GraphPin): string {
  const typePart = pin.kind === "exec" ? "exec" : (pin.dataType ?? "any");
  const base = `${pin.direction}:${pin.id}:${typePart}`;
  return pin.default !== undefined ? `${base}=${formatPropValue(pin.default)}` : base;
}

export interface SerializeInteractionNlsOptions {
  includePositions?: boolean;
  includeHeader?: boolean;
}

/**
 * Deterministically serializes an `InteractionGraph` into NodeScript `.nls` v2.0 text.
 */
export function serializeInteractionGraphToNls(
  graph: InteractionGraph,
  options: SerializeInteractionNlsOptions = {},
): string {
  const includeHeader = options.includeHeader ?? true;
  const includePositions = options.includePositions ?? true;

  const lines: string[] = [];

  if (includeHeader) {
    lines.push("#nls-version: 2.0");
    lines.push(`#id: ${graph.id}`);
    lines.push(`#owner: ${graph.ownerLayerId === null ? "null" : graph.ownerLayerId}`);
    lines.push("");
  }

  lines.push(`graph ${formatString(graph.name)} {`);

  let hasBody = false;

  if (graph.variables.length > 0) {
    const sortedVars = [...graph.variables].sort((a, b) => a.name.localeCompare(b.name));
    for (const v of sortedVars) {
      lines.push(`  variable ${v.name} : ${v.type} = ${formatPropValue(v.default)}`);
      hasBody = true;
    }
  }

  if (graph.customEvents.length > 0) {
    if (hasBody) lines.push("");
    const sortedEvents = [...graph.customEvents].sort((a, b) => a.name.localeCompare(b.name));
    for (const evt of sortedEvents) {
      lines.push(`  event ${evt.name}`);
      hasBody = true;
    }
  }

  if (graph.nodes.length > 0) {
    if (hasBody) lines.push("");
    const sortedNodes = [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id));
    for (const node of sortedNodes) {
      const paramEntries = Object.entries(node.params).sort(([k1], [k2]) => k1.localeCompare(k2));
      const paramsStr =
        paramEntries.length > 0
          ? `(${paramEntries.map(([k, v]) => `${k}: ${formatPropValue(v)}`).join(", ")})`
          : "";
      const posStr =
        includePositions && node.position
          ? ` @pos(${node.position[0]}, ${node.position[1]})`
          : "";
      const defaults = defaultPinsForNode(node.kind, node.type);
      const pinsStr = pinsEqual(node.pins, defaults)
        ? ""
        : ` @pins(${node.pins.map(formatPinSpec).join(", ")})`;
      lines.push(`  node ${formatIdOrString(node.id)} : ${KIND_LABEL[node.kind]}.${node.type}${paramsStr}${posStr}${pinsStr}`);
      hasBody = true;
    }
  }

  if (graph.wires.length > 0) {
    if (hasBody) lines.push("");
    const sortedWires = [...graph.wires].sort((a, b) => {
      const c1 = a.from.node.localeCompare(b.from.node);
      if (c1 !== 0) return c1;
      const c2 = a.from.pin.localeCompare(b.from.pin);
      if (c2 !== 0) return c2;
      const c3 = a.to.node.localeCompare(b.to.node);
      if (c3 !== 0) return c3;
      const c4 = a.to.pin.localeCompare(b.to.pin);
      if (c4 !== 0) return c4;
      return a.id.localeCompare(b.id);
    });
    for (const w of sortedWires) {
      lines.push(`  wire ${formatIdOrString(w.from.node)}.${w.from.pin} -> ${formatIdOrString(w.to.node)}.${w.to.pin}`);
    }
  }

  lines.push("}");
  return lines.join("\n") + "\n";
}

// ----------------------------------------------------------------------------
// Tokenizer & Parser (.nls v2.0 -> InteractionGraph)
// ----------------------------------------------------------------------------

type TokType =
  | "IDENT"
  | "STRING"
  | "NUMBER"
  | "BOOL"
  | "NULL"
  | "ARROW"
  | "COLON"
  | "ASSIGN"
  | "DOT"
  | "COMMA"
  | "AT"
  | "LBRACE"
  | "RBRACE"
  | "LPAREN"
  | "RPAREN"
  | "LBRACKET"
  | "RBRACKET"
  | "EOF";

interface Tok {
  type: TokType;
  value: string | number | boolean | null;
  raw: string;
  start: Position;
  end: Position;
}

interface HeaderDirective {
  value: string;
  range: Range;
}

interface ParsedHeaders {
  version?: HeaderDirective;
  id?: HeaderDirective;
  owner?: HeaderDirective;
}

interface SourceMap {
  ownerRange: Range;
  varRanges: Range[];
  eventRanges: Range[];
  nodeRanges: Range[];
  nodeParamRanges: Map<string, Range>;
  wireRanges: Range[];
}

export class NlsSyntaxError extends Error {
  public readonly range: Range;
  public readonly code: string;

  constructor(code: string, message: string, range: Range) {
    super(`[${code}] ${message} (Line ${range.start.line}, Column ${range.start.column})`);
    this.name = "NlsSyntaxError";
    this.code = code;
    this.range = range;
  }
}

function tokenizeNls(source: string): { tokens: Tok[]; headers: ParsedHeaders } {
  const tokens: Tok[] = [];
  const headers: ParsedHeaders = {};
  let cursor = 0;
  let line = 1;
  let column = 1;
  const len = source.length;

  const pos = (): Position => ({ line, column });
  const peek = (offset = 0) => source[cursor + offset] ?? "";
  const advance = (count = 1) => {
    for (let i = 0; i < count && cursor < len; i++) {
      if (source[cursor++] === "\n") {
        line++;
        column = 1;
      } else {
        column++;
      }
    }
  };

  while (cursor < len) {
    const ch = peek();

    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      advance();
      continue;
    }

    // Header directive or line comment starting with '#'
    if (ch === "#") {
      const start = pos();
      const lineStart = cursor;
      while (cursor < len && peek() !== "\n") advance();
      const end = pos();
      const text = source.slice(lineStart, cursor).trim();
      const match = /^#(nls-version|id|owner)\s*:\s*(.*)$/.exec(text);
      if (match) {
        const key = match[1];
        const rawVal = match[2].trim();
        const val =
          (rawVal.startsWith('"') && rawVal.endsWith('"')) || (rawVal.startsWith("'") && rawVal.endsWith("'"))
            ? rawVal.slice(1, -1)
            : rawVal;
        const directive: HeaderDirective = { value: val, range: { start, end } };
        if (key === "nls-version") headers.version = directive;
        else if (key === "id") headers.id = directive;
        else if (key === "owner") headers.owner = directive;
      }
      continue;
    }

    // Line comment '//'
    if (ch === "/" && peek(1) === "/") {
      while (cursor < len && peek() !== "\n") advance();
      continue;
    }

    // Block comment '/* ... */'
    if (ch === "/" && peek(1) === "*") {
      const start = pos();
      advance(2);
      let closed = false;
      while (cursor < len) {
        if (peek() === "*" && peek(1) === "/") {
          advance(2);
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) {
        throw new NlsSyntaxError("UNTERMINATED_COMMENT", "Unterminated multi-line comment.", {
          start,
          end: pos(),
        });
      }
      continue;
    }

    const start = pos();

    if (ch === "-" && peek(1) === ">") {
      advance(2);
      tokens.push({ type: "ARROW", value: "->", raw: "->", start, end: pos() });
      continue;
    }

    const singles: Record<string, TokType> = {
      ":": "COLON",
      "=": "ASSIGN",
      ".": "DOT",
      ",": "COMMA",
      "@": "AT",
      "{": "LBRACE",
      "}": "RBRACE",
      "(": "LPAREN",
      ")": "RPAREN",
      "[": "LBRACKET",
      "]": "RBRACKET",
    };
    if (singles[ch]) {
      advance();
      tokens.push({ type: singles[ch], value: ch, raw: ch, start, end: pos() });
      continue;
    }

    // String literal
    if (ch === '"' || ch === "'") {
      const quote = ch;
      advance();
      let value = "";
      let raw = quote;
      let closed = false;
      while (cursor < len) {
        const c = peek();
        if (c === quote) {
          advance();
          raw += quote;
          closed = true;
          break;
        }
        if (c === "\\") {
          advance();
          raw += "\\";
          if (cursor >= len) break;
          const esc = peek();
          advance();
          raw += esc;
          if (esc === "n") value += "\n";
          else if (esc === "r") value += "\r";
          else if (esc === "t") value += "\t";
          else if (esc === '"') value += '"';
          else if (esc === "'") value += "'";
          else if (esc === "\\") value += "\\";
          else value += esc;
          continue;
        }
        if (c === "\n") {
          throw new NlsSyntaxError("UNTERMINATED_STRING", "Unterminated string literal.", {
            start,
            end: pos(),
          });
        }
        value += c;
        raw += c;
        advance();
      }
      if (!closed) {
        throw new NlsSyntaxError("UNTERMINATED_STRING", "Unterminated string literal at end of input.", {
          start,
          end: pos(),
        });
      }
      tokens.push({ type: "STRING", value, raw, start, end: pos() });
      continue;
    }

    // Number literal
    if ((ch >= "0" && ch <= "9") || (ch === "-" && peek(1) >= "0" && peek(1) <= "9")) {
      let raw = "";
      if (ch === "-") {
        raw += "-";
        advance();
      }
      while (cursor < len && peek() >= "0" && peek() <= "9") {
        raw += peek();
        advance();
      }
      if (peek() === "." && peek(1) >= "0" && peek(1) <= "9") {
        raw += ".";
        advance();
        while (cursor < len && peek() >= "0" && peek() <= "9") {
          raw += peek();
          advance();
        }
      }
      tokens.push({ type: "NUMBER", value: Number(raw), raw, start, end: pos() });
      continue;
    }

    // Identifier / boolean / null
    if ((ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_") {
      let raw = "";
      while (cursor < len) {
        const c = peek();
        if (
          (c >= "a" && c <= "z") ||
          (c >= "A" && c <= "Z") ||
          (c >= "0" && c <= "9") ||
          c === "_"
        ) {
          raw += c;
          advance();
        } else {
          break;
        }
      }
      const end = pos();
      if (raw === "true") tokens.push({ type: "BOOL", value: true, raw, start, end });
      else if (raw === "false") tokens.push({ type: "BOOL", value: false, raw, start, end });
      else if (raw === "null") tokens.push({ type: "NULL", value: null, raw, start, end });
      else tokens.push({ type: "IDENT", value: raw, raw, start, end });
      continue;
    }

    advance();
    throw new NlsSyntaxError("UNEXPECTED_CHAR", `Unexpected character '${ch}'.`, {
      start,
      end: pos(),
    });
  }

  const endPos = pos();
  tokens.push({ type: "EOF", value: "", raw: "", start: endPos, end: endPos });
  return { tokens, headers };
}

class NlsV2Parser {
  private readonly tokens: Tok[];
  private readonly headers: ParsedHeaders;
  private cursor = 0;

  constructor(source: string) {
    const res = tokenizeNls(source);
    this.tokens = res.tokens;
    this.headers = res.headers;
  }

  private peek(): Tok {
    return this.tokens[this.cursor] ?? this.tokens[this.tokens.length - 1];
  }

  private advance(): Tok {
    const tok = this.peek();
    if (this.cursor < this.tokens.length - 1) this.cursor++;
    return tok;
  }

  private check(type: TokType, value?: string): boolean {
    const tok = this.peek();
    if (tok.type !== type) return false;
    return value === undefined || tok.value === value;
  }

  private match(type: TokType, value?: string): boolean {
    if (this.check(type, value)) {
      this.advance();
      return true;
    }
    return false;
  }

  private expect(type: TokType, value?: string): Tok {
    const tok = this.peek();
    if (!this.check(type, value)) {
      const expected = value ? `'${value}'` : type;
      throw new NlsSyntaxError(
        "SYNTAX_ERROR",
        `Expected ${expected} but found '${tok.raw || "EOF"}'.`,
        { start: tok.start, end: tok.end },
      );
    }
    return this.advance();
  }

  private expectIdentOrKeyword(): Tok {
    const tok = this.peek();
    if (tok.type === "IDENT" || tok.type === "BOOL" || tok.type === "NULL") {
      return this.advance();
    }
    throw new NlsSyntaxError(
      "SYNTAX_ERROR",
      `Expected identifier but found '${tok.raw || "EOF"}'.`,
      { start: tok.start, end: tok.end },
    );
  }

  private expectIdOrString(): Tok {
    const tok = this.peek();
    if (tok.type === "IDENT" || tok.type === "STRING") {
      return this.advance();
    }
    throw new NlsSyntaxError(
      "SYNTAX_ERROR",
      `Expected identifier or string but found '${tok.raw || "EOF"}'.`,
      { start: tok.start, end: tok.end },
    );
  }

  public parse(options: { graphId?: string; ownerLayerId?: string | null } = {}): {
    graph: InteractionGraph;
    sourceMap: SourceMap;
  } {
    if (this.headers.version && this.headers.version.value !== "2.0") {
      throw new NlsSyntaxError(
        "UNSUPPORTED_VERSION",
        `Unsupported #nls-version '${this.headers.version.value}'; expected '2.0'.`,
        this.headers.version.range,
      );
    }

    this.expect("IDENT", "graph");
    const nameTok = this.expectIdOrString();
    const graphName = String(nameTok.value);

    // Optional legacy-style (type: ...) clause ignored gracefully if omitted
    if (this.match("LPAREN")) {
      while (!this.check("RPAREN") && !this.check("EOF")) this.advance();
      this.expect("RPAREN");
    }

    this.expect("LBRACE");

    const headerOwner =
      this.headers.owner === undefined
        ? undefined
        : this.headers.owner.value === "null" || this.headers.owner.value === ""
          ? null
          : this.headers.owner.value;

    const ownerLayerId =
      options.ownerLayerId !== undefined ? options.ownerLayerId : (headerOwner ?? null);

    const sanitizedName = graphName.replace(/[^A-Za-z0-9_]/g, "_") || "graph";
    const graphId = options.graphId ?? this.headers.id?.value ?? `graph_${sanitizedName}`;

    const variables: GraphVariable[] = [];
    const customEvents: { name: string }[] = [];
    const nodes: GraphNode[] = [];
    const wires: GraphWire[] = [];

    const sourceMap: SourceMap = {
      ownerRange: this.headers.owner?.range ?? { start: { line: 1, column: 1 }, end: { line: 1, column: 1 } },
      varRanges: [],
      eventRanges: [],
      nodeRanges: [],
      nodeParamRanges: new Map(),
      wireRanges: [],
    };

    const wireIds = new Set<string>();

    while (!this.check("RBRACE") && !this.check("EOF")) {
      const kw = this.peek();
      if (kw.type !== "IDENT") {
        throw new NlsSyntaxError(
          "SYNTAX_ERROR",
          `Unexpected token '${kw.raw}'; expected 'variable', 'event', 'node', or 'wire'.`,
          { start: kw.start, end: kw.end },
        );
      }

      if (kw.value === "variable" || kw.value === "var") {
        const start = kw.start;
        this.advance();
        const varNameTok = this.expect("IDENT");
        this.expect("COLON");
        const typeTok = this.expect("IDENT");
        const mappedType = this.normalizeDataType(String(typeTok.value), typeTok);
        this.expect("ASSIGN");
        const defaultValue = this.parsePropValue();
        const end = this.tokens[this.cursor - 1].end;
        variables.push({
          name: String(varNameTok.value),
          type: mappedType,
          default: defaultValue,
        });
        sourceMap.varRanges.push({ start, end });
        continue;
      }

      if (kw.value === "event") {
        const start = kw.start;
        this.advance();
        const evtTok = this.expect("IDENT");
        customEvents.push({ name: String(evtTok.value) });
        sourceMap.eventRanges.push({ start, end: evtTok.end });
        continue;
      }

      if (kw.value === "node") {
        const start = kw.start;
        this.advance();
        const idTok = this.expectIdOrString();
        const nodeId = String(idTok.value);
        this.expect("COLON");
        const kindTok = this.expect("IDENT");
        const kindKey = String(kindTok.value).toLowerCase();
        const kind = LABEL_TO_KIND[kindKey];
        if (!kind) {
          throw new NlsSyntaxError(
            "UNKNOWN_NODE_KIND",
            `Unknown node kind '${kindTok.raw}'. Expected Event, Action, Flow, or Pure.`,
            { start: kindTok.start, end: kindTok.end },
          );
        }
        this.expect("DOT");
        const typeTok = this.expect("IDENT");
        const nodeType = String(typeTok.value);
        const validTypes = NODE_TYPES[kind] as readonly string[];
        if (!validTypes.includes(nodeType)) {
          throw new NlsSyntaxError(
            "UNKNOWN_NODE_TYPE",
            `Unknown ${KIND_LABEL[kind]} node type '${nodeType}'.`,
            { start: typeTok.start, end: typeTok.end },
          );
        }

        const params: Record<string, PropValue> = {};
        if (this.match("LPAREN")) {
          if (!this.check("RPAREN")) {
            do {
              const pKeyTok = this.expectIdentOrKeyword();
              const pKey = String(pKeyTok.value);
              this.expect("COLON");
              const valStart = this.peek().start;
              const pVal = this.parsePropValue();
              const valEnd = this.tokens[this.cursor - 1].end;
              params[pKey] = pVal;
              sourceMap.nodeParamRanges.set(`${nodes.length}.${pKey}`, {
                start: pKeyTok.start,
                end: valEnd,
              });
              void valStart;
            } while (this.match("COMMA"));
          }
          this.expect("RPAREN");
        }

        let position: [number, number] | undefined;
        let customPins: GraphPin[] | undefined;

        while (this.match("AT")) {
          const annTok = this.expect("IDENT");
          if (annTok.value === "pos") {
            this.expect("LPAREN");
            const xTok = this.expect("NUMBER");
            this.expect("COMMA");
            const yTok = this.expect("NUMBER");
            this.expect("RPAREN");
            position = [Number(xTok.value), Number(yTok.value)];
          } else if (annTok.value === "pins") {
            customPins = this.parsePinsAnnotation();
          } else {
            throw new NlsSyntaxError(
              "UNKNOWN_ANNOTATION",
              `Unknown node annotation '@${annTok.raw}'. Expected '@pos' or '@pins'.`,
              { start: annTok.start, end: annTok.end },
            );
          }
        }

        const end = this.tokens[this.cursor - 1].end;
        const pins = customPins ?? defaultPinsForNode(kind, nodeType);
        const nodeObj = {
          id: nodeId,
          kind,
          type: nodeType,
          params,
          pins,
          ...(position !== undefined ? { position } : {}),
        } as GraphNode;
        nodes.push(nodeObj);
        sourceMap.nodeRanges.push({ start, end });
        continue;
      }

      if (kw.value === "wire") {
        const start = kw.start;
        this.advance();
        const fromNodeTok = this.expectIdOrString();
        this.expect("DOT");
        const fromPinTok = this.expectIdentOrKeyword();
        this.expect("ARROW");
        const toNodeTok = this.expectIdOrString();
        this.expect("DOT");
        const toPinTok = this.expectIdentOrKeyword();
        const end = toPinTok.end;

        const fromNode = String(fromNodeTok.value);
        const fromPin = String(fromPinTok.value);
        const toNode = String(toNodeTok.value);
        const toPin = String(toPinTok.value);

        const baseWireId = `w_${fromNode}_${fromPin}_${toNode}_${toPin}`;
        let wireId = baseWireId;
        let suffix = 2;
        while (wireIds.has(wireId)) {
          wireId = `${baseWireId}_${suffix++}`;
        }
        wireIds.add(wireId);

        wires.push({
          id: wireId,
          from: { node: fromNode, pin: fromPin },
          to: { node: toNode, pin: toPin },
        });
        sourceMap.wireRanges.push({ start, end });
        continue;
      }

      throw new NlsSyntaxError(
        "SYNTAX_ERROR",
        `Unexpected keyword '${kw.raw}'; expected 'variable', 'event', 'node', or 'wire'.`,
        { start: kw.start, end: kw.end },
      );
    }

    this.expect("RBRACE");

    if (!this.check("EOF")) {
      const extra = this.peek();
      throw new NlsSyntaxError(
        "SYNTAX_ERROR",
        `Unexpected trailing token '${extra.raw}' after graph block.`,
        { start: extra.start, end: extra.end },
      );
    }

    return {
      graph: {
        id: graphId,
        name: graphName,
        ownerLayerId,
        variables,
        customEvents,
        nodes,
        wires,
      },
      sourceMap,
    };
  }

  private normalizeDataType(raw: string, tok: Tok): DataType {
    const lower = raw.toLowerCase();
    if (lower === "boolean") return "bool";
    if ((DATA_TYPES as readonly string[]).includes(lower)) {
      return lower as DataType;
    }
    throw new NlsSyntaxError(
      "UNKNOWN_DATA_TYPE",
      `Unknown variable data type '${raw}'. Expected one of: ${DATA_TYPES.join(", ")}.`,
      { start: tok.start, end: tok.end },
    );
  }

  private parsePinsAnnotation(): GraphPin[] {
    this.expect("LPAREN");
    const pins: GraphPin[] = [];
    if (!this.check("RPAREN")) {
      do {
        const dirTok = this.expect("IDENT");
        const dirRaw = String(dirTok.value);
        if (dirRaw !== "in" && dirRaw !== "out") {
          throw new NlsSyntaxError(
            "INVALID_PIN_SPEC",
            `Invalid pin direction '${dirRaw}'; expected 'in' or 'out'.`,
            { start: dirTok.start, end: dirTok.end },
          );
        }
        this.expect("COLON");
        const idTok = this.expectIdentOrKeyword();
        const pinId = String(idTok.value);
        this.expect("COLON");
        const typeTok = this.expectIdentOrKeyword();
        const typeRaw = String(typeTok.value);

        if (typeRaw === "exec") {
          pins.push({ id: pinId, direction: dirRaw, kind: "exec" });
        } else {
          const dataType = this.normalizeDataType(typeRaw, typeTok);
          let defVal: PropValue | undefined;
          if (this.match("ASSIGN")) {
            defVal = this.parsePropValue();
          }
          pins.push(
            defVal !== undefined
              ? { id: pinId, direction: dirRaw, kind: "data", dataType, default: defVal }
              : { id: pinId, direction: dirRaw, kind: "data", dataType },
          );
        }
      } while (this.match("COMMA"));
    }
    this.expect("RPAREN");
    return pins;
  }

  private parsePropValue(): PropValue {
    const tok = this.peek();

    if (tok.type === "STRING" || tok.type === "NUMBER" || tok.type === "BOOL" || tok.type === "NULL") {
      this.advance();
      return tok.value as PropValue;
    }

    if (this.match("LBRACKET")) {
      const arr: PropValue[] = [];
      if (!this.check("RBRACKET")) {
        do {
          arr.push(this.parsePropValue());
        } while (this.match("COMMA"));
      }
      this.expect("RBRACKET");
      return arr;
    }

    if (this.match("LBRACE")) {
      const obj: Record<string, PropValue> = {};
      if (!this.check("RBRACE")) {
        do {
          const keyTok = this.peek().type === "STRING" ? this.advance() : this.expectIdentOrKeyword();
          this.expect("COLON");
          obj[String(keyTok.value)] = this.parsePropValue();
        } while (this.match("COMMA"));
      }
      this.expect("RBRACE");
      return obj;
    }

    if (tok.type === "IDENT") {
      this.advance();
      return String(tok.value);
    }

    throw new NlsSyntaxError(
      "SYNTAX_ERROR",
      `Expected value but found '${tok.raw || "EOF"}'.`,
      { start: tok.start, end: tok.end },
    );
  }
}

export interface ParseNlsInteractionOptions {
  graphId?: string;
  ownerLayerId?: string | null;
}

/**
 * Parses NodeScript `.nls` v2.0 text into a validated `InteractionGraph`.
 * Throws `NlsSyntaxError` on syntax errors or `z.ZodError` on schema violations.
 */
export function parseNlsToInteractionGraph(
  source: string,
  options: ParseNlsInteractionOptions = {},
): InteractionGraph {
  const parser = new NlsV2Parser(source);
  const { graph } = parser.parse(options);
  return InteractionGraphSchema.parse(graph);
}

// ----------------------------------------------------------------------------
// Diagnostics & Document Reference Validation
// ----------------------------------------------------------------------------

function defaultRange(): Range {
  return { start: { line: 1, column: 1 }, end: { line: 1, column: 1 } };
}

function rangeForZodIssue(issue: z.core.$ZodIssue, sourceMap: SourceMap): Range {
  const [section, index, sub, paramKey] = issue.path;
  if (section === "nodes" && typeof index === "number") {
    if (sub === "params" && typeof paramKey === "string") {
      const paramRange = sourceMap.nodeParamRanges.get(`${index}.${paramKey}`);
      if (paramRange) return paramRange;
    }
    return sourceMap.nodeRanges[index] ?? defaultRange();
  }
  if (section === "wires" && typeof index === "number") {
    return sourceMap.wireRanges[index] ?? defaultRange();
  }
  if (section === "wires") {
    return sourceMap.wireRanges[sourceMap.wireRanges.length - 1] ?? defaultRange();
  }
  if (section === "variables") {
    return (typeof index === "number" ? sourceMap.varRanges[index] : sourceMap.varRanges[0]) ?? defaultRange();
  }
  if (section === "customEvents") {
    return (typeof index === "number" ? sourceMap.eventRanges[index] : sourceMap.eventRanges[0]) ?? defaultRange();
  }
  return defaultRange();
}

function classifySchemaIssue(issue: z.core.$ZodIssue): string {
  const msg = issue.message;
  if (msg.includes("Variable") && msg.includes("not declared")) return "UNDECLARED_VARIABLE";
  if (msg.includes("Custom event") && msg.includes("not declared")) return "UNDECLARED_EVENT";
  if (msg.includes("pin that does not exist")) return "PIN_NOT_FOUND";
  if (msg.includes("node that does not exist")) return "UNDEFINED_NODE";
  if (msg.includes("output to an input")) return "PIN_DIRECTION_MISMATCH";
  if (msg.includes("exec pin to a data") || msg.includes("data pin to a exec")) return "PIN_KIND_MISMATCH";
  if (msg.includes("Data wires form a cycle")) return "DATA_CYCLE";
  if (msg.includes("Duplicate")) return "DUPLICATE_ID";
  if (issue.path[0] === "wires" && msg.includes("connects")) return "PIN_TYPE_MISMATCH";
  return "SCHEMA_ERROR";
}

function validateGraphDocumentReferences(
  graph: InteractionGraph,
  doc: MotionDocument,
  sourceMap: SourceMap,
  diagnostics: LanguageDiagnostic[],
): void {
  const owner = graph.ownerLayerId ? doc.layers[graph.ownerLayerId] : undefined;
  if (graph.ownerLayerId && !owner) {
    diagnostics.push({
      code: "UNRESOLVED_OWNER_LAYER",
      message: `Owner layer "${graph.ownerLayerId}" does not exist in document.`,
      severity: "error",
      range: sourceMap.ownerRange,
      suggestion: "Select an existing layer ID or set #owner: null.",
    });
  }

  const hasTag = (tag: string) =>
    Object.values(doc.layers).some((l) => l.tags?.includes(tag));

  const resolveLayerRef = (ref: string): boolean => {
    if (ref === "self") return Boolean(owner);
    if (ref === "parent") return Boolean(owner?.parentId && doc.layers[owner.parentId]);
    return Object.prototype.hasOwnProperty.call(doc.layers, ref);
  };

  graph.nodes.forEach((node, i) => {
    const nodeRange = sourceMap.nodeRanges[i] ?? defaultRange();
    const paramRange = (key: string) => sourceMap.nodeParamRanges.get(`${i}.${key}`) ?? nodeRange;

    for (const param of LAYER_PARAMS) {
      const val = node.params[param];
      if (typeof val !== "string" || val === "other") continue;

      if (val.startsWith("tag:")) {
        const tag = val.slice(4);
        if (!hasTag(tag)) {
          diagnostics.push({
            code: "UNRESOLVED_LAYER_TAG",
            message: `No layer in document has the tag "${tag}".`,
            severity: "error",
            range: paramRange(param),
          });
        }
      } else if (val.endsWith("[*]")) {
        const groupRef = val.slice(0, -3);
        const groupLayer =
          groupRef === "self"
            ? owner
            : groupRef === "parent"
              ? owner?.parentId
                ? doc.layers[owner.parentId]
                : undefined
              : doc.layers[groupRef];
        const isGenerator =
          groupLayer && Object.values(doc.generators).some((g) => g.groupLayerId === groupLayer.id);
        if (!isGenerator) {
          diagnostics.push({
            code: "UNRESOLVED_GROUP_REF",
            message: `"${groupRef}" is not a Split or Clone generator group.`,
            severity: "error",
            range: paramRange(param),
          });
        }
      } else if (!resolveLayerRef(val)) {
        diagnostics.push({
          code: "UNRESOLVED_LAYER_REF",
          message:
            val === "self"
              ? "`self` requires a valid #owner layer on the graph."
              : val === "parent"
                ? "`parent` requires the owner layer to have a parent layer."
                : `Layer "${val}" does not exist in document.`,
          severity: "error",
          range: paramRange(param),
          suggestion: "Use an existing layer ID from the current document.",
        });
      }
    }

    const clip = node.params.clip;
    if (typeof clip === "string" && !doc.clips[clip] && !doc.sequences[clip]) {
      diagnostics.push({
        code: "UNRESOLVED_CLIP_REF",
        message: `Clip or sequence "${clip}" does not exist in document.`,
        severity: "error",
        range: paramRange("clip"),
      });
    }

    const composition = node.params.composition;
    if (typeof composition === "string" && !doc.compositions[composition]) {
      diagnostics.push({
        code: "UNRESOLVED_COMPOSITION_REF",
        message: `Composition "${composition}" does not exist in document.`,
        severity: "error",
        range: paramRange("composition"),
      });
    }

    const tape = node.params.tape;
    if (typeof tape === "string" && !doc.inputTapes[tape]) {
      diagnostics.push({
        code: "UNRESOLVED_TAPE_REF",
        message: `Input tape "${tape}" does not exist in document.`,
        severity: "error",
        range: paramRange("tape"),
      });
    }
  });
}

/**
 * Validates `.nls` v2.0 source against syntax, `InteractionGraphSchema`, and optional
 * `MotionDocument` references, returning 1-indexed `LanguageDiagnostic[]`.
 */
export function validateInteractionGraphNls(
  source: string,
  doc?: MotionDocument,
): readonly LanguageDiagnostic[] {
  const diagnostics: LanguageDiagnostic[] = [];

  let parsed: { graph: InteractionGraph; sourceMap: SourceMap };
  try {
    const parser = new NlsV2Parser(source);
    parsed = parser.parse();
  } catch (err) {
    if (err instanceof NlsSyntaxError) {
      diagnostics.push({
        code: err.code,
        message: err.message,
        severity: "error",
        range: err.range,
      });
    } else {
      diagnostics.push({
        code: "PARSE_ERROR",
        message: err instanceof Error ? err.message : String(err),
        severity: "error",
        range: defaultRange(),
      });
    }
    return diagnostics;
  }

  const schemaResult = InteractionGraphSchema.safeParse(parsed.graph);
  if (!schemaResult.success) {
    for (const issue of schemaResult.error.issues) {
      diagnostics.push({
        code: classifySchemaIssue(issue),
        message: issue.message,
        severity: "error",
        range: rangeForZodIssue(issue, parsed.sourceMap),
      });
    }
  }

  if (doc) {
    validateGraphDocumentReferences(parsed.graph, doc, parsed.sourceMap, diagnostics);
  }

  return diagnostics;
}

/**
 * Lightweight extraction of declared variables, custom events, and nodes from `.nls`
 * source (tolerant of incomplete lines so autocomplete works while editing).
 */
export function extractNlsSymbols(source: string): {
  variables: { name: string; type: string }[];
  events: string[];
  nodes: Map<string, { kind: NodeKind; type: string; pins: GraphPin[] }>;
} {
  const variables: { name: string; type: string }[] = [];
  const events: string[] = [];
  const nodes = new Map<string, { kind: NodeKind; type: string; pins: GraphPin[] }>();

  for (const line of source.split(/\r?\n/)) {
    const varMatch = /^\s*(?:variable|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
    if (varMatch) {
      variables.push({ name: varMatch[1], type: varMatch[2] });
      continue;
    }
    const evtMatch = /^\s*event\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
    if (evtMatch) {
      events.push(evtMatch[1]);
      continue;
    }
    const nodeMatch = /^\s*node\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s*:\s*(Event|Action|Flow|Pure)\.([A-Za-z_][A-Za-z0-9_]*)/i.exec(line);
    if (nodeMatch) {
      const nodeId = nodeMatch[1] ?? nodeMatch[2];
      const kind = LABEL_TO_KIND[nodeMatch[3].toLowerCase()];
      const nodeType = nodeMatch[4];
      if (!kind) continue;

      let pins = defaultPinsForNode(kind, nodeType);
      const pinsAttr = /@pins\(([^)]*)\)/.exec(line);
      if (pinsAttr) {
        try {
          const fake = `graph "_tmp" {\n  node _n : ${KIND_LABEL[kind]}.${nodeType} @pins(${pinsAttr[1]})\n}`;
          const parsed = new NlsV2Parser(fake).parse();
          if (parsed.graph.nodes[0]) {
            pins = parsed.graph.nodes[0].pins;
          }
        } catch {
          // Keep default pins while @pins(...) is being typed
        }
      }
      nodes.set(nodeId, { kind, type: nodeType, pins });
    }
  }

  return { variables, events, nodes };
}

// ----------------------------------------------------------------------------
// BlueprintGraph <-> InteractionGraph Interop Bridges
// ----------------------------------------------------------------------------

function toBlueprintVarType(dt: DataType): BlueprintVariable["type"] {
  if (dt === "number") return "number";
  if (dt === "bool") return "boolean";
  if (dt === "vec2") return "array";
  if (dt === "any") return "object";
  return "string";
}

function fromBlueprintVarType(bt: BlueprintVariable["type"], defaultVal: unknown): DataType {
  if (bt === "number") return "number";
  if (bt === "boolean") return "bool";
  if (bt === "array") return Array.isArray(defaultVal) && defaultVal.length === 2 ? "vec2" : "any";
  if (bt === "object") return "any";
  return "string";
}

function toBlueprintPinType(pin: GraphPin | undefined): PinDataType {
  if (!pin) return "any";
  if (pin.kind === "exec") return "exec";
  if (pin.dataType === "bool") return "boolean";
  if (pin.dataType === "number") return "number";
  if (pin.dataType === "string" || pin.dataType === "color" || pin.dataType === "layer") return "string";
  if (pin.dataType === "vec2") return "array";
  return "any";
}

interface BridgeMetadataPayload {
  ownerLayerId?: string | null;
  customEvents?: string[];
  varDataTypes?: Record<string, DataType>;
  customPins?: Record<string, GraphPin[]>;
}

/**
 * Converts a canonical `InteractionGraph` into a legacy `BlueprintGraph`
 * so legacy Blueprint consumers can interoperate cleanly.
 */
export function interactionGraphToBlueprintGraph(graph: InteractionGraph): BlueprintGraph {
  const nodes: Record<string, BlueprintNodeInstance> = {};
  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]));
  const customPins: Record<string, GraphPin[]> = {};

  graph.nodes.forEach((node, idx) => {
    const pinDefaults: Record<string, unknown> = {};
    for (const p of node.pins) {
      if (p.kind === "data" && p.direction === "in" && p.default !== undefined) {
        pinDefaults[p.id] = p.default;
      }
    }
    if (!pinsEqual(node.pins, defaultPinsForNode(node.kind, node.type))) {
      customPins[node.id] = node.pins.map(clonePin);
    }
    nodes[node.id] = {
      id: node.id,
      type: `${KIND_LABEL[node.kind]}.${node.type}`,
      title: `${KIND_LABEL[node.kind]}.${node.type}`,
      position: node.position
        ? { x: node.position[0], y: node.position[1] }
        : { x: 80 + idx * 240, y: 100 },
      customParams: { ...node.params },
      pinValues: pinDefaults,
    };
  });

  const wires: BlueprintWire[] = graph.wires.map((w) => {
    const srcPin = nodeMap.get(w.from.node)?.pins.find((p) => p.id === w.from.pin);
    const pinType = toBlueprintPinType(srcPin);
    return {
      id: w.id,
      sourceNodeId: w.from.node,
      sourcePinId: w.from.pin,
      targetNodeId: w.to.node,
      targetPinId: w.to.pin,
      pinType,
      isExec: pinType === "exec",
    };
  });

  const varDataTypes: Record<string, DataType> = {};
  const variables: BlueprintVariable[] = graph.variables.map((v) => {
    varDataTypes[v.name] = v.type;
    return {
      id: `var_${v.name}`,
      name: v.name,
      type: toBlueprintVarType(v.type),
      defaultValue: v.default,
      category: "Default",
      isPublic: true,
    };
  });

  const bridgePayload: BridgeMetadataPayload = {
    ownerLayerId: graph.ownerLayerId,
    customEvents: graph.customEvents.map((e) => e.name),
    varDataTypes,
    ...(Object.keys(customPins).length > 0 ? { customPins } : {}),
  };

  return {
    id: graph.id,
    name: graph.name,
    type: "event",
    nodes,
    wires,
    variables,
    metadata: {
      schemaVersion: "2.0.0",
      description: JSON.stringify(bridgePayload),
    },
  };
}

const LEGACY_TYPE_MAP: Record<string, { kind: NodeKind; type: string }> = {
  "event/onClick": { kind: "event", type: "Click" },
  "event/onPageLoad": { kind: "event", type: "Mount" },
  "interaction/onPointer": { kind: "event", type: "Click" },
  "interaction/onHover": { kind: "event", type: "HoverStart" },
  "interaction/onFocus": { kind: "event", type: "Focus" },
  "interaction/onKey": { kind: "event", type: "Key" },
  "interaction/onDrag": { kind: "event", type: "Drag" },
  "interaction/onView": { kind: "event", type: "ViewEnter" },
  "interaction/onScrollCrossing": { kind: "event", type: "ScrollCross" },
  "interaction/onBreakpoint": { kind: "event", type: "Breakpoint" },
  "interaction/onMount": { kind: "event", type: "Mount" },
  "interaction/onMarker": { kind: "event", type: "Marker" },
  "interaction/onStateChange": { kind: "event", type: "StateEnter" },
  "interaction/onVariableChange": { kind: "event", type: "VarChanged" },
  "interaction/onSignalThreshold": { kind: "event", type: "SignalCross" },
  "interaction/onTimer": { kind: "event", type: "Timer" },
  "interaction/onOverlap": { kind: "event", type: "OverlapBegin" },
  "interaction/onHit": { kind: "event", type: "Hit" },
  "interaction/onCustomEvent": { kind: "event", type: "Custom" },
  "flow/branch": { kind: "flow", type: "Branch" },
  "interaction/branch": { kind: "flow", type: "Branch" },
  "interaction/sequence": { kind: "flow", type: "Sequence" },
  "interaction/gate": { kind: "flow", type: "Gate" },
  "interaction/doOnce": { kind: "flow", type: "DoOnce" },
  "interaction/flipFlop": { kind: "flow", type: "FlipFlop" },
  "interaction/forEach": { kind: "flow", type: "ForEach" },
  "interaction/delay": { kind: "action", type: "Wait" },
  "interaction/play": { kind: "action", type: "Play" },
  "interaction/seek": { kind: "action", type: "Seek" },
  "interaction/reverse": { kind: "action", type: "Reverse" },
  "interaction/setState": { kind: "action", type: "SetState" },
  "interaction/setStateInput": { kind: "action", type: "SetInput" },
  "interaction/setProperty": { kind: "action", type: "Set" },
  "interaction/springProperty": { kind: "action", type: "SpringTo" },
  "interaction/setUniform": { kind: "action", type: "SetUniform" },
  "interaction/burst": { kind: "action", type: "Burst" },
  "interaction/scrollTo": { kind: "action", type: "ScrollTo" },
  "interaction/focus": { kind: "action", type: "FocusLayer" },
  "interaction/openUrl": { kind: "action", type: "OpenURL" },
  "interaction/playSound": { kind: "action", type: "PlaySound" },
  "interaction/spawn": { kind: "action", type: "Spawn" },
  "interaction/keepOut": { kind: "action", type: "KeepOut" },
  "interaction/springHome": { kind: "action", type: "SpringHome" },
  "interaction/addForce": { kind: "action", type: "AddForce" },
  "interaction/addImpulse": { kind: "action", type: "AddImpulse" },
  "interaction/addSpin": { kind: "action", type: "AddSpin" },
  "interaction/explode": { kind: "action", type: "Explode" },
  "interaction/setBody": { kind: "action", type: "SetBody" },
  "math/add": { kind: "pure", type: "Add" },
  "math/subtract": { kind: "pure", type: "Subtract" },
  "math/multiply": { kind: "pure", type: "Multiply" },
  "math/divide": { kind: "pure", type: "Divide" },
};

function resolveBlueprintNodeKindType(inst: BlueprintNodeInstance): { kind: NodeKind; type: string } {
  const dotMatch = /^(Event|Action|Flow|Pure)\.([A-Za-z_][A-Za-z0-9_]*)$/i.exec(inst.type);
  if (dotMatch) {
    const kind = LABEL_TO_KIND[dotMatch[1].toLowerCase()];
    const nodeType = dotMatch[2];
    if (kind && (NODE_TYPES[kind] as readonly string[]).includes(nodeType)) {
      return { kind, type: nodeType };
    }
  }
  if (inst.type === "interaction/showHide") {
    return {
      kind: "action",
      type: inst.customParams?.visible === false ? "Hide" : "Show",
    };
  }
  const mapped = LEGACY_TYPE_MAP[inst.type];
  if (mapped) return mapped;
  return { kind: "action", type: "Set" };
}

function sanitizeParams(raw: Record<string, unknown> | undefined): Record<string, PropValue> {
  if (!raw) return {};
  const out: Record<string, PropValue> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!IDENT_RE.test(k) || v === undefined) continue;
    out[k] = v as PropValue;
  }
  return out;
}

/**
 * Converts a `BlueprintGraph` into a validated canonical `InteractionGraph`.
 */
export function blueprintGraphToInteractionGraph(
  bp: BlueprintGraph,
  ownerLayerId?: string | null,
): InteractionGraph {
  let meta: BridgeMetadataPayload = {};
  if (bp.metadata?.description) {
    try {
      const parsed = JSON.parse(bp.metadata.description) as BridgeMetadataPayload;
      if (parsed && typeof parsed === "object") meta = parsed;
    } catch {
      // Plain text description, not bridge JSON
    }
  }

  const resolvedOwner =
    ownerLayerId !== undefined ? ownerLayerId : (meta.ownerLayerId ?? null);

  const nodes: GraphNode[] = Object.values(bp.nodes).map((inst) => {
    const { kind, type } = resolveBlueprintNodeKindType(inst);
    const pins = meta.customPins?.[inst.id]
      ? meta.customPins[inst.id].map(clonePin)
      : defaultPinsForNode(kind, type);

    return {
      id: inst.id,
      kind,
      type,
      params: sanitizeParams(inst.customParams),
      pins,
      position: [inst.position.x, inst.position.y],
    } as GraphNode;
  });

  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  const wires: GraphWire[] = bp.wires.map((w) => {
    const srcNode = nodeMap.get(w.sourceNodeId);
    const tgtNode = nodeMap.get(w.targetNodeId);
    let fromPin = w.sourcePinId;
    let toPin = w.targetPinId;

    if (srcNode && !srcNode.pins.some((p) => p.id === fromPin)) {
      const fallbackOut = srcNode.pins.find((p) => p.direction === "out" && p.kind === (w.isExec ? "exec" : "data"));
      if (fallbackOut) fromPin = fallbackOut.id;
    }
    if (tgtNode && !tgtNode.pins.some((p) => p.id === toPin)) {
      const fallbackIn = tgtNode.pins.find((p) => p.direction === "in" && p.kind === (w.isExec ? "exec" : "data"));
      if (fallbackIn) toPin = fallbackIn.id;
    }

    return {
      id: w.id,
      from: { node: w.sourceNodeId, pin: fromPin },
      to: { node: w.targetNodeId, pin: toPin },
    };
  });

  const variables: GraphVariable[] = bp.variables.map((v) => ({
    name: v.name,
    type: meta.varDataTypes?.[v.name] ?? fromBlueprintVarType(v.type, v.defaultValue),
    default: (v.defaultValue === undefined ? null : v.defaultValue) as PropValue,
  }));

  const customEventSet = new Set<string>(meta.customEvents ?? []);
  for (const n of nodes) {
    if (
      ((n.kind === "event" && n.type === "Custom") || (n.kind === "action" && n.type === "Emit")) &&
      typeof n.params.name === "string" &&
      IDENT_RE.test(n.params.name)
    ) {
      customEventSet.add(n.params.name);
    }
  }

  return InteractionGraphSchema.parse({
    id: bp.id,
    name: bp.name,
    ownerLayerId: resolvedOwner,
    variables,
    customEvents: Array.from(customEventSet).map((name) => ({ name })),
    nodes,
    wires,
  });
}
