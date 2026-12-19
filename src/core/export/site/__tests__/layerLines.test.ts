import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import type { Layer } from "../../../document/schema";
import { buildSiteExportSync } from "..";

const layer = (id: string, archetype: string, parentId: string | null, children: string[], properties: Record<string, unknown>): Layer =>
  ({ ...createLayer({ id, archetype: archetype as Layer["archetype"], name: id, parentId, properties: properties as Layer["properties"] }), children }) as Layer;

const base = createDocumentFromLayers([
  layer("root", "container", null, ["card", "after"], { "frame.width": 800, "frame.height": 600 }),
  layer("card", "container", "root", ["inner", "words"], { "frame.width": 300, "frame.height": 200 }),
  layer("inner", "container", "card", [], { "frame.width": 20, "frame.height": 20 }),
  layer("words", "text", "card", [], { "content.text": "One > two\nthree" }),
  layer("after", "text", "root", [], { "content.text": "After the card" }),
]);
const doc = { ...base, designComponents: { c1: { id: "c1", name: "Card", mainId: "card" } } };
doc.layers = { ...doc.layers, card: { ...doc.layers.card, componentMain: "c1" } };

const ALL = [["html", "css"], ["vite", "css"], ["vite", "modules"], ["next", "tailwind"], ["vue", "modules"], ["svelte", "modules"], ["svelte", "tailwind"]] as const;

describe("where each layer is written in the exported files", () => {
  for (const [target, styling] of ALL) {
    for (const [kind, d] of [["plain layers", base], ["a component", doc]] as const) {
      it(`${target} with ${styling}, ${kind}: the files do not change and every layer is found`, () => {
        const without = buildSiteExportSync(d, { target, styling });
        const { files, layerLines } = buildSiteExportSync(d, { target, styling, layerLines: true });
        assert.deepEqual(files, without.files);
        assert.deepEqual(without.layerLines, {});
        assert.deepEqual(Object.keys(layerLines).sort(), ["after", "card", "inner", "root", "words"]);
        const at = (id: string) => {
          const p = layerLines[id];
          return String(files.find((f) => f.path === p.path)?.content).split("\n").slice(p.start, p.end + 1).join("\n");
        };
        assert.match(at("after").trim(), /^<\w+[^\n]*After the card<\/\w+>$/);
        assert.match(at("root"), /After the card/);
        assert.doesNotMatch(at("card"), /After the card/);
        // the component's main is a call on the page, and the layers inside it are in the component's own file
        const asCall = kind === "a component" && target !== "html";
        if (asCall) assert.match(at("card").trim(), /^<Card\b[^\n]*\/>$/);
        else assert.match(at("card"), /three/);
        assert.equal(layerLines.words.path !== layerLines.root.path, asCall);
        assert.match(at("words"), /three/);
        assert.equal(layerLines.inner.start, layerLines.inner.end);
      });
    }
  }
});
