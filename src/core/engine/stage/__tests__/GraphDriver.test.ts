import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { DocBuilder } from "../../../document/__tests__/fixtures/builder";
import { InteractionGraphSchema, type InteractionGraph } from "../../../document/graph";
import type { MotionDocument } from "../../../document/schema";
import type { InputSource, MeasuredRect } from "../../../bindings/inputBus";
import { selectRenderable } from "../../../render/RenderLayer";
import { LayerNodeRegistry } from "../../../render/LayerNodeRegistry";
import type { StageRenderer } from "../../../render/StageRenderer";
import { FrameScheduler } from "../../../time/scheduler";
import { documentStore } from "../../../store/documentState";
import { defaultPinsForNode } from "../../../nodescript/graphSchemaAdapter";
import { GraphDriver, graphLayerIds } from "../GraphDriver";
import { useGraphRuntimeStore } from "../graphRuntimeStore";
import { StageAdapters } from "../StageAdapters";
import { getGraphDriverSnapshot, installStageEngine } from "../StageEngine";
import type { StyledElement } from "../types";

function fakeElement(initial: Record<string, string> = {}): StyledElement & { values: Map<string, string> } {
  const values = new Map(Object.entries(initial));
  return {
    values,
    style: {
      setProperty(name: string, value: string) {
        values.set(name, value);
      },
      removeProperty(name: string) {
        const old = values.get(name) ?? "";
        values.delete(name);
        return old;
      },
      getPropertyValue(name: string) {
        return values.get(name) ?? "";
      },
    },
  };
}

interface MockInputController {
  source: InputSource;
  setPointer: (p: { x: number; y: number; down?: boolean } | null) => void;
  clickAt: (x: number, y: number) => void;
  setKeys: (keys: string[]) => void;
}

function createMockInput(rects: Record<string, MeasuredRect | null>): MockInputController {
  let ptr: { x: number; y: number; down: boolean; coarse: boolean; pressure: number; type: "mouse" } | null = null;
  let presses = 0;
  let keys = new Set<string>();

  return {
    source: {
      pointer: () => ptr,
      presses: () => presses,
      pageSize: () => ({ width: 800, height: 600 }),
      scroll: () => ({ y: 0, max: 0 }),
      layerRect: (id) => rects[id] ?? null,
      keysDown: () => keys,
    },
    setPointer(p) {
      ptr = p ? { x: p.x, y: p.y, down: Boolean(p.down), coarse: false, pressure: p.down ? 0.5 : 0, type: "mouse" } : null;
    },
    clickAt(x, y) {
      presses++;
      ptr = { x, y, down: false, coarse: false, pressure: 0, type: "mouse" };
    },
    setKeys(next) {
      keys = new Set(next);
    },
  };
}

function buildGlassBorderDoc(): {
  doc: MotionDocument;
  rects: Record<string, MeasuredRect>;
  ids: {
    root: string;
    main: string;
    pay: string;
    payLabel: string;
    req: string;
    payOpen: string;
    payClose: string;
    reqOpen: string;
    reqClose: string;
  };
} {
  const b = new DocBuilder();
  const root = b.layer("container", "Glass Border Root", null, { "frame.x": 0, "frame.y": 0, "frame.width": 560, "frame.height": 140 });
  const main = b.layer("container", "Main", root, { "frame.x": 0, "frame.y": 32, "frame.width": 560, "frame.height": 76 });
  const pay = b.layer("container", "Pay", main, { "frame.x": 0, "frame.y": 32, "frame.width": 190, "frame.height": 76 });
  const payLabel = b.layer("text", "Pay Label", pay, { "frame.x": 84, "frame.y": 54, "frame.width": 96, "frame.height": 32 });
  const req = b.layer("container", "Request", main, { "frame.x": 206, "frame.y": 32, "frame.width": 250, "frame.height": 76 });

  const payOpen = b.layer("container", "Pay Open", root, { "frame.x": 0, "frame.y": 32, "frame.width": 560, "frame.height": 76 });
  const payClose = b.layer("container", "Pay Close", payOpen, { "frame.x": 392, "frame.y": 32, "frame.width": 76, "frame.height": 76 });

  const reqOpen = b.layer("container", "Request Open", root, { "frame.x": 0, "frame.y": 32, "frame.width": 560, "frame.height": 76 });
  const reqClose = b.layer("container", "Request Close", reqOpen, { "frame.x": 0, "frame.y": 32, "frame.width": 76, "frame.height": 76 });

  const doc = b.build();
  doc.layers[payOpen].visible = false;
  doc.layers[reqOpen].visible = false;

  const exOut = { id: "out", kind: "exec" as const, direction: "out" as const };
  const exIn = { id: "in", kind: "exec" as const, direction: "in" as const };
  const nodes: InteractionGraph["nodes"] = [];
  const wires: InteractionGraph["wires"] = [];
  const addFlow = (key: string, click: string, hide: string, show: string) => {
    nodes.push({ id: `${key}_e`, kind: "event", type: "Click", params: { target: click }, pins: [exOut] });
    nodes.push({ id: `${key}_h`, kind: "action", type: "Hide", params: { layer: hide }, pins: [exIn, exOut] });
    nodes.push({ id: `${key}_s`, kind: "action", type: "Show", params: { layer: show }, pins: [exIn, exOut] });
    wires.push({ id: `${key}_w1`, from: { node: `${key}_e`, pin: "out" }, to: { node: `${key}_h`, pin: "in" } });
    wires.push({ id: `${key}_w2`, from: { node: `${key}_h`, pin: "out" }, to: { node: `${key}_s`, pin: "in" } });
  };
  addFlow("pay", pay, main, payOpen);
  addFlow("req", req, main, reqOpen);
  addFlow("xp", payClose, payOpen, main);
  addFlow("xr", reqClose, reqOpen, main);

  doc.graphs = {
    gb_graph: InteractionGraphSchema.parse({
      id: "gb_graph",
      name: "Glass Border",
      ownerLayerId: root,
      variables: [],
      customEvents: [],
      nodes,
      wires,
    }),
  };

  // Note: payClose (x: 392..468) deliberately overlaps req (x: 206..456)!
  // Even though all rects are populated in this mock, hidden layers must never intercept clicks.
  const rects: Record<string, MeasuredRect> = {
    [root]: { x: 0, y: 0, width: 560, height: 140 },
    [main]: { x: 0, y: 32, width: 560, height: 76 },
    [pay]: { x: 0, y: 32, width: 190, height: 76 },
    [payLabel]: { x: 84, y: 54, width: 96, height: 32 },
    [req]: { x: 206, y: 32, width: 250, height: 76 },
    [payOpen]: { x: 0, y: 32, width: 560, height: 76 },
    [payClose]: { x: 392, y: 32, width: 76, height: 76 },
    [reqOpen]: { x: 0, y: 32, width: 560, height: 76 },
    [reqClose]: { x: 0, y: 32, width: 76, height: 76 },
  };

  return {
    doc,
    rects,
    ids: { root, main, pay, payLabel, req, payOpen, payClose, reqOpen, reqClose },
  };
}

describe("Phase 3.3: GraphDriver & Preview Overrides", () => {
  beforeEach(() => {
    useGraphRuntimeStore.getState().resetGraphRuntime();
  });

  it("selectRenderable honors optional visibilityOverrides without altering omitted behavior", () => {
    const { doc, ids } = buildGlassBorderDoc();
    const layers = doc.layers;
    const roots = Object.values(layers).filter((l) => l.parentId === null).map((l) => l.id);

    const baseline = selectRenderable(layers, roots, true);
    const { root, main, pay, req, payOpen, payClose } = ids;
    assert.equal(baseline.has(root), true);
    assert.equal(baseline.has(main), true);
    assert.equal(baseline.has(pay), true);
    assert.equal(baseline.has(req), true);
    assert.equal(baseline.has(payOpen), false);
    assert.equal(baseline.has(payClose), false);

    const overridden = selectRenderable(layers, roots, true, { [main]: false, [payOpen]: true });
    assert.equal(overridden.has(main), false);
    assert.equal(overridden.has(pay), false);
    assert.equal(overridden.has(payOpen), true);
    assert.equal(overridden.has(payClose), true);
  });

  it("hit-tests glassborder Click -> Hide -> Show without letting hidden layers intercept overlapping clicks", () => {
    const { doc, rects, ids } = buildGlassBorderDoc();
    const { root, main, payOpen, reqOpen } = ids;
    const input = createMockInput(rects);
    let live = true;

    const driver = new GraphDriver({
      getDocument: () => doc,
      source: input.source,
      live: () => live,
      listenKeyboard: false,
    });

    // Initial live frame (sets baseline presses, fires Mount if any)
    input.setPointer({ x: 10, y: 10 });
    driver.update(1 / 60);
    assert.equal(useGraphRuntimeStore.getState().active, true);

    // 1) Click at (410, 60): overlaps BOTH hidden payClose and visible req.
    //    Must hit req (NOT hidden payClose), hiding main and showing reqOpen.
    input.clickAt(410, 60);
    let frame = driver.update(1 / 60);
    assert.equal(frame.visibility[main], false);
    assert.equal(frame.visibility[reqOpen], true);
    assert.equal(frame.visibility[payOpen], undefined);
    // Persisted document layers remain untouched!
    assert.notEqual(doc.layers[main].visible, false);
    assert.equal(doc.layers[reqOpen].visible, false);

    // Click Request Close at (30, 60) -> hides reqOpen, shows main
    input.clickAt(30, 60);
    frame = driver.update(1 / 60);
    assert.equal(frame.visibility[reqOpen], false);
    assert.equal(frame.visibility[main], true);

    // 2) Click Pay Label at (100, 60) inside Pay -> bubbles to Pay, hides main, shows payOpen
    input.clickAt(100, 60);
    frame = driver.update(1 / 60);
    assert.equal(frame.visibility[main], false);
    assert.equal(frame.visibility[payOpen], true);
    assert.deepEqual(useGraphRuntimeStore.getState().visibility, {
      [main]: false,
      [reqOpen]: false,
      [payOpen]: true,
    });

    // 3) While main is hidden, clicking (100, 60) must NOT re-trigger hidden Pay!
    input.clickAt(100, 60);
    frame = driver.update(1 / 60);
    assert.equal(frame.visibility[main], false);
    assert.equal(frame.visibility[payOpen], true);

    // 4) Now click at (410, 60): payClose is visible and MUST hit, hiding payOpen and showing main
    input.clickAt(410, 60);
    frame = driver.update(1 / 60);
    assert.equal(frame.visibility[payOpen], false);
    assert.equal(frame.visibility[main], true);

    // 5) Re-hit Pay once shown again at (100, 60)
    input.clickAt(100, 60);
    frame = driver.update(1 / 60);
    assert.equal(frame.visibility[main], false);
    assert.equal(frame.visibility[payOpen], true);

    // 6) Exit Preview -> resets runtime state and store cleanly
    const tokenBefore = useGraphRuntimeStore.getState().resetToken;
    live = false;
    driver.update(1 / 60);
    assert.equal(driver.idle, true);
    assert.equal(useGraphRuntimeStore.getState().active, false);
    assert.deepEqual(useGraphRuntimeStore.getState().visibility, {});
    assert.equal(useGraphRuntimeStore.getState().resetToken, tokenBefore + 1);
    assert.notEqual(doc.layers[root].visible, false);

    driver.dispose();
  });

  it("emits Mount once, tracks HoverStart/HoverEnd across child labels, Key, and resets on dispose", () => {
    const b = new DocBuilder();
    const frameId = b.layer("container", "Frame", null, { "frame.x": 0, "frame.y": 0, "frame.width": 400, "frame.height": 300 });
    const cardId = b.layer("container", "Card", frameId, { "frame.x": 20, "frame.y": 20, "frame.width": 160, "frame.height": 80, "appearance.opacity": 1 });
    const labelId = b.layer("text", "Label", cardId, { "frame.x": 40, "frame.y": 40, "frame.width": 80, "frame.height": 24 });
    const doc = b.build();

    doc.graphs = {
      g_hover: InteractionGraphSchema.parse({
        id: "g_hover",
        name: "Hover & Mount",
        ownerLayerId: cardId,
        variables: [
          { name: "mountCount", type: "number", default: 0 },
          { name: "hoverCount", type: "number", default: 0 },
          { name: "keyPressed", type: "string", default: "" },
        ],
        customEvents: [],
        nodes: [
          { id: "n_mount", kind: "event", type: "Mount", params: {}, pins: defaultPinsForNode("event", "Mount") },
          { id: "n_set_mount", kind: "action", type: "SetVar", params: { name: "mountCount", value: 1 }, pins: defaultPinsForNode("action", "SetVar") },
          { id: "n_hs", kind: "event", type: "HoverStart", params: { target: "self" }, pins: defaultPinsForNode("event", "HoverStart") },
          { id: "n_set_op_in", kind: "action", type: "Set", params: { layer: "self", path: "appearance.opacity", value: 0.5 }, pins: defaultPinsForNode("action", "Set") },
          { id: "n_get_hc", kind: "pure", type: "GetVar", params: { name: "hoverCount" }, pins: defaultPinsForNode("pure", "GetVar") },
          { id: "n_add_hc", kind: "pure", type: "Add", params: { b: 1 }, pins: defaultPinsForNode("pure", "Add") },
          { id: "n_set_hc", kind: "action", type: "SetVar", params: { name: "hoverCount" }, pins: defaultPinsForNode("action", "SetVar") },
          { id: "n_he", kind: "event", type: "HoverEnd", params: { target: "self" }, pins: defaultPinsForNode("event", "HoverEnd") },
          { id: "n_set_op_out", kind: "action", type: "Set", params: { layer: "self", path: "appearance.opacity", value: 1 }, pins: defaultPinsForNode("action", "Set") },
          { id: "n_key", kind: "event", type: "Key", params: { key: "Enter" }, pins: defaultPinsForNode("event", "Key") },
          { id: "n_set_key", kind: "action", type: "SetVar", params: { name: "keyPressed", value: "Enter" }, pins: defaultPinsForNode("action", "SetVar") },
        ],
        wires: [
          { id: "w1", from: { node: "n_mount", pin: "out" }, to: { node: "n_set_mount", pin: "in" } },
          { id: "w2", from: { node: "n_hs", pin: "out" }, to: { node: "n_set_op_in", pin: "in" } },
          { id: "w3", from: { node: "n_set_op_in", pin: "out" }, to: { node: "n_set_hc", pin: "in" } },
          { id: "w4", from: { node: "n_get_hc", pin: "value" }, to: { node: "n_add_hc", pin: "a" } },
          { id: "w5", from: { node: "n_add_hc", pin: "result" }, to: { node: "n_set_hc", pin: "value" } },
          { id: "w6", from: { node: "n_he", pin: "out" }, to: { node: "n_set_op_out", pin: "in" } },
          { id: "w7", from: { node: "n_key", pin: "out" }, to: { node: "n_set_key", pin: "in" } },
        ],
      }),
    };

    const input = createMockInput({
      [frameId]: { x: 0, y: 0, width: 400, height: 300 },
      [cardId]: { x: 20, y: 20, width: 160, height: 80 },
      [labelId]: { x: 40, y: 40, width: 80, height: 24 },
    });

    const driver = new GraphDriver({
      getDocument: () => doc,
      source: input.source,
      live: () => true,
      listenKeyboard: false,
    });

    // Frame 1: Mount fires once
    input.setPointer({ x: 5, y: 5 });
    driver.update(1 / 60);
    assert.equal(useGraphRuntimeStore.getState().variables.g_hover.mountCount, 1);

    // Frame 2: Move onto card -> HoverStart fires, opacity -> 0.5
    input.setPointer({ x: 25, y: 25 });
    let frame = driver.update(1 / 60);
    assert.equal(frame.properties[cardId]?.["appearance.opacity"], 0.5);
    assert.equal(useGraphRuntimeStore.getState().variables.g_hover.hoverCount, 1);

    // Frame 3: Move onto child label inside card -> card stays hovered (no extra HoverEnd/HoverStart)
    input.setPointer({ x: 60, y: 50 });
    frame = driver.update(1 / 60);
    assert.equal(frame.properties[cardId]?.["appearance.opacity"], 0.5);
    assert.equal(useGraphRuntimeStore.getState().variables.g_hover.hoverCount, 1);

    // Frame 4: Move outside card -> HoverEnd fires, opacity -> 1
    input.setPointer({ x: 300, y: 250 });
    frame = driver.update(1 / 60);
    assert.equal(frame.properties[cardId]?.["appearance.opacity"], 1);

    // Frame 5: Key press via InputSource.keysDown
    input.setKeys(["Enter"]);
    driver.update(1 / 60);
    assert.equal(useGraphRuntimeStore.getState().variables.g_hover.keyPressed, "Enter");

    // Dispose resets store and snapshot
    driver.dispose();
    assert.equal(useGraphRuntimeStore.getState().active, false);
    assert.deepEqual(useGraphRuntimeStore.getState().variables, {});
    assert.equal(driver.snapshot().active, false);
  });

  it("integrates Set, SetState, transport actions, and dispose cleanup with StageEngine & KernelAdapter", () => {
    const b = new DocBuilder();
    const rootId = b.layer("container", "Root", null, { "frame.x": 0, "frame.y": 0, "frame.width": 400, "frame.height": 300 });
    const btnId = b.layer("container", "Btn", rootId, { "frame.x": 10, "frame.y": 10, "frame.width": 100, "frame.height": 40, "appearance.opacity": 1 });
    const targetId = b.layer("rectangle", "Box", rootId, { "frame.x": 140, "frame.y": 10, "frame.width": 80, "frame.height": 80, "appearance.opacity": 1, "transform.x": 0 });
    b.state(targetId, "accent", { "appearance.background.color": "#ef4444" });

    const doc = b.build();
    doc.graphs = {
      g_stage: InteractionGraphSchema.parse({
        id: "g_stage",
        name: "Stage Integration",
        ownerLayerId: rootId,
        variables: [],
        customEvents: [],
        nodes: [
          { id: "c", kind: "event", type: "Click", params: { target: btnId }, pins: defaultPinsForNode("event", "Click") },
          { id: "set_op", kind: "action", type: "Set", params: { layer: targetId, path: "appearance.opacity", value: 0.25 }, pins: defaultPinsForNode("action", "Set") },
          { id: "set_tx", kind: "action", type: "Set", params: { layer: targetId, path: "transform.x", value: 40 }, pins: defaultPinsForNode("action", "Set") },
          { id: "set_st", kind: "action", type: "SetState", params: { layer: targetId, state: "accent" }, pins: defaultPinsForNode("action", "SetState") },
          { id: "play_tr", kind: "action", type: "Play", params: { clip: "intro" }, pins: defaultPinsForNode("action", "Play") },
        ],
        wires: [
          { id: "w1", from: { node: "c", pin: "out" }, to: { node: "set_op", pin: "in" } },
          { id: "w2", from: { node: "set_op", pin: "out" }, to: { node: "set_tx", pin: "in" } },
          { id: "w3", from: { node: "set_tx", pin: "out" }, to: { node: "set_st", pin: "in" } },
          { id: "w4", from: { node: "set_st", pin: "out" }, to: { node: "play_tr", pin: "in" } },
        ],
      }),
    };

    assert.equal(graphLayerIds(doc).has(targetId), true);

    const prevDoc = documentStore.getState().document;
    documentStore.setState({ document: doc });

    const boxEl = fakeElement({ opacity: "1", "background-color": "transparent" });
    const registry = new LayerNodeRegistry();
    registry.register(targetId, boxEl as unknown as Element);
    const renderer = { registry } as unknown as StageRenderer;
    const scheduler = new FrameScheduler(null);
    scheduler.setDeterministic(true);

    const input = createMockInput({
      [rootId]: { x: 0, y: 0, width: 400, height: 300 },
      [btnId]: { x: 10, y: 10, width: 100, height: 40 },
      [targetId]: { x: 140, y: 10, width: 80, height: 80 },
    });

    let live = true;
    const transportLog: string[] = [];
    const adapter = new StageAdapters({ waapi: false });

    const uninstall = installStageEngine(renderer, {
      scheduler,
      adapter,
      parity: false,
      graphs: {
        getDocument: () => documentStore.getState().document,
        source: input.source,
        live: () => live,
        listenKeyboard: false,
        transport: {
          play: () => transportLog.push("play"),
          pause: () => transportLog.push("pause"),
          seek: (t) => transportLog.push(`seek:${t}`),
        },
      },
    });

    try {
      // Frame 1: Mount (no click yet)
      input.setPointer({ x: 0, y: 0 });
      scheduler.step(1 / 60);
      assert.equal(boxEl.values.get("opacity"), "1");

      // Frame 2: Click button -> Set opacity=0.25, transform.x=40, SetState="accent", Play
      input.clickAt(30, 25);
      scheduler.step(1 / 60);

      assert.equal(boxEl.values.get("opacity"), "0.25");
      assert.equal(boxEl.values.get("background-color"), "#ef4444");
      assert.match(boxEl.values.get("transform") ?? "", /matrix|translate/);
      assert.deepEqual(transportLog, ["play"]);

      const snap = getGraphDriverSnapshot(renderer);
      assert.equal(snap?.active, true);
      assert.equal(snap?.states[targetId], "accent");
      assert.equal(documentStore.getState().document.layers[targetId].properties["appearance.opacity"], 1);

      // Frame 3: Exit live -> restores original element styles and resets store
      live = false;
      scheduler.step(1 / 60);
      assert.equal(boxEl.values.get("opacity"), "1");
      assert.equal(boxEl.values.get("background-color"), "transparent");
      assert.equal(useGraphRuntimeStore.getState().active, false);
    } finally {
      uninstall();
      assert.equal(getGraphDriverSnapshot(renderer), null);
      documentStore.setState({ document: prevDoc });
    }
  });
});
