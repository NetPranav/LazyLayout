import { afterEach, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DocBuilder } from "../../document/__tests__/fixtures/builder";
import { buildSiteExport } from "../../export/site";
import { getDocument, setDocument } from "../../store/documentState";
import { applyLook, registerLayerMeasurer } from "../animateOps";
import { POSED, looks } from "../looks";

/** What the Animate button makes has to be in the page that ships, or it is a promise the export breaks. */
let box = "";
let words = "";
beforeEach(() => {
  const b = new DocBuilder();
  const frame = b.layer("container", "Frame", null, { "frame.width": 800, "frame.height": 600 });
  const at = (y: number) => ({ positioning: "absolute", "frame.x": 40, "frame.y": y, "frame.width": 200, "frame.height": 60 });
  box = b.layer("button", "Box", frame, { ...at(300), "appearance.background.color": "#206859" });
  words = b.layer("text", "Words", frame, { ...at(40), "content.text": "Ship 40 pages" });
  setDocument(b.build());
  registerLayerMeasurer(() => ({ box: { x: 40, y: 300, width: 200, height: 60 }, pose: {} }));
});
afterEach(() => registerLayerMeasurer(null));

describe("looks in Export Site", () => {
  for (const look of looks().filter((l) => l.name !== POSED)) {
    it(`${look.id} ships`, async () => {
      const plain = await buildSiteExport(getDocument(), { target: "html", styling: "css" });
      const out = applyLook([look.engineOnly ? words : box], look.id);
      assert.ok(out.ok);
      const site = await buildSiteExport(getDocument(), { target: "html", styling: "css" });
      const text = (s: typeof site) => s.files.map((f) => `${f.path}\n${String(f.content)}`).join("\n");
      assert.notEqual(text(site), text(plain), "the exported page is the same as without the look");
      assert.deepEqual(site.warnings.filter((w) => !plain.warnings.includes(w)), []);
    });
  }

  const cssOf = async () => {
    const site = await buildSiteExport(getDocument(), { target: "html", styling: "css" });
    return { css: site.files.filter((f) => f.path.endsWith(".css")).map((f) => String(f.content)).join("\n"), warnings: site.warnings.filter((w) => w.startsWith("Animation")) };
  };
  it("a button can slide in, then float: the loop starts when the entrance is done", async () => {
    applyLook([box], "fx_look_loop_float");
    applyLook([box], "fx_look_appear_up", { time: 0.8, delay: 0.2 });
    const { css, warnings } = await cssOf();
    assert.deepEqual(warnings, []);
    assert.match(css, /animation: ll-motion-1 0\.8s linear 0\.2s 1 normal backwards, ll-motion-2 3s linear 1s infinite normal none/);
  });
  it("and it still grows when hovered while it floats", async () => {
    applyLook([box], "fx_look_loop_float");
    applyLook([box], "fx_look_hover_grow");
    assert.match((await cssOf()).css, /:hover \{[^}]*scale: 1\.08 1\.08/);
  });
});
