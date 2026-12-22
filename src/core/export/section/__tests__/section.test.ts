import { describe, it } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import type { Layer, MotionDocument } from "../../../document/schema";
import { buildSiteExport } from "../../site";
import { chosenPages, exportedPages } from "../../site/plan";
import { buildDriversExport } from "../../runtime/drivers";
import { buildSectionExport, sectionCandidates, sectionDocument } from "..";

const frame = (id: string, name: string, x: number, children: string[] = [], route?: string): Layer => {
  const l = createLayer({ id, archetype: "container", parentId: null, name, children, properties: { "frame.x": x, "frame.y": 0, "frame.width": 1200, "frame.height": 600, "appearance.background.color": "#ffffff" } }) as Layer;
  return route ? ({ ...l, page: { route } } as Layer) : l;
};
const child = (id: string, parentId: string, name: string, extra: Record<string, unknown> = {}, archetype: "container" | "text" | "button" = "container", children: string[] = []): Layer =>
  createLayer({ id, archetype, parentId, name, children, properties: { positioning: "absolute", "frame.x": 40, "frame.y": 40, "frame.width": 300, "frame.height": 80, ...extra } }) as Layer;

/** Five designs side by side, none of them marked as a page: the case of someone who drew five and wants one. */
const fiveDesigns = (): MotionDocument =>
  createDocumentFromLayers([
    frame("d1", "Hero", 0, ["d1_title", "d1_card"]),
    child("d1_title", "d1", "Title", { "content.text": "Make it move" }, "text"),
    child("d1_card", "d1", "Card", {}, "container", ["d1_label"]),
    child("d1_label", "d1_card", "Label", { "content.text": "Start" }, "text"),
    frame("d2", "Pricing", 1300),
    frame("d3", "Footer", 2600, ["d3_text"]),
    child("d3_text", "d3", "Text", { "content.text": "© 2026 Studio" }, "text"),
    frame("d4", "About", 3900),
    frame("d5", "Contact", 5200),
  ]);

const tsxOk = (path: string, code: string) => {
  const out = ts.transpileModule(code, { reportDiagnostics: true, fileName: path, compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 } });
  assert.deepEqual((out.diagnostics ?? []).map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n")), [], path);
};

describe("export rules with more than one frame", () => {
  it("with no pages, every top-level frame is a page, from left to right, the first at /", () => {
    assert.deepEqual(
      exportedPages(fiveDesigns()).map((p) => [p.id, p.route]),
      [["d1", "/"], ["d2", "/pricing"], ["d3", "/footer"], ["d4", "/about"], ["d5", "/contact"]],
    );
  });

  it("pages left out are not exported; with the home page left out, the first one kept becomes /", () => {
    const doc = fiveDesigns();
    assert.deepEqual(chosenPages(doc, null).length, 5);
    assert.deepEqual(chosenPages(doc, ["d1", "d3"]).map((p) => [p.id, p.route]), [["d1", "/"], ["d3", "/footer"]]);
    assert.deepEqual(chosenPages(doc, ["d3", "d4"]).map((p) => [p.id, p.route]), [["d3", "/"], ["d4", "/about"]]);
    assert.deepEqual(chosenPages(doc, []), []);
  });

  it("the whole-site export makes a route only for the pages kept", async () => {
    const r = await buildSiteExport(fiveDesigns(), { target: "next", styling: "css", frames: ["d3", "d4"] });
    const routes = r.files.map((f) => f.path).filter((p) => /^app\/.*page\.tsx$/.test(p)).sort();
    assert.deepEqual(routes, ["app/about/page.tsx", "app/page.tsx"]);
    assert.match(String(r.files.find((f) => f.path === "app/page.tsx")!.content), /© 2026 Studio/);
  });

  it("the sections offered: the selection first, then every top-level frame and the sections inside it", () => {
    const c = sectionCandidates(fiveDesigns(), ["d1_card"]);
    assert.equal(c[0].id, "d1_card");
    assert.match(c[0].label, /selected/);
    assert.deepEqual(c.slice(1, 6).map((x) => x.id).filter((id) => id.length === 2), ["d1", "d2", "d3", "d4", "d5"].slice(0, c.slice(1, 6).filter((x) => x.id.length === 2).length));
    assert.ok(c.some((x) => x.id === "d3"));
    assert.equal(new Set(c.map((x) => x.id)).size, c.length, "no layer twice");
  });
});

describe("a section: one file to drop into another app", () => {
  it("the section's document holds its own layers; the other frames stay only as empty stubs for its links", () => {
    const s = sectionDocument(fiveDesigns(), "d1_card");
    assert.ok(s.layers.d1_card && s.layers.d1_label);
    assert.equal(s.layers.d1_card.parentId, null);
    assert.equal(s.layers.d1_title, undefined);
    assert.equal(s.layers.d3_text, undefined);
    for (const id of ["d2", "d3"]) if (s.layers[id]) assert.deepEqual(s.layers[id].children, []);
  });

  it("React: one file, its styles scoped to the section, texts as props with the design's values as defaults", () => {
    const r = buildSectionExport(fiveDesigns(), ["d3"], { target: "react", folder: "src/components/lazylayout", useClient: false });
    const code = r.files.filter((f) => /\.tsx$/.test(f.path));
    assert.equal(code.length, 1);
    assert.equal(code[0].path, "src/components/lazylayout/Footer.tsx");
    const src = String(code[0].content);
    tsxOk(code[0].path, src);
    assert.doesNotMatch(src, /^"use client"/);
    assert.match(src, /export default function Footer\(/);
    assert.match(src, /= "© 2026 Studio"/, "the text is a prop whose default is the design's text");
    assert.match(src, /data-ll-section="footer"/);
    // every rule is under the section's own class: nothing reaches the host page
    const css = /const CSS = `([\s\S]*?)`;/.exec(src)![1];
    const selectors = [...css.matchAll(/^\s*([^@{}\n][^{}\n]*)\{/gm)].map((m) => m[1].trim());
    assert.ok(selectors.length > 0);
    for (const sel of selectors) assert.match(sel, /^\.ll-footer\b/, sel);
    assert.match(css, /container-type: inline-size/);
    assert.doesNotMatch(css, /@media \(max-width/, "breakpoints follow the section's width, not the window's");
    assert.deepEqual(r.sections.map((s) => s.props.length > 0), [true]);
  });

  it("Next.js keeps \"use client\"; a section of placed layers is drawn smaller in a narrow space", () => {
    const r = buildSectionExport(fiveDesigns(), ["d1"], { target: "react" });
    const f = r.files.find((x) => /\.tsx$/.test(x.path))!;
    assert.equal(f.path, "components/lazylayout/Hero.tsx");
    const src = String(f.content);
    assert.match(src, /^"use client";/);
    tsxOk(f.path, src);
    assert.match(src, /@container ll-hero \(max-width: [\d.]+px\) \{\n\s+\.ll-hero > \.[\w-]+ \{ zoom: 0\.5; \}/);
    assert.match(src, /overflow: clip/);
  });

  it("Vue, Svelte and HTML get one file each, in their own form", () => {
    const vue = buildSectionExport(fiveDesigns(), ["d3"], { target: "vue" }).files.find((f) => /\.vue$/.test(f.path))!;
    assert.match(String(vue.content), /<script setup>[\s\S]*defineProps[\s\S]*<template>[\s\S]*<style>/);
    const svelte = buildSectionExport(fiveDesigns(), ["d3"], { target: "svelte" }).files.find((f) => /\.svelte$/.test(f.path))!;
    assert.match(String(svelte.content), /\$props\(\)/);
    const html = buildSectionExport(fiveDesigns(), ["d3"], { target: "html" }).files;
    assert.deepEqual(html.map((f) => f.path), ["lazylayout/footer.html"]);
    assert.match(String(html[0].content), /<style>[\s\S]*\.ll-footer[\s\S]*<\/style>[\s\S]*data-ll-section="footer"/);
  });

  it("pictures go in public/lazylayout/<section>/ and are linked from the site's root", () => {
    const ID = "ab".repeat(32);
    const doc = fiveDesigns();
    doc.layers.d2.children = ["d2_img"];
    doc.layers.d2_img = createLayer({ id: "d2_img", archetype: "image", parentId: "d2", name: "Photo", properties: { positioning: "absolute", "media.src": `asset:${ID}`, "frame.width": 100, "frame.height": 40 } }) as Layer;
    doc.assets = { [ID]: { id: ID, name: "photo.png", kind: "image", mime: "image/png", bytes: 3, addedAt: 0 } as never };
    const first = buildSectionExport(doc, ["d2"], { target: "react" });
    assert.deepEqual(first.assetIds, [ID]);
    const r = buildSectionExport(doc, ["d2"], { target: "react", assets: new Map([[ID, { bytes: new Uint8Array([1, 2, 3]), mime: "image/png", name: "photo.png" }]]) });
    assert.ok(r.files.some((f) => f.path === `public/lazylayout/pricing/${ID.slice(0, 12)}.png`));
    const src = String(r.files.find((f) => /\.tsx$/.test(f.path))!.content);
    assert.match(src, new RegExp(`"/lazylayout/pricing/${ID.slice(0, 12)}\\.png"`));
  });

  it("two sections of one export get different names and files", () => {
    const r = buildSectionExport(fiveDesigns(), ["d1", "d3"], { target: "react" });
    assert.deepEqual(r.sections.map((s) => s.component), ["Hero", "Footer"]);
    assert.equal(r.files.filter((f) => /\.tsx$/.test(f.path)).length, 2);
  });
});

describe("the drivers script measures from the section when it has one", () => {
  it("emits the root it was given, or none", () => {
    const doc = fiveDesigns();
    const withRoot = buildDriversExport(doc, { root: '[data-ll-section="hero"] > :not(style)' });
    const without = buildDriversExport(doc);
    if (withRoot.source) assert.match(withRoot.source, /var ROOT_SELECTOR = "\[data-ll-section=\\"hero\\"\] > :not\(style\)";/);
    if (without.source) assert.match(without.source, /var ROOT_SELECTOR = null;/);
  });
});
