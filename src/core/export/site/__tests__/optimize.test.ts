import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runInNewContext } from "node:vm";
import { firstScreen, groupRules, leanDecls } from "../optimize";
import { parseMarkup } from "../markup";
import { cssText, type Decl } from "../css";
import { buildScrollClipsSource } from "../../runtime/scrollClips";
import { buildTextMotionSource } from "../../runtime/textMotion";
import { sitePreflight } from "../preflight";
import type { Layer } from "../../../document/schema";

describe("a light export", () => {
  it("leaves out what the browser does anyway, and keeps what undoes something", () => {
    const d: Decl[] = [["gap", "0px"], ["padding", "0px"], ["color", "inherit"], ["display", "flex"], ["background-color", "transparent"]];
    assert.deepEqual(leanDecls(d, "div"), [["display", "flex"]]);
    // a longhand before it: the zero is what clears the other sides
    assert.deepEqual(leanDecls([["padding-left", "4px"], ["padding", "0px"]], "div"), [["padding-left", "4px"], ["padding", "0px"]]);
    // first in the rule it says nothing; left in, a CSS minifier may fold it with what follows and lose a side
    assert.deepEqual(leanDecls([["padding", "0px"], ["padding-inline", "8%"], ["padding-top", "12%"]], "div"), [["padding-inline", "8%"], ["padding-top", "12%"]]);
    // a heading and an input have styles of their own in the browser
    assert.deepEqual(leanDecls([["font-size", "inherit"]], "h1"), [["font-size", "inherit"]]);
    assert.deepEqual(leanDecls([["padding", "0px"]], "input"), [["padding", "0px"]]);
    assert.deepEqual(leanDecls([["padding", "0px"], ["background-color", "transparent"]], "button"), [["padding", "0px"], ["background-color", "transparent"]]);
  });

  it("writes rules with the same body once, and leaves a block alone when order could matter", () => {
    const rule = (selector: string, v: string) => ({ selector, decls: [["color", v]] as Decl[] });
    assert.equal(cssText(groupRules([{ wrapper: null, rules: [rule(".a", "red"), rule(".b", "blue"), rule(".c", "red")] }])), ".a,\n.c {\n  color: red;\n}\n.b {\n  color: blue;\n}\n");
    const states = [{ wrapper: null, rules: [rule(".a", "red"), rule(".a:hover", "blue"), rule(".b", "red")] }];
    assert.deepEqual(groupRules(states), states);
  });

  it("does not take React's picture preloads for the page, and finds what the first screen needs", () => {
    const layer = (id: string, properties: Record<string, unknown>) => [id, { id, properties }] as const;
    const layers = Object.fromEntries([layer("p", { "layout.display": "none" }), layer("top", { "frame.y": 40, "frame.width": 600, "frame.height": 400 }), layer("low", { "frame.y": 2400 })]) as unknown as Record<string, Layer>;
    const roots = parseMarkup('<link rel="preload" as="image" href="a.webp"/><div data-element-id="p"><img data-element-id="top" src="a.webp"/><p style="font-family:Anton, serif">Hi</p><img data-element-id="low" src="b.webp"/></div>');
    assert.equal(roots.length, 1);
    assert.equal(roots[0].tag, "div");
    const first = firstScreen(roots, layers);
    assert.equal(first.main?.attrs.src, "a.webp");
    assert.deepEqual([...first.later].map((n) => n.attrs.src), ["b.webp"]);
    assert.deepEqual(first.families, ["Anton"]);
  });
});

/** Runs a page script against a page that holds no elements, and says how many frames it asked for. */
function framesAsked(source: string): number {
  let asked = 0;
  const queue: ((t: number) => void)[] = [];
  const raf = (f: (t: number) => void) => (asked++, queue.push(f));
  const page = { addEventListener() {}, matchMedia: () => ({ matches: false }), innerHeight: 900, scrollY: 0, requestAnimationFrame: raf };
  const doc = { readyState: "complete", querySelector: () => null, querySelectorAll: () => [], body: {}, documentElement: {} };
  runInNewContext(source, { window: page, document: doc, requestAnimationFrame: raf, performance: { now: () => 0 }, WeakMap, WeakSet, Math, JSON });
  for (let t = 16; queue.length > 0 && asked < 100; t += 16) queue.shift()!(t);
  return asked;
}

describe("page scripts sleep when nothing moves", () => {
  it("the scroll script stops asking for frames on a page at rest", () => {
    const clips = [{ layer: "x", kind: "scrub", start: "top bottom", end: "bottom top", smoothing: 0, pin: false, duration: 1, tracks: [] }] as unknown as Parameters<typeof buildScrollClipsSource>[0];
    assert.ok(framesAsked(buildScrollClipsSource(clips)) < 5);
  });
  it("the text script stops when no text is playing", () => {
    assert.ok(framesAsked(buildTextMotionSource([{ id: "x", delay: 0, duration: 1, repeat: 0, direction: "normal", values: [0, 1] }])) < 5);
  });
});

it("a picture inside a group hidden from assistive technology needs no description", () => {
  const make = (id: string, archetype: string, parentId: string | null, properties: object) => ({ id, name: id, archetype, parentId, visible: true, properties });
  const layers = (hidden: boolean) => ({ g: make("g", "container", null, { "a11y.hidden": hidden }), p: make("p", "image", "g", { "media.src": "a.webp" }) }) as unknown as Record<string, Layer>;
  assert.equal(sitePreflight(layers(false)).length, 1);
  assert.equal(sitePreflight(layers(true)).length, 0);
});

it("the button reset is on layers written as a button, never on the tag: a Button layer keeps its centred label", async () => {
  const { buildPlan } = await import("../plan");
  const { createDocumentFromLayers, createLayer } = await import("../../../document/factories");
  const doc = createDocumentFromLayers([
    createLayer({ id: "home", archetype: "container", name: "Home", children: ["real", "box"], properties: { "frame.width": 800, "frame.height": 600 } }) as Layer,
    createLayer({ id: "real", archetype: "button", name: "real", parentId: "home", properties: { "content.text": "Go" } }) as Layer,
    createLayer({ id: "box", archetype: "container", name: "box", parentId: "home", properties: { "export.tag": "button" } }) as Layer,
  ]);
  const plan = buildPlan(doc, { hrefs: "files", styling: "css" });
  const css = cssText(plan.pages[0].blocks);
  const rule = (name: string) => css.match(new RegExp(`\\.${name}[\\w-]* \\{([^}]*)\\}`))?.[1] ?? "";
  assert.match(rule("box"), /text-align: inherit/);
  assert.doesNotMatch(rule("real"), /text-align/);
  assert.doesNotMatch(plan.motionCss ?? "", /:where\([^)]*button/);
});
