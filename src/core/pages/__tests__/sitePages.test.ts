import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../document/factories";
import type { Layer } from "../../document/schema";
import type { PageDefinition } from "../../store/projectTypes";
import { buildSiteExportSync, type SiteFile } from "../../export/site";
import { pagesOf, resolveLink } from "../pages";
import { sitePagesOf, withProjectPages } from "../sitePages";

const frame = (id: string, name: string, children: string[] = [], extra: Partial<Layer> = {}, props: Record<string, unknown> = {}): Layer =>
  ({ ...createLayer({ id, archetype: "container", parentId: null, name, children, properties: { "frame.width": 1000, "frame.height": 700, ...props } }), ...extra }) as Layer;
const box = (id: string, parentId: string, extra: Partial<Layer> = {}, props: Record<string, unknown> = {}): Layer =>
  ({ ...createLayer({ id, archetype: "container", parentId, name: id, children: [], properties: { positioning: "absolute", "frame.width": 100, "frame.height": 40, ...props } }), ...extra }) as Layer;
const page = (id: string, name: string, slug: string, rootElementId: string, order: number, extra: Partial<PageDefinition> = {}): PageDefinition => ({ id, name, slug, rootElementId, order, ...extra }) as PageDefinition;

const doc = () =>
  createDocumentFromLayers([
    frame("f1", "Root Canvas", ["go"]),
    box("go", "f1", { link: { kind: "page", target: "f2" } }, { "sharedElement.id": "logo" }),
    frame("f2", "Frame 2", ["back"], {}, { "pageTransition.type": "push", "pageTransition.duration": 0.6 }),
    box("back", "f2", { link: { kind: "page", target: "f1" } }, { "sharedElement.id": "logo" }),
    frame("spare", "Spare"),
  ]);
const pages = { a: page("a", "Home", "/", "f1", 0), b: page("b", "About us", "/about", "f2", 1, { metaTitle: "About" }) };
const text = (files: readonly SiteFile[], path: string) => String(files.find((f) => f.path === path)?.content);

describe("the project's pages on the document", () => {
  it("gives links and the export the routes and titles of the Pages panel", () => {
    const out = withProjectPages(doc(), pages);
    assert.deepEqual(pagesOf(out).map((p) => [p.id, p.name, p.route, p.title]), [["f1", "Home", "/", "Home"], ["f2", "About us", "/about", "About"]]);
    assert.equal(resolveLink(doc(), { kind: "page", target: "f2" }), null, "the document alone has no such page");
    assert.equal(resolveLink(out, { kind: "page", target: "f2" })?.kind, "page");
  });
  it("keeps the order of the panel, leaves loading pages and a one-page project out, and gives the same object for the same input", () => {
    const d = doc();
    const swapped = { a: { ...pages.a, order: 2 }, b: pages.b };
    assert.deepEqual(sitePagesOf(d, swapped).map((p) => p.id), ["f2", "f1"]);
    assert.equal(withProjectPages(d, { a: pages.a }), d);
    assert.equal(withProjectPages(d, { a: pages.a, l: page("l", "Loading", "/loading", "spare", 1, { kind: "loading" }) }), d);
    assert.equal(withProjectPages(d, pages), withProjectPages(d, pages));
  });
});

describe("page transitions in the export", () => {
  const site = (target: "html" | "vite" | "next" | "vue" | "svelte") => buildSiteExportSync(withProjectPages(doc(), pages), { target, styling: "css" });
  it("a framework app links by route and plays the page's transition", () => {
    for (const [target, module, app, css] of [["vite", "src/pageTransitions.ts", "src/App.tsx", "src/styles.css"], ["vue", "src/pageTransitions.ts", "src/App.vue", "src/styles.css"], ["svelte", "src/pageTransitions.ts", "src/App.svelte", "src/styles.css"], ["next", "components/pageTransitions.ts", "app/layout.tsx", "app/globals.css"]] as const) {
      const { files } = site(target);
      assert.match(text(files, module), /"\/about": \{\s+"type": "push",\s+"duration": 0\.6/, target);
      assert.match(text(files, module), /"ll-shared-logo"/, target);
      assert.equal(new Set(files.map((f) => f.path.toLowerCase().replace(/\.tsx?$/, ""))).size, files.length, `${target}: no two files differ only in case or extension`);
      assert.match(text(files, app), /changePage|LinkTransitions/, target);
      const sheet = text(files, css);
      assert.match(sheet, /:root\[data-page-transition="push-forward"\]::view-transition-new\(root\)/, target);
      assert.match(sheet, /:root\[data-page-transition="push-back"\]/, target);
      assert.doesNotMatch(sheet, /zoom-forward/, "only the kinds the site uses");
      const markup = files.map((f) => String(f.content)).join("\n");
      assert.match(markup, /href="\/about"/, target);
      assert.equal(markup.match(/data-shared="ll-shared-logo"/g)?.length, 2, target);
    }
  });
  it("a plain HTML site uses the browser's transitions between files, with its script in the head", () => {
    const { files } = site("html");
    assert.match(text(files, "styles.css"), /@view-transition \{\s+navigation: auto;/);
    assert.match(text(files, "index.html"), /<script src="lazylayout-pages\.js"><\/script>\s*<\/head>/);
    assert.match(text(files, "about/index.html"), /<script src="\.\.\/lazylayout-pages\.js"><\/script>\s*<\/head>/);
    assert.match(text(files, "index.html"), /href="\.\/about\/index\.html"/);
  });
  it("a site without transitions carries none of it", () => {
    const d = doc();
    d.layers.f2 = { ...d.layers.f2, properties: { ...d.layers.f2.properties, "pageTransition.type": "none" } };
    for (const target of ["vite", "html", "next"] as const) {
      const { files } = buildSiteExportSync(withProjectPages(d, pages), { target, styling: "css" });
      assert.equal(files.some((f) => /pageTransitions|lazylayout-pages/i.test(f.path)), false, target);
      assert.doesNotMatch(files.map((f) => String(f.content)).join("\n"), /view-transition|changePage/, target);
    }
  });
});

describe("project files a package manager and a bundler accept", () => {
  it("Tailwind's config files are written in the module format of the project", () => {
    for (const target of ["vite", "vue", "svelte", "next"] as const) {
      const { files } = buildSiteExportSync(doc(), { target, styling: "tailwind" });
      const esm = JSON.parse(text(files, "package.json")).type === "module";
      for (const path of ["postcss.config.js", "tailwind.config.js"]) assert.match(text(files, path), esm ? /^export default|\nexport default/ : /module\.exports =/, `${target} ${path}`);
    }
  });
});
