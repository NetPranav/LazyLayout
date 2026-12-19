import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import type { Layer, MotionDocument } from "../../../document/schema";
import { documentCommands, getDocument } from "../../../store/useDocumentStore";
import { setDocument } from "../../../store/documentState";
import { useBreakpointStore } from "../../../store/useBreakpointStore";
import { createComponent, insertInstance } from "../../../components/componentOps";
import { addVariantProperty, exposeProperty } from "../../../components/variantOps";
import { makePage } from "../../../pages/pageOps";
import { buildSiteExport, exportLayerCode, type SiteFile } from "..";
import { toVueTemplate } from "../serializeVue";
import { parseMarkup } from "../markup";
import { buildDesignDepthDocument } from "../../../../../tests/export-harness/design-depth-fixture";

const frame = (id: string, name: string, x: number, children: string[] = []): Layer =>
  ({
    ...(createLayer({
      id,
      archetype: "container",
      parentId: null,
      name,
      children,
      properties: { "frame.x": x, "frame.y": 0, "frame.width": 1200, "frame.height": 800, "appearance.background.color": "#ffffff" },
    }) as Layer),
    page: { route: x === 0 ? "/" : `/${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, title: name },
  });

const box = (
  id: string,
  parentId: string,
  name: string,
  extra: Record<string, unknown> = {},
  archetype: "container" | "text" | "button" | "icon" = "container",
  children: string[] = [],
): Layer =>
  createLayer({
    id,
    archetype,
    parentId,
    name,
    children,
    properties: { positioning: "absolute", "frame.x": 0, "frame.y": 0, "frame.width": 180, "frame.height": 56, ...extra },
  }) as Layer;

const text = (fs: SiteFile[], path: string) => String(fs.find((f) => f.path === path)?.content ?? "");

describe("Item 2 Phase 2.1: Vue 3 SFC serializer & target", () => {
  beforeEach(() => {
    useBreakpointStore.getState().setActive(null);
  });

  it("toVueTemplate keeps HTML/SVG attributes, escapes literal {{ }}, and writes v-if, :src, and {{ expr }}", () => {
    const nodes = parseMarkup('<div class="box"><img src="a.png" alt="Logo"/><p>Literal {{braces}} stay safe</p></div>');
    nodes[0].children[0].attrExprs = { src: 'props.image ?? "a.png"' };
    nodes[0].children[0].showIf = "props.showLogo !== false";
    nodes[0].children[1].children[0].expr = 'props.label ?? "Save"';

    const out = toVueTemplate(nodes, "  ");
    assert.match(out, /class="box"/);
    assert.doesNotMatch(out, /className=/);
    assert.match(out, /v-if="props\.showLogo !== false"/);
    assert.match(out, /:src="props\.image \?\? &quot;a\.png&quot;"/);
    assert.match(out, /\{\{ props\.label \?\? "Save" \}\}/);

    const escaped = toVueTemplate(parseMarkup("<p>Literal {{braces}}</p>"), "  ");
    assert.match(escaped, /&#123;&#123;braces&#125;&#125;/);
  });

  it("exports multi-page Vite + Vue 3 SFC project with gradients, shadows, SVG, components, variants & assets", async () => {
    setDocument(
      createDocumentFromLayers([
        frame("home", "Home", 0, ["main", "card", "hidden_row"]),
        box("main", "home", "ActionBtn", { "frame.x": 20, "frame.y": 20, "appearance.background.color": "#336699" }, "container", ["btn_label", "btn_icon"]),
        box("btn_label", "main", "label", { "frame.x": 12, "frame.y": 14, "frame.width": 120, "frame.height": 24, "content.text": "Click me" }, "text"),
        box("btn_icon", "main", "icon", { "frame.x": 140, "frame.y": 16, "frame.width": 20, "frame.height": 20, "svg.path": "M5 12h14", "svg.viewBox": "0 0 24 24", "svg.stroke": "#ffffff" }, "icon"),
        box(
          "card",
          "home",
          "Pay Card",
          {
            "frame.x": 40,
            "frame.y": 140,
            "paint.fills": JSON.stringify([
              { type: "linear", from: { x: 0.5, y: 0 }, to: { x: 0.5, y: 1 }, stops: [{ at: 0, color: "#ffffff" }, { at: 1, color: "#e5e7eb" }] },
            ]),
            "paint.shadows": JSON.stringify([{ kind: "drop", x: 0, y: 8, blur: 20, spread: 0, color: "#00000033" }]),
          },
          "container",
        ),
        { ...box("hidden_row", "home", "HiddenRow", { "content.text": "Should Not Appear" }, "text"), visible: false },
        frame("about", "About", 1300, ["story"]),
        box("story", "about", "Story", { "content.text": "About page copy" }, "text"),
      ]),
    );
    makePage("home");
    makePage("about");

    const btn = createComponent(["main"])!;
    exposeProperty("btn_label", "text", "Label");
    exposeProperty("btn_icon", "boolean", "Show icon");
    addVariantProperty(btn, "Size", ["S", "M"]);
    const [, mVariant] = getDocument().designComponents![btn].variants!.map((v) => v.mainId);
    documentCommands.updateProps(mVariant, { "frame.width": 240 });
    insertInstance(btn, { parentId: "home", at: { x: 300, y: 20 }, variant: { Size: "M" } });

    const res = await buildSiteExport(getDocument(), { target: "vue", styling: "css", projectName: "Vue Studio Site" });
    const paths = res.files.map((f) => f.path);

    for (const expected of ["package.json", "vite.config.ts", "tsconfig.json", "src/env.d.ts", "src/main.ts", "src/App.vue", "src/styles.css", "src/pages/Home.vue", "src/pages/About.vue", "src/components/ActionBtn.vue", "index.html", "README.md"]) {
      assert.ok(paths.includes(expected), `missing ${expected}`);
    }

    const pkg = JSON.parse(text(res.files, "package.json")) as { dependencies: Record<string, string>; devDependencies: Record<string, string> };
    assert.ok(pkg.dependencies.vue);
    assert.ok(pkg.devDependencies["@vitejs/plugin-vue"]);
    assert.ok(pkg.devDependencies["vue-tsc"]);

    const home = text(res.files, "src/pages/Home.vue");
    assert.match(home, /<ActionBtn /);
    assert.match(home, /Size="M"|size="M"/);
    assert.doesNotMatch(home, /Should Not Appear/);

    const comp = text(res.files, "src/components/ActionBtn.vue");
    assert.match(comp, /<script setup lang="ts">/);
    assert.match(comp, /withDefaults\(defineProps<ActionBtnProps>\(\)/);
    assert.match(comp, /showIcon: true/);
    assert.match(comp, /<template v-if=/);
    assert.match(comp, /<template v-else>/);

    const css = text(res.files, "src/styles.css");
    assert.match(css, /linear-gradient/);
    assert.match(css, /box-shadow/);
    assert.doesNotMatch(css, /--ll-/);

    const app = text(res.files, "src/App.vue");
    assert.match(app, /import Home from "\.\/pages\/Home\.vue"/);
    assert.match(app, /import About from "\.\/pages\/About\.vue"/);
    assert.match(app, /<component :is="route\.component" v-if="route" \/>/);
  });

  it("supports Scoped CSS (<style scoped>) and Tailwind styling modes plus color modes and drivers", async () => {
    const ID = "a".repeat(64);
    const d: MotionDocument = createDocumentFromLayers([
      {
        ...frame("home", "Home", 0, ["b1", "pic"]),
        properties: { "frame.x": 0, "frame.y": 0, "frame.width": 1200, "frame.height": 800, "scroll.smooth": 0.15 },
      },
      box("b1", "home", "Card", { "frame.width": 180, "frame.height": 60, "appearance.background.color": "#112233" }),
      {
        ...createLayer({
          id: "pic",
          archetype: "image",
          parentId: "home",
          name: "Photo",
          properties: { positioning: "absolute", "frame.x": 0, "frame.y": 80, "frame.width": 100, "frame.height": 100, "media.src": `asset:${ID}` },
        }),
      } as Layer,
    ]);
    setDocument(d);
    const { createVariable, bindVariable } = await import("../../../tokens/tokenOps");
    const v = createVariable("bg", "color", { light: "#ffffff", dark: "#0b0b0b" })!;
    bindVariable(["b1"], "appearance.background.color", v);
    const doc = getDocument();

    const scoped = await buildSiteExport(doc, {
      target: "vue",
      styling: "modules",
      readAsset: async (id) => (id === ID ? { bytes: new Uint8Array([1, 2, 3]), mime: "image/png", name: "p.png" } : null),
    });
    const scopedHome = text(scoped.files, "src/pages/Home.vue");
    assert.match(scopedHome, /<style scoped>/);
    assert.match(scopedHome, /\/assets\/aaaaaaaaaaaa\.png/);
    assert.match(scopedHome, /\[data-mode="dark"\]/);
    assert.ok(scoped.files.some((f) => f.path === "public/assets/aaaaaaaaaaaa.png"));
    assert.ok(scoped.files.some((f) => f.path === "public/lazylayout-smooth.js"));
    assert.match(text(scoped.files, "index.html"), /src="\/lazylayout-smooth\.js" defer/);

    const tw = await buildSiteExport(doc, { target: "vue", styling: "tailwind" });
    assert.ok(tw.files.some((f) => f.path === "tailwind.config.js"));
    assert.match(text(tw.files, "tailwind.config.js"), /\{[^}]*vue[^}]*\}/);
    assert.match(text(tw.files, "src/styles.css"), /@tailwind utilities;/);

    const layerSnippet = exportLayerCode(doc, "b1");
    assert.ok(layerSnippet?.vue);
    assert.match(layerSnippet.vue, /<div class="/);
  });

  it("exports the Stage 3 design-depth document cleanly to Vue 3", async () => {
    const res = await buildSiteExport(buildDesignDepthDocument(), { target: "vue", styling: "css" });
    assert.ok(res.files.some((f) => f.path === "src/App.vue"));
    assert.ok(res.files.some((f) => f.path === "src/styles.css"));
    const pageSfc = res.files.find((f) => f.path.startsWith("src/pages/") && f.path.endsWith(".vue"));
    assert.ok(pageSfc && String(pageSfc.content).includes("<template>"));
  });

  it("keeps the line breaks in a text, which Vue's compiler would join", () => {
    const out = toVueTemplate(parseMarkup("<div>One &amp; two\nthree</div>"));
    const shown = /\{\{ (".*") \}\}/.exec(out);
    assert.ok(shown, out);
    assert.equal(JSON.parse(shown[1]), "One & two\nthree");
    assert.doesNotMatch(shown[1], /[<>&]/);
    assert.match(toVueTemplate(parseMarkup("<div>One line</div>")), /<div>One line<\/div>/);
  });
});
