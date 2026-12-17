import test from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "@/core/document/factories";
import type { Layer } from "@/core/document/schema";
import { cxDiff } from "../codeDiff";
import { effectiveStyling, useCodeExportConfigStore } from "../codeExportConfigStore";
import { compileSitePreview, primaryEntryFile } from "../siteExportAdapter";
import { compileNow, npmInstallCommand, repoFiles, repoSummary } from "../codeExport";
import { setDocument } from "@/core/store/documentState";
import { useProjectMetaStore } from "@/core/store/useProjectMetaStore";

function buildGlassborderStyleDocument() {
  const layers: Layer[] = [];
  const byId = new Map<string, Layer>();
  const add = (layer: Layer) => {
    layers.push(layer);
    byId.set(layer.id, layer);
    if (layer.parentId && byId.has(layer.parentId)) {
      byId.get(layer.parentId)!.children.push(layer.id);
    }
    return layer;
  };

  add(
    createLayer({
      id: "gb_root",
      archetype: "container",
      parentId: null,
      name: "Glass Border Pills",
      properties: {
        positioning: "absolute",
        "frame.x": 120,
        "frame.y": 120,
        "frame.width": 560,
        "frame.height": 140,
        "paint.fills": JSON.stringify([{ type: "solid", color: "#f3f3f3" }]),
        "appearance.radius": 24,
      },
    }),
  );

  add(
    createLayer({
      id: "gb_main",
      archetype: "container",
      parentId: "gb_root",
      name: "Main Row",
      properties: { positioning: "absolute", "frame.x": 0, "frame.y": 32, "frame.width": 560, "frame.height": 76 },
    }),
  );

  add(
    createLayer({
      id: "gb_pay",
      archetype: "container",
      parentId: "gb_main",
      name: "Pay",
      properties: {
        positioning: "absolute",
        "frame.x": 0,
        "frame.y": 0,
        "frame.width": 190,
        "frame.height": 76,
        "appearance.radius": 38,
        "paint.fills": JSON.stringify([
          {
            type: "linear",
            from: { x: 0.5, y: 0 },
            to: { x: 0.5, y: 1 },
            stops: [
              { at: 0, color: "#fafafa" },
              { at: 1, color: "#ebebeb" },
            ],
          },
        ]),
        "appearance.border.width": 1.5,
        "appearance.border.style": "solid",
        "appearance.border.color": "#ffffffcc",
        "paint.shadows": JSON.stringify([
          { kind: "drop", x: 0, y: 6, blur: 16, spread: 0, color: "#00000026" },
          { kind: "inner", x: 0, y: 2, blur: 3, spread: 0, color: "#ffffffff" },
        ]),
      },
    }),
  );

  add(
    createLayer({
      id: "gb_pay_icon",
      archetype: "icon",
      parentId: "gb_pay",
      name: "ArrowIcon",
      properties: {
        positioning: "absolute",
        "frame.x": 22,
        "frame.y": 22,
        "frame.width": 24,
        "frame.height": 24,
        "svg.path": "M7 17L17 7M8 7h9v9",
        "svg.viewBox": "0 0 24 24",
        "svg.size": 24,
        "svg.stroke": "#111111",
        "svg.strokeWidth": 2.4,
      },
    }),
  );

  add(
    createLayer({
      id: "gb_pay_label",
      archetype: "text",
      parentId: "gb_pay",
      name: "Pay Label",
      properties: {
        positioning: "absolute",
        "frame.x": 84,
        "frame.y": 22,
        "frame.width": 96,
        "frame.height": 32,
        "content.text": "Pay",
        "typography.fontSize": 24,
        "typography.fontWeight": "700",
        "typography.color": "#0b0b0b",
      },
    }),
  );

  const hiddenRow = add(
    createLayer({
      id: "gb_hidden_row",
      archetype: "container",
      parentId: "gb_root",
      name: "Hidden Row",
      properties: { positioning: "absolute", "frame.x": 0, "frame.y": 32, "frame.width": 560, "frame.height": 76 },
    }),
  );
  hiddenRow.visible = false;

  add(
    createLayer({
      id: "gb_hidden_text",
      archetype: "text",
      parentId: "gb_hidden_row",
      name: "Hidden Label",
      properties: {
        positioning: "absolute",
        "frame.x": 0,
        "frame.y": 0,
        "frame.width": 200,
        "frame.height": 32,
        "content.text": "Secret Hidden Row",
      },
    }),
  );

  const doc = createDocumentFromLayers(layers);
  doc.layers["gb_root"]!.page = { route: "/", title: "Glass Border" };
  return doc;
}

test("compileSitePreview emits stage-accurate Next.js CSS, SVG, shadows, gradients, and omits hidden layers", () => {
  const doc = buildGlassborderStyleDocument();
  const res = compileSitePreview({ doc, target: "next", styling: "css", projectName: "Glass Border" });

  const page = res.files.find((f) => f.path === "app/page.tsx");
  const globals = res.files.find((f) => f.path === "app/globals.css");
  const pkg = res.files.find((f) => f.path === "package.json");

  assert.ok(page, "app/page.tsx should be generated");
  assert.ok(globals, "app/globals.css should be generated");
  assert.ok(pkg, "package.json should be generated");

  assert.match(globals.content, /linear-gradient/);
  assert.match(globals.content, /box-shadow/);
  assert.doesNotMatch(globals.content, /var\(--ll-/);

  assert.match(page.content, /<svg/);
  assert.match(page.content, />Pay</);
  assert.doesNotMatch(page.content, /Secret Hidden Row/);
  assert.doesNotMatch(page.content, /Design it once\. Ship it lazily\./);

  assert.ok(res.deps.some((d) => d.startsWith("next@")));
  assert.ok(res.deps.some((d) => d.startsWith("react@")));
  assert.ok(res.totalBytes > 0);
});

test("compileSitePreview supports Next.js Tailwind and CSS Modules", () => {
  const doc = buildGlassborderStyleDocument();

  const tw = compileSitePreview({ doc, target: "next", styling: "tailwind", projectName: "Glass Border" });
  assert.ok(tw.files.some((f) => f.path === "tailwind.config.js"));
  const twPage = tw.files.find((f) => f.path === "app/page.tsx");
  assert.ok(twPage);
  assert.match(twPage.content, /className=/);

  const mod = compileSitePreview({ doc, target: "next", styling: "modules", projectName: "Glass Border" });
  assert.ok(mod.files.some((f) => f.path === "app/page.module.css"));
  const modPage = mod.files.find((f) => f.path === "app/page.tsx");
  assert.ok(modPage);
  assert.match(modPage.content, /import styles from "\.\/page\.module\.css"/);
});

test("compileSitePreview supports Vite + React", () => {
  const doc = buildGlassborderStyleDocument();
  const res = compileSitePreview({ doc, target: "vite", styling: "css", projectName: "Glass Border" });

  assert.ok(res.files.some((f) => f.path === "src/App.tsx"));
  assert.ok(res.files.some((f) => f.path === "src/styles.css"));
  assert.ok(res.files.some((f) => /^src\/pages\/.*\.tsx$/.test(f.path)));
  assert.ok(res.deps.some((d) => d.startsWith("react@")));
});

test("compileSitePreview coerces HTML styling to plain CSS and emits index.html + styles.css", () => {
  const doc = buildGlassborderStyleDocument();
  assert.equal(effectiveStyling("html", "tailwind"), "css");

  const res = compileSitePreview({ doc, target: "html", styling: "tailwind", projectName: "Glass Border" });
  assert.equal(res.styling, "css");
  assert.deepEqual(res.deps, []);

  const html = res.files.find((f) => f.path === "index.html");
  const css = res.files.find((f) => f.path === "styles.css");
  assert.ok(html);
  assert.ok(css);
  assert.match(css.content, /linear-gradient/);
  assert.match(css.content, /box-shadow/);
  assert.match(html.content, /<svg/);
  assert.match(html.content, />Pay</);
  assert.doesNotMatch(html.content, /Secret Hidden Row/);
});

test("useCodeExportConfigStore updates and resets target and styling", () => {
  useCodeExportConfigStore.getState().reset();
  assert.equal(useCodeExportConfigStore.getState().target, "next");
  assert.equal(useCodeExportConfigStore.getState().styling, "css");

  useCodeExportConfigStore.getState().setTarget("vite");
  useCodeExportConfigStore.getState().setStyling("tailwind");
  assert.equal(useCodeExportConfigStore.getState().target, "vite");
  assert.equal(useCodeExportConfigStore.getState().styling, "tailwind");

  useCodeExportConfigStore.getState().reset();
  assert.equal(useCodeExportConfigStore.getState().target, "next");
  assert.equal(useCodeExportConfigStore.getState().styling, "css");
});

test("cxDiff reports 0 changes for identical lines and pinpoints changed spans", () => {
  const same = cxDiff(["const a = 1;", "const b = 2;"], ["const a = 1;", "const b = 2;"]);
  assert.equal(same.n, 0);

  const changed = cxDiff(["const a = 1;", "const b = 2;"], ["const a = 1;", "const b = 42;"]);
  assert.equal(changed.n, 1);
  assert.equal(changed.first, 1);
  assert.ok(changed.m[1]);
});

test("codeExport helpers (compileNow, repoSummary, repoFiles, npmInstallCommand) follow useCodeExportConfigStore", () => {
  const prevDoc = buildGlassborderStyleDocument();
  setDocument(prevDoc);
  useProjectMetaStore.setState({ projectName: "Glass Border Demo" });

  useCodeExportConfigStore.getState().reset();
  const nextRes = compileNow();
  assert.ok(nextRes.files.some((f) => f.path === "app/page.tsx"));
  const nextSummary = repoSummary();
  assert.equal(nextSummary.name, "Glass Border Demo");
  assert.equal(nextSummary.files, nextRes.files.length);
  assert.match(npmInstallCommand(), /^npm install /);
  assert.ok(repoFiles().some((f) => f.path === "app/globals.css"));

  useCodeExportConfigStore.getState().setTarget("html");
  const htmlRes = compileNow();
  assert.ok(htmlRes.files.some((f) => f.path === "index.html"));
  assert.equal(npmInstallCommand(), "No npm packages required (static HTML)");

  useCodeExportConfigStore.getState().reset();
});

test("compileSitePreview emits GSAP hook files for document timeline clips in React targets and omits them in HTML", () => {
  const doc = buildGlassborderStyleDocument();
  doc.clips["clip_export_test"] = {
    id: "clip_export_test",
    name: "Exported",
    layerId: "gb_pay",
    type: "entrance",
    trigger: "mount",
    duration: 1,
    easing: "ease-out",
    enabled: true,
    tracks: [
      {
        id: "trk_x",
        property: "transform.x",
        keyframes: [
          { id: "k0", time: 0, value: 0 },
          { id: "k1", time: 1, value: 120 },
        ],
      },
    ],
  };

  const nextRes = compileSitePreview({ doc, target: "next", styling: "css", projectName: "Glass Border" });
  const hook = nextRes.files.find((f) => f.content.includes("usePayExportedAnimation"));
  assert.ok(hook, "Next.js preview should include the generated GSAP hook for the document clip");

  const viteRes = compileSitePreview({ doc, target: "vite", styling: "css", projectName: "Glass Border" });
  assert.ok(
    viteRes.files.some((f) => f.content.includes("usePayExportedAnimation")),
    "Vite preview should include the generated GSAP hook for the document clip",
  );

  const htmlRes = compileSitePreview({ doc, target: "html", styling: "css", projectName: "Glass Border" });
  assert.equal(
    htmlRes.files.some((f) => f.content.includes("usePayExportedAnimation")),
    false,
    "HTML target should not emit React GSAP hook files",
  );

  const vueWithClip = compileSitePreview({ doc, target: "vue", styling: "css", projectName: "Glass Border" });
  assert.equal(
    vueWithClip.files.some((f) => f.content.includes("usePayExportedAnimation")),
    false,
    "Vue target should not receive React GSAP hook files",
  );

  const svelteWithClip = compileSitePreview({ doc, target: "svelte", styling: "css", projectName: "Glass Border" });
  assert.equal(
    svelteWithClip.files.some((f) => f.content.includes("usePayExportedAnimation")),
    false,
    "Svelte target should not receive React GSAP hook files",
  );
});

test("compileSitePreview supports Vue 3 and Svelte 5 targets and primaryEntryFile picks generated page files", () => {
  const doc = buildGlassborderStyleDocument();

  const vueRes = compileSitePreview({ doc, target: "vue", styling: "modules", projectName: "Glass Border" });
  const vueEntry = primaryEntryFile(vueRes.files);
  assert.equal(vueEntry?.path, "src/pages/GlassBorderPills.vue");
  assert.equal(vueEntry?.lang, "vue");
  assert.equal(vueEntry?.cat, "Pages");
  assert.match(vueEntry!.content, /<style scoped>/);
  assert.match(vueEntry!.content, /linear-gradient/);

  const svelteRes = compileSitePreview({ doc, target: "svelte", styling: "modules", projectName: "Glass Border" });
  const svelteEntry = primaryEntryFile(svelteRes.files);
  assert.equal(svelteEntry?.path, "src/pages/GlassBorderPills.svelte");
  assert.equal(svelteEntry?.lang, "svelte");
  assert.equal(svelteEntry?.cat, "Pages");
  assert.match(svelteEntry!.content, /<style>/);
  assert.match(svelteEntry!.content, /linear-gradient/);

  const viteRes = compileSitePreview({ doc, target: "vite", styling: "css", projectName: "Glass Border" });
  assert.equal(primaryEntryFile(viteRes.files)?.path, "src/pages/GlassBorderPills.tsx");
});
