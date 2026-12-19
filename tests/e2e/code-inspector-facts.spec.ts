import { expect, test, type Page } from "@playwright/test";
import { openEditor } from "./support/editor";

/** The Code page's right panel says where the selected layer is in the code, and "Jump to code" goes there. */

type Win = {
  __LL_TEST__: boolean;
  __LL_DOC__: {
    get: () => { layers: Record<string, { id: string; parentId: string | null }> };
    commands: { addLayer: (input: { archetype: string; parentId: string | null; name: string; properties?: Record<string, unknown> }) => string };
  };
  __LL_COMMANDS__?: { all: () => Array<{ id: string; run: (args?: unknown) => unknown }> };
};

const row = (page: Page, label: string) => page.locator("#ins-code .ll-crow").filter({ has: page.getByText(label, { exact: true }) }).locator("span").nth(1);

test("a selected layer's file, lines, text and styles are listed, and Jump to code shows those lines", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as Win).__LL_TEST__ = true;
  });
  await openEditor(page);
  await page.evaluate(() => {
    const w = window as unknown as Win;
    const root = Object.values(w.__LL_DOC__.get().layers).find((l) => l.parentId === null)!;
    for (let i = 0; i < 40; i++) {
      w.__LL_DOC__.commands.addLayer({
        archetype: "text",
        parentId: root.id,
        name: `Line ${i}`,
        properties: { positioning: "absolute", "frame.x": 10, "frame.y": i * 14, "frame.width": 200, "frame.height": 12, "content.text": `Words number ${i}`, "typography.fontSize": 10 },
      });
    }
  });
  // the last layer added stays selected or is picked in the layer list
  await page.getByRole("treeitem", { name: /Line 39/ }).first().click();
  await page.getByRole("tab", { name: "Code" }).click();

  const inspector = page.locator("#ins-code");
  await expect(inspector).toHaveAttribute("data-k", "layer", { timeout: 15_000 });
  await expect(row(page, "File")).toHaveText("app/page.tsx");
  await expect(row(page, "Text")).toHaveText('"Words number 39"');
  await expect(row(page, "Bound to")).toHaveText("None");
  await expect(inspector).toContainText("font-size");

  const line = Number(await row(page, "Lines").textContent());
  expect(line).toBeGreaterThan(30);
  await inspector.getByRole("button", { name: "Jump to code" }).click();
  const shown = page.locator(`#bottom .ll-cl[data-n="${line - 1}"]`);
  await expect(shown).toContainText("Words number 39");
  await expect(shown).toHaveClass(/ll-sel/);
  await expect(shown).toBeInViewport();

  // asking again after scrolling away goes back to the same lines
  await page.locator("#bottom .ll-cscroll").evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
  await expect(shown).not.toBeInViewport();
  await inspector.getByRole("button", { name: "Jump to code" }).click();
  await expect(shown).toBeInViewport();
});

test("Ctrl+E opens the one Export dialog", async ({ page }) => {
  await openEditor(page);
  await page.keyboard.press("Control+e");
  await expect(page.getByRole("dialog", { name: /export/i })).toHaveCount(1);
});
