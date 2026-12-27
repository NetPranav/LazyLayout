import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DocBuilder } from "../../document/__tests__/fixtures/builder";
import { validateMotionDocument } from "../../document/schema";
import { evaluate } from "../../kernel/evaluate";
import { getDocument, setDocument } from "../../store/documentState";
import { historyCommands } from "../../store/useDocumentStore";
import { tryRunCommand } from "../../commands";
import { registerAnimateCommands } from "../animateCommands";
import { applyLook, handMadeClips, looksOn, registerLayerMeasurer, removeLooks, staggerOf, tuneLooks } from "../animateOps";
import { demoOf } from "../demo";
import { describe as say } from "../describe";
import { MOMENTS, POSED, controlsOf, defaultsOf, looks, looksFor } from "../looks";
import { poseBetween } from "../poses";

/** Front door track FD1–FD3, FD9: looks are written as ordinary clips, states and drivers, and come off without a trace. */
let box = "";
let words = "";
let second = "";
let off = () => {};
const own = (id: string) => getDocument().layers[id].properties;
beforeEach(() => {
  const b = new DocBuilder();
  const frame = b.layer("container", "Frame", null, { "frame.width": 800, "frame.height": 600 });
  const at = (y: number) => ({ positioning: "absolute", "frame.x": 40, "frame.y": y, "frame.width": 200, "frame.height": 60 });
  box = b.layer("button", "Box", frame, { ...at(300), "appearance.background.color": "#206859" });
  words = b.layer("text", "Words", frame, { ...at(40), "content.text": "Ship 40 pages" });
  second = b.layer("container", "Card", frame, at(160));
  setDocument(b.build());
  registerLayerMeasurer(() => ({ box: { x: 40, y: 300, width: 200, height: 60 }, pose: {} }));
  off = registerAnimateCommands();
});
afterEach(() => { off(); registerLayerMeasurer(null); });

const offered = () => looks().filter((l) => l.name !== POSED);

describe("the catalogue", () => {
  it("has unique ids the document accepts, and something for every moment", () => {
    assert.equal(new Set(looks().map((l) => l.id)).size, looks().length);
    for (const l of looks()) assert.match(l.id, /^fx_[a-z0-9_]+$/);
    for (const m of MOMENTS) assert.ok(looksFor(m, [{ archetype: "button", own: own(box) }]).length >= 3, m);
  });
  it("does not offer a look a layer cannot take", () => {
    const names = looksFor("appear", [{ archetype: "container", own: own(second) }]).map((l) => l.name);
    assert.ok(!names.includes("Typed") && !names.includes("Count up"));
    assert.ok(looksFor("appear", [{ archetype: "text", own: own(words) }]).some((l) => l.name === "Count up"));
  });
  it("shows no slider that changes nothing", () => {
    for (const look of offered()) {
      const id = look.engineOnly ? words : box;
      const ctx = { layerId: id, archetype: getDocument().layers[id].archetype, own: own(id), measured: { box: { x: 0, y: 0, width: 10, height: 10 }, pose: {} } };
      const built = (patch: object) => JSON.stringify([look.build(ctx, { ...defaultsOf(look), ...patch }), "hover press".includes(look.moment) && patch]);
      const c = controlsOf(look);
      if (c.time) assert.notEqual(built({ time: 2.2 }), built({}), `${look.id} time`);
      if (c.strength) assert.notEqual(built({ strength: 40 }), built({}), `${look.id} strength`);
      if (c.feel) assert.notEqual(built({ feel: look.feel === "bouncy" ? "smooth" : "bouncy" }), built({}), `${look.id} feel`);
    }
  });
});

describe("putting a look on a layer", () => {
  it("every look writes a valid document, and removing it leaves the document as it was", () => {
    for (const look of offered()) {
      const id = look.engineOnly ? words : box;
      const before = JSON.stringify({ ...getDocument(), layers: undefined });
      const props = own(id);
      const out = applyLook([id], look.id);
      assert.ok(out.ok, `${look.id}: ${out.ok ? "" : out.message}`);
      const check = validateMotionDocument(getDocument());
      assert.ok(check.ok, `${look.id}: ${check.ok ? "" : JSON.stringify(check)}`);
      assert.equal(looksOn(getDocument(), id).length, 1);
      assert.equal(removeLooks([id]), 1);
      assert.equal(JSON.stringify({ ...getDocument(), layers: undefined }), before, look.id);
      const design = (p: object) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith("transition.")));
      assert.deepEqual(design(own(id)), design(props), look.id);
    }
  });
  it("is one undo step, whatever it writes", () => {
    const before = getDocument();
    applyLook([box, second, words], "fx_look_appear_up");
    historyCommands.undo();
    assert.deepEqual(getDocument(), before);
  });
  it("appearing starts hidden and ends exactly as designed", () => {
    applyLook([box], "fx_look_appear_up");
    const at = (t: number) => evaluate(getDocument(), "comp_main", box, t);
    assert.equal(at(0)["appearance.opacity"], 0);
    assert.equal(at(0)["transform.y"], 48);
    assert.equal(at(1)["appearance.opacity"], 1);
    assert.equal(at(1)["transform.y"], 0);
  });
  it("appears, then floats, and still lifts when hovered", () => {
    applyLook([box], "fx_look_loop_float");
    applyLook([box], "fx_look_appear_up", { time: 0.5 });
    const y = (t: number, hover = false) => evaluate(getDocument(), "comp_main", box, t, hover ? { activeStates: { [box]: "hover" } } : {})["transform.y"] as number;
    assert.equal(y(0), 48);
    assert.ok(Math.abs(y(0.5)) < 0.01, "arrived");
    assert.ok(Math.abs(y(2) + 14) < 0.01, "at the top of the float, half a loop after arriving");
    applyLook([box], "fx_look_hover_lift");
    assert.ok(Math.abs(y(2, true) - (-14 - 8)) < 0.01, "the lift is added to the float");
  });
  it("a finished entrance does not stop a hover on the same property", () => {
    applyLook([box], "fx_look_appear_up");
    applyLook([box], "fx_look_hover_lift");
    const y = (hover: boolean) => evaluate(getDocument(), "comp_main", box, 2, hover ? { activeStates: { [box]: "hover" } } : {})["transform.y"];
    assert.deepEqual([y(false), y(true)], [0, -8]);
  });
  it("picking another look for the same moment replaces the first", () => {
    applyLook([box], "fx_look_hover_lift");
    applyLook([box], "fx_look_hover_grow");
    applyLook([box], "fx_look_press_push");
    assert.deepEqual(looksOn(getDocument(), box).map((a) => a.look.name), ["Grow", "Push in"]);
    const hover = Object.values(getDocument().states).find((s) => s.name === "hover")!;
    assert.deepEqual(Object.keys(hover.props), ["transform.scale"]);
  });
  it("a hover eases in: half way there is half the lift, not a jump", () => {
    applyLook([box], "fx_look_hover_lift");
    const at = (amount: number) => evaluate(getDocument(), "comp_main", box, 0, { activeStates: { [box]: "hover" }, stateMix: { [box]: [{ name: "hover", amount }] } })["transform.y"];
    assert.deepEqual([0.25, 0.5, 1].map(at), [-2, -4, -8]);
  });
  it("keeps what a person set on the state by hand", () => {
    applyLook([box], "fx_look_hover_lift");
    const doc = structuredClone(getDocument());
    Object.values(doc.states)[0].props["appearance.radius"] = 20;
    setDocument(doc);
    removeLooks([box], "hover");
    assert.deepEqual(Object.values(getDocument().states)[0].props, { "appearance.radius": 20 });
  });
  it("refuses with a reason", () => {
    assert.match((applyLook([], "fx_look_appear_up") as { message: string }).message, /Select/);
    assert.match((applyLook([second], "fx_look_appear_typed") as { message: string }).message, /text/);
    registerLayerMeasurer(null);
    assert.match((applyLook([box], "fx_look_pointer_follow") as { message: string }).message, /on the page/);
  });
});

describe("several layers", () => {
  it("go one after another in reading order, and the gap can be changed", () => {
    applyLook([box, second, words], "fx_look_appear_pop", { stagger: 0.2 });
    const delay = (id: string) => looksOn(getDocument(), id)[0].settings.delay;
    assert.deepEqual([words, second, box].map(delay), [0, 0.2, 0.4]);
    tuneLooks([box, second, words], "appear", { stagger: 0.5, time: 1.2 });
    assert.deepEqual([words, second, box].map(delay), [0, 0.5, 1]);
    const found = [words, second, box].flatMap((id) => looksOn(getDocument(), id));
    assert.equal(staggerOf(found), 0.5);
    assert.ok(found.every((a) => a.settings.time === 1.2));
  });
  it("a layer selected together with its parent moves once, with the parent", () => {
    const parent = getDocument().layers[box].parentId!;
    const at = getDocument();
    setDocument({ ...at, layers: { ...at.layers, [box]: { ...at.layers[box], parentId: second }, [second]: { ...at.layers[second], children: [box] }, [parent]: { ...at.layers[parent], children: [words, second] } } });
    applyLook([second, box], "fx_look_hover_lift");
    assert.equal(looksOn(getDocument(), second).length, 1);
    assert.equal(looksOn(getDocument(), box).length, 0);
  });
  it("names motion made by hand and leaves it alone", () => {
    applyLook([box], "fx_look_appear_up");
    assert.equal(handMadeClips(getDocument(), box).length, 0);
    const doc = structuredClone(getDocument());
    const clip = Object.values(doc.clips)[0];
    doc.clips.mine = { ...clip, id: "mine", name: "Mine" };
    setDocument(doc);
    removeLooks([box]);
    assert.deepEqual(handMadeClips(getDocument(), box).map((c) => c.name), ["Mine"]);
  });
});

describe("showing it (FD3)", () => {
  it("every look that can be sampled visibly changes the layer, and one-shot looks end where they began to be", () => {
    for (const look of offered().filter((l) => !l.engineOnly && l.id !== "fx_look_scroll_pin")) {
      const demo = demoOf(getDocument(), box, look, defaultsOf(look));
      assert.ok(demo && demo.frames.length > 5, look.id);
      assert.ok(new Set(demo.frames.map((f) => JSON.stringify(f))).size > 4, `${look.id} moves`);
      if (look.moment === "appear") assert.equal(demo.frames.at(-1)!.opacity, "1");
    }
  });
});

describe("show me (FD2)", () => {
  it("a moved, faded, resized pose becomes offsets that play back to the design", () => {
    const rest = own(box);
    const pose = poseBetween(rest, { ...rest, "frame.x": 140, "frame.y": 250, "appearance.opacity": 0.2, "appearance.background.color": "#ff0000", "content.label": "No" }, "button");
    assert.deepEqual(pose, { "transform.x": 100, "transform.y": -50, "appearance.opacity": 0.2, "appearance.background.color": "#ff0000" });
    applyLook([box], "fx_look_appear_posed", { pose });
    assert.equal(evaluate(getDocument(), "comp_main", box, 0)["transform.x"], 100);
    assert.equal(evaluate(getDocument(), "comp_main", box, 2)["transform.x"], 0);
    assert.ok(validateMotionDocument(getDocument()).ok);
  });
});

describe("say it (FD9)", () => {
  const t = () => [{ archetype: "text" as const, own: own(words) }];
  const btn = () => [{ archetype: "button" as const, own: own(box) }];
  const cases: Array<[string, () => ReturnType<typeof t> | ReturnType<typeof btn>, string, object]> = [
    ["pop in, bouncy, word by word", t, "fx_look_appear_pop", { feel: "bouncy", pieces: "words" }],
    ["lift on hover", btn, "fx_look_hover_lift", {}],
    ["grow when hovered, slowly", btn, "fx_look_hover_grow", { time: 0.54 }],
    ["shrink when clicked", btn, "fx_look_press_push", {}],
    ["fade in on scroll", btn, "fx_look_scroll_fade", {}],
    ["float forever", btn, "fx_look_loop_float", {}],
    ["follow the mouse", btn, "fx_look_pointer_follow", {}],
    ["slide up in 2 seconds", btn, "fx_look_appear_up", { time: 2 }],
  ];
  for (const [text, layers, id, options] of cases) it(text, () => {
    const got = say(text, layers());
    assert.equal(got?.look.id, id);
    assert.deepEqual(got?.options, options);
  });
  it("says it does not know", () => assert.equal(say("purple elephants", btn()), null));
});

describe("commands", () => {
  it("apply, tune and remove", () => {
    assert.ok(tryRunCommand("animate.apply", { ids: [box], look: "fx_look_hover_lift", feel: "bouncy" }).ok);
    assert.equal(own(box)["transition.bounce"], 0.55);
    assert.ok(tryRunCommand("animate.tune", { ids: [box], moment: "hover", strength: 200 }).ok);
    assert.equal(Object.values(getDocument().states)[0].props["transform.y"], -16);
    tryRunCommand("animate.remove", { ids: [box] });
    assert.equal(Object.keys(getDocument().states).length, 0);
  });
});
