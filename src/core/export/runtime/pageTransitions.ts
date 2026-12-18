/**
 * Page transitions in the exported site: the recipe Preview uses (`pages/pageTransitions.ts`) written as a style sheet and
 * a small readable module. A framework app wraps its own page change in the browser's View Transitions; a plain HTML site
 * uses the cross-document ones. A browser without them still plays the new page's arrival.
 */

import type { MotionDocument } from "../../document/schema";
import { nativeTransitionCss, pageTransitionOf, sharedElementsOf, viewNameOf, type NavDirection, type PageTransitionType } from "../../pages/pageTransitions";

export interface SiteTransitions {
  /** How each page is entered, by route. A page that isn't here just appears. */
  pages: Record<string, { type: PageTransitionType; duration: number }>;
  /** The shared elements of each page that another page has too, by route. */
  shared: Record<string, string[]>;
  /** The `data-shared` name of each shared layer. */
  sharedLayers: Map<string, string>;
}

/** The transitions of the exported pages, or null when no page has one. */
export function siteTransitionsOf(doc: MotionDocument, pages: readonly { id: string; route: string }[]): SiteTransitions | null {
  const out: SiteTransitions = { pages: {}, shared: {}, sharedLayers: new Map() };
  for (const p of pages) {
    const spec = pageTransitionOf(doc.layers[p.id]);
    if (spec.type !== "none") out.pages[p.route] = spec;
  }
  if (pages.length < 2 || Object.keys(out.pages).length === 0) return null;
  const found = pages.map((p) => ({ route: p.route, layers: sharedElementsOf(doc, p.id) }));
  for (const { route, layers } of found) {
    const names = Object.keys(layers).filter((k) => found.some((o) => o.route !== route && o.layers[k] !== undefined)).sort();
    if (names.length === 0) continue;
    out.shared[route] = names.map(viewNameOf);
    for (const k of names) out.sharedLayers.set(layers[k], viewNameOf(k));
  }
  return out;
}

/** The style sheet: one block for each kind of transition the site uses and each way it is played. */
export function pageTransitionsCss(t: SiteTransitions, crossDocument: boolean): string {
  const out: string[] = ["/* Page transitions. The script sets data-page-transition on <html> while one plays. */"];
  if (crossDocument) out.push("@view-transition {\n  navigation: auto;\n}");
  for (const type of [...new Set(Object.values(t.pages).map((p) => p.type))].sort()) {
    for (const direction of ["forward", "back"] as NavDirection[]) {
      const name = `${type}-${direction}`;
      const css = nativeTransitionCss({ type, duration: 1 }, direction)
        .replaceAll("1000ms", "var(--page-transition, 400ms)")
        .replace(/ll-pt-(in|out)/g, `page-${name}-$1`)
        .replace(/::view-transition/g, `:root[data-page-transition="${name}"]::view-transition`);
      out.push(css.replace(/\}(?=@|:)/g, "}\n"));
    }
  }
  return out.join("\n");
}

const entrance = (types: string): string => `  // the same arrivals as the style sheet, for a browser without view transitions
  const side = direction === "forward" ? 1 : -1;
  const from${types} = {
    fade: { opacity: 0 },
    slide: { transform: \`translateX(\${side * 100}%)\` },
    push: { transform: \`translateX(\${side * 100}%)\` },
    zoom: { opacity: 0, transform: "scale(0.92)" },
  };
  document.documentElement.style.overflowX = "clip";
  document.body.animate([from[page.type], { opacity: 1, transform: "none" }], { duration: page.duration * 1000, easing: "cubic-bezier(.65,0,.35,1)" }).onfinish = () => {
    document.documentElement.style.overflowX = "";
  };`;

/** `pageTransitions.ts` of a framework app. */
export function pageTransitionsModule(t: SiteTransitions): string {
  return `/* Page transitions, exported from LazyLayout. How each one looks is in the style sheet; this file plays it. */

export type Direction = "forward" | "back";

interface PageTransition {
  type: "fade" | "slide" | "push" | "zoom";
  /** Seconds. */
  duration: number;
}

/** How each page is entered. A page that isn't listed just appears. */
const transitions: Record<string, PageTransition> = ${JSON.stringify(t.pages, null, 2)};

/** Elements that travel between two pages that both have them (\`data-shared\` in the markup). */
const shared: Record<string, string[]> = ${JSON.stringify(t.shared, null, 2)};

const clean = (path: string) => (path.length > 1 ? path.replace(/\\/+$/, "") : path);

function nameShared(names: string[], on: boolean) {
  for (const name of names) {
    const el = document.querySelector<HTMLElement>(\`[data-shared="\${name}"]\`);
    if (el) el.style.setProperty("view-transition-name", on ? name : "");
  }
}

function playEntrance(page: PageTransition, direction: Direction) {
${entrance(": Record<PageTransition[\"type\"], Keyframe>")}
}

let current = clean(window.location.pathname);
let playing = 0;

/** Shows the page at \`to\` by calling \`update\`, in the transition that page is entered with. */
export async function changePage(to: string, direction: Direction, update: () => void | Promise<void>) {
  const from = current;
  current = clean(to);
  const page = transitions[current];
  if (!page || from === current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    await update();
    return;
  }
  if (typeof document.startViewTransition !== "function") {
    await update();
    playEntrance(page, direction);
    return;
  }
  const turn = ++playing;
  const root = document.documentElement;
  const names = (shared[from] ?? []).filter((name) => shared[current]?.includes(name));
  root.dataset.pageTransition = \`\${page.type}-\${direction}\`;
  root.style.setProperty("--page-transition", \`\${page.duration * 1000}ms\`);
  nameShared(names, true);
  const transition = document.startViewTransition(async () => {
    nameShared(names, false);
    await update();
    nameShared(names, true);
  });
  await transition.finished.catch(() => undefined); // one cut short still lands on the new page
  if (turn !== playing) return; // another page change took over
  nameShared(names, false);
  delete root.dataset.pageTransition;
  root.style.removeProperty("--page-transition");
}

let position = entryIndex();

function entryIndex(): number {
  return (window as unknown as { navigation?: { currentEntry?: { index: number } } }).navigation?.currentEntry?.index ?? -1;
}

/** Which way the browser's Back and Forward buttons just went. Call it once for each \`popstate\`. */
export function popDirection(): Direction {
  const before = position;
  position = entryIndex();
  return position > before ? "forward" : "back";
}

/** Adds a page to the browser's history. */
export function pushPage(href: string) {
  window.history.pushState({}, "", href);
  position = entryIndex();
}
`;
}

/** The client component of the Next.js app: takes links between pages and plays the transition around the router's change. */
export const NEXT_PAGE_TRANSITIONS = `"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";

/** Plays each page's transition when a link, Back or Forward goes to it. */
export default function LinkTransitions() {
  const router = useRouter();
  const pathname = usePathname();
  const shown = useRef<(() => void) | null>(null);

  // the new page is on screen
  useLayoutEffect(() => {
    shown.current?.();
    shown.current = null;
  }, [pathname]);

  useEffect(() => {
    let stop = false;
    let off = () => {};
    void import("./pageTransitions").then(({ changePage, popDirection }) => {
      if (stop) return;
      const arrive = (go: () => void) =>
        new Promise<void>((resolve) => {
          shown.current = resolve;
          window.setTimeout(resolve, 3000); // a page that takes longer arrives without its transition
          go();
        });
      const linkOf = (e: Event) => {
        const a = e.target instanceof Element ? e.target.closest("a") : null;
        const href = a?.getAttribute("href");
        return a && href?.startsWith("/") && a.target !== "_blank" ? href : null;
      };
      const onClick = (e: MouseEvent) => {
        const href = linkOf(e);
        if (!href || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        const to = new URL(href, window.location.href);
        if (to.pathname === window.location.pathname) router.push(href);
        else void changePage(to.pathname, "forward", () => arrive(() => router.push(href))).then(popDirection);
      };
      const onOver = (e: Event) => {
        const href = linkOf(e);
        if (href) router.prefetch(href);
      };
      // Back and Forward: the old page is captured first, then the router hears of it
      let passing = false;
      const onPop = (e: PopStateEvent) => {
        if (passing || (e as PopStateEvent & { hasUAVisualTransition?: boolean }).hasUAVisualTransition) return;
        e.stopImmediatePropagation();
        void changePage(window.location.pathname, popDirection(), () =>
          arrive(() => {
            passing = true;
            window.dispatchEvent(new PopStateEvent("popstate", { state: e.state }));
            passing = false;
          }),
        );
      };
      document.addEventListener("click", onClick);
      document.addEventListener("pointerover", onOver);
      window.addEventListener("popstate", onPop, true);
      off = () => {
        document.removeEventListener("click", onClick);
        document.removeEventListener("pointerover", onOver);
        window.removeEventListener("popstate", onPop, true);
      };
    });
    return () => {
      stop = true;
      off();
    };
  }, [router]);

  return null;
}
`;

/** The script of a plain HTML site, loaded in the head: it has to be there before the new page is first drawn. */
export function pageTransitionsScript(t: SiteTransitions): string {
  return `/*
 * Page transitions between the files of this site, exported from LazyLayout. This file stands alone: it imports nothing.
 * The browser keeps a picture of the page that leaves (cross-document view transitions); how it moves is in styles.css.
 */
(function () {
  /* how each page is entered, and the elements that travel between two pages that both have them (data-shared) */
  var transitions = ${JSON.stringify(t.pages)};
  var shared = ${JSON.stringify(t.shared)};
  var base = new URL(".", document.currentScript.src).pathname;
  function routeOf(url) {
    var path = new URL(url, location.href).pathname;
    if (path.indexOf(base) === 0) path = path.slice(base.length);
    return "/" + path.replace(/(^|\\/)index\\.html$/, "").replace(/^\\/+|\\/+$/g, "");
  }
  function named(a, b, on) {
    (shared[a] || []).forEach(function (name) {
      if ((shared[b] || []).indexOf(name) < 0) return;
      var el = document.querySelector('[data-shared="' + name + '"]');
      if (el) el.style.viewTransitionName = on ? name : "";
    });
  }
  var here = routeOf(location.href);
  var reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  addEventListener("pageswap", function (e) {
    if (e.viewTransition && e.activation && e.activation.entry) named(here, routeOf(e.activation.entry.url), true);
  });
  addEventListener("pagereveal", function (e) {
    var activation = window.navigation && navigation.activation;
    var from = activation && activation.from;
    /* a page the browser kept (Back) still has the names it left with */
    for (var route in shared) named(here, route, false);
    if (!e.viewTransition) return;
    var page = transitions[here];
    e.viewTransition.ready.catch(function () {}); /* one that is skipped is not an error */
    if (!page || reduced || !(from || document.referrer)) return e.viewTransition.skipTransition();
    var direction = from && activation.navigationType === "traverse" && activation.entry.index < from.index ? "back" : "forward";
    var root = document.documentElement, before = routeOf(from ? from.url : document.referrer);
    root.setAttribute("data-page-transition", page.type + "-" + direction);
    root.style.setProperty("--page-transition", page.duration * 1000 + "ms");
    named(here, before, true);
    function done() {
      root.removeAttribute("data-page-transition");
      root.style.removeProperty("--page-transition");
      named(here, before, false);
    }
    e.viewTransition.finished.then(done, done);
  });
  /* a browser without them still plays the arrival, after a click on a link of this site */
  if (window.PageRevealEvent && CSS.supports("selector(::view-transition)")) return;
  addEventListener("click", function (e) {
    var a = e.target instanceof Element && e.target.closest("a.lnk");
    if (a && !a.target) try { sessionStorage.setItem("page-arrival", "forward"); } catch (_) {}
  });
  addEventListener("DOMContentLoaded", function () {
    var direction = null, page = transitions[here];
    try { direction = sessionStorage.getItem("page-arrival"); sessionStorage.removeItem("page-arrival"); } catch (_) {}
    if (!direction || !page || reduced) return;
${entrance("").replace(/^ {2}\/\/ (.*)$/m, "  /* $1 */").replace(/^/gm, "  ").replace(/const /g, "var ").replace(/\(\) => \{/g, "function () {")}
  });
})();
`;
}
