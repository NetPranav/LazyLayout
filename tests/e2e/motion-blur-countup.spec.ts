/**
 * An animated blur is drawn as a blur (scrubbing on the kernel, playing as a Web Animation), and a count-up shows the
 * number at the playhead while scrubbing, also after the project is opened again.
 */
import { test, expect, type Page } from "@playwright/test";
import { openEditor, waitSaved } from "./support/editor";

type Engine = { seek: (t: number) => void; play: () => void; pause: () => void };
type Win = {
  __LL_TEST__: boolean;
  __LL_ENGINE__?: Engine;
  __LL_DOC__: { commands: { addLayer: (l: unknown) => string; updateProps: (id: string, p: Record<string, unknown>) => void; addClip: (layerId: string, clip: unknown, label?: string, placement?: { compositionId: string }) => string } };
};
const node = (page: Page, id: string) => page.locator(`[data-testid="stage-page"] [data-archetype][data-element-id="${id}"]`).first();
const seek = (page: Page, t: number) => page.evaluate((time) => (window as unknown as Win).__LL_ENGINE__!.seek(time), t);
const filterOf = (page: Page, id: string) => node(page, id).evaluate((el) => getComputedStyle(el).filter);
const openMotion = async (page: Page) => {
  await page.getByRole("tab", { name: "Motion", exact: true }).click();
  await page.waitForFunction(() => !!(window as unknown as Win).__LL_ENGINE__);
};
const open = async (page: Page) => {
  await page.addInitScript(() => ((window as unknown as Win).__LL_TEST__ = true));
  await openEditor(page);
  await expect(page.locator("[data-stage=artboard]")).toBeVisible();
};

test("an animated blur is visible while scrubbing and while playing", async ({ page }) => {
  await open(page);
  const id = await page.evaluate(() => {
    const c = (window as unknown as Win).__LL_DOC__.commands;
    const layer = c.addLayer({ archetype: "rectangle", parentId: "hero", name: "Blurred", properties: { positioning: "absolute", "frame.x": 40, "frame.y": 40, "frame.width": 120, "frame.height": 80 } });
    c.addClip(layer, { id: "clip_blur", name: "Blur", type: "entrance", trigger: "mount", duration: 2, easing: "linear", enabled: true, tracks: [{ id: "trk_blur", property: "filter.blur", keyframes: [{ id: "b0", time: 0, value: 20 }, { id: "b1", time: 2, value: 0, ease: "linear" }] }] }, "Blur", { compositionId: "comp_main" });
    return layer;
  });
  await openMotion(page);
  await seek(page, 0);
  await expect.poll(() => filterOf(page, id)).toBe("blur(20px)");
  await seek(page, 1);
  await expect.poll(() => filterOf(page, id)).toBe("blur(10px)");
  await seek(page, 0);
  // every distinct value the browser draws while playing
  const seen = node(page, id).evaluate(async (el) => {
    const out = new Set<string>();
    const end = performance.now() + 10_000;
    while (performance.now() < end && out.size < 8) {
      out.add(getComputedStyle(el).filter);
      await new Promise((r) => requestAnimationFrame(r));
    }
    return [...out];
  });
  await page.evaluate(() => (window as unknown as Win).__LL_ENGINE__!.play());
  const values = await seen;
  expect(values.length, values.join(" | ")).toBe(8);
  expect(values.every((v) => v === "none" || /^blur\([\d.]+px\)$/.test(v)), values.join(" | ")).toBe(true);
});

test("a count-up follows the playhead while scrubbing, also after a reload", async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const c = (window as unknown as Win).__LL_DOC__.commands;
    c.updateProps("headline", { "content.text": "$1,000.00", "text.fx": "countup", "text.fxDecimals": 2, "text.fxProgress": 1 });
    c.addClip("headline", { id: "clip_count", name: "Count", type: "entrance", trigger: "mount", duration: 1, easing: "linear", enabled: true, tracks: [{ id: "trk_count", property: "text.fxProgress", keyframes: [{ id: "c0", time: 0, value: 0 }, { id: "c1", time: 1, value: 1, ease: "linear" }] }] }, "Count", { compositionId: "comp_main" });
  });
  const shows = async () => {
    await openMotion(page);
    const text = node(page, "headline").locator("[data-fx]");
    for (const [t, want] of [[0, "$0.00"], [0.5, "$500.00"], [0.25, "$250.00"], [1, "$1,000.00"], [0.5, "$500.00"]] as const) {
      await seek(page, t);
      await expect(text, `at ${t}s`).toHaveText(want);
    }
  };
  await shows();
  await waitSaved(page);
  await page.reload({ waitUntil: "networkidle" });
  await expect(page.locator("[data-stage=artboard]")).toBeVisible();
  await shows();
});
