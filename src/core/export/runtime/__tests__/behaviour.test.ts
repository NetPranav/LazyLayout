import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import { behaviourPlan, behaviourProblem, buildBehaviourSource } from "../behaviour";
import { buildSiteExport } from "../../site";
import type { AssetEntry, Layer, MotionDocument } from "../../../document/schema";

const model: AssetEntry = { id: "a".repeat(64), name: "till.glb", kind: "model", mime: "model/gltf-binary", bytes: 3, addedAt: 1 };
function doc(code: string, extra: Record<string, unknown> = {}): MotionDocument {
  const page = createLayer({ id: "page", archetype: "container", name: "Page", properties: { "frame.width": 1440, "frame.height": 900 } }) as Layer;
  const box = createLayer({ id: "box", archetype: "container", name: "Box", parentId: "page", properties: { "code.js": code, ...extra } }) as Layer;
  const dot = createLayer({ id: "dot", archetype: "container", name: "Dot", parentId: "page", properties: { "frame.width": 10, "frame.height": 10 } }) as Layer;
  page.children = ["box", "dot"];
  return { ...createDocumentFromLayers([page, box, dot]), assets: { [model.id]: model } };
}
const build = (d: MotionDocument, readRuntime = async () => "export const x = 1;") =>
  buildSiteExport(d, { target: "html", styling: "css", readRuntime, readAsset: async (id) => (id === model.id ? { bytes: new Uint8Array([1, 2, 3]), mime: model.mime, name: model.name } : null) });

describe("behaviour code", () => {
  it("is refused when it can't be read, and when it tries to close the function around it", () => {
    assert.equal(behaviourProblem('const a = ll.find("Dot"); await ll.three(); return;'), null);
    assert.equal(behaviourProblem("const a = ;\n")?.line, 1);
    assert.ok(behaviourProblem("}], [\"x\", function () {"));
    assert.ok(behaviourProblem("x\n".repeat(40_000)));
  });

  it("goes into the page as one script, with only the layers and files it names", async () => {
    const site = await build(doc('ll.find("Dot").style.opacity = 0; ll.file("till.glb");'));
    const html = String(site.files.find((f) => f.path === "index.html")!.content);
    const js = String(site.files.find((f) => f.path === "lazylayout-code.js")!.content);
    assert.match(html, /data-ll-code="box"/);
    assert.match(html, /data-name="Dot"/);
    assert.doesNotMatch(html, /data-name="Page"/);
    assert.match(js, /"till\.glb":"assets\/aaaaaaaaaaaa\.glb"/);
    assert.ok(site.files.some((f) => f.path === "assets/aaaaaaaaaaaa.glb"));
    assert.ok(!site.files.some((f) => f.path === "lazylayout-3d.js"), "no 3D unless it is asked for");
    assert.equal(behaviourProblem(js), null, "the script is valid");
  });

  it("brings the 3D runtime only when the code uses it, and says so when it is missing", async () => {
    assert.ok((await build(doc("const T = await ll.three();"))).files.some((f) => f.path === "lazylayout-3d.js"));
    const none = await buildSiteExport(doc("const T = await ll.three();"), { target: "html", styling: "css" });
    assert.ok(none.warnings.some((w) => w.includes("3D runtime")));
  });

  it("leaves out code that can't be read, and a page without code has no script", async () => {
    const bad = await build(doc("const = 1"));
    assert.ok(!bad.files.some((f) => f.path === "lazylayout-code.js"));
    assert.ok(bad.warnings.some((w) => w.includes('"Box"')));
    assert.ok(!(await build(doc(""))).files.some((f) => f.path === "lazylayout-code.js"));
    assert.equal(buildBehaviourSource(behaviourPlan(doc("")), () => ""), "");
  });

  it("writes a layer with the HTML tag it was given, unless boxes inside would break it", async () => {
    const d = doc("", { "export.tag": "section" });
    d.layers.dot.properties["export.tag"] = "script";
    const html = String((await build(d)).files.find((f) => f.path === "index.html")!.content);
    assert.match(html, /<section /);
    assert.doesNotMatch(html, /<script/);
  });
});
