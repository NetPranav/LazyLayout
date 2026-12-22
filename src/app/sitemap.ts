import type { MetadataRoute } from "next";
import { SITE_URL } from "./site";

/** The public pages. Add a page here when the site gains one (a docs page, a showcase). */
export default function sitemap(): MetadataRoute.Sitemap {
  return [{ url: `${SITE_URL}/`, lastModified: new Date(), changeFrequency: "weekly", priority: 1 }];
}
