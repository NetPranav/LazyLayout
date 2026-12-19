import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import type { Layer } from "../../../document/schema";
import { parseBinding, resolveLayerRefs } from "../../../document/signals";
import { buildDriversExport, exportableParented, exportableProps } from "../drivers";

const box = (id: string, parent?: string) => ({ ...(createLayer({ id, archetype: "rectangle", properties: { "frame.width": 100, "frame.height": 60, positioning: "absolute", ...(parent ? { "transform.parent": parent } : {}) } }) as Layer), ...(parent ? { parentRef: parent } : {}) });

describe("export: layers that follow a moved layer's transform", () => {
  const doc = createDocumentFromLayers([box("glass"), box("shadow", "glass"), box("still"), box("rides", "still")]);
  doc.bindings = { b1: { ...resolveLayerRefs(parseBinding("pointer.x |> add(-50)\n-> glass.transform.x"), (n) => (doc.layers[n] ? n : undefined)), id: "b1", ownerLayerId: "glass", enabled: true } };

  it("lists a child whose parent a driver moves, and not one whose parent stays put", () => {
    assert.deepEqual(exportableParented(doc, new Set(["glass"])), [{ child: "shadow", chain: ["glass"] }]);
  });

  it("marks the child for the page script and writes the list into it", () => {
    assert.ok(exportableProps(doc).layerIds.has("shadow"));
    assert.ok(!exportableProps(doc).layerIds.has("rides"));
    const src = buildDriversExport(doc).source ?? "";
    assert.match(src, /var PARENTED = \[\{"child":"shadow","chain":\["glass"\]\}\];/);
    assert.match(src, /function followParents\(\)/);
  });
});
