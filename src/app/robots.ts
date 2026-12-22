import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

/** Private parts of the app: the editor and its labs, the project launcher, the internal design system, the API. */
export const PRIVATE_PATHS = ["/editor", "/projects", "/design-system", "/database", "/api/"];

/**
 * Every crawler may read the public pages, search engines and AI assistants' crawlers alike (GPTBot, ClaudeBot,
 * PerplexityBot, Google-Extended and the rest fall under `*`), so an assistant asked about LazyLayout can read what it is.
 * The app itself is kept out: it is not a page to land on from a search, and it is the heavy part of the site.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
