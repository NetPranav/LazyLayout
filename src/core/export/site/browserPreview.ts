import type { SiteExport } from ".";
import { exportCurrentSite } from "./editorExport";

const MIME_TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", webp: "image/webp", gif: "image/gif",
  avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf",
};

function dataUrl(path: string, bytes: Uint8Array): string | null {
  const mime = MIME_TYPES[path.split(".").at(-1) ?? ""];
  if (!mime) return null;
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return `data:${mime};base64,${btoa(binary)}`;
}

/** The actual HTML target in a single-document bundle for an isolated embedded browser view. */
export function inlineSitePage(site: SiteExport, route: string): string {
  const folder = route.replace(/^\/+|\/+$/g, "");
  const path = folder ? `${folder}/index.html` : "index.html";
  const files = new Map(site.files.map((file) => [file.path, file.content]));
  const html = files.get(path);
  if (typeof html !== "string") throw new Error("There is no exported page to preview.");
  const localFile = (href: string) => files.get(href.replace(/^(?:\.\.\/|\.\/)+/, ""));
  return html
    .replace("<head>", '<head>\n    <meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:; font-src data:; form-action \'none\'; base-uri \'none\'">')
    .replace(/<link rel="stylesheet" href="([^"]+)"\s*\/?>/g, (_tag, href: string) => {
      const css = localFile(href);
      return typeof css === "string" ? `<style>${css.replace(/<\/style/gi, "<\\/style")}</style>` : "";
    })
    .replace(/<script src="([^"]+)" defer><\/script>/g, (_tag, href: string) => {
      const js = localFile(href);
      return typeof js === "string" ? `<script>${js.replace(/<\/script/gi, "<\\/script")}</script>` : "";
    })
    .replace(/((?:src|poster)="|url\(["']?)((?:\.\.\/|\.\/)*assets\/[\w.-]+)/g, (match, prefix: string, asset: string) => {
      const bytes = localFile(asset);
      const embedded = bytes instanceof Uint8Array ? dataUrl(asset, bytes) : null;
      return embedded ? prefix + embedded : match;
    })
    .replace("</body>", `<script>
      document.addEventListener("click", function (event) {
        var link = event.target instanceof Element && event.target.closest("a[href]");
        if (link && !link.getAttribute("href").startsWith("#")) event.preventDefault();
      }, true);
    </script></body>`);
}

export async function previewCurrentSite(preferredRoute: string) {
  const site = await exportCurrentSite({ target: "html", styling: "css" });
  const route = site.pages.find((page) => page.route === preferredRoute)?.route ?? site.pages[0]?.route ?? "/";
  return { html: inlineSitePage(site, route), warnings: site.warnings, route };
}
