import { expect, test } from "@playwright/test";
import { makeGlbFixture } from "../fixtures/glbFixture";
import { openBlankEditor, waitSaved } from "./support/editor";
import type { MotionDocument } from "../../src/core/document/schema";

type EditorWindow = Window & {
  __LL_TEST__?: boolean;
  __LL_DOC__?: {
    get: () => MotionDocument;
    commands: { updateProps: (id: string, props: Record<string, string>) => void };
  };
  __LL_SELECT__?: (id: string) => void;
  __LL_VIEWPORT_STORE__?: { getState: () => { selection: { active: string | null } } };
};

test("a GLB renders in the same 3D Space, survives reload, and a second import undoes cleanly", async ({ page }) => {
  await page.addInitScript(() => { (window as EditorWindow).__LL_TEST__ = true; });
  await openBlankEditor(page);
  await page.evaluate(() => {
    const w = window as EditorWindow;
    const api = w.__LL_DOC__!;
    const frame = Object.values(api.get().layers).find((layer) => layer.archetype === "container")!;
    api.commands.updateProps(frame.id, { "appearance.background.color": "#ffcc66" });
    w.__LL_SELECT__!(frame.id);
  });
  const openSpace = async () => {
    await page.getByRole("button", { name: "Application menu" }).click();
    await page.getByRole("menuitem", { name: "Insert", exact: true }).hover();
    await page.getByRole("menuitem", { name: "Enable 3D Space", exact: true }).click();
  };
  await openSpace();
  const viewport = page.getByTestId("viewport-interaction");
  const file = viewport.locator('input[type="file"]');
  const canvas = page.locator('[data-archetype="scene3d"] canvas[data-scene-canvas]').first();
  await expect(canvas).toBeVisible({ timeout: 15000 });
  const pixel = () => canvas.evaluate(async (element: HTMLCanvasElement) => {
    const image = new Image();
    image.src = element.toDataURL();
    await image.decode();
    const output = document.createElement("canvas");
    output.width = output.height = 1;
    const context = output.getContext("2d")!;
    context.drawImage(image, Math.round(element.width * 0.81), Math.round(element.height * 0.49), 1, 1, 0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  });
  const read = () => page.evaluate(() => {
    const w = window as EditorWindow;
    const doc = w.__LL_DOC__?.get();
    const active = w.__LL_VIEWPORT_STORE__?.getState().selection.active;
    const scene = Object.values(doc?.scenes ?? {}).find((entry) => entry.backdropLayerId);
    return {
      sceneId: scene?.id,
      names: scene?.objects.map((id) => doc?.objects?.[id]?.name) ?? [],
      selected: active ? doc?.objects?.[active]?.name : undefined,
    };
  });

  const originalScene = (await read()).sceneId;
  await expect.poll(async () => (await pixel())[1], { timeout: 15000 }).toBeGreaterThan(100);
  const choose = page.waitForEvent("filechooser");
  await viewport.getByRole("button", { name: "Import GLB" }).click();
  await (await choose).setFiles({ name: "Original.glb", mimeType: "model/gltf-binary", buffer: Buffer.from(makeGlbFixture()) });
  await expect.poll(async () => (await read()).selected).toBe("Original");
  await expect(viewport.getByLabel("Depth from frame plane")).toHaveText(/Depth [1-9]/);
  await expect.poll(async () => (await pixel())[1], { timeout: 15000 }).toBeLessThan(60);
  expect((await read()).sceneId).toBe(originalScene);
  await waitSaved(page);
  await page.reload();
  await waitSaved(page);
  await expect.poll(async () => (await read()).names).toContain("Original");
  await page.evaluate((sceneId) => {
    const w = window as EditorWindow;
    const frameId = w.__LL_DOC__!.get().scenes?.[sceneId!]?.backdropLayerId;
    if (frameId) w.__LL_SELECT__!(frameId);
  }, originalScene);
  await openSpace();
  await expect(viewport).toBeVisible();
  await expect.poll(async () => (await pixel())[1], { timeout: 15000 }).toBeLessThan(60);
  await file.setInputFiles({ name: "Temporary.glb", mimeType: "model/gltf-binary", buffer: Buffer.from(makeGlbFixture()) });
  await expect.poll(async () => (await read()).names).toContain("Temporary");
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
  await expect.poll(async () => (await read()).names).not.toContain("Temporary");
  expect((await read()).names).toContain("Original");
});
