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
  var seen = new WeakMap();
  function progress(m, t) {
    var last = m.values.length - 1, local = t - m.delay, passes = m.repeat < 0 ? Infinity : m.repeat + 1;
    var pass = local < 0 ? 0 : Math.min(passes - 1, Math.floor(local / m.duration));
    var at = local < 0 ? 0 : local >= passes * m.duration ? 1 : (local - pass * m.duration) / m.duration;
    if (m.direction === "reverse" || (m.direction === "alternate" && pass % 2 === 1) || (m.direction === "alternate-reverse" && pass % 2 === 0)) at = 1 - at;
    return m.values[Math.round(at * last)];
  }
  function frame(now) {
    MOTIONS.forEach(function (m) {
      document.querySelectorAll('[data-ll-words="' + m.id + '"]').forEach(function (el) {
        var words = el.querySelector("[data-fx]"), config = el.getAttribute("data-ll-fx");
        if (!words || !config) return;
        if (!seen.has(el)) seen.set(el, now);
        var next = fxText(JSON.parse(config), STILL.matches ? 1 : progress(m, (now - seen.get(el)) / 1000));
        if (words.textContent !== next) words.textContent = next;
      });
    });
    window.requestAnimationFrame(frame);
  }
  window.requestAnimationFrame(frame);
})();
`;
}
