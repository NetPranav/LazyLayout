/**
 * One answer to "which pages does this project have". The new editor keeps its pages in the project store (a
 * `PageDefinition` that names a top-level frame); links, Preview and the exporter read `layer.page` in the document. Here
 * the project's pages are written onto their frames in a copy of the document, so all three see the same pages, routes
 * and titles. The document itself is not changed.
 */

import type { MotionDocument } from "../document/schema";
import type { PageDefinition } from "../store/projectTypes";
import { getDocument } from "../store/documentState";
import { useProjectStore } from "../store/useProjectStore";
import { isLoadingPage, orderedPages } from "./loadingPages";
import { pagesOf, type PageInfo } from "./pages";

type Pages = Record<string, PageDefinition>;

let last: { doc: MotionDocument; pages: Pages; out: MotionDocument } | null = null;

/**
 * `doc` with the project's pages on their frames. A project of one page is left as it is: its other top-level frames, if
 * any, are exported as before. The same input gives the same object, so what is computed from it can be kept.
 */
export function withProjectPages(doc: MotionDocument, pages: Pages | undefined): MotionDocument {
  if (!pages) return doc;
  if (last && last.doc === doc && last.pages === pages) return last.out;
  const seen = new Set<string>();
  const real = orderedPages(pages).filter((p) => {
    const root = doc.layers[p.rootElementId];
    if (isLoadingPage(p) || !root || root.parentId !== null || seen.has(root.id)) return false;
    seen.add(root.id);
    return true;
  });
  let out = doc;
  if (real.length > 1) {
    const layers = { ...doc.layers };
    const routes = new Set(real.map((p) => p.slug || "/"));
    // a frame made a page the older way keeps its route unless a page of the project has it
    for (const l of Object.values(doc.layers)) if (l.page && !seen.has(l.id) && routes.has(l.page.route)) layers[l.id] = { ...l, page: undefined };
    for (const p of real) layers[p.rootElementId] = { ...doc.layers[p.rootElementId], name: p.name || doc.layers[p.rootElementId].name, page: { route: p.slug || "/", title: p.metaTitle || p.name } };
    out = { ...doc, layers };
  }
  last = { doc, pages, out };
  return out;
}

/** The open document with the project's pages on their frames. */
export const getSiteDocument = (): MotionDocument => withProjectPages(getDocument(), useProjectStore.getState().pages);

/** The pages in the order the Pages panel lists them. */
export function sitePagesOf(doc: MotionDocument, pages: Pages): PageInfo[] {
  const order = new Map(orderedPages(pages).map((p, i) => [p.rootElementId, i]));
  return pagesOf(withProjectPages(doc, pages))
    .map((page, i) => ({ page, at: order.get(page.id) ?? 1e6 + i }))
    .sort((a, b) => a.at - b.at)
    .map((x) => x.page);
}
