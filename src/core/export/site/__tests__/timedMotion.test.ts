import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createDocumentFromLayers, createLayer } from "../../../document/factories";
import { MAIN_COMPOSITION_ID, createMainComposition } from "../../../document/compositions";
import type { Clip, Layer } from "../../../document/schema";
import { buildSiteExport, exportLayerCode } from "..";

const hero = createLayer({
  id: "hero",
  archetype: "container",
  name: "Hero",
  properties: { "frame.width": 1440, "frame.height": 900 },
}) as Layer;

const entrance: Clip = {
  id: "entrance",
  layerId: hero.id,
  name: "Hero entrance",
  type: "entrance",
  trigger: "mount",
  duration: 1,
  delay: 0.2,
  easing: "linear",
  enabled: true,
  tracks: [
    { id: "fade", property: "appearance.opacity", keyframes: [{ id: "f0", time: 0, value: 0 }, { id: "f1", time: 1, value: 1 }] },
    { id: "move", property: "transform.y", keyframes: [{ id: "m0", time: 0, value: 24 }, { id: "m1", time: 1, value: 0 }] },
    { id: "blur", property: "filter.blur", keyframes: [{ id: "b0", time: 0, value: 8 }, { id: "b1", time: 1, value: 0 }] },
  ],
};

function project(clip: Clip) {
  const doc = createDocumentFromLayers([hero]);
  return {
    ...doc,
    clips: { [clip.id]: clip },
    compositions: { [MAIN_COMPOSITION_ID]: { ...createMainComposition(), clips: [{ clipId: clip.id, offset: 0.3 }] } },
  };
}

describe("timed motion in Export Site", () => {
  for (const [target, styling] of [["html", "css"], ["vite", "modules"], ["next", "tailwind"], ["vue", "css"], ["vue", "modules"], ["svelte", "modules"], ["svelte", "tailwind"]] as const) {
    it(`ships motion, delay and a reduced-motion-safe resting pose for ${target} and ${styling}`, async () => {
      const site = await buildSiteExport(project(entrance), { target, styling });
      const css = site.files.filter((file) => file.path.endsWith(".css")).map((file) => file.content).join("\n");
      assert.match(css, /@keyframes ll-motion-1/);
      assert.match(css, /0% \{ opacity: 0; filter: blur\(8px\); transform: translate3d\(0px, 24px, 0px\); \}/);
      assert.match(css, /100% \{ opacity: 1; filter: blur\(0px\); transform: none; \}/);
      assert.match(css, /@media \(prefers-reduced-motion: no-preference\)/);
      assert.match(css, /animation: ll-motion-1 1s linear 0.5s 1 normal backwards/);
      assert.ok(site.files.some((file) => /\.(html|tsx|vue|svelte)$/.test(file.path) && String(file.content).includes('data-ll-motion="1"')));
      assert.ok(site.files.every((file) => !file.path.endsWith("lazylayout-motion.js")));
      assert.deepEqual(site.warnings, []);
      assert.match(exportLayerCode(project(entrance), hero.id)?.css ?? "", /@keyframes ll-motion-1/);
    });
  }

  it("reports an unsupported trigger in the export dialog data and downloaded README", async () => {
    const site = await buildSiteExport(project({ ...entrance, trigger: "pointerMove" }), { target: "html", styling: "css" });
    assert.match(site.warnings.join("\n"), /Hero entrance.*pointerMove/);
    assert.match(String(site.files.find((file) => file.path === "README.md")?.content), /Hero entrance.*pointerMove/);
    assert.doesNotMatch(site.files.map((file) => file.content).join("\n"), /data-ll-motion/);
  });

  it("exports rotation and opacity from a captured pose without freezing its unedited size", async () => {
    const track: Clip["tracks"][number] = {
      id: "turn", property: "frame.rotation", keyframes: [{ id: "r0", time: 0, value: 0 }, { id: "r1", time: 1, value: 45 }],
    };
    const clip = {
      ...entrance,
      tracks: [entrance.tracks[0], track, { id: "width", property: "frame.width", keyframes: [{ id: "w", time: 0, value: 1440 }] }],
    };
    const site = await buildSiteExport(project(clip), { target: "html", styling: "css" });
    const css = String(site.files.find((file) => file.path === "styles.css")?.content);
    assert.match(css, /100% \{ opacity: 1; transform: rotate\(45deg\); \}/);
    assert.doesNotMatch(css, /\d+% \{[^}]*width:/);
  });
});

describe("CSS patched into the original HTML source", () => {
  it("keeps authored selectors, state styles and reduced-motion behavior", async () => {
    const { exportHtmlMotion } = await import("../../../import/htmlMotion");
    const doc = project(entrance);
    doc.states.focus = { id: "focus", layerId: hero.id, name: "focus", props: { "appearance.opacity": 0.8 } };
    const result = exportHtmlMotion(doc, { [hero.id]: "existing-hero" });
    assert.match(result.source, /#existing-hero \{ animation:/);
    assert.match(result.source, /#existing-hero:focus-within \{[^}]*opacity: 0\.8/);
    assert.match(result.source, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*transition: none/);
    assert.doesNotMatch(result.source, /data-ll-motion/);
  });

  it("returns an empty patch for edits outside the imported source and warns about scroll runtime requirements", async () => {
    const { exportHtmlMotion } = await import("../../../import/htmlMotion");
    assert.equal(exportHtmlMotion(project(entrance), {}).source, "");
    const result = exportHtmlMotion(project({ ...entrance, trigger: "inView" }), { [hero.id]: "existing-hero" });
    assert.equal(result.source, "");
    assert.match(result.warnings.join("\n"), /needs the site scroll runtime/);
  });

  it("fades a layer that keeps 3D through a number of its own: an animation on opacity would draw it flat", async () => {
    const doc = project(entrance);
    const flat = await buildSiteExport(doc, { target: "html", styling: "css" });
    assert.ok(!flat.files.some((file) => String(file.content).includes("--ll-opacity")));
    const deep = { ...hero, properties: { ...hero.properties, "style.custom": "transform-style: preserve-3d" } };
    const site = await buildSiteExport({ ...doc, layers: { ...doc.layers, [hero.id]: deep as Layer } }, { target: "html", styling: "css" });
    const css = site.files.filter((file) => file.path.endsWith(".css")).map((file) => file.content).join("\n");
    assert.match(css, /@property --ll-opacity \{ syntax: "<number>"/);
    assert.match(css, /0% \{ --ll-opacity: 0; filter/);
    assert.match(css, /\{ --ll-opacity: 1; opacity: var\(--ll-opacity\); animation: ll-motion-1 /);
    assert.doesNotMatch(css, /% \{ opacity/);
  });
});
