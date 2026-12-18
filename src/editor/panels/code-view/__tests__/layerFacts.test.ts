import test from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "@/core/document/factories";
import type { Clip, Layer } from "@/core/document/schema";
import { exportLayerCode } from "@/core/export/site";
import { boundProperties, clipFacts, layerRules, placeOfLayer, rootAttributes } from "../layerFacts";

const layer = (id: string, archetype: Layer["archetype"], parentId: string | null, children: string[], properties: Layer["properties"]): Layer =>
  ({ ...createLayer({ id, archetype, name: id, parentId, properties }), children }) as Layer;

const doc = createDocumentFromLayers([
  layer("button", "container", null, ["label"], { "frame.width": 120, "frame.height": 40, "appearance.opacity": 1 }),
  layer("label", "text", "button", [], { "content.text": "Buy", "typography.fontSize": 14 }),
]);
doc.states.over = { id: "over", layerId: "button", name: "hover", props: { "appearance.opacity": 0.5 } };

test("the layer's rules hold its hover look too, and nothing of the layers inside it", () => {
  const groups = layerRules(exportLayerCode(doc, "button")!.css);
  assert.equal(groups[0].when, "");
  assert.ok(!groups[0].decls.some(([name]) => name === "font-size"));
  assert.deepEqual(groups.find((g) => g.when === "Hover")?.decls.find(([name]) => name === "opacity"), ["opacity", "0.5"]);
});

test("rules for narrower screens and modes say where they apply, and motion rules are left out", () => {
  const css = `.a_1 {\n  color: red;\n}\n.b_2 {\n  color: blue;\n}\n\n@media (max-width: 768px) {\n  .a_1 {\n    color: green;\n  }\n}\n\n[data-mode="dark"] .a_1 {\n  background: url("data:x;y");\n}\n@keyframes k {\n  0% { opacity: 0; }\n}\n@media (prefers-reduced-motion: reduce) {\n  .a_1 {\n    transition: none;\n  }\n}\n`;
  assert.deepEqual(layerRules(css), [
    { when: "", decls: [["color", "red"]] },
    { when: "Up to 768px", decls: [["color", "green"]] },
    { when: "Dark mode", decls: [["background", 'url("data:x;y")']] },
  ]);
});

test("attributes leave out the class and the export's own marks", () => {
  assert.deepEqual(rootAttributes('<img class="x" data-ll-motion="1" src="a.png" alt="" loading="lazy"><b id="no">'), [["src", "a.png"], ["alt", "on"], ["loading", "lazy"]]);
});

test("a clip says when it plays, how long, its easing and what each property goes from and to", () => {
  const clip = {
    id: "c", layerId: "button", name: "In", type: "entrance", trigger: "mount", duration: 0.6, delay: 0.2, easing: "power2.out", enabled: true,
    tracks: [
      { id: "o", property: "appearance.opacity", keyframes: [{ id: "1", time: 0, value: 0 }, { id: "2", time: 0.6, value: 1 }] },
      { id: "y", property: "transform.y", keyframes: [{ id: "1", time: 0, value: 24 }, { id: "2", time: 0.3, value: -4 }, { id: "3", time: 0.6, value: 0 }] },
    ],
  } as Clip;
  assert.deepEqual(clipFacts(clip), [
    ["Plays", "On load"], ["Timing", "0.6 s, delay 0.2 s"], ["Easing", "power2.out"], ["Opacity", "0 to 1"], ["Y", "24px to 0px (3 keys)"],
  ]);
});

test("a layer set by a component property says which, and a layer inside a call is placed at the call", () => {
  const withComponent = { ...doc, designComponents: { c: { id: "c", name: "Button", mainId: "button", properties: [{ id: "p", name: "Label", type: "text" as const, path: ["label"], prop: "content.text" }] } } };
  assert.deepEqual(boundProperties(withComponent, "label"), ["Label (text)"]);
  assert.deepEqual(boundProperties(withComponent, "button"), []);
  const lines = { button: { path: "app/page.tsx", start: 4, end: 4 } };
  assert.equal(placeOfLayer(doc.layers, lines, "label")?.layerId, "button");
  assert.equal(placeOfLayer(doc.layers, {}, "label"), null);
});
