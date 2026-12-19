import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import type { Layer } from "../../../document/schema";
import { documentCommands, getDocument } from "../../../store/useDocumentStore";
import { setDocument } from "../../../store/documentState";
import { useBreakpointStore } from "../../../store/useBreakpointStore";
import { addBinding } from "../../../bindings/bindingCommands";
import { parallaxDrafts } from "../../../bindings/follow";
import { buildSiteExportSync } from "..";

const box = (id: string, parentId: string | null, extra: Record<string, unknown> = {}, archetype: "container" | "ellipse" = "container", children: string[] = []): Layer =>
  createLayer({ id, archetype, parentId, name: id, children, properties: { ...(parentId ? { positioning: "absolute" } : {}), "frame.x": 0, "frame.y": 0, ...extra } }) as Layer;
const build = (target: "html" | "vite" = "html") => {
  const out = buildSiteExportSync(getDocument(), { target, styling: "css" });
  return { ...out, text: (path: string) => String(out.files.find((f) => f.path === path)?.content ?? "") };
};

describe("masks made of another layer, in the export", () => {
  beforeEach(() => {
    setDocument(
      createDocumentFromLayers([
        box("home", null, { "frame.width": 800, "frame.height": 600 }, "container", ["card", "spot"]),
        box("card", "home", { "frame.x": 100, "frame.y": 100, "frame.width": 200, "frame.height": 100, "appearance.background.color": "#4285f4" }),
        box("spot", "home", { "frame.x": 150, "frame.y": 120, "frame.width": 60, "frame.height": 60, "appearance.background.color": "#fff" }, "ellipse"),
      ]),
    );
    useBreakpointStore.getState().setActive(null);
  });

  it("no mask, no mask rule and no script", () => {
    const { files, text } = build();
    assert.doesNotMatch(text("styles.css"), /mask-image/);
    assert.equal(files.some((f) => f.path === "lazylayout-effects.js"), false);
  });

  it("a still mask is plain CSS: its layer is hidden and no script is added", () => {
    documentCommands.updateProps("card", { "matte.source": "spot", "matte.mode": "alpha" });
    const { files, text } = build();
    assert.match(text("styles.css") + text("index.html"), /mask-image: ?url\(/);
    assert.match(text("styles.css") + text("index.html"), /opacity: 0[;"}\s]/);
    assert.equal(files.some((f) => f.path === "lazylayout-effects.js"), false);
  });

  it("a mask whose layer follows the pointer is kept in place by the script", () => {
    documentCommands.updateProps("card", { "matte.source": "spot", "matte.mode": "alpha" });
    for (const draft of parallaxDrafts("spot", 0.5, 0)) addBinding(draft, "spot");
    const { text } = build();
    const script = text("lazylayout-effects.js");
    assert.match(script, /matrix\(MATRIX\)/);
    assert.match(script, /"target":"card","source":"spot"/);
    assert.match(text("index.html"), /data-ll-mask="card"/);
    assert.match(text("index.html"), /data-ll-mask="spot"/);
    assert.doesNotThrow(() => new Function(script), "the script parses");
  });

  it("Tailwind classes hold no double quote, which a class in a .tsx file would have to escape", () => {
    documentCommands.updateProps("card", { "matte.source": "spot", "matte.mode": "alpha" });
    for (const target of ["next", "vite", "vue", "svelte"] as const) {
      const all = buildSiteExportSync(getDocument(), { target, styling: "tailwind" }).files.map((f) => String(f.content)).join("\n");
      assert.match(all, /\[mask-image:url\('data:image/, target);
      assert.doesNotMatch(all, /mask-image:url\((\\"|&quot;)/, target);
    }
  });
});
