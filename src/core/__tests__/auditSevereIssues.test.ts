/**
 * The severity H rows of AUDIT_ISSUES.md that had a fix but no test (4, 21, 23, 33).
 * Rows 7, 10 and 24 are covered in auditRegressions.test.ts.
 */
import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../document/factories";
import type { Layer } from "../document/schema";
import { setDocument } from "../store/documentState";
import { documentCommands, getDocument } from "../store/useDocumentStore";
import { useSelectionStore } from "../store/useSelectionStore";
import { useCanvasViewStore } from "../store/useCanvasViewStore";
import { getCommand, isCommandAvailable, runCommand } from "../commands/registry";
import { getContextKeys, setFocusScope, setTextEditing } from "../commands/contextKeys";
import { registerEditingCommands } from "../editing/editCommands";
import { LAZY_FILE_FORMAT, LazyFileError, MAX_IMPORT_LAYERS, MAX_LAZY_FILE_CHARS, parseLazyFile, serializeLazyFile } from "../storage/lazyFile";

const layer = (id: string, parentId: string | null, children: string[] = []): Layer =>
  ({ ...(createLayer({ id, archetype: parentId ? "rectangle" : "container", parentId, name: id }) as Layer), children });

const reset = () => {
  setDocument(createDocumentFromLayers([layer("root", null, ["a", "b"]), layer("a", "root"), layer("b", "root")]));
  useSelectionStore.getState().select("a", "element");
  useCanvasViewStore.setState({ mode: "design" });
  setFocusScope("canvas");
  setTextEditing(false);
};

describe("audit 4: editing shortcuts do nothing in Preview", () => {
  let off: () => void;
  beforeEach(() => { reset(); off = registerEditingCommands(); });
  afterEach(() => off());

  for (const id of ["edit.delete", "edit.cut", "edit.duplicate", "edit.group", "edit.nudgeLeft"]) {
    it(id, () => {
      const command = getCommand(id)!;
      assert.ok(isCommandAvailable(command, getContextKeys()), "available in Design");
      useCanvasViewStore.setState({ mode: "preview" });
      assert.equal(isCommandAvailable(command, getContextKeys()), false, "not available in Preview");
    });
  }
});

describe("audit 21: inserting a layer never overwrites one with the same id", () => {
  beforeEach(reset);

  it("refuses and leaves the document as it was", () => {
    const before = getDocument().layers.a;
    assert.throws(() => documentCommands.insertLayers([{ ...layer("a", "root"), name: "impostor" }]), /already exists/);
    assert.equal(getDocument().layers.a, before);
    assert.deepEqual(getDocument().layers.root.children, ["a", "b"]);
  });
});

describe("audit 23: cut deletes only what was actually copied", () => {
  let off: () => void;
  const had = "window" in globalThis;
  const storage = (setItem: () => void) => {
    (globalThis as { window?: unknown }).window = { localStorage: { setItem, getItem: () => null } };
  };
  beforeEach(() => { reset(); off = registerEditingCommands(); });
  afterEach(() => { off(); if (!had) delete (globalThis as { window?: unknown }).window; });

  it("keeps the layer when the copy cannot be stored", () => {
    storage(() => { throw new Error("QuotaExceededError"); });
    runCommand("edit.cut");
    assert.ok(getDocument().layers.a, "still there");
  });

  it("removes it when the copy was stored", () => {
    storage(() => undefined);
    runCommand("edit.cut");
    assert.equal(getDocument().layers.a, undefined);
  });
});

describe("audit 33: a project import has a size and a layer limit", () => {
  beforeEach(reset);

  it("refuses a file that is too large before parsing it", () => {
    assert.throws(() => parseLazyFile("x".repeat(MAX_LAZY_FILE_CHARS + 1)), (e: unknown) => e instanceof LazyFileError && /larger than/.test(e.message));
  });

  it("refuses more layers than an import accepts", () => {
    const file = JSON.parse(serializeLazyFile({ projectName: "big", document: getDocument() } as never));
    assert.equal(file.format, LAZY_FILE_FORMAT);
    for (let i = 0; i <= MAX_IMPORT_LAYERS; i++) file.snapshot.document.layers[`x${i}`] = layer(`x${i}`, "root");
    assert.throws(() => parseLazyFile(JSON.stringify(file)), (e: unknown) => e instanceof LazyFileError && /more than .* layers/.test(e.message));
  });
});
