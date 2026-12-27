import { TEXT_FX_SOURCE } from "./textFxSource";

/** A text whose words change over time (typed, counted up, scrambled, swapped), sampled from the editor's own clip. */
export interface TextMotion {
  /** `data-ll-words` on the element. */
  id: string;
  delay: number;
  duration: number;
  repeat: number;
  direction: string;
  /** Progress at even steps over the duration. */
  values: number[];
}

/** The script that plays them. It looks for its elements each frame, so it also works in an app that draws its pages later. */
export function buildTextMotionSource(motions: readonly TextMotion[]): string {
  return `/*
 * Text that types, counts, scrambles or swaps, exported from LazyLayout. This file stands alone: it imports nothing.
 */
(function () {
${TEXT_FX_SOURCE}
  var MOTIONS = ${JSON.stringify(motions)};
  var STILL = window.matchMedia("(prefers-reduced-motion: reduce)");
  var seen = new WeakMap(), hidden = new WeakSet(), awake = false;
  var view = window.IntersectionObserver ? new IntersectionObserver(function (list) {
    list.forEach(function (e) { if (e.isIntersecting) hidden.delete(e.target); else hidden.add(e.target); });
    wake();
  }, { rootMargin: "100px" }) : null;
  /* true while there is more to come */
  function playing(m, t) { return !STILL.matches && (m.repeat < 0 || t < m.delay + (m.repeat + 1) * m.duration); }
  function progress(m, t) {
    var last = m.values.length - 1, local = t - m.delay, passes = m.repeat < 0 ? Infinity : m.repeat + 1;
    var pass = local < 0 ? 0 : Math.min(passes - 1, Math.floor(local / m.duration));
    var at = local < 0 ? 0 : local >= passes * m.duration ? 1 : (local - pass * m.duration) / m.duration;
    if (m.direction === "reverse" || (m.direction === "alternate" && pass % 2 === 1) || (m.direction === "alternate-reverse" && pass % 2 === 0)) at = 1 - at;
    return m.values[Math.round(at * last)];
  }
  function frame(now) {
    var more = false;
    MOTIONS.forEach(function (m) {
      document.querySelectorAll('[data-ll-words="' + m.id + '"]').forEach(function (el) {
        var words = el.querySelector("[data-fx]"), config = el.getAttribute("data-ll-fx");
        if (!words || !config) return;
        if (!seen.has(el)) { seen.set(el, now); if (view) view.observe(el); }
        if (hidden.has(el)) return;
        var t = (now - seen.get(el)) / 1000, next = fxText(JSON.parse(config), STILL.matches ? 1 : progress(m, t));
        if (words.textContent !== next) words.textContent = next;
        if (playing(m, t)) more = true;
      });
    });
    /* every text on the screen has finished: sleep until one comes into view or the page gets a new one */
    if (more) window.requestAnimationFrame(frame); else awake = false;
  }
  function wake() { if (!awake) { awake = true; window.requestAnimationFrame(frame); } }
  if (window.MutationObserver) new MutationObserver(wake).observe(document.documentElement, { childList: true, subtree: true });
  wake();
})();
`;
}
