import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import type { Layer } from "../../../document/schema";
import { documentCommands, getDocument } from "../../../store/useDocumentStore";
import { setDocument } from "../../../store/documentState";
import { useBreakpointStore } from "../../../store/useBreakpointStore";
import { createComponent, insertInstance } from "../../../components/componentOps";
import { addVariantProperty } from "../../../components/variantOps";
import { buildSiteExportSync, type SiteFile } from "..";

const L = (id: string) => getDocument().layers[id];
const box = (id: string, parentId: string | null, name: string, extra: Record<string, unknown> = {}, archetype: "container" | "text" = "container", children: string[] = []): Layer =>
  createLayer({ id, archetype, parentId, name, children, properties: { ...(parentId ? { positioning: "absolute" } : {}), "frame.x": 0, "frame.y": 0, "frame.width": 160, "frame.height": 48, ...extra } }) as Layer;
const text = (files: readonly SiteFile[], path: string) => String(files.find((f) => f.path === path)?.content);

describe("components that switch variants, in the export", () => {
  let instance = "";
  beforeEach(() => {
    setDocument(
      createDocumentFromLayers([
        box("home", null, "Home", { "frame.width": 1000, "frame.height": 700 }, "container", ["main"]),
        box("main", "home", "Phone", { "appearance.background.color": "#336699" }, "container", ["title", "panel"]),
        box("title", "main", "title", { "content.text": "Sign in" }, "text"),
        box("panel", "main", "panel", { "frame.y": 400 }),
      ]),
    );
    useBreakpointStore.getState().setActive(null);
    const id = createComponent(["main"])!;
    addVariantProperty(id, "Screen", ["One", "Two", "Three"]);
    const [, two, three] = getDocument().designComponents![id].variants!.map((v) => v.mainId);
    const child = (main: string, name: string) => L(main).children.find((c) => L(c).name === name)!;
    documentCommands.updateProps(child(two, "panel"), { "frame.y": 100 });
    documentCommands.updateProps(child(two, "title"), { "content.text": "A & B" });
    documentCommands.updateProps(three, { "appearance.background.color": "#ff0000" });
    instance = insertInstance(id, { parentId: "home", at: { x: 300, y: 20 } })!;
    documentCommands.updateProps(instance, { "variantTrigger.on": "click", "transition.type": "tween", "transition.duration": 0.6 });
  });

  it("writes one tree with a set of rules for each variant, in every framework", () => {
    for (const [target, css] of [["html", "styles.css"], ["vite", "src/styles.css"], ["next", "app/globals.css"], ["vue", "src/styles.css"], ["svelte", "src/styles.css"]] as const)
      for (const styling of ["css", "modules", "tailwind"] as const) {
        if (target === "html" && styling !== "css") continue;
        const { files } = buildSiteExportSync(getDocument(), { target, styling });
        const sheet = text(files, css);
        const label = `${target} ${styling}`;
        assert.match(sheet, /\[data-variant="Two"\] \[data-part="[^"]+"\] \{[^}]*top: 100px/, label);
        assert.match(sheet, /\[data-variant="Three"\] \{[^}]*#ff0000|\[data-variant="Three"\] \{[^}]*rgb\(255, ?0, ?0\)/, label);
        assert.match(sheet, /transition: [^;]*top 0\.6s/, label);
        const all = files.map((f) => String(f.content)).join("\n");
        assert.equal(all.match(/data-variant-on="click"/g)?.length, 1, label);
        const script = text(files, target === "html" ? "lazylayout-variants.js" : "public/lazylayout-variants.js");
        assert.match(script, /"A & B"/, "the text a variant changes, as it reads");
        assert.match(script, /"Sign in"/, "and the one to go back to");
        assert.doesNotMatch(all, /data-element-id/);
      }
  });
  it("an instance without an interaction is still a component call, and no script is written", () => {
    documentCommands.updateProps(instance, { "variantTrigger.on": "none" });
    const { files } = buildSiteExportSync(getDocument(), { target: "vite", styling: "css" });
    assert.equal(files.some((f) => f.path.includes("variants.js")), false);
    assert.equal(files.some((f) => f.path === "src/components/Phone.tsx"), true);
  });
});
