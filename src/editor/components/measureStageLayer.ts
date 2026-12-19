import type { Layer } from "@/core/document/schema";
import type { Binding } from "@/core/document/signals";

/** Measure the layer in page coordinates, with movement from drivers taken out. */
export function measureStageLayer(layerId: string, layer: Layer | null | undefined, bindings: readonly Binding[]) {
  const el = document.querySelector<HTMLElement>(`[data-testid="stage-page"] [data-element-id="${CSS.escape(layerId)}"]`);
  const pageEl = el?.closest<HTMLElement>('[data-testid="stage-page"]');
  if (!el || !pageEl) return null;
  const r = el.getBoundingClientRect();
  const pr = pageEl.getBoundingClientRect();
  const k = pageEl.offsetWidth > 0 ? pr.width / pageEl.offsetWidth : 1;
  const t = getComputedStyle(el).transform;
  const m = new DOMMatrix(t === "none" ? undefined : t);
  const fr = layer?.properties["frame.rotation"];
  const pose = { rotate: (Math.atan2(m.b, m.a) * 180) / Math.PI, scaleX: Math.hypot(m.a, m.b) || 1, scaleY: Math.hypot(m.c, m.d) || 1, frameRotation: typeof fr === "number" ? fr : 0 };
  // the box the layer fills before it is turned or scaled (a shape's own svg has no offsetWidth; its client size is the same)
  const w = el.offsetWidth || el.clientWidth || parseFloat(el.getAttribute("width") ?? "") || r.width / k / pose.scaleX;
  const h = el.offsetHeight || el.clientHeight || parseFloat(el.getAttribute("height") ?? "") || r.height / k / pose.scaleY;
  // where it rests: take off the move its drivers have put on it (the pointer moved it in Motion), keep its own offset
  const own = (path: string) => { const v = layer?.properties[path]; return typeof v === "number" ? v : 0; };
  const driven = bindings.some((b) => b.target.kind === "property" && (b.target.path === "transform.x" || b.target.path === "transform.y"));
  const cx = (r.left + r.width / 2 - pr.left) / k - (driven ? m.e - own("transform.x") : 0);
  const cy = (r.top + r.height / 2 - pr.top) / k - (driven ? m.f - own("transform.y") : 0);
  return { box: { x: cx - w / 2, y: cy - h / 2, width: w, height: h }, pose };
}
