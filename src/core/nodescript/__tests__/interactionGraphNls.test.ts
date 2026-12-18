import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  GRAPH_ACTIONS,
  GRAPH_EVENTS,
  GRAPH_FLOW,
  GRAPH_PURE,
  GraphNodeSchema,
  InteractionGraphSchema,
  type InteractionGraph,
} from "@/core/document/graph";
import { createDocumentFromLayers, createLayer } from "@/core/document/factories";
import { DEFAULT_DOCUMENT, setDocument } from "@/core/store/documentState";
import { getDocument, historyCommands } from "@/core/store/useDocumentStore";
import { useHistoryStore } from "@/core/store/useHistoryStore";
import type { BlueprintGraph } from "@/core/ast/ASTManager";
import {
  blueprintGraphToInteractionGraph,
  defaultPinsForNode,
  interactionGraphToBlueprintGraph,
  parseNlsToInteractionGraph,
  serializeInteractionGraphToNls,
  validateInteractionGraphNls,
} from "../graphSchemaAdapter";
import {
  addGraph,
  createStarterGraphForLayer,
  duplicateGraph,
  removeGraph,
  updateGraph,
  upsertGraph,
} from "../graphCommands";
import { NodeScriptLanguageServer } from "../LanguageServer";

function buildGlassBorderGraph(): InteractionGraph {
  const exOut = { id: "out", kind: "exec" as const, direction: "out" as const };
  const exIn = { id: "in", kind: "exec" as const, direction: "in" as const };
  const nodes: InteractionGraph["nodes"] = [];
  const wires: InteractionGraph["wires"] = [];

  function flow(key: string, click: string, hide: string, show: string) {
    nodes.push({
      id: `${key}_e`,
      kind: "event",
      type: "Click",
      params: { target: click },
      pins: [exOut],
      position: [40, nodes.length * 40],
    });
    nodes.push({
      id: `${key}_h`,
      kind: "action",
      type: "Hide",
      params: { layer: hide },
      pins: [exIn, exOut],
      position: [280, nodes.length * 40],
    });
    nodes.push({
      id: `${key}_s`,
      kind: "action",
      type: "Show",
      params: { layer: show },
      pins: [exIn, exOut],
      position: [520, nodes.length * 40],
    });
    wires.push({
      id: `${key}_w1`,
      from: { node: `${key}_e`, pin: "out" },
      to: { node: `${key}_h`, pin: "in" },
    });
    wires.push({
      id: `${key}_w2`,
      from: { node: `${key}_h`, pin: "out" },
      to: { node: `${key}_s`, pin: "in" },
    });
  }

  flow("pay", "gb_pay", "gb_main", "gb_payopen");
  flow("req", "gb_req", "gb_main", "gb_reqopen");
  flow("xp", "gb_p_x", "gb_payopen", "gb_main");
  flow("xr", "gb_r_x", "gb_reqopen", "gb_main");

  return InteractionGraphSchema.parse({
    id: "gb_graph",
    name: "Glass Border Pills",
    ownerLayerId: "gb_root",
    variables: [],
    customEvents: [],
    nodes,
    wires,
  });
}

function normalizeGraphForEquality(graph: InteractionGraph) {
  return {
    id: graph.id,
    name: graph.name,
    ownerLayerId: graph.ownerLayerId,
    variables: [...graph.variables].sort((a, b) => a.name.localeCompare(b.name)),
    customEvents: [...graph.customEvents].sort((a, b) => a.name.localeCompare(b.name)),
    nodes: [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id)),
    wires: [...graph.wires]
      .map((w) => ({ from: w.from, to: w.to }))
      .sort((a, b) => {
        const k1 = `${a.from.node}.${a.from.pin}->${a.to.node}.${a.to.pin}`;
        const k2 = `${b.from.node}.${b.from.pin}->${b.to.node}.${b.to.pin}`;
        return k1.localeCompare(k2);
      }),
  };
}

function makeTestDoc() {
  return createDocumentFromLayers([
    createLayer({
      id: "gb_root",
      archetype: "container",
      name: "Root",
      children: ["gb_main", "gb_payopen", "gb_reqopen"],
    }),
    createLayer({
      id: "gb_main",
      archetype: "container",
      name: "Main Row",
      parentId: "gb_root",
      children: ["gb_pay", "gb_req"],
    }),
    createLayer({
      id: "gb_pay",
      archetype: "button",
      name: "Pay",
      parentId: "gb_main",
    }),
    createLayer({
      id: "gb_req",
      archetype: "button",
      name: "Request",
      parentId: "gb_main",
    }),
    {
      ...createLayer({
        id: "gb_payopen",
        archetype: "container",
        name: "Pay Open",
        parentId: "gb_root",
        children: ["gb_p_x"],
      }),
      visible: false,
    },
    createLayer({
      id: "gb_p_x",
      archetype: "button",
      name: "Pay Close",
      parentId: "gb_payopen",
    }),
    {
      ...createLayer({
        id: "gb_reqopen",
        archetype: "container",
        name: "Request Open",
        parentId: "gb_root",
        children: ["gb_r_x"],
      }),
      visible: false,
    },
    createLayer({
      id: "gb_r_x",
      archetype: "button",
      name: "Request Close",
      parentId: "gb_reqopen",
    }),
  ]);
}

describe("Phase 3.1: InteractionGraph <-> .nls v2.0 IR, LanguageServer & Graph Commands", () => {
  beforeEach(() => {
    setDocument(structuredClone(DEFAULT_DOCUMENT));
    useHistoryStore.getState().clearHistory();
  });

  it("defaultPinsForNode covers every node type in GRAPH_EVENTS, GRAPH_ACTIONS, GRAPH_FLOW, GRAPH_PURE", () => {
    const groups = [
      { kind: "event" as const, types: GRAPH_EVENTS },
      { kind: "action" as const, types: GRAPH_ACTIONS },
      { kind: "flow" as const, types: GRAPH_FLOW },
      { kind: "pure" as const, types: GRAPH_PURE },
    ];
    for (const group of groups) {
      for (const type of group.types) {
        const pins = defaultPinsForNode(group.kind, type);
        assert.ok(pins.length >= 1, `Expected default pins for ${group.kind}.${type}`);
        const parsed = GraphNodeSchema.safeParse({
          id: `n_${group.kind}_${type}`,
          kind: group.kind,
          type,
          params: {},
          pins,
        });
        assert.ok(
          parsed.success,
          `defaultPinsForNode failed GraphNodeSchema for ${group.kind}.${type}: ${
            parsed.success ? "" : JSON.stringify(parsed.error.issues)
          }`,
        );
      }
    }
  });

  it("losslessly round-trips glassborder 4-flow Click -> Hide -> Show graph with custom in/out exec pins", () => {
    const original = buildGlassBorderGraph();
    const nls1 = serializeInteractionGraphToNls(original);

    assert.ok(nls1.includes("#nls-version: 2.0"));
    assert.ok(nls1.includes("#id: gb_graph"));
    assert.ok(nls1.includes("#owner: gb_root"));
    assert.ok(nls1.includes('graph "Glass Border Pills" {'));
    assert.ok(nls1.includes("@pins(out:out:exec)"));
    assert.ok(nls1.includes("@pins(in:in:exec, out:out:exec)"));
    assert.ok(nls1.includes("wire pay_e.out -> pay_h.in"));
    assert.ok(nls1.includes("wire pay_h.out -> pay_s.in"));

    const reparsed = parseNlsToInteractionGraph(nls1);
    assert.deepEqual(normalizeGraphForEquality(reparsed), normalizeGraphForEquality(original));

    const nls2 = serializeInteractionGraphToNls(reparsed);
    assert.equal(nls2, nls1, "Serialization must be strictly idempotent");
  });

  it("losslessly round-trips typed variables, custom events, Flow.Branch/FlipFlop, Pure.Compare/Add, and omits @pins for default signatures", () => {
    const complex: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_counter",
      name: "Counter & FlipFlop Flow",
      ownerLayerId: null,
      variables: [
        { name: "clicks", type: "number", default: 0 },
        { name: "enabled", type: "bool", default: true },
        { name: "label", type: "string", default: "Ready" },
        { name: "offset", type: "vec2", default: [10, -20] },
        { name: "tint", type: "color", default: "#206859" },
      ],
      customEvents: [{ name: "ThresholdReached" }],
      nodes: [
        {
          id: "on_click",
          kind: "event",
          type: "Click",
          params: { target: "gb_pay" },
          pins: defaultPinsForNode("event", "Click"),
          position: [40, 100],
        },
        {
          id: "get_clicks",
          kind: "pure",
          type: "GetVar",
          params: { name: "clicks" },
          pins: defaultPinsForNode("pure", "GetVar"),
          position: [40, 280],
        },
        {
          id: "add_one",
          kind: "pure",
          type: "Add",
          params: { b: 1 },
          pins: defaultPinsForNode("pure", "Add"),
          position: [260, 280],
        },
        {
          id: "cmp",
          kind: "pure",
          type: "Compare",
          params: { op: ">=", b: 3 },
          pins: defaultPinsForNode("pure", "Compare"),
          position: [460, 280],
        },
        {
          id: "set_clicks",
          kind: "action",
          type: "SetVar",
          params: { name: "clicks" },
          pins: defaultPinsForNode("action", "SetVar"),
          position: [280, 100],
        },
        {
          id: "branch",
          kind: "flow",
          type: "Branch",
          params: {},
          pins: defaultPinsForNode("flow", "Branch"),
          position: [540, 100],
        },
        {
          id: "emit_done",
          kind: "action",
          type: "Emit",
          params: { name: "ThresholdReached" },
          pins: defaultPinsForNode("action", "Emit"),
          position: [800, 60],
        },
        {
          id: "flip",
          kind: "flow",
          type: "FlipFlop",
          params: {},
          pins: defaultPinsForNode("flow", "FlipFlop"),
          position: [800, 200],
        },
        {
          id: "show_a",
          kind: "action",
          type: "Show",
          params: { layer: "gb_payopen" },
          pins: defaultPinsForNode("action", "Show"),
          position: [1040, 180],
        },
        {
          id: "hide_a",
          kind: "action",
          type: "Hide",
          params: { layer: "gb_payopen" },
          pins: defaultPinsForNode("action", "Hide"),
          position: [1040, 300],
        },
      ],
      wires: [
        { id: "w1", from: { node: "get_clicks", pin: "value" }, to: { node: "add_one", pin: "a" } },
        { id: "w2", from: { node: "add_one", pin: "result" }, to: { node: "set_clicks", pin: "value" } },
        { id: "w3", from: { node: "add_one", pin: "result" }, to: { node: "cmp", pin: "a" } },
        { id: "w4", from: { node: "cmp", pin: "result" }, to: { node: "branch", pin: "condition" } },
        { id: "w5", from: { node: "on_click", pin: "out" }, to: { node: "set_clicks", pin: "in" } },
        { id: "w6", from: { node: "set_clicks", pin: "out" }, to: { node: "branch", pin: "in" } },
        { id: "w7", from: { node: "branch", pin: "then" }, to: { node: "emit_done", pin: "in" } },
        { id: "w8", from: { node: "branch", pin: "else" }, to: { node: "flip", pin: "in" } },
        { id: "w9", from: { node: "flip", pin: "a" }, to: { node: "show_a", pin: "in" } },
        { id: "w10", from: { node: "flip", pin: "b" }, to: { node: "hide_a", pin: "in" } },
      ],
    });

    const nls = serializeInteractionGraphToNls(complex);
    assert.ok(!nls.includes("@pins("), "Default pin signatures must not emit @pins(...)");
    assert.ok(nls.includes("variable clicks : number = 0"));
    assert.ok(nls.includes("event ThresholdReached"));
    assert.ok(nls.includes("node branch : Flow.Branch @pos(540, 100)"));
    assert.ok(nls.includes("node cmp : Pure.Compare"));

    const reparsed = parseNlsToInteractionGraph(nls);
    assert.deepEqual(normalizeGraphForEquality(reparsed), normalizeGraphForEquality(complex));
    assert.equal(serializeInteractionGraphToNls(reparsed), nls);
  });

  it("bridges InteractionGraph <-> BlueprintGraph cleanly in both directions", () => {
    const gb = buildGlassBorderGraph();
    const bp = interactionGraphToBlueprintGraph(gb);
    assert.equal(bp.id, gb.id);
    assert.equal(Object.keys(bp.nodes).length, gb.nodes.length);
    assert.equal(bp.wires.length, gb.wires.length);

    const back = blueprintGraphToInteractionGraph(bp);
    assert.deepEqual(normalizeGraphForEquality(back), normalizeGraphForEquality(gb));

    const legacyBp: BlueprintGraph = {
      id: "legacy_1",
      name: "Legacy Interaction",
      type: "event",
      variables: [{ id: "v1", name: "open", type: "boolean", defaultValue: false }],
      nodes: {
        evt: {
          id: "evt",
          type: "interaction/onPointer",
          title: "onPointer",
          position: { x: 10, y: 20 },
          customParams: { target: "gb_pay" },
        },
        act: {
          id: "act",
          type: "interaction/showHide",
          title: "showHide",
          position: { x: 260, y: 20 },
          customParams: { target: "gb_payopen", visible: false },
        },
      },
      wires: [
        {
          id: "w_legacy",
          sourceNodeId: "evt",
          sourcePinId: "exec",
          targetNodeId: "act",
          targetPinId: "exec",
          pinType: "exec",
          isExec: true,
        },
      ],
    };
    const converted = blueprintGraphToInteractionGraph(legacyBp, "gb_root");
    assert.equal(converted.ownerLayerId, "gb_root");
    assert.equal(converted.nodes.find((n) => n.id === "evt")?.type, "Click");
    assert.equal(converted.nodes.find((n) => n.id === "act")?.type, "Hide");
  });

  it("reports accurate 1-indexed diagnostics for syntax, undeclared vars/events, missing layers, and data cycles", () => {
    // 1. Syntax error
    const syntaxDiags = validateInteractionGraphNls(
      '#nls-version: 2.0\ngraph "Bad" {\n  node x : UnknownKind.Foo\n}\n',
    );
    assert.equal(syntaxDiags.length, 1);
    assert.equal(syntaxDiags[0].code, "UNKNOWN_NODE_KIND");
    assert.equal(syntaxDiags[0].range.start.line, 3);

    // 2. Undeclared variable & undeclared custom event
    const undeclaredSrc = [
      "#nls-version: 2.0",
      'graph "MissingDecls" {',
      '  node v : Pure.GetVar(name: "missingVar")',
      '  node e : Event.Custom(name: "missingEvt")',
      "}",
    ].join("\n");
    const undeclaredDiags = validateInteractionGraphNls(undeclaredSrc);
    assert.equal(undeclaredDiags.length, 2);
    assert.equal(undeclaredDiags[0].code, "UNDECLARED_VARIABLE");
    assert.equal(undeclaredDiags[0].range.start.line, 3);
    assert.equal(undeclaredDiags[1].code, "UNDECLARED_EVENT");
    assert.equal(undeclaredDiags[1].range.start.line, 4);

    // 3. Missing layer ref against MotionDocument
    const doc = makeTestDoc();
    const missingLayerSrc = [
      "#nls-version: 2.0",
      "#owner: gb_root",
      'graph "MissingLayer" {',
      '  node c : Event.Click(target: "does_not_exist")',
      '  node h : Action.Hide(layer: "gb_main")',
      "  wire c.out -> h.in",
      "}",
    ].join("\n");
    const docDiags = validateInteractionGraphNls(missingLayerSrc, doc);
    assert.equal(docDiags.length, 1);
    assert.equal(docDiags[0].code, "UNRESOLVED_LAYER_REF");
    assert.equal(docDiags[0].range.start.line, 4);

    // Valid graph against doc produces 0 diagnostics
    const gbNls = serializeInteractionGraphToNls(buildGlassBorderGraph());
    assert.equal(validateInteractionGraphNls(gbNls, doc).length, 0);

    // 4. Cyclic data wires
    const cyclicSrc = [
      "#nls-version: 2.0",
      'graph "Cycle" {',
      "  node a : Pure.Add",
      "  node b : Pure.Add",
      "  wire a.result -> b.a",
      "  wire b.result -> a.a",
      "}",
    ].join("\n");
    const cycleDiags = validateInteractionGraphNls(cyclicSrc);
    assert.ok(cycleDiags.some((d) => d.code === "DATA_CYCLE"));
  });

  it("provides contextual completions and validation via NodeScriptLanguageServer", () => {
    const doc = makeTestDoc();

    // Node type completions
    const typeSrc = 'graph "Test" {\n  node n1 : Event.\n}';
    const typeCompletions = NodeScriptLanguageServer.getInteractionCompletions(
      typeSrc,
      { line: 2, column: 19 },
      doc,
    );
    assert.ok(typeCompletions.some((c) => c.label === "Event.Click"));
    assert.ok(typeCompletions.some((c) => c.label === "Event.HoverStart"));
    assert.ok(!typeCompletions.some((c) => c.label === "Action.Hide"));

    // Wire pin completions (custom @pins + default pins)
    const pinSrc = [
      'graph "Test" {',
      '  node c : Event.Click(target: "gb_pay") @pins(out:out:exec)',
      '  node h : Action.Hide(layer: "gb_main")',
      "  wire c.out -> h.",
      "}",
    ].join("\n");
    const outPins = NodeScriptLanguageServer.getInteractionCompletions(
      'graph "Test" {\n  node c : Event.Click @pins(out:out:exec)\n  wire c.\n}',
      { line: 3, column: 10 },
    );
    assert.deepEqual(outPins.map((p) => p.label), ["out"]);

    const inPins = NodeScriptLanguageServer.getInteractionCompletions(pinSrc, { line: 4, column: 19 });
    assert.ok(inPins.some((p) => p.label === "in"));
    assert.ok(inPins.some((p) => p.label === "layer"));

    // Document layer completions in params
    const layerSrc = 'graph "Test" {\n  node c : Event.Click(target: "gb_p\n}';
    const layerCompletions = NodeScriptLanguageServer.getInteractionCompletions(
      layerSrc,
      { line: 2, column: 35 },
      doc,
    );
    assert.ok(layerCompletions.some((c) => c.label === "gb_pay"));
    assert.ok(layerCompletions.some((c) => c.label === "gb_payopen"));

    // Declared variable completions in GetVar(name: ...)
    const varSrc = [
      'graph "Test" {',
      "  variable score : number = 0",
      '  node g : Pure.GetVar(name: "',
      "}",
    ].join("\n");
    const varCompletions = NodeScriptLanguageServer.getInteractionCompletions(varSrc, {
      line: 3,
      column: 31,
    });
    assert.deepEqual(varCompletions.map((c) => c.label), ["score"]);

    // validateInteractionSource reports error on bad layer and clears when fixed
    const badDiags = NodeScriptLanguageServer.validateInteractionSource(
      '#nls-version: 2.0\ngraph "T" {\n  node c : Event.Click(target: "nope")\n}\n',
      doc,
    );
    assert.equal(badDiags.length, 1);
    const okDiags = NodeScriptLanguageServer.validateInteractionSource(
      '#nls-version: 2.0\ngraph "T" {\n  node c : Event.Click(target: "gb_pay")\n}\n',
      doc,
    );
    assert.equal(okDiags.length, 0);
  });

  it("executes addGraph, upsertGraph, updateGraph, duplicateGraph, removeGraph with single-step Undo/Redo", () => {
    const doc = makeTestDoc();
    setDocument(doc);
    useHistoryStore.getState().clearHistory();

    const starter = createStarterGraphForLayer("gb_pay", "click-show-hide", "Pay Flow");
    assert.equal(starter.ownerLayerId, "gb_pay");
    assert.equal(starter.nodes.length, 3);
    assert.equal(starter.wires.length, 2);

    // Other starter presets are schema-valid too
    for (const preset of ["click-toggle", "hover-opacity", "empty"] as const) {
      const g = createStarterGraphForLayer("gb_pay", preset);
      assert.ok(InteractionGraphSchema.safeParse(g).success);
    }

    // addGraph + Undo + Redo
    const addedId = addGraph(starter, "Add Pay Flow");
    assert.equal(getDocument().graphs[addedId]?.name, "Pay Flow");
    assert.equal(useHistoryStore.getState().past.length, 1);

    assert.equal(historyCommands.undo(), true);
    assert.equal(getDocument().graphs[addedId], undefined);
    assert.equal(historyCommands.redo(), true);
    assert.equal(getDocument().graphs[addedId]?.name, "Pay Flow");

    // updateGraph + Undo
    updateGraph(addedId, (prev) => ({ ...prev, name: "Pay Flow Renamed" }), "Rename Graph");
    assert.equal(getDocument().graphs[addedId]?.name, "Pay Flow Renamed");
    assert.equal(historyCommands.undo(), true);
    assert.equal(getDocument().graphs[addedId]?.name, "Pay Flow");

    // upsertGraph replaces cleanly
    upsertGraph({ ...starter, name: "Pay Flow Upserted" });
    assert.equal(getDocument().graphs[addedId]?.name, "Pay Flow Upserted");

    // duplicateGraph + Undo
    const copyId = duplicateGraph(addedId);
    assert.ok(copyId);
    assert.equal(getDocument().graphs[copyId!]?.name, "Pay Flow Upserted Copy");
    assert.equal(historyCommands.undo(), true);
    assert.equal(getDocument().graphs[copyId!], undefined);

    // removeGraph + Undo
    removeGraph(addedId);
    assert.equal(getDocument().graphs[addedId], undefined);
    assert.equal(historyCommands.undo(), true);
    assert.equal(getDocument().graphs[addedId]?.name, "Pay Flow Upserted");

    // Invalid graph fails validation before mutating document
    assert.throws(() => {
      addGraph({
        ...starter,
        id: "invalid_graph",
        nodes: [
          {
            id: "bad_var",
            kind: "pure",
            type: "GetVar",
            params: { name: "undeclared" },
            pins: defaultPinsForNode("pure", "GetVar"),
          },
        ],
        wires: [],
      });
    });
    assert.equal(getDocument().graphs.invalid_graph, undefined);
  });
});
