import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

/**
 * Every crawler may read the site, search engines and AI assistants' crawlers alike (GPTBot, ClaudeBot, PerplexityBot,
 * Google-Extended and the rest fall under `*`), so an assistant asked about LazyLayout can read what it is. Only the API
 * is closed. The app's pages (editor, projects, design system) are kept out of results by their `noindex` tag instead:
 * a crawler barred from a page never reads that tag, and would still list the bare URL it found in a link.
 */
export const PRIVATE_PATHS = ["/api/"];
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
