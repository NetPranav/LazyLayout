/**
 * ============================================================================
 * THE TARGETS: PLAIN HTML, VITE + REACT, NEXT.JS (ROADMAP Phase 49)
 * ============================================================================
 * Lays a `SitePlan` out as files. Plain HTML is a page per folder with one stylesheet. The two React targets write each
 * page as a component (Next: an App Router route; Vite: a route in a small router), with the page's CSS global, as a CSS
 * Module, or as Tailwind utilities on the elements. Pictures and fonts are copied to `assets/` and only those used.
 * ============================================================================
 */

import { NEXT_PAGE_TRANSITIONS, pageTransitionsModule } from "../runtime/pageTransitions";
import { assetFamily } from "../../fonts/families";
import type { AssetEntry } from "../../document/schema";
import { cssText } from "./css";
import { groupRules } from "./optimize";
import { toHtml, toJsx } from "./serialize";
import { scopeSvelteCss, toSvelteMarkup } from "./serializeSvelte";
import { toVueTemplate } from "./serializeVue";
import type { ComponentPlan, PagePlan, SitePlan, Styling } from "./plan";
import { walk, type ENode } from "./markup";
import { hrefBetween } from "./plan";

export type Target = "html" | "vite" | "next" | "vue" | "svelte";

export interface SiteFile {
  path: string;
  content: string | Uint8Array;
}

export interface AssetBytes {
  bytes: Uint8Array;
  mime: string;
  name: string;
}

export interface TargetInput {
  plan: SitePlan;
  styling: Styling;
  projectName: string;
  /** The assets by id (the manifest entries), for names and types. */
  entries: Record<string, AssetEntry>;
  /** The bytes of the assets that are used. */
  assets: Map<string, AssetBytes>;
}

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "font/woff2": "woff2",
  "font/woff": "woff",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "application/font-woff2": "woff2",
  "model/gltf-binary": "glb",
};

/** The file name an asset has in the export: its hash's start and its type. */
export function assetFileName(id: string, mime: string): string {
  return `${id.slice(0, 12)}.${MIME_EXT[mime] ?? "bin"}`;
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "site";
/** A page's name as a component name: `Pricing plans` is `PricingPlans`; one that would start with a digit (`1 White`) gets `Page` before it, as no name in code may. */
const pascal = (s: string) => {
  const name = s.replace(/[^a-zA-Z0-9]+/g, " ").trim().split(" ").filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join("") || "Page";
  return /^[0-9]/.test(name) ? `Page${name}` : name;
};

/** Replaces `{{asset:<id>}}` with the path the file has from where the text lives. */
export function withAssetPaths(text: string, prefix: string, files: Map<string, string>): string {
  return text.replace(/\{\{asset:([0-9a-f]{64})\}\}/g, (_m, id: string) => `${prefix}${files.get(id) ?? "missing.bin"}`);
}

function assetFiles(input: TargetInput): { names: Map<string, string>; files: SiteFile[] } {
  const names = new Map<string, string>();
  const files: SiteFile[] = [];
  for (const [id, a] of input.assets) {
    const name = assetFileName(id, a.mime);
    names.set(id, name);
    files.push({ path: `__ASSETS__/${name}`, content: a.bytes });
  }
  return { names, files };
}

function fontFaceRules(plan: SitePlan, input: TargetInput, urlOf: (id: string) => string): string {
  return plan.fonts.uploads
    .map((u) => {
      const entry = input.entries[u.id];
      const family = entry ? assetFamily(entry) : u.family;
      const format = u.mime === "font/woff2" ? "woff2" : u.mime === "font/woff" ? "woff" : u.mime === "font/otf" ? "opentype" : "truetype";
      return `@font-face {\n  font-family: "${family}";\n  src: url("${urlOf(u.id)}") format("${format}");\n  font-weight: 100 900;\n  font-style: normal;\n  font-display: ${plan.fonts.display};\n}`;
    })
    .join("\n\n");
}

const RESET = `*,\n*::before,\n*::after {\n  box-sizing: border-box;\n}\n\nhtml,\nbody {\n  margin: 0;\n  padding: 0;\n}\n\n.lnk {\n  display: contents;\n  color: inherit;\n  text-decoration: none;\n}\n`;

const pageCss = (p: PagePlan): string => cssText(groupRules(p.blocks));

/** The imported fonts the first screen of these pages is written in: fetched with the page, before its stylesheet asks for them. */
function fontPreloads(pages: readonly PagePlan[], input: TargetInput, names: Map<string, string>, prefix: string, close = " />"): string[] {
  const wanted = [...new Set(pages.flatMap((p) => p.families ?? []))];
  const files = wanted.flatMap((family) => input.plan.fonts.uploads.filter((u) => u.family === family && names.has(u.id)));
  return files.slice(0, 3).map((u) => `<link rel="preload" href="${prefix}${names.get(u.id)}" as="font" type="${u.mime.replace("application/font-", "font/")}" crossorigin${close}`);
}

const fontLinks = (plan: SitePlan): string =>
  plan.fonts.googleUrl ? `    <link rel="preconnect" href="https://fonts.googleapis.com" />\n    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n    <link rel="stylesheet" href="${plan.fonts.googleUrl}" />\n` : "";

// --- plain HTML --------------------------------------------------------------------------

function htmlTarget(input: TargetInput): SiteFile[] {
  const { plan } = input;
  const { names, files: assetOut } = assetFiles(input);
  const out: SiteFile[] = [];
  const depth = (route: string) => (route === "/" ? 0 : route.replace(/^\/+|\/+$/g, "").split("/").length);
  for (const p of plan.pages) {
    const up = "../".repeat(depth(p.route));
    const path = p.route === "/" ? "index.html" : `${p.route.replace(/^\/+|\/+$/g, "")}/index.html`;
    const body = withAssetPaths(toHtml(p.tree, "    "), `${up || "./"}assets/`, names);
    const modes = plan.extraModes.length > 0 ? " data-mode=\"light\"" : "";
    out.push({
      path,
      content: `<!doctype html>\n<html lang="en"${modes}>\n  <head>\n    <meta charset="utf-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1" />\n    <title>${p.title.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</title>\n${fontPreloads([p], input, names, `${up || "./"}assets/`).map((l) => `    ${l}\n`).join("")}${fontLinks(plan)}    <link rel="stylesheet" href="${up || "./"}styles.css" />\n  </head>\n  <body>\n${body}  </body>\n</html>\n`,
    });
  }
  const css = [`/* Exported from LazyLayout. One class for each layer; narrower screens and other modes are the @media and [data-mode] rules. */`, fontFaceRules(plan, input, (id) => `assets/${names.get(id)}`), RESET, ...plan.pages.map((p) => `/* ${p.name} (${p.route}) */\n${pageCss(p)}`), plan.motionCss].filter(Boolean).join("\n");
  out.push({ path: "styles.css", content: withAssetPaths(css, "assets/", names) });
  out.push(...assetOut.map((f) => ({ ...f, path: f.path.replace("__ASSETS__", "assets") })));
  return out;
}

// --- React: shared ---------------------------------------------------------------------------

interface ReactPage {
  plan: PagePlan;
  component: string;
  file: string;
}

function globalCss(input: TargetInput, names: Map<string, string>): string {
  const { plan } = input;
  const parts = [fontFaceRules(plan, input, (id) => `/assets/${names.get(id)}`), RESET];
  if (input.styling === "css") {
    parts.push(...plan.components.map((c) => `/* ${c.name} */\n${componentCss(c, names)}`));
    parts.push(...plan.pages.map((p) => `/* ${p.name} (${p.route}) */\n${pageCss(p)}`));
  }
  if (plan.motionCss) parts.push(plan.motionCss);
  return withAssetPaths(parts.filter(Boolean).join("\n"), "/assets/", names);
}

function moduleCss(p: PagePlan, names: Map<string, string>): string {
  return withAssetPaths(`/* ${p.name} (${p.route}) */\n${pageCss(p)}`, "/assets/", names);
}

/** How class names are written in JSX for a styling: a string, or a property of the CSS Module (`lnk` is in the global sheet). */
function jsxOptions(styling: Styling): { classExpr: (c: string) => string; classValue: (c: string) => string } {
  const str = (c: string) => (/["{}\n]/.test(c) ? JSON.stringify(c) : `"${c}"`);
  return styling === "modules"
    ? { classExpr: (c) => (c === "lnk" ? '"lnk"' : `{styles[${JSON.stringify(c)}]}`), classValue: (c) => (c === "lnk" ? '"lnk"' : `styles[${JSON.stringify(c)}]`) }
    : { classExpr: (c) => (/["{}\n]/.test(c) ? `{${JSON.stringify(c)}}` : `"${c}"`), classValue: str };
}

function jsxFor(p: PagePlan, input: TargetInput, names: Map<string, string>): string {
  return withAssetPaths(toJsx(p.tree, jsxOptions(input.styling), "      "), "/assets/", names);
}

/** The names of the components a page calls. */
function componentsUsed(p: PagePlan): string[] {
  const out = new Set<string>();
  walk(p.tree, (n) => {
    if (n.tag === "#component" && n.component) out.add(n.component.name);
  });
  return [...out].sort();
}

/** A component's file: its props as a TypeScript interface, and the markup of each variant. */
function componentSource(c: ComponentPlan, input: TargetInput, names: Map<string, string>): string {
  const opts = jsxOptions(input.styling);
  const variantTypes = c.variantProps.map((v) => `  ${v.prop}?: ${v.values.map((x) => JSON.stringify(x)).join(" | ")};`);
  const propTypes = c.props.map((p) => `  ${p.name}?: ${p.type === "boolean" ? "boolean" : "string"};`);
  const iface = `export interface ${c.name}Props {\n${[...variantTypes, ...propTypes, "  className?: string;"].join("\n")}\n}\n`;
  const body = (tree: ENode[]) => withAssetPaths(toJsx(tree, opts, "      "), "/assets/", names);
  const head = input.styling === "modules" ? `import styles from "./${c.name}.module.css";\n\n` : "";
  const usesProps = c.props.length > 0 || true;
  void usesProps;
  let fn: string;
  if (c.variantProps.length === 0) {
    fn = `  return (\n${body(c.variants[0].tree)}  );\n`;
  } else {
    const destructure = `  const { ${c.variantProps.map((v) => `${v.prop} = ${JSON.stringify(v.values[0])}`).join(", ")} } = props;\n`;
    const arms = c.variants
      .slice(1)
      .map((v) => `  if (${c.variantProps.map((p) => `${p.prop} === ${JSON.stringify(v.values[p.name] ?? p.values[0])}`).join(" && ")}) {\n    return (\n${body(v.tree).replace(/^/gm, "  ")}    );\n  }\n`)
      .join("");
    fn = `${destructure}${arms}  return (\n${body(c.variants[0].tree)}  );\n`;
  }
  return `${head}${iface}\nexport default function ${c.name}(props: ${c.name}Props) {\n${fn}}\n`;
}

function componentCss(c: ComponentPlan, names: Map<string, string>): string {
  return withAssetPaths(c.variants.map((v) => cssText(groupRules(v.blocks))).join("\n"), "/assets/", names);
}

/** The Vite projects are ES modules (`"type": "module"`), where `module.exports` is an error; the Next project is not. */
const TAILWIND_FILES = (esm: boolean): SiteFile[] => [
  { path: "tailwind.config.js", content: `/** @type {import('tailwindcss').Config} */\n${esm ? "export default" : "module.exports ="} {\n  content: ["./index.html", "./src/**/*.{ts,tsx,vue,svelte}", "./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],\n  theme: { extend: {} },\n  plugins: [],\n};\n` },
  { path: "postcss.config.js", content: `${esm ? "export default" : "module.exports ="} {\n  plugins: { tailwindcss: {}, autoprefixer: {} },\n};\n` },
];

// --- Vite + React -----------------------------------------------------------------------------

function viteTarget(input: TargetInput): SiteFile[] {
  const { plan, styling } = input;
  const { names, files: assetOut } = assetFiles(input);
  const out: SiteFile[] = [];
  const t = plan.transitions;
  if (t) out.push({ path: "src/pageTransitions.ts", content: pageTransitionsModule(t) });
  const pages: ReactPage[] = plan.pages.map((p) => ({ plan: p, component: pascal(p.name), file: `src/pages/${pascal(p.name)}.tsx` }));
  const seen = new Set<string>();
  for (const p of pages) {
    let c = p.component;
    for (let n = 2; seen.has(c); n++) c = `${p.component}${n}`;
    seen.add(c);
    p.component = c;
    p.file = `src/pages/${c}.tsx`;
  }
  out.push({
    path: "package.json",
    content: JSON.stringify(
      {
        name: slug(input.projectName),
        private: true,
        version: "0.0.0",
        type: "module",
        scripts: { dev: "vite", build: "tsc --noEmit && vite build", preview: "vite preview" },
        dependencies: { react: "^19.0.0", "react-dom": "^19.0.0" },
        devDependencies: { "@types/react": "^19.0.0", "@types/react-dom": "^19.0.0", "@vitejs/plugin-react": "^5.0.0", typescript: "^5.6.0", vite: "^7.0.0", ...(styling === "tailwind" ? { tailwindcss: "^3.4.0", postcss: "^8.4.0", autoprefixer: "^10.4.0" } : {}) },
      },
      null,
      2,
    ) + "\n",
  });
  out.push({ path: "index.html", content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${input.projectName.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</title>\n${fontLinks(plan)}  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.tsx"></script>\n  </body>\n</html>\n` });
  out.push({ path: "vite.config.ts", content: `import { defineConfig } from "vite";\nimport react from "@vitejs/plugin-react";\n\nexport default defineConfig({ plugins: [react()] });\n` });
  out.push({ path: "tsconfig.json", content: JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["ES2022", "DOM", "DOM.Iterable"], module: "ESNext", moduleResolution: "bundler", jsx: "react-jsx", strict: true, skipLibCheck: true, noEmit: true, isolatedModules: true, allowImportingTsExtensions: true, types: ["vite/client"] }, include: ["src", "vite.config.ts"] }, null, 2) + "\n" });
  out.push({ path: "src/main.tsx", content: `import { StrictMode } from "react";\nimport { createRoot } from "react-dom/client";\nimport App from "./App";\nimport "./styles.css";\n\ncreateRoot(document.getElementById("root")!).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n` });
  out.push({ path: "src/styles.css", content: (styling === "tailwind" ? "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n\n" : "") + globalCss(input, names) });
  if (styling === "tailwind") out.push(...TAILWIND_FILES(true));
  const routes = pages.map((p) => `  { path: ${JSON.stringify(p.plan.route)}, title: ${JSON.stringify(p.plan.title)}, element: <${p.component} /> },`).join("\n");
  out.push({
    path: "src/App.tsx",
    content: `import { useEffect, useState } from "react";\n${t ? `import { flushSync } from "react-dom";\nimport { changePage, popDirection, pushPage } from "./pageTransitions";\n` : ""}${pages.map((p) => `import ${p.component} from "./pages/${p.component}";`).join("\n")}\n\nconst routes = [\n${routes}\n];\n\n/** The route for a path: a trailing slash doesn't matter. */\nfunction match(path: string) {\n  const clean = path.length > 1 ? path.replace(/\\/+$/, "") : path;\n  return routes.find((r) => r.path === clean) ?? routes[0];\n}\n\nexport default function App() {\n  const [path, setPath] = useState(window.location.pathname);\n\n  useEffect(() => {\n    const onPop = () => ${t ? `void changePage(window.location.pathname, popDirection(), () => flushSync(() => setPath(window.location.pathname)))` : `setPath(window.location.pathname)`};\n    // links between pages are plain anchors: take them without a page load\n    const onClick = (e: MouseEvent) => {\n      const a = (e.target as Element).closest("a");\n      const href = a?.getAttribute("href");\n      if (!a || !href || !href.startsWith("/") || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;\n      e.preventDefault();\n${t ? `      pushPage(href);\n      void changePage(window.location.pathname, "forward", () => {\n        flushSync(() => setPath(window.location.pathname));\n        const hash = href.split("#")[1];\n        if (hash) document.getElementById(hash)?.scrollIntoView();\n        else window.scrollTo(0, 0);\n      });` : `      window.history.pushState({}, "", href);\n      setPath(window.location.pathname);\n      const hash = href.split("#")[1];\n      requestAnimationFrame(() => (hash ? document.getElementById(hash)?.scrollIntoView() : window.scrollTo(0, 0)));`}\n    };\n    window.addEventListener("popstate", onPop);\n    document.addEventListener("click", onClick);\n    return () => {\n      window.removeEventListener("popstate", onPop);\n      document.removeEventListener("click", onClick);\n    };\n  }, []);\n\n  const route = match(path);\n  useEffect(() => {\n    document.title = route.title;\n  }, [route]);\n  return route.element;\n}\n`,
  });
  for (const p of pages) {
    const used = componentsUsed(p.plan).map((n) => `import ${n} from "../components/${n}";\n`).join("");
    const imports = `${used}${styling === "modules" ? `import styles from "./${p.component}.module.css";\n` : ""}${used || styling === "modules" ? "\n" : ""}`;
    out.push({ path: p.file, content: `${imports}export default function ${p.component}() {\n  return (\n${jsxFor(p.plan, input, names).replace(/^/gm, "")}  );\n}\n` });
    if (styling === "modules") out.push({ path: `src/pages/${p.component}.module.css`, content: moduleCss(p.plan, names) });
  }
  for (const c of plan.components) {
    out.push({ path: `src/components/${c.name}.tsx`, content: componentSource(c, input, names) });
    if (styling === "modules") out.push({ path: `src/components/${c.name}.module.css`, content: componentCss(c, names) });
  }
  out.push(...assetOut.map((f) => ({ ...f, path: f.path.replace("__ASSETS__", "public/assets") })));
  return out;
}

// --- Next.js (App Router) -----------------------------------------------------------------------

function nextTarget(input: TargetInput): SiteFile[] {
  const { plan, styling } = input;
  const { names, files: assetOut } = assetFiles(input);
  const out: SiteFile[] = [];
  const t = plan.transitions;
  if (t) out.push({ path: "components/pageTransitions.ts", content: pageTransitionsModule(t) }, { path: "components/LinkTransitions.tsx", content: NEXT_PAGE_TRANSITIONS });
  out.push({
    path: "package.json",
    content: JSON.stringify(
      {
        name: slug(input.projectName),
        private: true,
        version: "0.0.0",
        scripts: { dev: "next dev", build: "next build", start: "next start" },
        dependencies: { next: "^16.0.0", react: "^19.0.0", "react-dom": "^19.0.0" },
        devDependencies: { "@types/node": "^22.0.0", "@types/react": "^19.0.0", "@types/react-dom": "^19.0.0", typescript: "^5.6.0", ...(styling === "tailwind" ? { tailwindcss: "^3.4.0", postcss: "^8.4.0", autoprefixer: "^10.4.0" } : {}) },
      },
      null,
      2,
    ) + "\n",
  });
  out.push({ path: "tsconfig.json", content: JSON.stringify({ compilerOptions: { target: "ES2022", lib: ["dom", "dom.iterable", "esnext"], allowJs: false, skipLibCheck: true, strict: true, noEmit: true, esModuleInterop: true, module: "esnext", moduleResolution: "bundler", resolveJsonModule: true, isolatedModules: true, jsx: "react-jsx", incremental: true, plugins: [{ name: "next" }] }, include: ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts"], exclude: ["node_modules"] }, null, 2) + "\n" });
  out.push({ path: "next.config.ts", content: `import type { NextConfig } from "next";\n\nconst nextConfig: NextConfig = {};\n\nexport default nextConfig;\n` });
  if (styling === "tailwind") out.push(...TAILWIND_FILES(false));
  out.push({ path: "app/globals.css", content: (styling === "tailwind" ? "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n\n" : "") + globalCss(input, names) });
  const fonts = plan.fonts.googleUrl;
  out.push({
    path: "app/layout.tsx",
    content: `import type { ReactNode } from "react";\n${t ? `import LinkTransitions from "../components/LinkTransitions";\n` : ""}import "./globals.css";\n\nexport const metadata = { title: ${JSON.stringify(input.projectName)} };\n\nexport default function RootLayout({ children }: { children: ReactNode }) {\n  return (\n    <html lang="en"${plan.extraModes.length > 0 ? ' data-mode="light"' : ""}>\n      <head>${fonts ? `\n        <link rel="preconnect" href="https://fonts.googleapis.com" />\n        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />\n        <link rel="stylesheet" href=${JSON.stringify(fonts)} />\n      ` : ""}</head>\n      ${t ? "<body>\n        {children}\n        <LinkTransitions />\n      </body>" : "<body>{children}</body>"}\n    </html>\n  );\n}\n`,
  });
  const used = new Set<string>();
  for (const p of plan.pages) {
    const dir = p.route === "/" ? "app" : `app/${p.route.replace(/^\/+|\/+$/g, "")}`;
    // A loading page is the `loading.tsx` of the folder of the page it leads to: Next shows it while that page loads.
    const isLoading = p.kind === "loading";
    const stem = isLoading ? "loading" : "page";
    let name = pascal(p.name);
    for (let n = 2; used.has(name); n++) name = `${pascal(p.name)}${n}`;
    used.add(name);
    const up = dir === "app" ? "../" : "../".repeat(dir.split("/").length);
    const calls = componentsUsed(p).map((n) => `import ${n} from "${up}components/${n}";\n`).join("");
    const imports = `${calls}${styling === "modules" ? `import styles from "./${stem}.module.css";\n` : ""}${calls || styling === "modules" ? "\n" : ""}`;
    const metadata = isLoading ? "" : `export const metadata = { title: ${JSON.stringify(p.title)} };\n\n`;
    const fileName = `${dir}/${stem}.tsx`;
    const at = out.findIndex((f) => f.path === fileName);
    if (at >= 0) out.splice(at, 1); // two loading pages for one route: the last one wins (the export says so)
    out.push({ path: fileName, content: `${imports}${metadata}export default function ${name}() {\n  return (\n${jsxFor(p, input, names)}  );\n}\n` });
    if (styling === "modules") out.push({ path: `${dir}/${stem}.module.css`, content: moduleCss(p, names) });
  }
  for (const c of plan.components) {
    out.push({ path: `components/${c.name}.tsx`, content: componentSource(c, input, names) });
    if (styling === "modules") out.push({ path: `components/${c.name}.module.css`, content: componentCss(c, names) });
  }
  out.push(...assetOut.map((f) => ({ ...f, path: f.path.replace("__ASSETS__", "public/assets") })));
  return out;
}

export function writeTarget(target: Target, input: TargetInput): SiteFile[] {
  const styling: Styling = target === "html" && input.styling !== "css" ? "css" : input.styling;
  // only the Next.js target has a place for a loading page (a `loading.tsx` beside the page it leads to)
  const plan = target === "next" ? input.plan : { ...input.plan, pages: input.plan.pages.filter((p) => p.kind !== "loading") };
  const adjusted = { ...input, plan, styling };
  const files =
    target === "html"
      ? htmlTarget(adjusted)
      : target === "vite"
        ? viteTarget(adjusted)
        : target === "vue"
          ? vueTarget(adjusted)
          : target === "svelte"
            ? svelteTarget(adjusted)
            : nextTarget(adjusted);
  files.push({ path: "README.md", content: readme(target, adjusted) });
  return files;
}

// --- Svelte 5 (Vite Runes) ----------------------------------------------------------------------

function componentCallClasses(p: PagePlan): Set<string> {
  const out = new Set<string>();
  walk(p.tree, (n) => {
    if (n.tag === "#component" && n.attrs.class) out.add(n.attrs.class);
  });
  return out;
}

function svelteComponentSource(c: ComponentPlan, input: TargetInput, names: Map<string, string>): string {
  const variantTypes = c.variantProps.map((v) => `  ${v.prop}?: ${v.values.map((x) => JSON.stringify(x)).join(" | ")};`);
  const propTypes = c.props.map((p) => `  ${p.name}?: ${p.type === "boolean" ? "boolean" : "string"};`);
  const body = (tree: ENode[], indent: string) => withAssetPaths(toSvelteMarkup(tree, indent), "/assets/", names);

  let markup: string;
  if (c.variantProps.length === 0) {
    markup = body(c.variants[0].tree, "");
  } else {
    const cond = (v: ComponentPlan["variants"][number]) =>
      c.variantProps
        .map((p) => `(props.${p.prop} ?? ${JSON.stringify(p.values[0])}) === ${JSON.stringify(v.values[p.name] ?? p.values[0])}`)
        .join(" && ");
    const branches = c.variants.slice(1).map((v, i) => {
      const head = i === 0 ? `{#if ${cond(v)}}` : `{:else if ${cond(v)}}`;
      return `${head}\n${body(v.tree, "  ")}`;
    });
    branches.push(`{:else}\n${body(c.variants[0].tree, "  ")}{/if}\n`);
    markup = branches.join("");
  }

  const iface = `  interface Props {\n${[...variantTypes, ...propTypes, "    class?: string;"].map((l) => (l.startsWith("    ") ? l : `  ${l}`)).join("\n")}\n  }`;
  const scriptBlock = `<script lang="ts">\n${iface}\n\n  let props: Props = $props();\n</script>\n\n`;
  const styleBlock = input.styling === "modules" ? `\n<style>\n${scopeSvelteCss(componentCss(c, names))}</style>\n` : "";
  return `${scriptBlock}${markup}${styleBlock}`;
}

function svelteTarget(input: TargetInput): SiteFile[] {
  const { plan, styling } = input;
  const { names, files: assetOut } = assetFiles(input);
  const out: SiteFile[] = [];
  const t = plan.transitions;
  if (t) out.push({ path: "src/pageTransitions.ts", content: pageTransitionsModule(t) });
  const pages: ReactPage[] = plan.pages.map((p) => ({ plan: p, component: pascal(p.name), file: `src/pages/${pascal(p.name)}.svelte` }));
  const seen = new Set<string>();
  for (const p of pages) {
    let c = p.component;
    for (let n = 2; seen.has(c); n++) c = `${p.component}${n}`;
    seen.add(c);
    p.component = c;
    p.file = `src/pages/${c}.svelte`;
  }

  out.push({
    path: "package.json",
    content:
      JSON.stringify(
        {
          name: slug(input.projectName),
          private: true,
          version: "0.0.0",
          type: "module",
          scripts: {
            dev: "vite",
            check: "svelte-check --tsconfig ./tsconfig.json",
            build: "svelte-check --tsconfig ./tsconfig.json && vite build",
            preview: "vite preview",
          },
          dependencies: { svelte: "^5.0.0" },
          devDependencies: {
            "@sveltejs/vite-plugin-svelte": "^6.0.0",
            "svelte-check": "^4.0.0",
            typescript: "^5.6.0",
            vite: "^7.0.0",
            ...(styling === "tailwind" ? { tailwindcss: "^3.4.0", postcss: "^8.4.0", autoprefixer: "^10.4.0" } : {}),
          },
        },
        null,
        2,
      ) + "\n",
  });
  out.push({
    path: "index.html",
    content: `<!doctype html>\n<html lang="en"${plan.extraModes.length > 0 ? ' data-mode="light"' : ""}>\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${input.projectName.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</title>\n${fontLinks(plan)}  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
  });
  out.push({
    path: "svelte.config.js",
    content: `import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";\n\nexport default {\n  preprocess: vitePreprocess(),\n};\n`,
  });
  out.push({
    path: "vite.config.ts",
    content: `import { defineConfig } from "vite";\nimport { svelte } from "@sveltejs/vite-plugin-svelte";\n\nexport default defineConfig({ plugins: [svelte()] });\n`,
  });
  out.push({
    path: "tsconfig.json",
    content:
      JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            lib: ["ES2022", "DOM", "DOM.Iterable"],
            module: "ESNext",
            moduleResolution: "bundler",
            strict: true,
            skipLibCheck: true,
            noEmit: true,
            isolatedModules: true,
            allowImportingTsExtensions: true,
            types: ["svelte", "vite/client"],
          },
          include: ["src/**/*.ts", "src/**/*.svelte", "vite.config.ts"],
        },
        null,
        2,
      ) + "\n",
  });
  out.push({
    path: "src/vite-env.d.ts",
    content: `/// <reference types="svelte" />\n/// <reference types="vite/client" />\n`,
  });
  out.push({
    path: "src/main.ts",
    content: `import { mount } from "svelte";\nimport App from "./App.svelte";\nimport "./styles.css";\n\nmount(App, { target: document.getElementById("app")! });\n`,
  });
  out.push({
    path: "src/styles.css",
    content: (styling === "tailwind" ? "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n\n" : "") + globalCss(input, names),
  });
  if (styling === "tailwind") out.push(...TAILWIND_FILES(true));

  const routes = pages
    .map((p) => `  { path: ${JSON.stringify(p.plan.route)}, title: ${JSON.stringify(p.plan.title)}, component: ${p.component} },`)
    .join("\n");
  out.push({
    path: "src/App.svelte",
    content: `<script lang="ts">\n  ${t ? `import { tick, type Component } from "svelte";\n  import { changePage, popDirection, pushPage } from "./pageTransitions";` : `import type { Component } from "svelte";`}\n${pages.map((p) => `  import ${p.component} from "./pages/${p.component}.svelte";`).join("\n")}\n\n  interface RouteEntry {\n    path: string;\n    title: string;\n    component: Component;\n  }\n\n  const routes: RouteEntry[] = [\n${routes}\n  ];\n\n  function match(p: string): RouteEntry | undefined {\n    const clean = p.length > 1 ? p.replace(/\\/+$/, "") : p;\n    return routes.find((r) => r.path === clean) ?? routes[0];\n  }\n\n  let path = $state(window.location.pathname);\n  const route = $derived(match(path));\n\n  $effect(() => {\n    if (route) document.title = route.title;\n  });\n\n  $effect(() => {\n    const onPop = () => {\n${t ? `      void changePage(window.location.pathname, popDirection(), () => {\n        path = window.location.pathname;\n        return tick();\n      });` : `      path = window.location.pathname;`}\n    };\n    const onClick = (e: MouseEvent) => {\n      const a = (e.target as Element | null)?.closest("a");\n      const href = a?.getAttribute("href");\n      if (!a || !href || !href.startsWith("/") || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;\n      e.preventDefault();\n${t ? `      pushPage(href);\n      void changePage(window.location.pathname, "forward", async () => {\n        path = window.location.pathname;\n        await tick();\n        const hash = href.split("#")[1];\n        if (hash) document.getElementById(hash)?.scrollIntoView();\n        else window.scrollTo(0, 0);\n      });\n` : `      window.history.pushState({}, "", href);\n      path = window.location.pathname;\n      const hash = href.split("#")[1];\n      requestAnimationFrame(() => (hash ? document.getElementById(hash)?.scrollIntoView() : window.scrollTo(0, 0)));\n`}    };\n    window.addEventListener("popstate", onPop);\n    document.addEventListener("click", onClick);\n    return () => {\n      window.removeEventListener("popstate", onPop);\n      document.removeEventListener("click", onClick);\n    };\n  });\n</script>\n\n{#if route}\n  {@const CurrentPage = route.component}\n  <CurrentPage />\n{/if}\n`,
  });

  for (const p of pages) {
    const used = componentsUsed(p.plan)
      .map((n) => `  import ${n} from "../components/${n}.svelte";`)
      .join("\n");
    const script = used ? `<script lang="ts">\n${used}\n</script>\n\n` : `<script lang="ts"></script>\n\n`;
    const markup = withAssetPaths(toSvelteMarkup(p.plan.tree, ""), "/assets/", names);
    const style = styling === "modules" ? `\n<style>\n${scopeSvelteCss(moduleCss(p.plan, names), componentCallClasses(p.plan))}</style>\n` : "";
    out.push({ path: p.file, content: `${script}${markup}${style}` });
  }

  for (const c of plan.components) {
    out.push({ path: `src/components/${c.name}.svelte`, content: svelteComponentSource(c, input, names) });
  }

  out.push(...assetOut.map((f) => ({ ...f, path: f.path.replace("__ASSETS__", "public/assets") })));
  return out;
}

// --- Vue 3 (Vite SFC) ---------------------------------------------------------------------------

function vueComponentSource(c: ComponentPlan, input: TargetInput, names: Map<string, string>): string {
  const hasProps = c.variantProps.length > 0 || c.props.length > 0;
  const variantTypes = c.variantProps.map((v) => `  ${v.prop}?: ${v.values.map((x) => JSON.stringify(x)).join(" | ")};`);
  const propTypes = c.props.map((p) => `  ${p.name}?: ${p.type === "boolean" ? "boolean" : "string"};`);
  const body = (tree: ENode[], indent: string) => withAssetPaths(toVueTemplate(tree, indent), "/assets/", names);

  let templateBody: string;
  if (c.variantProps.length === 0) {
    templateBody = body(c.variants[0].tree, "  ");
  } else {
    const cond = (v: ComponentPlan["variants"][number]) =>
      c.variantProps
        .map((p) => `props.${p.prop} === ${JSON.stringify(v.values[p.name] ?? p.values[0])}`)
        .join(" && ");
    const branches = c.variants.slice(1).map((v, i) => {
      const directive = i === 0 ? `v-if="${cond(v).replace(/"/g, "&quot;")}"` : `v-else-if="${cond(v).replace(/"/g, "&quot;")}"`;
      return `  <template ${directive}>\n${body(v.tree, "    ")}  </template>\n`;
    });
    branches.push(`  <template v-else>\n${body(c.variants[0].tree, "    ")}  </template>\n`);
    templateBody = branches.join("");
  }

  let scriptBlock = "";
  if (hasProps) {
    const usesProps = templateBody.includes("props.");
    const iface = `export interface ${c.name}Props {\n${[...variantTypes, ...propTypes].join("\n")}\n}`;
    const defaultEntries = [
      ...c.variantProps.map((v) => `  ${v.prop}: ${JSON.stringify(v.values[0])},`),
      ...c.props.filter((p) => p.type === "boolean").map((p) => `  ${p.name}: true,`),
    ];
    const lhs = usesProps ? "const props = " : "";
    if (defaultEntries.length > 0) {
      scriptBlock = `<script setup lang="ts">\n${iface}\n\n${lhs}withDefaults(defineProps<${c.name}Props>(), {\n${defaultEntries.join("\n")}\n});\n</script>\n\n`;
    } else {
      scriptBlock = `<script setup lang="ts">\n${iface}\n\n${lhs}defineProps<${c.name}Props>();\n</script>\n\n`;
    }
  }

  const styleBlock = input.styling === "modules" ? `\n<style scoped>\n${componentCss(c, names)}</style>\n` : "";
  return `${scriptBlock}<template>\n${templateBody}</template>\n${styleBlock}`;
}

function vueTarget(input: TargetInput): SiteFile[] {
  const { plan, styling } = input;
  const { names, files: assetOut } = assetFiles(input);
  const out: SiteFile[] = [];
  const t = plan.transitions;
  if (t) out.push({ path: "src/pageTransitions.ts", content: pageTransitionsModule(t) });
  const pages: ReactPage[] = plan.pages.map((p) => ({ plan: p, component: pascal(p.name), file: `src/pages/${pascal(p.name)}.vue` }));
  const seen = new Set<string>();
  for (const p of pages) {
    let c = p.component;
    for (let n = 2; seen.has(c); n++) c = `${p.component}${n}`;
    seen.add(c);
    p.component = c;
    p.file = `src/pages/${c}.vue`;
  }

  out.push({
    path: "package.json",
    content:
      JSON.stringify(
        {
          name: slug(input.projectName),
          private: true,
          version: "0.0.0",
          type: "module",
          scripts: { dev: "vite", build: "vue-tsc --noEmit && vite build", preview: "vite preview" },
          dependencies: { vue: "^3.5.0" },
          devDependencies: {
            "@vitejs/plugin-vue": "^6.0.0",
            typescript: "^5.6.0",
            vite: "^7.0.0",
            "vue-tsc": "^3.3.0",
            ...(styling === "tailwind" ? { tailwindcss: "^3.4.0", postcss: "^8.4.0", autoprefixer: "^10.4.0" } : {}),
          },
        },
        null,
        2,
      ) + "\n",
  });
  out.push({
    path: "index.html",
    content: `<!doctype html>\n<html lang="en"${plan.extraModes.length > 0 ? ' data-mode="light"' : ""}>\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>${input.projectName.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</title>\n${fontLinks(plan)}  </head>\n  <body>\n    <div id="app"></div>\n    <script type="module" src="/src/main.ts"></script>\n  </body>\n</html>\n`,
  });
  out.push({
    path: "vite.config.ts",
    content: `import { defineConfig } from "vite";\nimport vue from "@vitejs/plugin-vue";\n\nexport default defineConfig({ plugins: [vue()] });\n`,
  });
  out.push({
    path: "tsconfig.json",
    content:
      JSON.stringify(
        {
          compilerOptions: {
            target: "ES2022",
            lib: ["ES2022", "DOM", "DOM.Iterable"],
            module: "ESNext",
            moduleResolution: "bundler",
            jsx: "preserve",
            strict: true,
            skipLibCheck: true,
            noEmit: true,
            isolatedModules: true,
            allowImportingTsExtensions: true,
            types: ["vite/client"],
          },
          include: ["src", "src/**/*.vue", "vite.config.ts"],
        },
        null,
        2,
      ) + "\n",
  });
  out.push({
    path: "src/env.d.ts",
    content: `/// <reference types="vite/client" />\n`,
  });
  out.push({
    path: "src/main.ts",
    content: `import { createApp } from "vue";\nimport App from "./App.vue";\nimport "./styles.css";\n\ncreateApp(App).mount("#app");\n`,
  });
  out.push({
    path: "src/styles.css",
    content: (styling === "tailwind" ? "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n\n" : "") + globalCss(input, names),
  });
  if (styling === "tailwind") out.push(...TAILWIND_FILES(true));

  const routes = pages
    .map((p) => `  { path: ${JSON.stringify(p.plan.route)}, title: ${JSON.stringify(p.plan.title)}, component: ${p.component} },`)
    .join("\n");
  out.push({
    path: "src/App.vue",
    content: `<script setup lang="ts">\nimport { computed, ${t ? "nextTick, " : ""}onBeforeUnmount, onMounted, ref, watchEffect, type Component } from "vue";\n${t ? `import { changePage, popDirection, pushPage } from "./pageTransitions";\n` : ""}${pages.map((p) => `import ${p.component} from "./pages/${p.component}.vue";`).join("\n")}\n\ninterface RouteEntry {\n  path: string;\n  title: string;\n  component: Component;\n}\n\nconst routes: RouteEntry[] = [\n${routes}\n];\n\nfunction match(p: string): RouteEntry | undefined {\n  const clean = p.length > 1 ? p.replace(/\\/+$/, "") : p;\n  return routes.find((r) => r.path === clean) ?? routes[0];\n}\n\nconst path = ref(window.location.pathname);\nconst route = computed(() => match(path.value));\n\nwatchEffect(() => {\n  if (route.value) document.title = route.value.title;\n});\n\nconst onPop = () => {\n${t ? `  void changePage(window.location.pathname, popDirection(), () => {\n    path.value = window.location.pathname;\n    return nextTick();\n  });` : `  path.value = window.location.pathname;`}\n};\n\nconst onClick = (e: MouseEvent) => {\n  const a = (e.target as Element | null)?.closest("a");\n  const href = a?.getAttribute("href");\n  if (!a || !href || !href.startsWith("/") || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey) return;\n  e.preventDefault();\n${t ? `  pushPage(href);\n  void changePage(window.location.pathname, "forward", async () => {\n    path.value = window.location.pathname;\n    await nextTick();\n    const hash = href.split("#")[1];\n    if (hash) document.getElementById(hash)?.scrollIntoView();\n    else window.scrollTo(0, 0);\n  });\n` : `  window.history.pushState({}, "", href);\n  path.value = window.location.pathname;\n  const hash = href.split("#")[1];\n  requestAnimationFrame(() => (hash ? document.getElementById(hash)?.scrollIntoView() : window.scrollTo(0, 0)));\n`}};\n\nonMounted(() => {\n  window.addEventListener("popstate", onPop);\n  document.addEventListener("click", onClick);\n});\n\nonBeforeUnmount(() => {\n  window.removeEventListener("popstate", onPop);\n  document.removeEventListener("click", onClick);\n});\n</script>\n\n<template>\n  <component :is="route.component" v-if="route" />\n</template>\n`,
  });

  for (const p of pages) {
    const used = componentsUsed(p.plan)
      .map((n) => `import ${n} from "../components/${n}.vue";`)
      .join("\n");
    const script = used ? `<script setup lang="ts">\n${used}\n</script>\n\n` : "";
    const tmpl = withAssetPaths(toVueTemplate(p.plan.tree, "  "), "/assets/", names);
    const style = styling === "modules" ? `\n<style scoped>\n${moduleCss(p.plan, names)}</style>\n` : "";
    out.push({ path: p.file, content: `${script}<template>\n${tmpl}</template>\n${style}` });
  }

  for (const c of plan.components) {
    out.push({ path: `src/components/${c.name}.vue`, content: vueComponentSource(c, input, names) });
  }

  out.push(...assetOut.map((f) => ({ ...f, path: f.path.replace("__ASSETS__", "public/assets") })));
  return out;
}

function readme(target: Target, input: TargetInput): string {
  const how = target === "html" ? "Open `index.html`, or serve the folder with any static server." : "```\nnpm install\nnpm run dev\n```";
  const frameworkName =
    target === "html"
      ? "plain HTML and CSS"
      : target === "vite"
        ? "a Vite + React app"
        : target === "vue"
          ? "a Vite + Vue 3 app"
          : target === "svelte"
            ? "a Vite + Svelte 5 app"
            : "a Next.js App Router app";
  const styleLabel =
    input.styling === "modules"
      ? target === "vue" || target === "svelte"
        ? "Scoped CSS"
        : "CSS Modules"
      : input.styling === "tailwind"
        ? "Tailwind utilities"
        : "one stylesheet";
  return `# ${input.projectName}\n\nExported from LazyLayout as ${frameworkName}${target === "html" ? "" : ` (${styleLabel})`}.\n\n${how}\n\nPages: ${input.plan.pages.map((p) => `\`${p.route}\``).join(", ")}.\n${input.plan.warnings.length > 0 ? `\nNot carried exactly:\n${input.plan.warnings.map((w) => `- ${w}`).join("\n")}\n` : ""}`;
}

export { hrefBetween };
