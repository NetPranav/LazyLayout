"use client";

/**
 * Going from page to page in Preview. A click on a layer with a link shows the page it leads to: the old page leaves and
 * the new one arrives the way the new page says (`pageTransition.*`, the recipe the exported site uses too), layers shared
 * by the two pages travel between them, and the new page's own entrance plays from its start.
 *
 * The canvas draws one page at a time, so the page that leaves is a still copy, put under the new one and taken away at
 * the end. Both are clipped to the page, so nothing slides over the panels.
 */

import { useEffect } from "react";
import { flushSync } from "react-dom";
import { setPreviewPresenter, previewFollow } from "@/core/pages/previewOps";
import { sampleTransition, sharedBoxAt, type Box, type NavDirection, type PageTransitionSpec } from "@/core/pages/pageTransitions";
import { activePageRootId } from "@/core/frames/pageRoots";
import { reducedMotionNow } from "@/core/store/useMotionPreferenceStore";
import { useCanvasViewStore } from "@/core/store/useCanvasViewStore";
import { usePreviewStore } from "@/core/store/usePreviewStore";
import { useProjectStore } from "@/core/store/useProjectStore";
import { useSelectionStore } from "@/core/store/useSelectionStore";
import { transport } from "@/core/time/transport";

const STEPS = 24;
const stagePage = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-testid="stage-page"]');
const layerIn = (page: HTMLElement, id: string): HTMLElement | null => page.querySelector<HTMLElement>(`[data-element-id="${CSS.escape(id)}"]`);

/** Where an element is on the page, in the page's own px (whatever the zoom). */
function boxOf(page: HTMLElement, el: HTMLElement): Box {
  const p = page.getBoundingClientRect();
  const k = page.offsetWidth > 0 ? p.width / page.offsetWidth : 1;
  const r = el.getBoundingClientRect();
  return { x: (r.left - p.left) / k, y: (r.top - p.top) / k, w: r.width / k, h: r.height / k };
}

/** A still copy of a drawn element: what its canvases show is copied too, and it no longer answers to the layer's id. */
function still(el: HTMLElement): HTMLElement {
  const copy = el.cloneNode(true) as HTMLElement;
  const from = el.querySelectorAll("canvas");
  copy.querySelectorAll("canvas").forEach((c, i) => {
    try {
      c.getContext("2d")?.drawImage(from[i], 0, 0);
    } catch {
      // a canvas that can't be read is left empty for the length of the transition
    }
  });
  for (const n of [copy, ...Array.from(copy.querySelectorAll("*"))]) for (const a of ["data-element-id", "data-testid"]) n.removeAttribute(a);
  return copy;
}

function sheet(zIndex: number): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("data-page-transition", "");
  el.setAttribute("aria-hidden", "true");
  Object.assign(el.style, { position: "absolute", inset: "0", overflow: "hidden", pointerEvents: "none", zIndex: String(zIndex) });
  return el;
}

/** Ends the transition that is running, if any (a click during one starts the next from where the pages are). */
let finish: (() => void) | null = null;

/** Draws the next page with `change` and moves to it. */
function moveTo(frameId: string, direction: NavDirection, spec: PageTransitionSpec, shared: [string, string, string][], change: () => void): void {
  finish?.();
  const page = stagePage();
  const old = page?.firstElementChild as HTMLElement | null | undefined;
  const leaving = old ? page?.querySelector<HTMLElement>(":scope > [data-element-id]") : null;
  if (!page || !leaving || spec.type === "none" || reducedMotionNow()) {
    change();
    return;
  }
  const before = shared.flatMap(([key, a]) => {
    const el = layerIn(page, a);
    return el ? [{ key, box: boxOf(page, el), copy: still(el), id: a }] : [];
  });
  // the shared layers fly on their own: the copy of the page leaves their places empty
  const hidden = before.map(({ id }) => layerIn(page, id)!).map((el) => ({ el, was: el.style.visibility }));
  hidden.forEach(({ el }) => (el.style.visibility = "hidden"));
  const under = sheet(0);
  under.appendChild(still(leaving));
  hidden.forEach(({ el, was }) => (el.style.visibility = was));

  flushSync(change);

  const entering = layerIn(page, frameId);
  if (!entering) return;
  page.parentElement?.insertBefore(under, page);
  const over = sheet(1);
  const ms = spec.duration * 1000;
  const opts: KeyframeAnimationOptions = { duration: ms, fill: "both" };
  const at = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
  const look = (side: "out" | "in"): Keyframe[] =>
    at.map((p) => {
      const l = sampleTransition(spec.type, direction, p)[side];
      return { offset: p, opacity: l.opacity, transform: `translateX(${l.x * 100}%) scale(${l.scale})` };
    });
  const running: Animation[] = [(under.firstElementChild as HTMLElement).animate(look("out"), opts), entering.animate(look("in"), { ...opts, fill: "backwards" })];
  for (const [key, , b] of shared) {
    const from = before.find((x) => x.key === key);
    const el = layerIn(page, b);
    if (!from || !el) continue;
    // measured where it rests, not where the page's own arrival has it
    running[1].pause();
    running[1].currentTime = ms;
    const to = boxOf(page, el);
    running[1].currentTime = 0;
    running[1].play();
    const fly = document.createElement("div");
    Object.assign(fly.style, { position: "absolute", left: "0", top: "0", transformOrigin: "0 0" });
    const part = (copy: HTMLElement, box: Box, fade: [number, number]) => {
      Object.assign(copy.style, { position: "absolute", left: "0", top: "0", right: "auto", bottom: "auto", margin: "0", transform: "none", width: `${box.w}px`, height: `${box.h}px`, transformOrigin: "0 0", visibility: "visible" });
      fly.appendChild(copy);
      running.push(copy.animate(at.map((p) => {
        const now = sharedBoxAt(from.box, to, p);
        return { offset: p, opacity: fade[0] + (fade[1] - fade[0]) * p, transform: `scale(${box.w > 0 ? now.w / box.w : 1}, ${box.h > 0 ? now.h / box.h : 1})` };
      }), opts));
    };
    part(still(el), to, [1, 1]);
    part(from.copy, from.box, [1, 0]);
    over.appendChild(fly);
    running.push(fly.animate(at.map((p) => {
      const now = sharedBoxAt(from.box, to, p);
      return { offset: p, transform: `translate(${now.x}px, ${now.y}px)` };
    }), opts));
    running.push(el.animate([{ visibility: "hidden" }, { visibility: "hidden" }], { duration: ms }));
  }
  if (over.childElementCount > 0) page.parentElement?.appendChild(over);
  const overflow = page.style.overflow;
  page.style.overflow = "hidden";
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    if (finish === end) finish = null;
    running.forEach((a) => a.cancel());
    under.remove();
    over.remove();
    page.style.overflow = overflow;
  };
  finish = end;
  void Promise.allSettled(running.map((a) => a.finished)).then(end);
}

/** Points the canvas at a page without recording an edit. */
function openPage(frameId: string): void {
  const project = useProjectStore.getState();
  const page = Object.values(project.pages).find((p) => p.rootElementId === frameId);
  if (!page) return;
  if (page.id !== project.activePageId) project.setActivePage(page.id);
  useCanvasViewStore.getState().setActiveFrame(frameId);
  useSelectionStore.getState().clearSelection();
}

/** Links work while `on` (the Design workspace) and the canvas is in Preview. Leaving Preview goes back to the page it began on. */
export function usePreviewNavigation(on: boolean): void {
  const live = useCanvasViewStore((s) => s.mode === "preview") && on;
  useEffect(() => {
    if (!live) return undefined;
    const start = activePageRootId();
    const preview = usePreviewStore.getState();
    preview.reset(start ? { frameId: start } : null);
    const off = setPreviewPresenter({
      show: ({ frameId, direction, spec, shared, update }) => {
        const same = usePreviewStore.getState().current()?.frameId === frameId;
        const change = () => {
          update();
          openPage(frameId);
        };
        if (same) return change();
        moveTo(frameId, direction, spec, shared, change);
        // the page's own entrance, from its first frame
        transport.seek(0);
        transport.play();
      },
    });
    const onClick = (e: MouseEvent) => {
      // the layer under the pointer: the press that selects it puts the selection box over it, so the click's own target is often that box
      const own = e.target instanceof Element ? e.target.closest('[data-testid="stage-element"]') : null;
      const hit = own ?? document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.matches('[data-testid="stage-element"]')) ?? null;
      const id = hit?.getAttribute("data-element-id");
      if (id && e.button === 0 && previewFollow(id)) e.preventDefault();
    };
    // after the canvas's own click handling, which shows the layer's click interactions
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      off();
      finish?.();
      usePreviewStore.getState().reset(null);
      if (start && start !== activePageRootId()) openPage(start);
    };
  }, [live]);
}
