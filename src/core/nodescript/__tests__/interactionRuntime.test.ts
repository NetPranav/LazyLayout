import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { InteractionGraphSchema, type InteractionGraph } from "@/core/document/graph";
import { defaultPinsForNode } from "../graphSchemaAdapter";
import {
  createInteractionGraphRuntime,
  type TransportCommand,
} from "../interactionRuntime";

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
    });
    nodes.push({
      id: `${key}_h`,
      kind: "action",
      type: "Hide",
      params: { layer: hide },
      pins: [exIn, exOut],
    });
    nodes.push({
      id: `${key}_s`,
      kind: "action",
      type: "Show",
      params: { layer: show },
      pins: [exIn, exOut],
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

describe("Phase 3.2: Unified InteractionGraph Runtime Engine", () => {
  it("executes the exact glassborder graph across Pay, Close, and Request clicks", () => {
    const runtime = createInteractionGraphRuntime([buildGlassBorderGraph()]);

    // Click Pay -> hides gb_main, shows gb_payopen
    runtime.enqueueEvent({ type: "Click", target: "gb_pay" });
    let snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.gb_main, false);
    assert.equal(snap.visibility.gb_payopen, true);

    // Click Pay Close -> hides gb_payopen, shows gb_main
    runtime.enqueueEvent({ type: "Click", target: "gb_p_x" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.gb_payopen, false);
    assert.equal(snap.visibility.gb_main, true);

    // Click Request -> hides gb_main, shows gb_reqopen
    runtime.enqueueEvent({ type: "Click", target: "gb_req" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.gb_main, false);
    assert.equal(snap.visibility.gb_reqopen, true);

    // Click Request Close -> reverses
    runtime.enqueueEvent({ type: "Click", target: "gb_r_x" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.gb_reqopen, false);
    assert.equal(snap.visibility.gb_main, true);
  });

  it("handles Mount, HoverStart/HoverEnd, PointerDown/PointerUp, Key, and self/omitted target resolution", () => {
    const graph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_events",
      name: "Events & Self Resolution",
      ownerLayerId: "card",
      variables: [{ name: "log", type: "string", default: "" }],
      customEvents: [],
      nodes: [
        {
          id: "on_mount",
          kind: "event",
          type: "Mount",
          params: {},
          pins: defaultPinsForNode("event", "Mount"),
        },
        {
          id: "show_self",
          kind: "action",
          type: "Show",
          params: { layer: "self" },
          pins: defaultPinsForNode("action", "Show"),
        },
        {
          id: "on_hover_in",
          kind: "event",
          type: "HoverStart",
          params: {}, // omitted -> resolves to ownerLayerId "card"
          pins: defaultPinsForNode("event", "HoverStart"),
        },
        {
          id: "set_hover_op",
          kind: "action",
          type: "Set",
          params: { path: "appearance.opacity", value: 0.75 }, // omitted layer -> "card"
          pins: defaultPinsForNode("action", "Set"),
        },
        {
          id: "on_hover_out",
          kind: "event",
          type: "HoverEnd",
          params: { layer: "self" }, // params.layer accepted too
          pins: defaultPinsForNode("event", "HoverEnd"),
        },
        {
          id: "set_rest_op",
          kind: "action",
          type: "Set",
          params: { layer: "self", path: "appearance.opacity", value: 1 },
          pins: defaultPinsForNode("action", "Set"),
        },
        {
          id: "on_down",
          kind: "event",
          type: "PointerDown",
          params: { target: "self" },
          pins: defaultPinsForNode("event", "PointerDown"),
        },
        {
          id: "set_down_scale",
          kind: "action",
          type: "Set",
          params: { layer: "self", path: "transform.scale", value: 0.96 },
          pins: defaultPinsForNode("action", "Set"),
        },
        {
          id: "on_up",
          kind: "event",
          type: "PointerUp",
          params: { target: "card" },
          pins: defaultPinsForNode("event", "PointerUp"),
        },
        {
          id: "set_up_scale",
          kind: "action",
          type: "Set",
          params: { layer: "card", path: "transform.scale", value: 1 },
          pins: defaultPinsForNode("action", "Set"),
        },
        {
          id: "on_key",
          kind: "event",
          type: "Key",
          params: { key: "Enter" },
          pins: defaultPinsForNode("event", "Key"),
        },
        {
          id: "set_key_var",
          kind: "action",
          type: "SetVar",
          params: { name: "log", value: "enter-pressed" },
          pins: defaultPinsForNode("action", "SetVar"),
        },
      ],
      wires: [
        { id: "w1", from: { node: "on_mount", pin: "out" }, to: { node: "show_self", pin: "in" } },
        { id: "w2", from: { node: "on_hover_in", pin: "out" }, to: { node: "set_hover_op", pin: "in" } },
        { id: "w3", from: { node: "on_hover_out", pin: "out" }, to: { node: "set_rest_op", pin: "in" } },
        { id: "w4", from: { node: "on_down", pin: "out" }, to: { node: "set_down_scale", pin: "in" } },
        { id: "w5", from: { node: "on_up", pin: "out" }, to: { node: "set_up_scale", pin: "in" } },
        { id: "w6", from: { node: "on_key", pin: "out" }, to: { node: "set_key_var", pin: "in" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([graph]);

    // Mount once at startup
    runtime.enqueueEvent({ type: "Mount" });
    let snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.card, true);

    // Other layer's hover does not trigger card
    runtime.enqueueEvent({ type: "HoverStart", target: "other_layer" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.properties.card?.["appearance.opacity"], undefined);

    // Card HoverStart -> HoverEnd
    runtime.enqueueEvent({ type: "HoverStart", target: "card" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.properties.card?.["appearance.opacity"], 0.75);

    runtime.enqueueEvent({ type: "HoverEnd", target: "card" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.properties.card?.["appearance.opacity"], 1);

    // PointerDown -> PointerUp
    runtime.enqueueEvent({ type: "PointerDown", target: "card" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.properties.card?.["transform.scale"], 0.96);

    runtime.enqueueEvent({ type: "PointerUp", target: "card" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.properties.card?.["transform.scale"], 1);

    // Key filter
    runtime.enqueueEvent({ type: "Key", key: "Escape" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_events.log, "");

    runtime.enqueueEvent({ type: "Key", key: "Enter" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_events.log, "enter-pressed");
  });

  it("evaluates variables, pure math/logic, VarChanged -> GetVar -> Compare -> Branch", () => {
    const graph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_vars",
      name: "Variables & Pure Logic",
      ownerLayerId: null,
      variables: [
        { name: "count", type: "number", default: 0 },
        { name: "mathResult", type: "number", default: 0 },
      ],
      customEvents: [],
      nodes: [
        {
          id: "click",
          kind: "event",
          type: "Click",
          params: { target: "inc_btn" },
          pins: defaultPinsForNode("event", "Click"),
        },
        {
          id: "get_count",
          kind: "pure",
          type: "GetVar",
          params: { name: "count" },
          pins: defaultPinsForNode("pure", "GetVar"),
        },
        {
          id: "add_one",
          kind: "pure",
          type: "Add",
          params: { b: 1 },
          pins: defaultPinsForNode("pure", "Add"),
        },
        {
          id: "set_count",
          kind: "action",
          type: "SetVar",
          params: { name: "count" },
          pins: defaultPinsForNode("action", "SetVar"),
        },
        {
          id: "on_count_changed",
          kind: "event",
          type: "VarChanged",
          params: { name: "count" },
          pins: defaultPinsForNode("event", "VarChanged"),
        },
        {
          id: "get_count_2",
          kind: "pure",
          type: "GetVar",
          params: { name: "count" },
          pins: defaultPinsForNode("pure", "GetVar"),
        },
        {
          id: "cmp_ge_2",
          kind: "pure",
          type: "Compare",
          params: { op: ">=", b: 2 },
          pins: defaultPinsForNode("pure", "Compare"),
        },
        {
          id: "branch",
          kind: "flow",
          type: "Branch",
          params: {},
          pins: defaultPinsForNode("flow", "Branch"),
        },
        {
          id: "show_badge",
          kind: "action",
          type: "Show",
          params: { layer: "badge" },
          pins: defaultPinsForNode("action", "Show"),
        },
        {
          id: "hide_badge",
          kind: "action",
          type: "Hide",
          params: { layer: "badge" },
          pins: defaultPinsForNode("action", "Hide"),
        },
        // Pure chain: Clamp(Multiply(Subtract(10, 2), Divide(6, 2)), 0, 20) => Clamp(24, 0, 20) = 20
        {
          id: "lit_10",
          kind: "pure",
          type: "Literal",
          params: { value: 10 },
          pins: defaultPinsForNode("pure", "Literal"),
        },
        {
          id: "sub",
          kind: "pure",
          type: "Subtract",
          params: { b: 2 },
          pins: defaultPinsForNode("pure", "Subtract"),
        },
        {
          id: "div",
          kind: "pure",
          type: "Divide",
          params: { a: 6, b: 2 },
          pins: defaultPinsForNode("pure", "Divide"),
        },
        {
          id: "mul",
          kind: "pure",
          type: "Multiply",
          params: {},
          pins: defaultPinsForNode("pure", "Multiply"),
        },
        {
          id: "clamp",
          kind: "pure",
          type: "Clamp",
          params: { min: 0, max: 20 },
          pins: defaultPinsForNode("pure", "Clamp"),
        },
        {
          id: "set_math",
          kind: "action",
          type: "SetVar",
          params: { name: "mathResult" },
          pins: defaultPinsForNode("action", "SetVar"),
        },
      ],
      wires: [
        { id: "w1", from: { node: "get_count", pin: "value" }, to: { node: "add_one", pin: "a" } },
        { id: "w2", from: { node: "add_one", pin: "result" }, to: { node: "set_count", pin: "value" } },
        { id: "w3", from: { node: "click", pin: "out" }, to: { node: "set_count", pin: "in" } },
        { id: "w4", from: { node: "get_count_2", pin: "value" }, to: { node: "cmp_ge_2", pin: "a" } },
        { id: "w5", from: { node: "cmp_ge_2", pin: "result" }, to: { node: "branch", pin: "condition" } },
        { id: "w6", from: { node: "on_count_changed", pin: "out" }, to: { node: "branch", pin: "in" } },
        { id: "w7", from: { node: "branch", pin: "then" }, to: { node: "show_badge", pin: "in" } },
        { id: "w8", from: { node: "branch", pin: "else" }, to: { node: "hide_badge", pin: "in" } },
        { id: "w9", from: { node: "lit_10", pin: "value" }, to: { node: "sub", pin: "a" } },
        { id: "w10", from: { node: "sub", pin: "result" }, to: { node: "mul", pin: "a" } },
        { id: "w11", from: { node: "div", pin: "result" }, to: { node: "mul", pin: "b" } },
        { id: "w12", from: { node: "mul", pin: "result" }, to: { node: "clamp", pin: "value" } },
        { id: "w13", from: { node: "clamp", pin: "result" }, to: { node: "set_math", pin: "value" } },
        { id: "w14", from: { node: "show_badge", pin: "out" }, to: { node: "set_math", pin: "in" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([graph]);

    // First click: count -> 1, VarChanged fires -> Compare(1 >= 2) false -> Hide(badge)
    runtime.enqueueEvent({ type: "Click", target: "inc_btn" });
    let snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_vars.count, 1);
    assert.equal(snap.visibility.badge, false);
    assert.equal(snap.variables.g_vars.mathResult, 0);

    // Second click: count -> 2, VarChanged fires -> Compare(2 >= 2) true -> Show(badge) -> SetVar(mathResult = 20)
    runtime.enqueueEvent({ type: "Click", target: "inc_btn" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_vars.count, 2);
    assert.equal(snap.visibility.badge, true);
    assert.equal(snap.variables.g_vars.mathResult, 20);
  });

  it("evaluates Min, Max, Divide-by-zero, And, Or, Not, GetProperty, GetAttribute, GetContact, RandomRange", () => {
    const graph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_pure_all",
      name: "All Pure Nodes",
      ownerLayerId: "hero",
      variables: [
        { name: "vMin", type: "number", default: 0 },
        { name: "vMax", type: "number", default: 0 },
        { name: "vDiv0", type: "number", default: 99 },
        { name: "vLogic", type: "bool", default: false },
        { name: "vProp", type: "number", default: 0 },
        { name: "vAttr", type: "string", default: "" },
        { name: "vRand", type: "number", default: 0 },
        { name: "vContactOther", type: "string", default: "" },
      ],
      customEvents: [],
      nodes: [
        {
          id: "evt",
          kind: "event",
          type: "OverlapBegin",
          params: {},
          pins: defaultPinsForNode("event", "OverlapBegin"),
        },
        {
          id: "seq",
          kind: "flow",
          type: "Sequence",
          params: {},
          pins: [
            { id: "in", direction: "in", kind: "exec" },
            { id: "then0", direction: "out", kind: "exec" },
            { id: "then1", direction: "out", kind: "exec" },
            { id: "then2", direction: "out", kind: "exec" },
            { id: "then3", direction: "out", kind: "exec" },
            { id: "then4", direction: "out", kind: "exec" },
            { id: "then5", direction: "out", kind: "exec" },
            { id: "then6", direction: "out", kind: "exec" },
            { id: "then7", direction: "out", kind: "exec" },
          ],
        },
        { id: "p_min", kind: "pure", type: "Min", params: { a: 8, b: 3 }, pins: defaultPinsForNode("pure", "Min") },
        { id: "p_max", kind: "pure", type: "Max", params: { a: 8, b: 3 }, pins: defaultPinsForNode("pure", "Max") },
        { id: "p_div0", kind: "pure", type: "Divide", params: { a: 5, b: 0 }, pins: defaultPinsForNode("pure", "Divide") },
        { id: "p_not", kind: "pure", type: "Not", params: { value: false }, pins: defaultPinsForNode("pure", "Not") },
        { id: "p_or", kind: "pure", type: "Or", params: { a: false, b: true }, pins: defaultPinsForNode("pure", "Or") },
        { id: "p_and", kind: "pure", type: "And", params: {}, pins: defaultPinsForNode("pure", "And") },
        { id: "p_prop", kind: "pure", type: "GetProperty", params: { layer: "self", path: "appearance.opacity" }, pins: defaultPinsForNode("pure", "GetProperty") },
        { id: "p_attr", kind: "pure", type: "GetAttribute", params: { layer: "self", name: "dataRole" }, pins: defaultPinsForNode("pure", "GetAttribute") },
        { id: "p_rand", kind: "pure", type: "RandomRange", params: { min: 10, max: 20 }, pins: defaultPinsForNode("pure", "RandomRange") },
        { id: "p_contact", kind: "pure", type: "GetContact", params: {}, pins: defaultPinsForNode("pure", "GetContact") },

        { id: "s_min", kind: "action", type: "SetVar", params: { name: "vMin" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_max", kind: "action", type: "SetVar", params: { name: "vMax" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_div0", kind: "action", type: "SetVar", params: { name: "vDiv0" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_logic", kind: "action", type: "SetVar", params: { name: "vLogic" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_prop", kind: "action", type: "SetVar", params: { name: "vProp" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_attr", kind: "action", type: "SetVar", params: { name: "vAttr" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_rand", kind: "action", type: "SetVar", params: { name: "vRand" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_contact", kind: "action", type: "SetVar", params: { name: "vContactOther" }, pins: defaultPinsForNode("action", "SetVar") },
      ],
      wires: [
        { id: "w0", from: { node: "evt", pin: "out" }, to: { node: "seq", pin: "in" } },
        { id: "w1", from: { node: "seq", pin: "then0" }, to: { node: "s_min", pin: "in" } },
        { id: "w2", from: { node: "p_min", pin: "result" }, to: { node: "s_min", pin: "value" } },
        { id: "w3", from: { node: "seq", pin: "then1" }, to: { node: "s_max", pin: "in" } },
        { id: "w4", from: { node: "p_max", pin: "result" }, to: { node: "s_max", pin: "value" } },
        { id: "w5", from: { node: "seq", pin: "then2" }, to: { node: "s_div0", pin: "in" } },
        { id: "w6", from: { node: "p_div0", pin: "result" }, to: { node: "s_div0", pin: "value" } },
        { id: "w7", from: { node: "p_not", pin: "result" }, to: { node: "p_and", pin: "a" } },
        { id: "w8", from: { node: "p_or", pin: "result" }, to: { node: "p_and", pin: "b" } },
        { id: "w9", from: { node: "seq", pin: "then3" }, to: { node: "s_logic", pin: "in" } },
        { id: "w10", from: { node: "p_and", pin: "result" }, to: { node: "s_logic", pin: "value" } },
        { id: "w11", from: { node: "seq", pin: "then4" }, to: { node: "s_prop", pin: "in" } },
        { id: "w12", from: { node: "p_prop", pin: "value" }, to: { node: "s_prop", pin: "value" } },
        { id: "w13", from: { node: "seq", pin: "then5" }, to: { node: "s_attr", pin: "in" } },
        { id: "w14", from: { node: "p_attr", pin: "value" }, to: { node: "s_attr", pin: "value" } },
        { id: "w15", from: { node: "seq", pin: "then6" }, to: { node: "s_rand", pin: "in" } },
        { id: "w16", from: { node: "p_rand", pin: "result" }, to: { node: "s_rand", pin: "value" } },
        { id: "w17", from: { node: "seq", pin: "then7" }, to: { node: "s_contact", pin: "in" } },
        { id: "w18", from: { node: "p_contact", pin: "other" }, to: { node: "s_contact", pin: "value" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([graph], {
      seed: 42,
      readProperty: (layerId, path) => (layerId === "hero" && path === "appearance.opacity" ? 0.5 : undefined),
      readAttribute: (layerId, name) => (layerId === "hero" && name === "dataRole" ? "cta" : undefined),
    });

    runtime.enqueueEvent({
      type: "OverlapBegin",
      target: "hero",
      payload: { self: "hero", other: "wall", point: [10, 20], normal: [0, -1] },
    });
    const snap = runtime.stepFrame(1 / 60);

    assert.equal(snap.variables.g_pure_all.vMin, 3);
    assert.equal(snap.variables.g_pure_all.vMax, 8);
    assert.equal(snap.variables.g_pure_all.vDiv0, 0);
    assert.equal(snap.variables.g_pure_all.vLogic, true);
    assert.equal(snap.variables.g_pure_all.vProp, 0.5);
    assert.equal(snap.variables.g_pure_all.vAttr, "cta");
    assert.equal(snap.variables.g_pure_all.vContactOther, "wall");
    const randVal = snap.variables.g_pure_all.vRand as number;
    assert.ok(randVal >= 10 && randVal <= 20);
  });

  it("executes FlipFlop, DoOnce + reset, Gate, Sequence, and ForEach (capped at maxLoopIterations)", () => {
    const graph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_flow",
      name: "Flow Nodes",
      ownerLayerId: null,
      variables: [
        { name: "isA", type: "bool", default: false },
        { name: "onceCount", type: "number", default: 0 },
        { name: "gateHits", type: "number", default: 0 },
        { name: "loopSum", type: "number", default: 0 },
        { name: "seqOrder", type: "string", default: "" },
      ],
      customEvents: [],
      nodes: [
        // 1. FlipFlop
        { id: "e_flip", kind: "event", type: "Click", params: { target: "btn_flip" }, pins: defaultPinsForNode("event", "Click") },
        { id: "flip", kind: "flow", type: "FlipFlop", params: {}, pins: defaultPinsForNode("flow", "FlipFlop") },
        { id: "show_a", kind: "action", type: "Show", params: { layer: "panel_a" }, pins: defaultPinsForNode("action", "Show") },
        { id: "hide_a", kind: "action", type: "Hide", params: { layer: "panel_a" }, pins: defaultPinsForNode("action", "Hide") },
        { id: "set_isA", kind: "action", type: "SetVar", params: { name: "isA" }, pins: defaultPinsForNode("action", "SetVar") },

        // 2. DoOnce + reset
        { id: "e_once", kind: "event", type: "Click", params: { target: "btn_once" }, pins: defaultPinsForNode("event", "Click") },
        { id: "e_reset", kind: "event", type: "Click", params: { target: "btn_reset" }, pins: defaultPinsForNode("event", "Click") },
        { id: "do_once", kind: "flow", type: "DoOnce", params: {}, pins: defaultPinsForNode("flow", "DoOnce") },
        { id: "g_once", kind: "pure", type: "GetVar", params: { name: "onceCount" }, pins: defaultPinsForNode("pure", "GetVar") },
        { id: "add_once", kind: "pure", type: "Add", params: { b: 1 }, pins: defaultPinsForNode("pure", "Add") },
        { id: "s_once", kind: "action", type: "SetVar", params: { name: "onceCount" }, pins: defaultPinsForNode("action", "SetVar") },

        // 3. Gate
        { id: "e_gate_enter", kind: "event", type: "Click", params: { target: "btn_gate_enter" }, pins: defaultPinsForNode("event", "Click") },
        { id: "e_gate_close", kind: "event", type: "Click", params: { target: "btn_gate_close" }, pins: defaultPinsForNode("event", "Click") },
        { id: "e_gate_toggle", kind: "event", type: "Click", params: { target: "btn_gate_toggle" }, pins: defaultPinsForNode("event", "Click") },
        { id: "gate", kind: "flow", type: "Gate", params: {}, pins: defaultPinsForNode("flow", "Gate") },
        { id: "g_gate", kind: "pure", type: "GetVar", params: { name: "gateHits" }, pins: defaultPinsForNode("pure", "GetVar") },
        { id: "add_gate", kind: "pure", type: "Add", params: { b: 1 }, pins: defaultPinsForNode("pure", "Add") },
        { id: "s_gate", kind: "action", type: "SetVar", params: { name: "gateHits" }, pins: defaultPinsForNode("action", "SetVar") },

        // 4. Sequence + ForEach
        { id: "e_seq", kind: "event", type: "Click", params: { target: "btn_seq" }, pins: defaultPinsForNode("event", "Click") },
        { id: "seq", kind: "flow", type: "Sequence", params: {}, pins: defaultPinsForNode("flow", "Sequence") },
        { id: "s_first", kind: "action", type: "SetVar", params: { name: "seqOrder", value: "first" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "s_second", kind: "action", type: "SetVar", params: { name: "seqOrder", value: "second" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "foreach", kind: "flow", type: "ForEach", params: { count: 10 }, pins: defaultPinsForNode("flow", "ForEach") },
        { id: "g_sum", kind: "pure", type: "GetVar", params: { name: "loopSum" }, pins: defaultPinsForNode("pure", "GetVar") },
        { id: "add_idx", kind: "pure", type: "Add", params: {}, pins: defaultPinsForNode("pure", "Add") },
        { id: "s_sum", kind: "action", type: "SetVar", params: { name: "loopSum" }, pins: defaultPinsForNode("action", "SetVar") },
        { id: "show_done", kind: "action", type: "Show", params: { layer: "loop_done" }, pins: defaultPinsForNode("action", "Show") },
      ],
      wires: [
        // FlipFlop
        { id: "wf1", from: { node: "e_flip", pin: "out" }, to: { node: "flip", pin: "in" } },
        { id: "wf2", from: { node: "flip", pin: "a" }, to: { node: "show_a", pin: "in" } },
        { id: "wf3", from: { node: "flip", pin: "b" }, to: { node: "hide_a", pin: "in" } },
        { id: "wf4", from: { node: "flip", pin: "isA" }, to: { node: "set_isA", pin: "value" } },
        { id: "wf5", from: { node: "show_a", pin: "out" }, to: { node: "set_isA", pin: "in" } },

        // DoOnce
        { id: "wo1", from: { node: "e_once", pin: "out" }, to: { node: "do_once", pin: "in" } },
        { id: "wo2", from: { node: "e_reset", pin: "out" }, to: { node: "do_once", pin: "reset" } },
        { id: "wo3", from: { node: "do_once", pin: "completed" }, to: { node: "s_once", pin: "in" } },
        { id: "wo4", from: { node: "g_once", pin: "value" }, to: { node: "add_once", pin: "a" } },
        { id: "wo5", from: { node: "add_once", pin: "result" }, to: { node: "s_once", pin: "value" } },

        // Gate
        { id: "wg1", from: { node: "e_gate_enter", pin: "out" }, to: { node: "gate", pin: "enter" } },
        { id: "wg2", from: { node: "e_gate_close", pin: "out" }, to: { node: "gate", pin: "close" } },
        { id: "wg3", from: { node: "e_gate_toggle", pin: "out" }, to: { node: "gate", pin: "toggle" } },
        { id: "wg4", from: { node: "gate", pin: "exit" }, to: { node: "s_gate", pin: "in" } },
        { id: "wg5", from: { node: "g_gate", pin: "value" }, to: { node: "add_gate", pin: "a" } },
        { id: "wg6", from: { node: "add_gate", pin: "result" }, to: { node: "s_gate", pin: "value" } },

        // Sequence & ForEach
        { id: "ws1", from: { node: "e_seq", pin: "out" }, to: { node: "seq", pin: "in" } },
        { id: "ws2", from: { node: "seq", pin: "then0" }, to: { node: "s_first", pin: "in" } },
        { id: "ws3", from: { node: "seq", pin: "then1" }, to: { node: "s_second", pin: "in" } },
        { id: "ws4", from: { node: "s_second", pin: "out" }, to: { node: "foreach", pin: "in" } },
        { id: "wl1", from: { node: "foreach", pin: "loopBody" }, to: { node: "s_sum", pin: "in" } },
        { id: "wl2", from: { node: "g_sum", pin: "value" }, to: { node: "add_idx", pin: "a" } },
        { id: "wl3", from: { node: "foreach", pin: "index" }, to: { node: "add_idx", pin: "b" } },
        { id: "wl4", from: { node: "add_idx", pin: "result" }, to: { node: "s_sum", pin: "value" } },
        { id: "wl5", from: { node: "foreach", pin: "completed" }, to: { node: "show_done", pin: "in" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([graph], { maxLoopIterations: 4 });

    // FlipFlop: A -> B -> A
    runtime.enqueueEvent({ type: "Click", target: "btn_flip" });
    let snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.panel_a, true);
    assert.equal(snap.variables.g_flow.isA, true);

    runtime.enqueueEvent({ type: "Click", target: "btn_flip" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.panel_a, false);

    // DoOnce: fires once, ignores second, resets, fires again
    runtime.enqueueEvent({ type: "Click", target: "btn_once" });
    runtime.enqueueEvent({ type: "Click", target: "btn_once" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_flow.onceCount, 1);

    runtime.enqueueEvent({ type: "Click", target: "btn_reset" });
    runtime.enqueueEvent({ type: "Click", target: "btn_once" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_flow.onceCount, 2);

    // Gate: open initially -> 1, close -> still 1, toggle (re-open) -> 2
    runtime.enqueueEvent({ type: "Click", target: "btn_gate_enter" });
    runtime.enqueueEvent({ type: "Click", target: "btn_gate_close" });
    runtime.enqueueEvent({ type: "Click", target: "btn_gate_enter" });
    runtime.enqueueEvent({ type: "Click", target: "btn_gate_toggle" });
    runtime.enqueueEvent({ type: "Click", target: "btn_gate_enter" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_flow.gateHits, 2);

    // Sequence + ForEach capped at 4 iterations (indices 0+1+2+3 = 6)
    runtime.enqueueEvent({ type: "Click", target: "btn_seq" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.variables.g_flow.seqOrder, "second");
    assert.equal(snap.variables.g_flow.loopSum, 6);
    assert.equal(snap.visibility.loop_done, true);
  });

  it("advances latent Wait and SpringTo smoothly across multiple stepFrame calls", () => {
    const graph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_latent",
      name: "Latent Wait & SpringTo",
      ownerLayerId: "box",
      variables: [],
      customEvents: [],
      nodes: [
        {
          id: "click",
          kind: "event",
          type: "Click",
          params: { target: "self" },
          pins: defaultPinsForNode("event", "Click"),
        },
        {
          id: "wait",
          kind: "action",
          type: "Wait",
          params: { seconds: 0.3 },
          pins: defaultPinsForNode("action", "Wait"),
        },
        {
          id: "spring",
          kind: "action",
          type: "SpringTo",
          params: { layer: "self", path: "transform.x", value: 200, time: 0.25, bounce: 0 },
          pins: defaultPinsForNode("action", "SpringTo"),
        },
        {
          id: "done_show",
          kind: "action",
          type: "Show",
          params: { layer: "settled_badge" },
          pins: defaultPinsForNode("action", "Show"),
        },
      ],
      wires: [
        { id: "w1", from: { node: "click", pin: "out" }, to: { node: "wait", pin: "in" } },
        { id: "w2", from: { node: "wait", pin: "out" }, to: { node: "spring", pin: "in" } },
        { id: "w3", from: { node: "spring", pin: "out" }, to: { node: "done_show", pin: "in" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([graph]);
    runtime.enqueueEvent({ type: "Click", target: "box" });

    // Frame 1 (Click fires -> Wait(0.3s) queued at elapsed 0)
    let snap = runtime.stepFrame(0.1);
    assert.equal(snap.activeContinuations.length, 1);
    assert.equal(snap.activeContinuations[0].nodeType, "Wait");
    assert.equal(snap.visibility.settled_badge, undefined);

    // Frame 2 (+0.1s -> elapsed 0.1s): Wait still pending
    snap = runtime.stepFrame(0.1);
    assert.equal(snap.activeContinuations.length, 1);
    assert.equal(snap.activeContinuations[0].nodeType, "Wait");

    // Frame 3 (+0.1s -> elapsed 0.2s): Wait still pending
    snap = runtime.stepFrame(0.1);
    assert.equal(snap.activeContinuations.length, 1);
    assert.equal(snap.activeContinuations[0].nodeType, "Wait");

    // Frame 4 (+0.1s -> elapsed 0.3s): Wait resolves -> queues SpringTo
    snap = runtime.stepFrame(0.1);
    assert.equal(snap.activeContinuations.length, 1);
    assert.equal(snap.activeContinuations[0].nodeType, "SpringTo");

    // Advance SpringTo across multiple frames; observe intermediate values strictly between 0 and 200
    snap = runtime.stepFrame(0.05);
    const midX = snap.properties.box?.["transform.x"] as number;
    assert.ok(midX > 0 && midX < 200, `Expected mid spring x in (0, 200), got ${midX}`);
    assert.equal(snap.visibility.settled_badge, undefined);

    // Step until settled
    for (let i = 0; i < 30 && snap.activeContinuations.length > 0; i++) {
      snap = runtime.stepFrame(0.05);
    }
    assert.equal(snap.activeContinuations.length, 0);
    assert.equal(snap.properties.box?.["transform.x"], 200);
    assert.equal(snap.visibility.settled_badge, true);
  });

  it("executes Set, SetState, Emit -> Custom, transport commands, ScrollTo, FocusLayer, and OpenURL", () => {
    const transportLog: TransportCommand[] = [];
    const openedUrls: string[] = [];

    const graph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_actions",
      name: "Actions & Transport",
      ownerLayerId: "hero",
      variables: [],
      customEvents: [{ name: "GoLive" }],
      nodes: [
        { id: "click", kind: "event", type: "Click", params: { target: "self" }, pins: defaultPinsForNode("event", "Click") },
        { id: "set_op", kind: "action", type: "Set", params: { layer: "self", path: "appearance.opacity", value: 0.9 }, pins: defaultPinsForNode("action", "Set") },
        { id: "set_st", kind: "action", type: "SetState", params: { layer: "self", state: "active" }, pins: defaultPinsForNode("action", "SetState") },
        { id: "emit_evt", kind: "action", type: "Emit", params: { name: "GoLive" }, pins: defaultPinsForNode("action", "Emit") },

        { id: "on_custom", kind: "event", type: "Custom", params: { name: "GoLive" }, pins: defaultPinsForNode("event", "Custom") },
        { id: "seq", kind: "flow", type: "Sequence", params: {}, pins: [
          { id: "in", direction: "in", kind: "exec" },
          { id: "then0", direction: "out", kind: "exec" },
          { id: "then1", direction: "out", kind: "exec" },
          { id: "then2", direction: "out", kind: "exec" },
          { id: "then3", direction: "out", kind: "exec" },
          { id: "then4", direction: "out", kind: "exec" },
        ] },
        { id: "play", kind: "action", type: "Play", params: { clip: "intro" }, pins: defaultPinsForNode("action", "Play") },
        { id: "pause", kind: "action", type: "Pause", params: { clip: "intro" }, pins: defaultPinsForNode("action", "Pause") },
        { id: "scroll", kind: "action", type: "ScrollTo", params: { layer: "section2", offset: 120 }, pins: defaultPinsForNode("action", "ScrollTo") },
        { id: "focus", kind: "action", type: "FocusLayer", params: { layer: "input1" }, pins: defaultPinsForNode("action", "FocusLayer") },
        { id: "open_url", kind: "action", type: "OpenURL", params: { url: "https://example.com" }, pins: defaultPinsForNode("action", "OpenURL") },
      ],
      wires: [
        { id: "w1", from: { node: "click", pin: "out" }, to: { node: "set_op", pin: "in" } },
        { id: "w2", from: { node: "set_op", pin: "out" }, to: { node: "set_st", pin: "in" } },
        { id: "w3", from: { node: "set_st", pin: "out" }, to: { node: "emit_evt", pin: "in" } },
        { id: "w4", from: { node: "on_custom", pin: "out" }, to: { node: "seq", pin: "in" } },
        { id: "w5", from: { node: "seq", pin: "then0" }, to: { node: "play", pin: "in" } },
        { id: "w6", from: { node: "seq", pin: "then1" }, to: { node: "pause", pin: "in" } },
        { id: "w7", from: { node: "seq", pin: "then2" }, to: { node: "scroll", pin: "in" } },
        { id: "w8", from: { node: "seq", pin: "then3" }, to: { node: "focus", pin: "in" } },
        { id: "w9", from: { node: "seq", pin: "then4" }, to: { node: "open_url", pin: "in" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([graph], {
      onTransportCommand: (cmd) => transportLog.push(cmd),
      onOpenUrl: (url) => openedUrls.push(url),
    });

    runtime.enqueueEvent({ type: "Click", target: "hero" });
    const snap = runtime.stepFrame(1 / 60);

    assert.equal(snap.properties.hero?.["appearance.opacity"], 0.9);
    assert.equal(snap.states.hero, "active");
    assert.deepEqual(
      snap.transportCommands.map((c) => `${c.command}:${c.clip}`),
      ["Play:intro", "Pause:intro"],
    );
    assert.equal(transportLog.length, 2);
    assert.deepEqual(openedUrls, ["https://example.com"]);
    assert.ok(snap.emittedActions.some((a) => a.actionType === "ScrollTo" && a.layer === "section2"));
    assert.ok(snap.emittedActions.some((a) => a.actionType === "FocusLayer" && a.layer === "input1"));
  });

  it("enforces maxNodesPerFrame against infinite loops, caps trace log ring buffer, and supports syncGraphs/reset", () => {
    const loopGraph: InteractionGraph = InteractionGraphSchema.parse({
      id: "g_loop",
      name: "Infinite Emit Loop",
      ownerLayerId: null,
      variables: [],
      customEvents: [{ name: "Ping" }],
      nodes: [
        { id: "on_ping", kind: "event", type: "Custom", params: { name: "Ping" }, pins: defaultPinsForNode("event", "Custom") },
        { id: "emit_ping", kind: "action", type: "Emit", params: { name: "Ping" }, pins: defaultPinsForNode("action", "Emit") },
      ],
      wires: [
        { id: "w1", from: { node: "on_ping", pin: "out" }, to: { node: "emit_ping", pin: "in" } },
      ],
    });

    const runtime = createInteractionGraphRuntime([loopGraph], {
      maxNodesPerFrame: 25,
      maxTraceEntries: 10,
    });

    runtime.enqueueEvent({ type: "Custom", name: "Ping" });
    let snap = runtime.stepFrame(1 / 60);

    assert.ok(snap.budgetExceededCount >= 1, "Expected budgetExceededCount >= 1 on runaway Emit loop");
    assert.equal(snap.trace.length, 10, "Trace ring buffer must be capped at maxTraceEntries");

    // syncGraphs replaces graphs cleanly
    runtime.syncGraphs([buildGlassBorderGraph()]);
    runtime.enqueueEvent({ type: "Click", target: "gb_pay" });
    snap = runtime.stepFrame(1 / 60);
    assert.equal(snap.visibility.gb_payopen, true);

    // reset clears runtime state
    runtime.reset();
    snap = runtime.snapshot();
    assert.equal(snap.frame, 0);
    assert.equal(snap.trace.length, 0);
    assert.deepEqual(snap.visibility, {});
    assert.equal(snap.budgetExceededCount, 0);
  });
});
