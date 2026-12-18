import { expect, test, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import * as fflate from "fflate";
import { openEditor, openFileMenu } from "./support/editor";

type Win = {
  __LL_TEST__: boolean;
  __LL_COMMANDS__?: {
    all: () => Array<{ id: string; run: (args?: unknown) => unknown }>;
  };
  __LL_DOC__: {
    get: () => {
      layers: Record<
        string,
        {
          id: string;
          parentId: string | null;
          archetype: string;
          name: string;
          visible?: boolean;
          properties: Record<string, unknown>;
        }
      >;
    };
    commands: {
      addLayer: (input: {
        archetype: string;
        parentId: string | null;
        name: string;
        properties?: Record<string, unknown>;
      }) => string;
      setLayerFlags: (
        layerId: string,
        flags: Partial<{ visible: boolean; locked: boolean; solo: boolean; shy: boolean; motionBlur: boolean }>,
        label?: string,
      ) => void;
    };
  };
};

async function selectInScope(page: Page, scope: Locator, label: string, optionName: string): Promise<void> {
  const option = page
    .getByRole("option", {
      name: new RegExp("^" + optionName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
    })
    .first();
  const lists = page.getByRole("listbox");
  for (let attempt = 0; attempt < 4; attempt++) {
    await expect(lists).toHaveCount(0, { timeout: 5000 });
    await scope.getByLabel(label, { exact: true }).first().click();
    try {
      await option.waitFor({ state: "visible", timeout: 2500 });
      break;
    } catch {
      await page.waitForTimeout(400);
    }
  }
  await option.click();
  await expect(lists).toHaveCount(0, { timeout: 5000 });
}

test.describe("Code mode & unified Export dialog parity (/editor)", () => {
  test("reflects stage design fidelity across CodePanel, FilesTree, CodeInspector, and downloaded ZIP", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      (window as unknown as Win).__LL_TEST__ = true;
    });
    await openEditor(page);

    const { payId } = await page.evaluate(() => {
      const w = window as unknown as Win;
      const doc = w.__LL_DOC__.get();
      const root = Object.values(doc.layers).find((l) => l.parentId === null);
      if (!root) throw new Error("Missing root layer");

      const c = w.__LL_DOC__.commands;
      const payLayerId = c.addLayer({
        archetype: "container",
        parentId: root.id,
        name: "Pay",
        properties: {
          positioning: "absolute",
          "frame.x": 64,
          "frame.y": 80,
          "frame.width": 200,
          "frame.height": 76,
          "appearance.radius": 38,
          "paint.fills": JSON.stringify([
            {
              type: "linear",
              from: { x: 0.5, y: 0 },
              to: { x: 0.5, y: 1 },
              stops: [
                { at: 0, color: "#fafafa" },
                { at: 1, color: "#e6e6e6" },
              ],
            },
          ]),
          "paint.shadows": JSON.stringify([
            { kind: "drop", x: 0, y: 6, blur: 16, spread: 0, color: "#00000026" },
            { kind: "inner", x: 0, y: 2, blur: 3, spread: 0, color: "#ffffffff" },
          ]),
        },
      });

      c.addLayer({
        archetype: "icon",
        parentId: payLayerId,
        name: "Pay Arrow",
        properties: {
          positioning: "absolute",
          "frame.x": 20,
          "frame.y": 24,
          "frame.width": 24,
          "frame.height": 24,
          "svg.path": "M7 17L17 7M8 7h9v9",
          "svg.viewBox": "0 0 24 24",
          "svg.size": 24,
          "svg.stroke": "#111111",
          "svg.strokeWidth": 2.4,
        },
      });

      c.addLayer({
        archetype: "text",
        parentId: payLayerId,
        name: "Pay Label",
        properties: {
          positioning: "absolute",
          "frame.x": 64,
          "frame.y": 22,
          "frame.width": 96,
          "frame.height": 32,
          "content.text": "Pay",
          "typography.fontSize": 22,
          "typography.fontWeight": "700",
          "typography.color": "#111111",
        },
      });

      const hiddenRowId = c.addLayer({
        archetype: "container",
        parentId: root.id,
        name: "Hidden Row",
        properties: {
          positioning: "absolute",
          "frame.x": 64,
          "frame.y": 190,
          "frame.width": 220,
          "frame.height": 48,
        },
      });
      c.setLayerFlags(hiddenRowId, { visible: false }, "Hide row");

      c.addLayer({
        archetype: "text",
        parentId: hiddenRowId,
        name: "Secret Label",
        properties: {
          positioning: "absolute",
          "frame.x": 0,
          "frame.y": 0,
          "frame.width": 200,
          "frame.height": 32,
          "content.text": "Secret Hidden Row",
        },
      });

      return { payId: payLayerId };
    });

    // Clear selection so Code mode starts in Project Inspector view
    await page.evaluate(() => {
      (window as unknown as Win).__LL_COMMANDS__?.all().find((c) => c.id === "selection.none")?.run();
    });

    // Switch to Code mode
    await page.getByRole("tab", { name: "Code" }).click();

    const filesTree = page.locator("#p-files");
    const codeBottom = page.locator("#bottom");
    const inspector = page.locator("#ins-code");

    await expect(filesTree.locator('[data-file="page.tsx"]').first()).toBeVisible({ timeout: 15_000 });
    await expect(filesTree.locator('[data-file="globals.css"]').first()).toBeVisible();

    // Active default file (app/page.tsx) reflects real canvas elements, never legacy prototype copy
    await expect(codeBottom).toContainText("<svg");
    await expect(codeBottom).toContainText("Pay");
    await expect(codeBottom).not.toContainText("Secret Hidden Row");
    await expect(codeBottom).not.toContainText("Exported hero component");

    // Project inspector is active before picking a file or layer: verify target/styling live switching
    await expect(inspector).toHaveAttribute("data-k", "project");
    await selectInScope(page, inspector, "Framework", "React (Vite)");
    await expect(filesTree.locator('[data-file="App.tsx"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(codeBottom).toContainText("(vite / css)");

    await selectInScope(page, inspector, "Styling", "Tailwind");
    await expect(codeBottom).toContainText("(vite / tailwind)");

    await selectInScope(page, inspector, "Styling", "CSS Modules");
    await expect(codeBottom).toContainText("(vite / modules)");
    await expect(filesTree.locator('[data-file$=".module.css"]').first()).toBeVisible({ timeout: 10_000 });

    // Vue 3 (Vite): auto-opens generated .vue page, supports Scoped CSS, and omits React hook stubs
    await selectInScope(page, inspector, "Framework", "Vue 3 (Vite)");
    await expect(filesTree.locator('[data-file="App.vue"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(codeBottom).toContainText("RootCanvas.vue");
    await expect(codeBottom).toContainText("Vue SFC");
    await expect(codeBottom).toContainText("<style scoped>");
    await expect(codeBottom).toContainText("linear-gradient");
    await expect(codeBottom).not.toContainText('"use client"');

    // Svelte 5 (Vite): auto-opens generated .svelte page with Scoped CSS
    await selectInScope(page, inspector, "Framework", "Svelte 5 (Vite)");
    await expect(filesTree.locator('[data-file="App.svelte"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(codeBottom).toContainText("RootCanvas.svelte");
    await expect(codeBottom).toContainText("Svelte");
    await expect(codeBottom).toContainText("<style>");
    await expect(codeBottom).toContainText("linear-gradient");

    await selectInScope(page, inspector, "Framework", "HTML & CSS");
    await expect(filesTree.locator('[data-file="index.html"]').first()).toBeVisible({ timeout: 10_000 });
    await expect(filesTree.locator('[data-file="styles.css"]').first()).toBeVisible();
    await expect(codeBottom).toContainText("(html / css)");

    // Switch back to Next.js + Plain CSS and inspect globals.css in FilesTree + File Inspector
    await selectInScope(page, inspector, "Framework", "Next.js (App Router)");
    await selectInScope(page, inspector, "Styling", "Plain CSS");
    await expect(filesTree.locator('[data-file="globals.css"]').first()).toBeVisible({ timeout: 10_000 });
    await filesTree.locator('[data-file="globals.css"]').first().click();
    await expect(codeBottom).toContainText("linear-gradient");
    await expect(codeBottom).toContainText("box-shadow");
    await expect(codeBottom).not.toContainText("var(--ll-");

    // More code options (•••) opens an action menu instead of immediately downloading a ZIP
    await codeBottom.getByRole("button", { name: "More code options" }).click();
    const moreMenu = page.getByRole("menu", { name: "More code options" });
    await expect(moreMenu).toBeVisible({ timeout: 5_000 });
    await expect(moreMenu.getByRole("menuitem", { name: "Open Export dialog…" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(moreMenu).toHaveCount(0);

    await inspector.getByRole("button", { name: "Inspect file" }).click();
    await expect(inspector).toHaveAttribute("data-k", "file");

    // Select the Pay layer on stage and verify Layer Code Inspector shows real generated code (not Hero mock)
    const payStageEl = page.locator(`[data-testid="stage-element"][data-element-id="${payId}"]`).first();
    await payStageEl.click({ position: { x: 8, y: 8 } });
    await expect(inspector).toHaveAttribute("data-k", "layer", { timeout: 10_000 });
    await expect(inspector).toContainText("Pay");
    await expect(inspector).toContainText("linear-gradient");
    await expect(inspector).not.toContainText("Your hero section");

    // Open the unified Export dialog via Application menu -> File -> Export…
    await openFileMenu(page);
    await page.getByRole("menuitem", { name: "Export…" }).click();

    const dialog = page.getByRole("dialog", { name: "Export" });
    await expect(dialog).toBeVisible({ timeout: 10_000 });

    // Download Vue 3 (Vite) ZIP via Export dialog and verify contents
    await selectInScope(page, dialog, "Framework", "Vue 3 (Vite)");
    await expect(dialog).toContainText("App.vue");
    await expect(dialog).toContainText("RootCanvas.vue");
    const [vueDownload] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    const vueZipPath = test.info().outputPath("export-vue.zip");
    await vueDownload.saveAs(vueZipPath);

    const vueArchive = fflate.unzipSync(new Uint8Array(readFileSync(vueZipPath)));
    const vueApp = fflate.strFromU8(vueArchive["src/App.vue"] ?? new Uint8Array());
    const vuePage = fflate.strFromU8(vueArchive["src/pages/RootCanvas.vue"] ?? new Uint8Array());
    const vueCss = fflate.strFromU8(vueArchive["src/styles.css"] ?? new Uint8Array());
    expect(vueApp).toContain("RootCanvas.vue");
    expect(vuePage).toContain("<svg");
    expect(vuePage).toContain("Pay");
    expect(vuePage).not.toContain("Secret Hidden Row");
    expect(vueCss).toContain("linear-gradient");
    expect(vueCss).toContain("box-shadow");

    // Wait for button reset ("Downloaded" -> "Download") before second download
    await expect(dialog.getByRole("button", { name: "Download", exact: true })).toBeVisible({ timeout: 5_000 });

    // Framework & Styling selects inside Export dialog are enabled and update files live
    await selectInScope(page, dialog, "Framework", "HTML & CSS");
    await expect(dialog).toContainText("index.html");
    await expect(dialog).toContainText("styles.css");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      dialog.getByRole("button", { name: "Download", exact: true }).click(),
    ]);
    const zipPath = test.info().outputPath("export-html.zip");
    await download.saveAs(zipPath);

    const archive = fflate.unzipSync(new Uint8Array(readFileSync(zipPath)));
    const html = fflate.strFromU8(archive["index.html"] ?? new Uint8Array());
    const css = fflate.strFromU8(archive["styles.css"] ?? new Uint8Array());

    expect(html).toContain("<svg");
    expect(html).toContain("Pay");
    expect(html).not.toContain("Secret Hidden Row");
    expect(css).toContain("linear-gradient");
    expect(css).toContain("box-shadow");
  });
});
