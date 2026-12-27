import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateMotionDocument } from "../../document/schema";
import { evaluate } from "../../kernel/evaluate";
import { buildSiteExport } from "../../export/site";
import { PIECES, createStudioStarter } from "../../templates/motionStarter";
import { looksOn } from "../animateOps";

describe("finished pieces to start from (FD8)", () => {
  for (const piece of PIECES) it(`${piece.name}: valid, made of looks, and exports without a warning about motion`, async () => {
    const { document: doc, projectName } = createStudioStarter("p1", piece.id);
    assert.equal(projectName, piece.name);
    const check = validateMotionDocument(doc);
    assert.ok(check.ok, JSON.stringify(check).slice(0, 400));
    assert.ok(Object.keys(doc.layers).some((id) => looksOn(doc, id).length > 0));
    const site = await buildSiteExport(doc, { target: "html", styling: "css" });
    assert.deepEqual(site.warnings.filter((w) => /animation|not exported/i.test(w)), []);
  });
  it("a blank project is blank", () => {
    const { document: doc } = createStudioStarter("p1", "blank");
    assert.equal(Object.keys(doc.layers).length, 1);
    assert.equal(Object.keys(doc.clips).length + Object.keys(doc.effects).length, 0);
  });
  it("the opening screen starts hidden and is all there in two seconds", () => {
    const { document: doc } = createStudioStarter("p1", "hero");
    for (const id of Object.keys(doc.layers).filter((x) => looksOn(doc, x).length)) {
      assert.equal(evaluate(doc, "comp_main", id, 0)["appearance.opacity"], 0);
      assert.equal(evaluate(doc, "comp_main", id, 2)["appearance.opacity"], 1);
    }
  });
});
