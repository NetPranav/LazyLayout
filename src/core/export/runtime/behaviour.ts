/**
 * Behaviour code in the exported page. A layer's `code.js` is a script written for that layer: what CSS, clips and drivers can't say
 * (a line whose length starts a sticker, paper that peels, a printer that knows what it prints). It is the twin of Style code.
 *
 * Where it runs, and where it never does (decision record 0008, B4): in the page a visitor opens, and in the export preview, which is
 * a frame with an opaque origin and no network. Never on the canvas or anywhere else on the editor's origin, because a project file
 * can come from someone else. The editor only reads the text: `behaviourProblem` parses it and does not run it.
 *
 * Every layer's code shares one frame loop, which stops when nothing asks for a frame, when the layer is off screen and when the tab
 * is hidden. One layer's error is reported and leaves the others running.
 */
import { parse } from "acorn";
import type { AssetEntry, Layer, MotionDocument } from "../../document/schema";

export const CODE_PATH = "code.js";
export const MAX_BEHAVIOUR_CHARS = 60_000;

export interface BehaviourProblem {
  line: number;
  message: string;
}

/** Why this code can't be used, or null. It is parsed as the body of an async function, never run. */
export function behaviourProblem(code: string): BehaviourProblem | null {
  if (code.length > MAX_BEHAVIOUR_CHARS) return { line: 1, message: `too long (more than ${MAX_BEHAVIOUR_CHARS} characters)` };
  try {
    // parsed on its own first, so code can't close the function it is put in and carry on outside it
    parse(code, { ecmaVersion: 2022, sourceType: "script", allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true });
    return null;
  } catch (error) {
    const e = error as { message?: string; loc?: { line: number } };
    return { line: e.loc?.line ?? 1, message: (e.message ?? "this can't be read").replace(/\s*\(\d+:\d+\)$/, "") };
  }
}

/** The text in quotes in a piece of code: the names of the layers and files it may ask for. */
function quoted(code: string): Set<string> {
  const out = new Set<string>();
  for (const m of code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`([^`$\\]*)`/g)) out.add(m[1] ?? m[2] ?? m[3] ?? "");
  return out;
}

export interface BehaviourPlan {
  /** The layers with code, in the order it runs. */
  layers: { id: string; name: string; code: string }[];
  /** Layer names the code mentions: only these are marked in the page. */
  names: Set<string>;
  /** Files the code mentions, by name. */
  files: Map<string, AssetEntry>;
  /** The page needs the 3D runtime. */
  three: boolean;
  warnings: string[];
}

export function behaviourPlan(doc: MotionDocument): BehaviourPlan {
  const plan: BehaviourPlan = { layers: [], names: new Set(), files: new Map(), three: false, warnings: [] };
  const byName = new Map(Object.values(doc.assets ?? {}).map((a) => [a.name, a]));
  const names = new Set(Object.values(doc.layers).map((l) => l.name));
  const add = (l: Layer) => {
    const code = l.properties[CODE_PATH];
    if (typeof code !== "string" || code.trim() === "" || l.visible === false) return;
    const problem = behaviourProblem(code);
    if (problem) {
      plan.warnings.push(`The behaviour code of "${l.name}" is left out: line ${problem.line}, ${problem.message}.`);
      return;
    }
    plan.layers.push({ id: l.id, name: l.name, code });
    for (const word of quoted(code)) {
      if (names.has(word)) plan.names.add(word);
      const file = byName.get(word);
      if (file) plan.files.set(word, file);
    }
    if (/\bll\.three\s*\(/.test(code)) plan.three = true;
  };
  // parents before children, in the order of the page
  const seen = new Set<string>();
  const visit = (l: Layer | undefined) => {
    if (!l || seen.has(l.id)) return;
    seen.add(l.id);
    add(l);
    for (const id of l.children) visit(doc.layers[id]);
  };
  for (const l of Object.values(doc.layers)) if (l.parentId === null) visit(l);
  return plan;
}

const RUNTIME = String.raw`(function () {
  "use strict";
  var base = (document.currentScript && document.currentScript.src) || location.href;
  var given = window.__LL_FILES__ || {};
  var still = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

  /* One frame loop for every layer's code. It runs only while a task is awake, on screen and the tab is shown. */
  var tasks = [], frame = 0;
  function tick(now) {
    frame = 0;
    var list = tasks.slice();
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      if (!t.awake || !t.seen || t.gone) continue;
      var dt = t.last < 0 ? 0 : Math.max(0, (now - t.last) / 1000);
      t.last = now;
      try { if (t.fn(dt, now / 1000) === false) t.awake = false; } catch (e) { t.gone = true; console.error(e); }
    }
    ask();
  }
  function ask() {
    if (frame || document.hidden) return;
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].awake && tasks[i].seen && !tasks[i].gone) { frame = requestAnimationFrame(tick); return; }
    }
  }
  document.addEventListener("visibilitychange", function () {
    for (var i = 0; i < tasks.length; i++) tasks[i].last = -1;
    ask();
  });

  var store = {}, watchers = {}, sheet = null;
  var ll = {
    still: still,
    /* the layers called name (inside root, or the whole page) */
    all: function (name, root) { return Array.prototype.slice.call((root || document).querySelectorAll('[data-name="' + CSS.escape(name) + '"]')); },
    find: function (name, root) { return ll.all(name, root)[0] || null; },
    /* fn(seconds since the last frame, time in seconds) on every frame while "on" is near the screen; return false to sleep until wake() */
    frame: function (fn, opts) {
      opts = opts || {};
      var t = { fn: fn, awake: true, seen: !opts.on, last: -1, gone: false }, io = null;
      tasks.push(t);
      if (opts.on) {
        io = new IntersectionObserver(function (es) {
          t.seen = es[es.length - 1].isIntersecting;
          t.last = -1;
          ask();
        }, { rootMargin: opts.margin || "0px" });
        io.observe(opts.on);
      }
      ask();
      return {
        wake: function () { if (!t.awake) { t.awake = true; t.last = -1; ask(); } },
        stop: function () { t.gone = true; tasks.splice(tasks.indexOf(t), 1); if (io) io.disconnect(); }
      };
    },
    /* calls fn(p) with p from 0 to 1 over seconds, after a delay */
    tween: function (seconds, fn, opts) {
      opts = opts || {};
      var from = performance.now() / 1000 + (opts.delay || 0), ended = false;
      var task = ll.frame(function (dt, now) {
        if (now < from) return;
        var p = seconds > 0 ? Math.min(1, (now - from) / seconds) : 1;
        fn(opts.ease ? opts.ease(p) : p);
        if (p === 1) { ended = true; task.stop(); if (opts.done) opts.done(); }
      });
      return { stop: function () { if (!ended) { ended = true; task.stop(); } } };
    },
    /* fn(entry) whenever el comes into view or leaves it */
    view: function (el, fn, margin) {
      var io = new IntersectionObserver(function (es) { fn(es[es.length - 1], io); }, { rootMargin: margin || "0px" });
      io.observe(el);
      return io;
    },
    /* fn() when el changes size, and once at the start */
    size: function (el, fn) { var ro = new ResizeObserver(function () { fn(); }); ro.observe(el); return ro; },
    /* values shared by every layer's code */
    get: function (key) { return store[key]; },
    set: function (key, value) {
      if (store[key] === value) return;
      store[key] = value;
      (watchers[key] || []).slice().forEach(function (fn) { fn(value); });
    },
    /* fn(value) now, if there is one, and at every change */
    watch: function (key, fn) {
      (watchers[key] = watchers[key] || []).push(fn);
      if (store[key] !== undefined) fn(store[key]);
      return function () { watchers[key].splice(watchers[key].indexOf(fn), 1); };
    },
    /* a CSS rule for a layer (or for every layer with a name): & stands for it, as in "&:hover" */
    rule: function (target, selector, css) {
      if (!sheet) { sheet = document.createElement("style"); document.head.appendChild(sheet); }
      var me = typeof target === "string" ? '[data-name="' + CSS.escape(target) + '"]' : "." + CSS.escape(target.classList[0]);
      sheet.append(selector.replace(/&/g, me) + "{" + css + "}\n");
    },
    keyframes: function (name, css) {
      if (!sheet) { sheet = document.createElement("style"); document.head.appendChild(sheet); }
      sheet.append("@keyframes " + name + "{" + css + "}\n");
    },
    /* the address of a file of the project, by its name */
    file: function (name) {
      var path = FILES[name];
      if (!path) throw new Error('There is no file called "' + name + '" in this page.');
      return given[path] || new URL(path, base).href;
    },
    /* the 3D library, loaded the first time it is asked for */
    three: function () { return import(given["lazylayout-3d.js"] || new URL("lazylayout-3d.js", base).href); }
  };

  function run(id, code) {
    var el = document.querySelector('[data-ll-code="' + CSS.escape(id) + '"]');
    if (!el) return false;
    Promise.resolve().then(function () { return code(el, ll); }).catch(function (e) { console.error(e); });
    return true;
  }
  var waiting = CODE.filter(function (c) { return !run(c[0], c[1]); });
  if (waiting.length) {
    /* a framework draws its page after this script has loaded */
    var mo = new MutationObserver(function () {
      waiting = waiting.filter(function (c) { return !run(c[0], c[1]); });
      if (!waiting.length) mo.disconnect();
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
  }
})();
`;

/** The page's script: the shared runtime with each layer's code in it. `pathOf` gives the path a file has beside the script. */
export function buildBehaviourSource(plan: BehaviourPlan, pathOf: (entry: AssetEntry) => string): string {
  if (plan.layers.length === 0) return "";
  const files = JSON.stringify(Object.fromEntries([...plan.files].map(([name, entry]) => [name, pathOf(entry)])));
  const code = plan.layers.map((l) => `    /* ${l.name.replace(/\*\//g, "* /")} */\n    [${JSON.stringify(l.id)}, async function (layer, ll) {\n${l.code}\n    }]`).join(",\n");
  return `/* Behaviour code, exported from LazyLayout: the scripts written for this page's layers and the small runtime they share. */\n${RUNTIME.replace('"use strict";', () => `"use strict";\n  var FILES = ${files};\n  var CODE = [\n${code}\n  ];`)}`;
}
