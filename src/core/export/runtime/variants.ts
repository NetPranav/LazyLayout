import type { VariantSwaps } from "../site/variants";

/** The script that switches a component's variant on click, hover or press (`data-variant` on its root; the looks are CSS). */
export function buildVariantsSource(swaps: VariantSwaps): string {
  const list = Object.keys(swaps).length > 0;
  return `/*
 * Components that switch between variants, exported from LazyLayout. This file stands alone: it imports nothing.
 * It changes data-variant on the component; how each variant looks, and how it eases there, is in the style sheet.
 */
(function () {
${list ? `  /* texts, pictures and shapes that differ between variants (the style sheet can't change those) */
  var SWAPS = ${JSON.stringify(swaps)};
  var BASE = new URL(".", document.currentScript.src).href;
` : ""}  function show(root, variant) {
    if (root.getAttribute("data-variant") === variant) return;
    root.setAttribute("data-variant", variant);
${list ? `    root.querySelectorAll("[data-part]").forEach(function (el) {
      var swap = (SWAPS[el.getAttribute("data-part")] || {})[variant];
      if (!swap || el.closest("[data-variant-root]") !== root) return;
      if (swap.text !== undefined) el.textContent = swap.text;
      for (var name in swap.attrs || {}) {
        if (swap.attrs[name] === null) el.removeAttribute(name);
        else el.setAttribute(name, swap.attrs[name].replace(/^assets\\//, BASE + "assets/"));
      }
    });
` : ""}  }
  function rootOf(target, on) {
    return target instanceof Element ? target.closest('[data-variant-on="' + on + '"]') : null;
  }
  function variants(root) { return JSON.parse(root.getAttribute("data-variants")); }
  document.addEventListener("click", function (e) {
    var root = rootOf(e.target, "click");
    if (!root) return;
    var list = variants(root);
    show(root, list[(list.indexOf(root.getAttribute("data-variant")) + 1) % list.length]);
  });
  function during(on, start, ends) {
    document.addEventListener(start, function (e) { var root = rootOf(e.target, on); if (root) show(root, variants(root)[1]); });
    ends.forEach(function (end) {
      document.addEventListener(end, function (e) {
        document.querySelectorAll('[data-variant-on="' + on + '"]').forEach(function (root) {
          if (end !== "pointerout" || (root.contains(e.target) && !root.contains(e.relatedTarget))) show(root, variants(root)[0]);
        });
      });
    });
  }
  during("hover", "pointerover", ["pointerout"]);
  during("press", "pointerdown", ["pointerup", "pointercancel"]);
})();
`;
}
