import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { chooseOption, openFileMenu, openFineTune, openMotionInteractions, waitSaved } from "./support/editor";

const SOURCE = `
  <style>#hero { width: 300px; padding: 24px; background: #d9e4ec; color: #162538; }</style>
  <h1 id="hero">Your source heading</h1>
  <script>document.body.setAttribute("data-import-script-ran", "yes");</script>
`;

test.use({ viewport: { width: 1440, height: 900 } });

test("an imported HTML heading uses the editor's motion controls and animates in its original source", async ({ page, context }) => {
  await page.goto("/projects");
  await page.getByLabel(/Paste static HTML/).fill(SOURCE);
  await page.getByRole("button", { name: "Open in Motion Studio" }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await expect(page.getByText("Your source heading", { exact: true })).toBeVisible();
  await expect(page.locator("[data-import-script-ran]")).toHaveCount(0);
  await page.getByRole("treeitem", { name: /^hero\b/i }).click();
  await page.getByRole("tab", { name: "Motion" }).click();
  await page.getByRole("button", { name: "Slide up", exact: true }).click();
  await waitSaved(page);
  await page.reload();
  await waitSaved(page);

  await openFileMenu(page);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("menuitem", { name: "Download source motion CSS" }).click(),
  ]);
  const path = await download.path();
  const css = await readFile(path!, "utf8");
  expect(css).toContain("#hero { animation:");
  expect(css).toContain("@keyframes");

  const actual = await context.newPage();
  // Verify the original source's selector against the stylesheet that the product downloaded.
  await actual.setContent(`<!doctype html><style>${css}</style>${SOURCE.replace(/<script>[\s\S]*?<\/script>/, "")}`);
  const hero = actual.locator("#hero");
  await expect.poll(() => hero.evaluate((element) => element.getAnimations().length)).toBe(1);
  const poses = await hero.evaluate((element) => {
    const animation = element.getAnimations()[0];
    animation.pause();
    animation.currentTime = 0;
    const start = Number(getComputedStyle(element).opacity);
    animation.currentTime = 1000;
    return { start, end: Number(getComputedStyle(element).opacity) };
  });
  expect(poses).toEqual({ start: 0, end: 1 });
  await actual.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => hero.evaluate((element) => element.getAnimations().length)).toBe(0);
  await expect(hero).toHaveText("Your source heading");
});

test("the project launcher creates a genuinely blank canvas and lists it on return", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "Blank project", exact: true }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await expect(page.getByRole("treeitem", { name: /Hero/ })).toHaveCount(0);
  await page.goto("/projects");
  await expect(page.getByRole("link", { name: "Blank Project", exact: true })).toBeVisible();
});

test("the Ship panel reports a real project check and focuses the affected layer", async ({ page }) => {
  await page.goto("/projects");
  await page.getByLabel(/Paste static HTML/).fill('<button id="cta" style="background:#ddd;color:#ccc">Buy</button>');
  await page.getByRole("button", { name: "Open in Motion Studio" }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await page.getByRole("button", { name: "Ship, 1 to fix" }).click();
  await expect(page.getByRole("menu", { name: "Ship" })).toContainText("cta text contrast");
  await page.getByRole("button", { name: /Fix: cta text contrast/ }).click();
  await expect(page.getByRole("treeitem", { name: /^cta\b/i })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Export site", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Export", exact: true })).toBeVisible();
});

test("Ship opens the generated HTML in an isolated phone-width preview", async ({ page }) => {
  await page.goto("/editor");
  await waitSaved(page);
  await page.getByRole("button", { name: /^Ship,/ }).click();
  await page.getByRole("menuitem", { name: "Preview HTML export" }).click();
  const dialog = page.getByRole("dialog", { name: "Export preview" });
  const frame = dialog.getByTitle("Generated HTML");
  await expect(frame).toHaveAttribute("sandbox", "allow-scripts");
  await expect(frame.contentFrame().locator("body").getByText(/Design it once/).first()).toBeVisible();
  await dialog.getByRole("button", { name: "Phone", exact: true }).click();
  await expect(frame).toHaveAttribute("width", "375");
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("the selected layer gets an editable interaction from the Motion inspector", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __LL_TEST__: boolean }).__LL_TEST__ = true; });
  await page.goto("/projects");
  await page.getByLabel(/Paste static HTML/).fill('<button id="cta" style="padding: 12px 28px">Buy</button>');
  await page.getByRole("button", { name: "Open in Motion Studio" }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await page.getByRole("treeitem", { name: /^cta\b/i }).click();
  const inspector = page.getByTestId("right-panel");
  const lift = inspector.getByRole("button", { name: "Lift", exact: true });
  await expect(inspector.getByLabel("Button type", { exact: true })).toBeVisible();
  await expect(inspector.getByLabel("Smooth scrolling", { exact: true })).toHaveCount(0);
  await page.getByRole("tab", { name: "Motion", exact: true }).click();
  await expect(inspector.getByRole("tab", { name: "Animate" })).toHaveAttribute("aria-selected", "true");
  await expect(inspector.getByLabel("Smooth scrolling", { exact: true })).toBeVisible();
  await expect(inspector.getByLabel("Focus ring hex", { exact: true })).toBeVisible();
  await expect(inspector.getByLabel("Button type", { exact: true })).toHaveCount(0);
  await inspector.getByRole("group", { name: "When it moves" }).getByRole("button", { name: "Hover" }).click();
  await lift.click();
  await expect(lift).toHaveAttribute("aria-pressed", "true");
  const site = await page.evaluate(async () => {
    const api = (window as unknown as { __LL_EXPORT__: { build: (options: object) => Promise<{ files: { path: string; text: string }[] }> } }).__LL_EXPORT__;
    return api.build({ target: "html", styling: "css" });
  });
  const css = site.files.find((file) => file.path === "styles.css")?.text;
  expect(css).toMatch(/\.cta_html1:hover/);
  expect(css).toMatch(/translate|transform/);
});

test("Motion opens, reloads, and previews separate Normal, Hover, and Click timelines", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __LL_TEST__: boolean }).__LL_TEST__ = true; });
  await page.goto("/projects");
  await page.getByLabel(/Paste static HTML/).fill('<button id="cta" style="padding: 12px 28px">Buy</button>');
  await page.getByRole("button", { name: "Open in Motion Studio" }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await page.getByRole("treeitem", { name: /^cta\b/i }).click();
  await page.getByRole("tab", { name: "Motion", exact: true }).click();
  const compositions = page.getByRole("tablist", { name: "Compositions", exact: true });
  await expect(page.getByRole("group", { name: "Timeline actions" })).toHaveCount(0);
  const cta = await page.evaluate(() => {
    const api = (window as unknown as { __LL_DOC__: { get: () => { layers: Record<string, { id: string; name: string }> } } }).__LL_DOC__;
    return Object.values(api.get().layers).find((layer) => layer.name === "cta")!.id;
  });
  const changeOpacity = (opacity: number) => page.evaluate(({ id, opacity }) => {
    const api = window as unknown as {
      __LL_DOC__: { commands: { updateProps: (id: string, patch: Record<string, number>) => void } };
      __LL_ENGINE__: { seek: (time: number) => void };
    };
    api.__LL_ENGINE__.seek(0.5);
    api.__LL_DOC__.commands.updateProps(id, { "appearance.opacity": opacity });
  }, { id: cta, opacity });
  await expect(compositions.getByRole("tab", { name: "Normal" })).toHaveAttribute("aria-selected", "true");
  await openFineTune(page);
  await chooseOption(page, "Open interaction timeline", "On hover");
  const hover = compositions.getByRole("tab", { name: /On hover.*cta/i });
  await expect(hover).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".ll-shell[data-pfx]")).toHaveCount(0);
  await page.getByTestId("timeline-lane").filter({ hasText: /cta/i }).first().locator(".tlhc").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Capture pose" }).click();
  await page.getByTestId("timeline-record-button").click();
  await changeOpacity(0.65);
  await chooseOption(page, "Open interaction timeline", "On click");
  const click = compositions.getByRole("tab", { name: /On click.*cta/i });
  await expect(click).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".ll-shell[data-pfx]")).toHaveCount(0);
  await page.getByTestId("timeline-lane").filter({ hasText: /cta/i }).first().locator(".tlhc").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Capture pose" }).click();
  await changeOpacity(0.3);
  await waitSaved(page);
  await page.reload();
  await waitSaved(page);
  const motion = page.getByRole("tab", { name: "Motion", exact: true });
  if ((await motion.getAttribute("aria-selected")) !== "true") await motion.click();
  await expect(hover).toBeVisible();
  await expect(click).toBeVisible();
  const hitArea = page.getByTestId("stage-element").and(page.locator(`[data-element-id="${cta}"]`)).first();
  const drawn = page.getByTestId("stage-page").locator(`[data-archetype][data-element-id="${cta}"]`).first();
  await click.click();
  await page.evaluate(() => (window as unknown as { __LL_ENGINE__: { seek: (time: number) => void } }).__LL_ENGINE__.seek(0.6));
  await expect(drawn).toHaveCSS("opacity", "0.3");
  await page.getByRole("treeitem", { name: /^cta\b/i }).click();
  await openMotionInteractions(page);
  await page.getByLabel("Test interactions on the canvas").click();
  const hit = (await hitArea.boundingBox())!;
  const point = { x: hit.x + hit.width * 0.3, y: hit.y + hit.height * 0.55 };
  await page.mouse.move(point.x, point.y);
  await expect(drawn).toHaveCSS("opacity", "0.65");
  await page.mouse.click(point.x, point.y);
  await expect(drawn).toHaveCSS("opacity", "0.3");
});

test("dragging a layer at the next playhead position records a different pose", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __LL_TEST__: boolean }).__LL_TEST__ = true; });
  await page.goto("/projects");
  await page.getByLabel(/Paste static HTML/).fill('<button id="cta" style="position:absolute;left:160px;top:160px;width:160px;height:40px">Buy</button>');
  await page.getByRole("button", { name: "Open in Motion Studio" }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await page.getByRole("treeitem", { name: /^cta\b/i }).click();
  await page.getByRole("tab", { name: "Motion", exact: true }).click();
  await expect(page.locator(".ll-shell[data-pfx]")).toHaveCount(0);
  await page.getByTestId("timeline-lane").filter({ hasText: /cta/i }).first().locator(".tlhc").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Capture pose" }).click();
  await page.getByTestId("timeline-record-button").click();
  const drawn = page.getByTestId("stage-page").getByRole("button", { name: "Buy", exact: true });
  const start = (await drawn.boundingBox())!;
  const seek = (time: number) => page.evaluate((t) => {
    (window as unknown as { __LL_ENGINE__: { seek: (time: number) => void } }).__LL_ENGINE__.seek(t);
  }, time);
  await seek(2);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + 70, start.y + start.height / 2 + 40, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await drawn.boundingBox())!.x - start.x).toBeGreaterThan(40);
  await seek(0);
  await expect.poll(async () => Math.abs((await drawn.boundingBox())!.x - start.x)).toBeLessThan(2);
  await seek(2);
  await expect.poll(async () => (await drawn.boundingBox())!.x - start.x).toBeGreaterThan(40);
});

test("the finished button opens with hover, press and focus already wired", async ({ page }) => {
  await page.addInitScript(() => { (window as unknown as { __LL_TEST__: boolean }).__LL_TEST__ = true; });
  await page.goto("/projects");
  await page.getByRole("button", { name: "Button", exact: true }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  const actions = await page.evaluate(async () => {
    const api = (window as unknown as { __LL_EXPORT__: { build: (options: object) => Promise<{ files: { path: string; text: string }[] }> } }).__LL_EXPORT__;
    const compiled = await api.build({ target: "html", styling: "css" });
    return compiled.files.find((file) => file.path === "styles.css")?.text;
  });
  expect(actions).toContain(":hover");
  expect(actions).toContain(":active");
  expect(actions).toContain(":focus-within");
  expect(actions).toMatch(/transition:.*linear\(/);
});

test("Code mode lists the real generated files and opens the selected file", async ({ page }) => {
  await page.goto("/editor");
  await waitSaved(page);
  await page.getByRole("tab", { name: "Code" }).click();
  const files = page.getByRole("tree", { name: "Files" });
  const file = files.locator('[role="treeitem"][data-file$=".tsx"]:visible').first();
  await expect(file).toBeVisible();
  await expect(file).not.toHaveAttribute("data-id", /^f-/);
  await file.click();
  await expect(file).toHaveAttribute("aria-selected", "true");
});
