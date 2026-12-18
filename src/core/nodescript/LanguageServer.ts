/**
 * ============================================================================
 * NODESCRIPT LANGUAGE SERVER ENGINE
 * ============================================================================
 * Architecture Ref: Detailed Roadmap.md §Sub-Phase 5.3
 *
 * Headless Language Server providing contextual autocompletion, hover docs,
 * and inline type-checking diagnostics integrating TypeChecker & DiagnosticBus.
 * ============================================================================
 */

import {
  CompletionItem,
  HoverInfo,
  LanguageDiagnostic,
  Position,
  Range,
} from "./language-server-types";
import { NodeScriptParser } from "./Parser";
import { NodeScriptSyntaxError } from "./types";
import {
  DATA_TYPES,
  GRAPH_ACTIONS,
  GRAPH_EVENTS,
  GRAPH_FLOW,
  GRAPH_PURE,
  LAYER_PARAMS,
  type NodeKind,
} from "@/core/document/graph";
import type { MotionDocument } from "@/core/document/schema";
import {
  defaultPinsForNode,
  extractNlsSymbols,
  validateInteractionGraphNls,
} from "./graphSchemaAdapter";
import {
  getAllRegisteredNodes,
  getNodeDefinition,
  NodeDefinition,
  PinDefinition,
} from "@/core/types/node-registry";
import { TypeChecker, WireConnectionRequest } from "@/core/ast/TypeChecker";
import { DiagnosticBus } from "@/core/engine/DiagnosticBus";

export class NodeScriptLanguageServer {
  /**
   * Resolves a NodeDefinition from either dotted ("Event.onClick"),
   * slashed ("event/onClick"), or bare title/type representations.
   */
  public static resolveNodeDefinition(type: string): NodeDefinition | undefined {
    // 1. Direct lookup
    let def = getNodeDefinition(type);
    if (def) return def;

    // 2. Normalized category/action lookup (e.g. Math.add -> math/add)
    if (type.includes(".")) {
      const [cat, ...rest] = type.split(".");
      const action = rest.join(".");
      const slashed = `${cat.toLowerCase()}/${action}`;
      def = getNodeDefinition(slashed);
      if (def) return def;

      // Special category prefixes
      if (cat.toLowerCase() === "flowcontrol" || cat.toLowerCase() === "flow") {
        def = getNodeDefinition(`flow/${action}`);
        if (def) return def;
      }
      if (cat.toLowerCase() === "database") {
        def = getNodeDefinition(`db/${action}`);
        if (def) return def;
      }
    }

    // 3. Reverse slash / case-insensitive search
    const all = getAllRegisteredNodes();
    const cleanType = type.toLowerCase().replace(/[./]/g, "");
    for (const node of Object.values(all)) {
      const cleanNode = node.type.toLowerCase().replace(/[./]/g, "");
      if (cleanNode === cleanType || node.title.toLowerCase() === type.toLowerCase()) {
        return node;
      }
    }

    return undefined;
  }

  // --------------------------------------------------------------------------
  // 1. Autocompletion Engine
  // --------------------------------------------------------------------------

  public static getCompletions(source: string, pos: Position): CompletionItem[] {
    const lines = source.split(/\r?\n/);
    const lineIndex = pos.line - 1;
    if (lineIndex < 0 || lineIndex >= lines.length) return [];

    const currentLine = lines[lineIndex];
    const prefix = currentLine.substring(0, pos.column - 1);
    const trimmedPrefix = prefix.trim();

    // 1. Node Type completions: after "node <alias> : "
    const nodeTypeMatch = prefix.match(/node\s+([a-zA-Z0-9_]+)\s*:\s*([a-zA-Z0-9_.]*)$/);
    if (nodeTypeMatch) {
      const allNodes = getAllRegisteredNodes();
      const items: CompletionItem[] = [];

      for (const node of Object.values(allNodes)) {
        // Convert category/action to PascalCase.action format (e.g. event/onClick -> Event.onClick)
        const parts = node.type.split("/");
        const formattedType =
          parts.length === 2
            ? `${parts[0].charAt(0).toUpperCase() + parts[0].slice(1)}.${parts[1]}`
            : node.type;

        items.push({
          label: formattedType,
          kind: "nodeType",
          detail: `[${node.category}] ${node.title}`,
          documentation: node.description,
          insertText: formattedType,
        });

        // Also suggest standard slashed format
        items.push({
          label: node.type,
          kind: "nodeType",
          detail: `[${node.category}] ${node.title}`,
          documentation: node.description,
          insertText: node.type,
        });
      }

      return items;
    }

    // 2. Wire Target Pin completions: "wire <srcNode>.<srcPin> -> <tgtNode>."
    const wireTargetPinMatch = prefix.match(
      /wire\s+([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]+)\s*->\s*([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]*)$/
    );
    if (wireTargetPinMatch) {
      const tgtAlias = wireTargetPinMatch[3];
      const nodeDeclarations = this.extractNodeDeclarations(source);
      const tgtNode = nodeDeclarations.get(tgtAlias);

      if (tgtNode) {
        const def = this.resolveNodeDefinition(tgtNode.type);
        if (def) {
          return def.inputs.map((pin) => ({
            label: pin.name,
            kind: "pin",
            detail: `Input Pin (${pin.type})`,
            documentation: pin.description || `Input pin of type ${pin.type}`,
            insertText: pin.name,
          }));
        }
      }
      return [];
    }

    // 3. Wire Target Node completions: "wire <srcNode>.<srcPin> -> "
    const wireTargetNodeMatch = prefix.match(
      /wire\s+([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]+)\s*->\s*([a-zA-Z0-9_]*)$/
    );
    if (wireTargetNodeMatch) {
      const nodeDeclarations = this.extractNodeDeclarations(source);
      return Array.from(nodeDeclarations.entries()).map(([alias, info]) => ({
        label: alias,
        kind: "nodeAlias",
        detail: `Node: ${info.type}`,
        documentation: `Target node instance '${alias}'`,
        insertText: alias,
      }));
    }

    // 4. Wire Source Pin completions: "wire <srcNode>."
    const wireSourcePinMatch = prefix.match(/wire\s+([a-zA-Z0-9_]+)\.([a-zA-Z0-9_]*)$/);
    if (wireSourcePinMatch) {
      const srcAlias = wireSourcePinMatch[1];
      const nodeDeclarations = this.extractNodeDeclarations(source);
      const srcNode = nodeDeclarations.get(srcAlias);

      if (srcNode) {
        const def = this.resolveNodeDefinition(srcNode.type);
        if (def) {
          return def.outputs.map((pin) => ({
            label: pin.name,
            kind: "pin",
            detail: `Output Pin (${pin.type})`,
            documentation: pin.description || `Output pin of type ${pin.type}`,
            insertText: pin.name,
          }));
        }
      }
      return [];
    }

    // 5. Variable Type completions: "variable <name> : " or "var <name> : "
    const varTypeMatch = prefix.match(/(?:variable|var)\s+([a-zA-Z0-9_]+)\s*:\s*([a-zA-Z0-9_]*)$/);
    if (varTypeMatch) {
      const types = ["string", "number", "boolean", "object", "array"];
      return types.map((t) => ({
        label: t,
        kind: "type",
        detail: `Primitive variable type: ${t}`,
        insertText: t,
      }));
    }

    // 6. Top-level keywords inside graph block
    if (trimmedPrefix === "" || !trimmedPrefix.includes(":")) {
      return [
        {
          label: "node",
          kind: "keyword",
          detail: "Declare a blueprint node instance",
          insertText: "node ",
        },
        {
          label: "wire",
          kind: "keyword",
          detail: "Connect two nodes with a wire",
          insertText: "wire ",
        },
        {
          label: "variable",
          kind: "keyword",
          detail: "Declare a graph variable",
          insertText: "variable ",
        },
        {
          label: "var",
          kind: "keyword",
          detail: "Declare a graph variable (shorthand)",
          insertText: "var ",
        },
      ];
    }

    return [];
  }

  // --------------------------------------------------------------------------
  // 2. Inline Diagnostics & Type Checking (<100ms budget)
  // --------------------------------------------------------------------------

  public static validateDocument(
    source: string,
    options: { emitDiagnostics?: boolean } = {}
  ): LanguageDiagnostic[] {
    const diagnostics: LanguageDiagnostic[] = [];
    const shouldEmit = options.emitDiagnostics !== false;

    // Phase A: Syntax Validation
    let parsedGraph;
    try {
      parsedGraph = NodeScriptParser.parse(source, { autoLayout: false });
    } catch (err) {
      if (err instanceof NodeScriptSyntaxError) {
        diagnostics.push({
          code: "SYNTAX_ERROR",
          message: err.message,
          severity: "error",
          range: {
            start: { line: err.line, column: err.column },
            end: { line: err.line, column: err.column + 1 },
          },
          suggestion: "Fix syntax error to conform with NodeScript grammar.",
        });
      } else {
        diagnostics.push({
          code: "PARSE_ERROR",
          message: err instanceof Error ? err.message : String(err),
          severity: "error",
          range: {
            start: { line: 1, column: 1 },
            end: { line: 1, column: 1 },
          },
        });
      }
      return diagnostics;
    }

    const lines = source.split(/\r?\n/);

    // Phase B: Semantic & Wire Type Checking
    const nodes = parsedGraph.nodes;

    for (const wire of parsedGraph.wires) {
      const srcNode = nodes[wire.sourceNodeId];
      const tgtNode = nodes[wire.targetNodeId];

      const wireLineNum = this.findWireLineNumber(lines, wire.sourceNodeId, wire.targetNodeId);
      const wireRange: Range = {
        start: { line: wireLineNum, column: 1 },
        end: { line: wireLineNum, column: lines[wireLineNum - 1]?.length || 20 },
      };

      // 1. Missing Node Validation
      if (!srcNode) {
        diagnostics.push({
          code: "UNDEFINED_NODE",
          message: `Referenced source node '${wire.sourceNodeId}' does not exist in graph.`,
          severity: "error",
          range: wireRange,
          suggestion: `Declare 'node ${wire.sourceNodeId} : ...' before connecting wires.`,
        });
        continue;
      }

      if (!tgtNode) {
        diagnostics.push({
          code: "UNDEFINED_NODE",
          message: `Referenced target node '${wire.targetNodeId}' does not exist in graph.`,
          severity: "error",
          range: wireRange,
          suggestion: `Declare 'node ${wire.targetNodeId} : ...' before connecting wires.`,
        });
        continue;
      }

      // 2. Node Registry Pin Lookup
      const srcDef = this.resolveNodeDefinition(srcNode.type);
      const tgtDef = this.resolveNodeDefinition(tgtNode.type);

      let srcPin: PinDefinition | undefined;
      let tgtPin: PinDefinition | undefined;

      if (srcDef) {
        srcPin = srcDef.outputs.find((p) => p.name === wire.sourcePinId);
        if (!srcPin) {
          diagnostics.push({
            code: "PIN_NOT_FOUND",
            message: `Output pin '${wire.sourcePinId}' does not exist on node type '${srcNode.type}'.`,
            severity: "error",
            range: wireRange,
            suggestion: `Available outputs: ${srcDef.outputs.map((p) => p.name).join(", ")}`,
          });
          continue;
        }
      } else {
        // Fallback synthetic pin if custom/unregistered type
        srcPin = {
          id: wire.sourcePinId,
          name: wire.sourcePinId,
          label: wire.sourcePinId,
          type: wire.isExec ? "exec" : "any",
          direction: "output",
        };
      }

      if (tgtDef) {
        tgtPin = tgtDef.inputs.find((p) => p.name === wire.targetPinId);
        if (!tgtPin) {
          diagnostics.push({
            code: "PIN_NOT_FOUND",
            message: `Input pin '${wire.targetPinId}' does not exist on node type '${tgtNode.type}'.`,
            severity: "error",
            range: wireRange,
            suggestion: `Available inputs: ${tgtDef.inputs.map((p) => p.name).join(", ")}`,
          });
          continue;
        }
      } else {
        tgtPin = {
          id: wire.targetPinId,
          name: wire.targetPinId,
          label: wire.targetPinId,
          type: wire.isExec ? "exec" : "any",
          direction: "input",
        };
      }

      // 3. Delegate to TypeChecker Engine
      const connReq: WireConnectionRequest = {
        sourceNodeId: wire.sourceNodeId,
        sourcePin: srcPin,
        targetNodeId: wire.targetNodeId,
        targetPin: tgtPin,
      };

      const checkResult = TypeChecker.validateWireConnection(connReq, { silent: !shouldEmit });

      if (!checkResult.isValid) {
        const errorMsg = checkResult.error || `[PIN_TYPE_MISMATCH] Incompatible wire connection between '${srcPin.name}' (${srcPin.type}) and '${tgtPin.name}' (${tgtPin.type}).`;

        diagnostics.push({
          code: "PIN_TYPE_MISMATCH",
          message: errorMsg,
          severity: "error",
          range: wireRange,
          suggestion:
            checkResult.reason === "EXEC_DATA_MISMATCH"
              ? "Execution pins (white) can only connect to other execution pins."
              : "Ensure output and input pin data types match or can be converted.",
        });

        // Emit to DiagnosticBus if enabled
        if (shouldEmit) {
          DiagnosticBus.emit({
            channel: "BLUEPRINT_ERR",
            severity: "error",
            source: {
              panel: "Panel 05: Logic Blueprint",
              entityId: wire.id,
            },
            message: errorMsg,
            suggestion: "Verify pin types match in NodeScript source.",
          });
        }
      }
    }

    return diagnostics;
  }

  // --------------------------------------------------------------------------
  // 3. Hover Documentation Provider
  // --------------------------------------------------------------------------

  public static getHover(source: string, pos: Position): HoverInfo | null {
    const lines = source.split(/\r?\n/);
    const lineIndex = pos.line - 1;
    if (lineIndex < 0 || lineIndex >= lines.length) return null;

    const currentLine = lines[lineIndex];
    const word = this.getWordAtColumn(currentLine, pos.column);
    if (!word) return null;

    // 1. Check if word is a Node Type
    const def = this.resolveNodeDefinition(word);
    if (def) {
      const inputsStr = def.inputs.map((p) => `• \`${p.name}\` (${p.type})`).join("\n");
      const outputsStr = def.outputs.map((p) => `• \`${p.name}\` (${p.type})`).join("\n");

      const markdown = [
        `### ${def.title}`,
        `**Category:** ${def.category} | **Type:** \`${def.type}\``,
        "",
        def.description,
        "",
        "**Inputs:**",
        inputsStr || "None",
        "",
        "**Outputs:**",
        outputsStr || "None",
      ].join("\n");

      return { contents: markdown };
    }

    return null;
  }

  // --------------------------------------------------------------------------
  // 4. InteractionGraph (.nls v2.0) Autocompletion & Validation
  // --------------------------------------------------------------------------

  public static getInteractionCompletions(
    source: string,
    pos: Position,
    doc?: MotionDocument,
  ): CompletionItem[] {
    const lines = source.split(/\r?\n/);
    const lineIndex = pos.line - 1;
    if (lineIndex < 0 || lineIndex >= lines.length) return [];

    const currentLine = lines[lineIndex];
    const prefix = currentLine.substring(0, pos.column - 1);
    const trimmedPrefix = prefix.trim();

    // 1. Header #owner: <layerId|null>
    const ownerMatch = /^#owner:\s*([A-Za-z0-9_-]*)$/.exec(prefix);
    if (ownerMatch) {
      const partial = ownerMatch[1].toLowerCase();
      const items: CompletionItem[] = [
        {
          label: "null",
          kind: "keyword",
          detail: "Frame-wide graph (no owner layer)",
          insertText: "null",
        },
      ];
      if (doc) {
        for (const layer of Object.values(doc.layers)) {
          items.push({
            label: layer.id,
            kind: "variable",
            detail: `${layer.name} (${layer.archetype})`,
            documentation: `Layer "${layer.name}"`,
            insertText: layer.id,
          });
        }
      }
      return partial
        ? items.filter(
            (i) =>
              i.label.toLowerCase().includes(partial) ||
              (i.detail?.toLowerCase().includes(partial) ?? false),
          )
        : items;
    }

    // 2. Node type completions: "node <id> : <Kind>.<Type>"
    const nodeTypeMatch = /node\s+(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*)\s*:\s*([A-Za-z_.]*)$/.exec(prefix);
    if (nodeTypeMatch) {
      const partial = nodeTypeMatch[1].toLowerCase();
      const groups: { kind: NodeKind; prefix: string; types: readonly string[] }[] = [
        { kind: "event", prefix: "Event", types: GRAPH_EVENTS },
        { kind: "action", prefix: "Action", types: GRAPH_ACTIONS },
        { kind: "flow", prefix: "Flow", types: GRAPH_FLOW },
        { kind: "pure", prefix: "Pure", types: GRAPH_PURE },
      ];
      const items: CompletionItem[] = [];
      for (const g of groups) {
        for (const typeName of g.types) {
          const qualified = `${g.prefix}.${typeName}`;
          if (partial && !qualified.toLowerCase().startsWith(partial)) continue;
          const pins = defaultPinsForNode(g.kind, typeName);
          items.push({
            label: qualified,
            kind: "nodeType",
            detail: `[${g.prefix}] ${pins.map((p) => p.id).join(", ")}`,
            documentation: `${qualified} (${g.kind} node)`,
            insertText: qualified,
          });
        }
      }
      return items;
    }

    // 3. Inside node params: "node <id> : <Kind>.<Type>(...)"
    const nodeParamsMatch =
      /node\s+(?:"[^"]+"|[A-Za-z_][A-Za-z0-9_]*)\s*:\s*(Event|Action|Flow|Pure)\.([A-Za-z_][A-Za-z0-9_]*)\(([^)]*)$/i.exec(
        prefix,
      );
    if (nodeParamsMatch) {
      const nodeType = nodeParamsMatch[2];
      const paramChunk = nodeParamsMatch[3];
      const symbols = extractNlsSymbols(source);

      // Value position after "paramKey: "
      const valueMatch = /(?:^|,)\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*("?)([^",)]*)$/.exec(
        paramChunk,
      );
      if (valueMatch) {
        const paramKey = valueMatch[1];
        const hasQuote = valueMatch[2] === '"';
        const partial = valueMatch[3].toLowerCase();
        const wrap = (val: string) => (hasQuote ? val : `"${val}"`);

        if ((LAYER_PARAMS as readonly string[]).includes(paramKey)) {
          const items: CompletionItem[] = [
            {
              label: "self",
              kind: "keyword",
              detail: "Owner layer of this graph",
              insertText: wrap("self"),
            },
            {
              label: "parent",
              kind: "keyword",
              detail: "Parent of owner layer",
              insertText: wrap("parent"),
            },
          ];
          if (doc) {
            for (const layer of Object.values(doc.layers)) {
              items.push({
                label: layer.id,
                kind: "variable",
                detail: `${layer.name} (${layer.archetype})`,
                documentation: `Layer "${layer.name}"`,
                insertText: wrap(layer.id),
              });
            }
          }
          return partial
            ? items.filter(
                (i) =>
                  i.label.toLowerCase().includes(partial) ||
                  (i.detail?.toLowerCase().includes(partial) ?? false),
              )
            : items;
        }

        if (
          paramKey === "name" &&
          (nodeType === "VarChanged" || nodeType === "SetVar" || nodeType === "GetVar")
        ) {
          return symbols.variables
            .filter((v) => !partial || v.name.toLowerCase().includes(partial))
            .map((v) => ({
              label: v.name,
              kind: "variable",
              detail: `Variable (${v.type})`,
              insertText: wrap(v.name),
            }));
        }

        if (paramKey === "name" && (nodeType === "Custom" || nodeType === "Emit")) {
          return symbols.events
            .filter((e) => !partial || e.toLowerCase().includes(partial))
            .map((e) => ({
              label: e,
              kind: "keyword",
              detail: "Custom Event",
              insertText: wrap(e),
            }));
        }

        if (paramKey === "clip" && doc) {
          const clips = [
            ...Object.values(doc.clips).map((c) => ({ id: c.id, label: c.name || c.id, kind: "Clip" })),
            ...Object.values(doc.sequences).map((s) => ({ id: s.id, label: s.name || s.id, kind: "Sequence" })),
          ];
          return clips
            .filter((c) => !partial || c.id.toLowerCase().includes(partial) || c.label.toLowerCase().includes(partial))
            .map((c) => ({
              label: c.id,
              kind: "variable",
              detail: `${c.kind}: ${c.label}`,
              insertText: wrap(c.id),
            }));
        }

        if (paramKey === "composition" && doc) {
          return Object.values(doc.compositions)
            .filter((c) => !partial || c.id.toLowerCase().includes(partial))
            .map((c) => ({
              label: c.id,
              kind: "variable",
              detail: `Composition (${c.kind})`,
              insertText: wrap(c.id),
            }));
        }

        return [];
      }

      // Parameter key completions
      const keyPartialMatch = /(?:^|,)\s*([A-Za-z_0-9]*)$/.exec(paramChunk);
      if (keyPartialMatch) {
        const partial = keyPartialMatch[1].toLowerCase();
        const commonKeys = ["target", "layer", "path", "value", "name", "seconds", "op", "state", "clip", "url"];
        return commonKeys
          .filter((k) => !partial || k.startsWith(partial))
          .map((k) => ({
            label: k,
            kind: "keyword",
            detail: "Node parameter",
            insertText: `${k}: `,
          }));
      }
      return [];
    }

    const symbols = extractNlsSymbols(source);

    // 4. Wire target pin completions: "wire <src>.<srcPin> -> <tgt>."
    const wireTargetPinMatch =
      /wire\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\.([A-Za-z_][A-Za-z0-9_]*)\s*->\s*(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\.([A-Za-z_0-9]*)$/.exec(
        prefix,
      );
    if (wireTargetPinMatch) {
      const tgtId = wireTargetPinMatch[4] ?? wireTargetPinMatch[5];
      const partial = wireTargetPinMatch[6].toLowerCase();
      const tgtNode = symbols.nodes.get(tgtId);
      if (!tgtNode) return [];
      return tgtNode.pins
        .filter((p) => p.direction === "in" && (!partial || p.id.toLowerCase().startsWith(partial)))
        .map((p) => ({
          label: p.id,
          kind: "pin",
          detail: p.kind === "exec" ? "Input (exec)" : `Input (${p.dataType ?? "any"})`,
          insertText: p.id,
        }));
    }

    // 5. Wire target node completions: "wire <src>.<srcPin> -> "
    const wireTargetNodeMatch =
      /wire\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\.([A-Za-z_][A-Za-z0-9_]*)\s*->\s*([A-Za-z_0-9"]*)$/.exec(
        prefix,
      );
    if (wireTargetNodeMatch) {
      const partial = wireTargetNodeMatch[4].replace(/^"/, "").toLowerCase();
      return Array.from(symbols.nodes.entries())
        .filter(([id]) => !partial || id.toLowerCase().includes(partial))
        .map(([id, info]) => ({
          label: id,
          kind: "nodeAlias",
          detail: `${info.kind}.${info.type}`,
          insertText: id,
        }));
    }

    // 6. Wire source pin completions: "wire <src>."
    const wireSourcePinMatch =
      /wire\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\.([A-Za-z_0-9]*)$/.exec(prefix);
    if (wireSourcePinMatch) {
      const srcId = wireSourcePinMatch[1] ?? wireSourcePinMatch[2];
      const partial = wireSourcePinMatch[3].toLowerCase();
      const srcNode = symbols.nodes.get(srcId);
      if (!srcNode) return [];
      return srcNode.pins
        .filter((p) => p.direction === "out" && (!partial || p.id.toLowerCase().startsWith(partial)))
        .map((p) => ({
          label: p.id,
          kind: "pin",
          detail: p.kind === "exec" ? "Output (exec)" : `Output (${p.dataType ?? "any"})`,
          insertText: p.id,
        }));
    }

    // 7. Variable type completions: "variable <name> : "
    const varTypeMatch = /(?:variable|var)\s+[A-Za-z_][A-Za-z0-9_]*\s*:\s*([A-Za-z_]*)$/.exec(
      prefix,
    );
    if (varTypeMatch) {
      const partial = varTypeMatch[1].toLowerCase();
      return DATA_TYPES.filter((t) => !partial || t.startsWith(partial)).map((t) => ({
        label: t,
        kind: "type",
        detail: `InteractionGraph data type: ${t}`,
        insertText: t,
      }));
    }

    // 8. Top-level statement keywords
    if (trimmedPrefix === "" || /^[A-Za-z]+$/.test(trimmedPrefix)) {
      const partial = trimmedPrefix.toLowerCase();
      const keywords = [
        { label: "node", detail: "Declare an interaction node", insertText: "node " },
        { label: "wire", detail: "Connect two node pins", insertText: "wire " },
        { label: "variable", detail: "Declare a typed graph variable", insertText: "variable " },
        { label: "event", detail: "Declare a custom event", insertText: "event " },
        { label: "graph", detail: "Declare an interaction graph", insertText: "graph " },
      ];
      return keywords
        .filter((k) => !partial || k.label.startsWith(partial))
        .map((k) => ({
          label: k.label,
          kind: "keyword" as const,
          detail: k.detail,
          insertText: k.insertText,
        }));
    }

    return [];
  }

  public static validateInteractionSource(
    source: string,
    doc?: MotionDocument,
  ): readonly LanguageDiagnostic[] {
    return validateInteractionGraphNls(source, doc);
  }

  // --------------------------------------------------------------------------
  // Private Helpers
  // --------------------------------------------------------------------------

  private static extractNodeDeclarations(
    source: string
  ): Map<string, { type: string }> {
    const map = new Map<string, { type: string }>();
    const regex = /node\s+([a-zA-Z0-9_]+)\s*:\s*([a-zA-Z0-9_./]+)/g;
    let match;

    while ((match = regex.exec(source)) !== null) {
      map.set(match[1], { type: match[2] });
    }

    return map;
  }

  private static findWireLineNumber(
    lines: string[],
    srcNode: string,
    tgtNode: string
  ): number {
    for (let i = 0; i < lines.length; i++) {
      if (
        lines[i].includes("wire") &&
        lines[i].includes(srcNode) &&
        lines[i].includes(tgtNode)
      ) {
        return i + 1;
      }
    }
    return 1;
  }

  private static getWordAtColumn(line: string, col: number): string | null {
    const index = col - 1;
    if (index < 0 || index >= line.length) return null;

    let start = index;
    while (start > 0 && /[a-zA-Z0-9_./]/.test(line[start - 1])) {
      start--;
    }

    let end = index;
    while (end < line.length && /[a-zA-Z0-9_./]/.test(line[end])) {
      end++;
    }

    const word = line.substring(start, end);
    return word.length > 0 ? word : null;
  }
}
