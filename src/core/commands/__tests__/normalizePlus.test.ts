/** "+" is both the separator and a key; losing it once made Ctrl+Shift alone zoom the canvas. */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeShortcut } from "../normalize";

describe("shortcuts whose key is +", () => {
  it("keeps the + key", () => {
    assert.equal(normalizeShortcut("Ctrl++"), "Ctrl++");
    assert.equal(normalizeShortcut("Ctrl+Shift++"), "Ctrl+Shift++");
    assert.equal(normalizeShortcut("+"), "+");
  });

  it("holding the modifiers alone does not match it", () => {
    const modifiersOnly = { ctrlKey: true, metaKey: false, altKey: false, shiftKey: true, key: "Shift", code: "ShiftLeft" } as KeyboardEvent;
    assert.notEqual(normalizeShortcut(modifiersOnly), normalizeShortcut("Ctrl+Shift++"));
  });

  it("leaves the other shortcuts as they were", () => {
    assert.equal(normalizeShortcut("Ctrl+Shift+]"), "Ctrl+Shift+]");
    assert.equal(normalizeShortcut("ctrl+="), "Ctrl+=");
    assert.equal(normalizeShortcut("space"), "Space");
  });
});
