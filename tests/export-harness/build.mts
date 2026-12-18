#!/usr/bin/env npx tsx
/**
 * ROADMAP Phase 4.2 + Item 2 — Export Build Harness.
 *
 * Compiles real `buildSiteExport` output for multi-page component sites
 * (`site-fixture.ts`) and Stage 3 design-depth documents (`design-depth-fixture.ts`)
 * across all 5 targets:
 *   - Next.js App Router (`fixtures/nextjs-app`)
 *   - Vite + React 19 (`fixtures/vite-react`)
 *   - Vite + Vue 3 SFC (`fixtures/vue`, `vue-tsc` + `vite build`)
 *   - Vite + Svelte 5 Runes (`fixtures/svelte`, `svelte-check` + `vite build`)
 *   - Plain HTML + CSS + runtime scripts (markup + CSS + `node --check` verification)
 *
 * Usage:
 *   npx tsx tests/export-harness/build.mts [--self-test]
 *
 * --self-test corrupts the emitted `app/page.tsx` of a Next.js site export with a
 * TypeScript syntax error and asserts the fixture build *fails*, proving the harness
 * genuinely runs the target compiler/bundler.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

import { buildSiteExport, type SiteFile, type Styling } from "../../src/core/export/site";
import { buildSiteFixture } from "./site-fixture";
import { buildDesignDepthDocument } from "./design-depth-fixture";

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, "fixtures");

let failures = 0;
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
  if (!ok) {
    failures++;
    if (detail) console.log(detail.split("\n").map((l) => `    ${l}`).join("\n"));
  }
}

function npmScript(cwd: string, script: string) {
  const res = spawnSync("npm", ["run", "--silent", script], { cwd, encoding: "utf8" });
  return { ok: res.status === 0, output: `${res.stdout ?? ""}\n${res.stderr ?? ""}`.trim() };
}

type BuildTarget = "next" | "vite" | "vue" | "svelte";

const SITE_PATHS: Record<
  BuildTarget,
  {
    fixtureDir: string;
    keep: RegExp;
    restore: readonly string[];
    remove: readonly string[];
  }
> = {
  next: {
    fixtureDir: "nextjs-app",
    keep: /^(app|components|public)\//,
    restore: ["app/layout.tsx", "app/page.tsx"],
    remove: ["app/about", "app/globals.css", "app/page.module.css", "components", "public", "out", ".next"],
  },
  vite: {
    fixtureDir: "vite-react",
    keep: /^(src|public)\//,
    restore: ["src/main.tsx"],
    remove: ["src/App.tsx", "src/pages", "src/styles.css", "src/components", "public", "dist"],
  },
  vue: {
    fixtureDir: "vue",
    keep: /^(src|public)\//,
    restore: ["src/main.ts"],
    remove: ["src/App.vue", "src/pages", "src/styles.css", "src/components", "src/env.d.ts", "public", "dist"],
  },
  svelte: {
    fixtureDir: "svelte",
    keep: /^(src|public)\//,
    restore: ["src/main.ts", "src/vite-env.d.ts"],
    remove: ["src/App.svelte", "src/pages", "src/styles.css", "src/components", "public", "dist"],
  },
};

async function buildSite(
  target: BuildTarget,
  styling: Styling,
  make: () => ReturnType<typeof buildSiteFixture> = buildSiteFixture,
  injectSyntaxBug = false,
): Promise<{ ok: boolean; output: string }> {
  const spec = SITE_PATHS[target];
  const dir = join(FIXTURES, spec.fixtureDir);
  const originals = spec.restore.map((rel) => [rel, readFileSync(join(dir, rel), "utf8")] as const);
  try {
    const doc = make();
    const res = await buildSiteExport(doc, { target, styling });
    const files: SiteFile[] = res.files.filter((f) => spec.keep.test(f.path));
    for (const f of files) {
      let content = f.content;
      if (injectSyntaxBug && target === "next" && f.path === "app/page.tsx" && typeof content === "string") {
        content += "\nCONST THIS IS NOT VALID TYPESCRIPT =";
      }
      const abs = join(dir, f.path);
      mkdirSync(dirname(abs), { recursive: true });
      writeFileSync(abs, content);
    }
    const tc = npmScript(dir, "typecheck");
    if (!tc.ok) return { ok: false, output: tc.output };
    const build = npmScript(dir, "build");
    return { ok: build.ok, output: build.output };
  } finally {
    for (const [rel, content] of originals) writeFileSync(join(dir, rel), content);
    for (const rel of spec.remove) rmSync(join(dir, rel), { recursive: true, force: true });
  }
}

async function htmlSiteCheck(): Promise<{ ok: boolean; output: string }> {
  const res = await buildSiteExport(buildSiteFixture(), { target: "html", styling: "css" });
  const paths = new Set(res.files.map((f) => f.path));
  const missing = ["index.html", "about/index.html", "styles.css"].filter((p) => !paths.has(p));
  const jsFiles = res.files.filter((f) => f.path.endsWith(".js") && typeof f.content === "string");
  const scriptErrors: string[] = [];
  for (const js of jsFiles) {
    const checkSyntax = spawnSync("node", ["--check"], { input: String(js.content), encoding: "utf8" });
    if (checkSyntax.status !== 0) {
      scriptErrors.push(`${js.path}: ${checkSyntax.stderr}`);
    }
  }
  const indexHtml = String(res.files.find((f) => f.path === "index.html")?.content ?? "");
  const styles = String(res.files.find((f) => f.path === "styles.css")?.content ?? "");
  const problems: string[] = [];
  if (missing.length > 0) problems.push(`missing files: ${missing.join(", ")}`);
  if (!indexHtml.includes("Welcome")) problems.push("index.html missing Welcome text");
  if (styles.includes("--ll-")) problems.push("styles.css leaked editor --ll-* custom property");
  problems.push(...scriptErrors);
  return { ok: problems.length === 0, output: problems.join("\n") };
}

async function designDepthHtml(): Promise<{ ok: boolean; output: string }> {
  const res = await buildSiteExport(buildDesignDepthDocument(), { target: "html", styling: "css" });
  const html = String(res.files.find((f) => f.path === "index.html")?.content ?? "");
  const css = String(res.files.find((f) => f.path === "styles.css")?.content ?? "");
  const all = html + css;
  const needs: [string, RegExp][] = [
    ["a live boolean group's path", /data-boolean="union"/],
    ["text on a path", /<textPath /],
    ["text in a shape", /shape-outside:\s*polygon\(/],
    ["a 3D space", /preserve-3d/],
    ["depth of field", /blur\(\d/],
    ["an image look", /<feComponentTransfer/],
    ["a live fill", /<foreignObject/],
    ["a mask", /<mask /],
    ["columns", /column-count:\s*2/],
  ];
  const missing = needs.filter(([, re]) => !re.test(all)).map(([name]) => name);
  const warned = res.warnings.some((w) => w.includes("progressive blur")) && res.warnings.some((w) => w.includes("2.5D space"));
  return {
    ok: missing.length === 0 && warned,
    output: [missing.length ? `missing: ${missing.join(", ")}` : "", warned ? "" : `warnings: ${JSON.stringify(res.warnings)}`]
      .filter(Boolean)
      .join("\n"),
  };
}

async function main() {
  const selfTest = process.argv.includes("--self-test");

  for (const styling of ["css", "modules"] as const) {
    console.log(`\n== site export: Next.js (${styling})`);
    const nextRes = await buildSite("next", styling);
    check("the exported site compiles and builds", nextRes.ok, nextRes.output);

    console.log(`\n== site export: Vite + React (${styling})`);
    const viteRes = await buildSite("vite", styling);
    check("the exported site compiles and builds", viteRes.ok, viteRes.output);

    console.log(`\n== site export: Vite + Vue 3 (${styling === "modules" ? "scoped" : styling})`);
    const vueRes = await buildSite("vue", styling);
    check("the exported site compiles and builds", vueRes.ok, vueRes.output);

    console.log(`\n== site export: Vite + Svelte 5 (${styling === "modules" ? "scoped" : styling})`);
    const svelteRes = await buildSite("svelte", styling);
    check("the exported site compiles and builds", svelteRes.ok, svelteRes.output);
  }

  console.log("\n== site export: plain HTML");
  const hs = await htmlSiteCheck();
  check("emits valid multi-page HTML, CSS, and scripts", hs.ok, hs.output);

  console.log("\n== design-depth export: Next.js (css)");
  const dn = await buildSite("next", "css", buildDesignDepthDocument);
  check("the design-depth page compiles and builds", dn.ok, dn.output);

  console.log("\n== design-depth export: Vite + React (css)");
  const dv = await buildSite("vite", "css", buildDesignDepthDocument);
  check("the design-depth page compiles and builds", dv.ok, dv.output);

  console.log("\n== design-depth export: Vite + Vue 3 (css)");
  const dvue = await buildSite("vue", "css", buildDesignDepthDocument);
  check("the design-depth page compiles and builds", dvue.ok, dvue.output);

  console.log("\n== design-depth export: Vite + Svelte 5 (css)");
  const dsv = await buildSite("svelte", "css", buildDesignDepthDocument);
  check("the design-depth page compiles and builds", dsv.ok, dsv.output);

  console.log("\n== design-depth export: plain HTML");
  const dh = await designDepthHtml();
  check("the design-depth page is written with every Stage 3 construct", dh.ok, dh.output);

  if (selfTest) {
    console.log("\n== self-test: a syntactically broken emit must fail the harness");
    const broken = await buildSite("next", "css", buildSiteFixture, true);
    check("harness catches a broken export (nextjs-app)", !broken.ok);
  }

  console.log(failures ? `\n${failures} check(s) failed` : "\nExport build harness: all checks passed");
  process.exit(failures ? 1 : 0);
}

main();
