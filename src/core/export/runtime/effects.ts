/**
 * What needs a script in the exported site besides motion: the halftone that follows the pointer (`render/fxStack.ts`),
 * lenses (a live fill that magnifies another layer), and masks that follow a moving layer (`site/mattes.ts`). The canvas's own versions are `editor/stage/halftonePointer.ts` and
 * `editor/stage/liveLens.ts`; the numbers here are theirs.
 */

import { walk, type ENode } from "../site/markup";
import type { LiveMatte } from "../site/mattes";

export interface PageEffects {
  halftone: boolean;
  lens: boolean;
  mattes: LiveMatte[];
}

/** Marks the layers the script has to find. Returns which effects the pages use. */
export function markEffects(trees: readonly ENode[], live: readonly LiveMatte[]): PageEffects {
  const drawn = new Set<string>();
  const halftones = new Set<string>();
  const sources = new Set<string>();
  walk(trees, (n) => {
    if (n.layerId && n.tag !== "#component") drawn.add(n.layerId);
    if (n.attrs["data-ll-halftone"]) halftones.add(n.attrs["data-ll-halftone"]);
    if (n.attrs["data-live-lens"]) sources.add(n.attrs["data-live-lens"]);
  });
  const mattes = live.filter((m) => drawn.has(m.source) && drawn.has(m.target));
  const masks = new Set(mattes.flatMap((m) => [m.source, m.target]));
  if (halftones.size === 0 && sources.size === 0 && masks.size === 0) return { halftone: false, lens: false, mattes };
  const visit = (nodes: readonly ENode[], owner: ENode | null, inFill: boolean): void => {
    for (const n of nodes) {
      if (n.tag === "#text") continue;
      const fill = inFill || n.attrs["data-live-fill"] !== undefined;
      if (n.layerId && n.tag !== "#component" && !inFill) {
        if (halftones.has(n.layerId)) n.attrs["data-ll-halftone-layer"] = n.layerId;
        if (sources.has(n.layerId)) n.attrs["data-ll-lens-source"] = n.layerId;
        if (masks.has(n.layerId)) n.attrs["data-ll-mask"] = n.layerId;
      }
      if (n.attrs["data-live-lens"] && owner) owner.attrs["data-ll-lens"] = "";
      visit(n.children, n.layerId && !fill ? n : owner, fill);
    }
  };
  visit(trees, null, false);
  return { halftone: halftones.size > 0, lens: sources.size > 0, mattes };
}

const HALFTONE = `
  /* Halftone: the dots open round the pointer, trail it a little, and close when it leaves the layer. */
  var pointer = null, spots = {};
  addEventListener("pointermove", function (e) { pointer = { x: e.clientX, y: e.clientY }; wake(); }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { pointer = null; wake(); });
  addEventListener("scroll", function () { wake(); }, { passive: true });
  function set(el, name, value) {
    var text = String(Math.round(value * 100) / 100);
    if (el.getAttribute(name) !== text) el.setAttribute(name, text);
  }
  /* returns whether a spot is still on its way */
  function halftone() {
    var moving = false;
    document.querySelectorAll("feImage[data-ll-halftone]").forEach(function (image) {
      var id = image.getAttribute("data-ll-halftone"), filter = image.parentElement;
      var blend = filter.querySelector("feComposite[data-ll-halftone-k]");
      var el = document.querySelector('[data-ll-halftone-layer="' + id + '"]');
      if (!blend || !el) return;
      var reach = +image.getAttribute("data-ll-halftone-reach") || 180, k = +blend.getAttribute("data-ll-halftone-k") || 0;
      var spot = spots[id] || (spots[id] = { x: 0, y: 0, on: 0 }), target = 0;
      if (pointer) {
        var r = el.getBoundingClientRect(), w = el.offsetWidth || el.clientWidth || r.width || 1, h = el.offsetHeight || el.clientHeight || r.height || 1;
        var x = (pointer.x - r.left) / (r.width / w || 1), y = (pointer.y - r.top) / (r.height / h || 1);
        if (x > -reach / 2 && y > -reach / 2 && x < w + reach / 2 && y < h + reach / 2) {
          target = 1;
          if (spot.on < 0.01) { spot.x = x; spot.y = y; }
          if (Math.abs(x - spot.x) + Math.abs(y - spot.y) > 0.01) moving = true;
          spot.x += (x - spot.x) * 0.22;
          spot.y += (y - spot.y) * 0.22;
        }
      }
      spot.on += (target - spot.on) * 0.12;
      if (target === 0 && spot.on < 0.005) spot.on = 0;
      if (Math.abs(target - spot.on) > 0.001) moving = true;
      set(image, "x", spot.x - reach);
      set(image, "y", spot.y - reach);
      set(image, "width", reach * 2);
      set(image, "height", reach * 2);
      set(blend, "k3", -k * spot.on);
    });
    return moving;
  }`;

const LENS = `
  /* Lenses: the copy inside each one is lined up with the layer behind it, then magnified about the lens's centre. */
  function round(n, places) { return Math.round(n * places) / places; }
  function lenses() {
    document.querySelectorAll("[data-live-lens]").forEach(function (copy) {
      var box = copy.closest("[data-live-fill]"), lens = box && box.parentElement.closest("[data-ll-lens]");
      var source = document.querySelector('[data-ll-lens-source="' + copy.getAttribute("data-live-lens") + '"]');
      if (!lens || !source) return;
      var m = +copy.getAttribute("data-lens-scale") || 1;
      var l = lens.getBoundingClientRect(), b = box.getBoundingClientRect(), s = source.getBoundingClientRect();
      var kx = box.offsetWidth ? b.width / box.offsetWidth : 1, ky = box.offsetHeight ? b.height / box.offsetHeight : 1;
      var ks = source.offsetWidth ? s.width / source.offsetWidth : 1;
      var cx = l.left + l.width / 2, cy = l.top + l.height / 2;
      copy.style.transformOrigin = "0 0";
      var next = "translate(" + round((cx - b.left + m * (s.left - cx)) / (kx || 1), 100) + "px, " + round((cy - b.top + m * (s.top - cy)) / (ky || 1), 100) + "px) scale(" + round((m * ks) / (kx || 1), 10000) + ", " + round((m * ks) / (ky || 1), 10000) + ")";
      if (copy.getAttribute("data-at") !== next) { copy.setAttribute("data-at", next); copy.style.transform = next; }
    });
  }`;

const MASKS = `
  /* Masks: each one is a layer's shape, kept where that layer is now in the pixels of the layer it masks. */
  function place(el) {
    var m = new DOMMatrix();
    for (var next; el && el !== document.body; el = next) {
      var s = getComputedStyle(el), o = s.transformOrigin.split(" ").map(parseFloat), own = new DOMMatrix();
      var t = s.translate === "none" ? [] : s.translate.split(" ").map(parseFloat), z = s.scale === "none" ? [1] : s.scale.split(" ").map(Number);
      /* a shape drawn as its own <svg> has no offsets: it sits at its CSS left and top inside its parent */
      var svg = el.offsetParent === undefined, pe = el.parentElement;
      var left = svg ? (parseFloat(s.left) || 0) + (pe ? pe.clientLeft : 0) : el.offsetLeft, top = svg ? (parseFloat(s.top) || 0) + (pe ? pe.clientTop : 0) : el.offsetTop;
      next = svg ? pe : el.offsetParent;
      own.translateSelf(left + o[0] + (t[0] || 0), top + o[1] + (t[1] || 0));
      own.rotateSelf(s.rotate === "none" ? 0 : parseFloat(s.rotate));
      own.scaleSelf(z[0], z.length > 1 ? z[1] : z[0]);
      if (s.transform !== "none") own.multiplySelf(new DOMMatrix(s.transform));
      m = own.translateSelf(-o[0], -o[1]).multiplySelf(m);
    }
    return m;
  }
  var placed = {};
  function masks() {
    MASKS.forEach(function (mask, i) {
      var el = document.querySelector('[data-ll-mask="' + mask.target + '"]'), source = document.querySelector('[data-ll-mask="' + mask.source + '"]');
      if (!el || !source) return;
      var m = place(el).inverse().multiply(place(source));
      var at = [m.a, m.b, m.c, m.d, m.e, m.f].map(function (n) { return Math.round(n * 1000) / 1000; }).join(" ");
      if (placed[i] === at && el.style.maskImage) return;
      placed[i] = at;
      var image = 'url("data:image/svg+xml;utf8,' + encodeURIComponent(mask.svg.replace("MATRIX", at)) + '")';
      el.style.webkitMaskImage = image;
      el.style.maskImage = image;
    });
  }`;

/** The script, with only the effects the site uses; null when it uses none. */
export function buildEffectsSource(uses: PageEffects | undefined): string | null {
  if (!uses || (!uses.halftone && !uses.lens && uses.mattes.length === 0)) return null;
  const follows = uses.lens || uses.mattes.length > 0;
  return `/* Effects that follow the pointer or the page, exported from LazyLayout. This file stands alone: it imports nothing. */
(function () {${uses.halftone ? HALFTONE : ""}${uses.lens ? LENS : ""}${uses.mattes.length > 0 ? `\n  var MASKS = ${JSON.stringify(uses.mattes)};${MASKS}` : ""}
  /* ${follows ? "a lens or a mask follows whatever moves on the page, so it looks every frame (a hidden tab has none)" : "asleep until the pointer moves"} */
  var awake = false;
  function wake() { if (!awake) { awake = true; requestAnimationFrame(frame); } }
  function frame() {
    var moving = ${follows};
    ${[uses.halftone ? "if (halftone()) moving = true;" : "", uses.lens ? "lenses();" : "", uses.mattes.length > 0 ? "masks();" : ""].filter(Boolean).join("\n    ")}
    if (moving) requestAnimationFrame(frame); else awake = false;
  }
  wake();
})();
`;
}
