/**
 * The Front door track (ROADMAP, FD1–FD9): an animation is When, Which look and How much, on the layer itself. This suite
 * starts as a new person does: no saved preference, so the inspector shows only what a layer uses.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { openEditor, waitSaved } from "./support/editor";

test.use({ viewport: { width: 1440, height: 900 }, storageState: { cookies: [], origins: [] } });

type Doc = {
  layers: Record<string, { id: string; name: string; archetype: string; properties: Record<string, unknown> }>;
  clips: Record<string, { layerId: string; name: string; delay?: number; trigger: string }>;
  states: Record<string, { layerId: string; name: string; props: Record<string, number> }>;
  effects: Record<string, { layerId: string; effectId: string }>;
};
type Win = { __LL_TEST__: boolean; __LL_DOC__: { get: () => Doc }; __LL_EXPORT__: { build: (o: object) => Promise<{ files: { path: string; text: string }[]; warnings: string[] }> } };
const doc = (page: Page) => page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as Win).__LL_DOC__.get())) as Doc);
const card = (page: Page) => page.getByTestId("right-panel").locator('[data-section-id="animate"]');
const when = (page: Page, name: string) => card(page).getByRole("group", { name: "When it moves" }).getByRole("button", { name }).click();
const look = (page: Page, name: string) => card(page).getByRole("group", { name: "How it moves" }).getByRole("button", { name, exact: true });
/** A layer in the list: its row says more than its name. */
const row = (page: Page, name: string) => page.getByRole("treeitem", { name: new RegExp(`^(Expand |Collapse )?${name}`) }).first();
const pick = (page: Page, name: string, add = false) => row(page, name).click(add ? { modifiers: ["Shift"] } : {});
const drawn = (page: Page, id: string) => page.getByTestId("stage-page").locator(`[data-element-id="${id}"]`).first();
/** How many different pictures of the layer there are over a time. */
const poses = (el: Locator, ms = 700) => el.evaluate(async (node, wait) => {
  const seen = new Set<string>();
  const end = performance.now() + wait;
  while (performance.now() < end) {
    const c = getComputedStyle(node);
    seen.add(`${c.transform}|${c.opacity}|${c.filter}|${c.backgroundColor}`);
    await new Promise((r) => requestAnimationFrame(r));
  }
  return seen.size;
}, ms);

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => ((window as unknown as Win).__LL_TEST__ = true));
  await openEditor(page);
  await page.waitForFunction(() => !!(window as unknown as Win).__LL_DOC__);
});

test("a look plays on the layer as soon as it is chosen, in Design, and leaves the layer where it was", async ({ page }) => {
  await pick(page, "Get started");
  const button = drawn(page, "button");
  const before = await button.boundingBox();
  await when(page, "Hover");
  await look(page, "Lift").click();
  expect(await poses(button)).toBeGreaterThan(4);
  await expect(look(page, "Lift")).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await button.boundingBox())!.y, { timeout: 5000 }).toBeCloseTo(before!.y, 0);
  // one look per moment: another takes its place, and the bin leaves nothing behind
  await look(page, "Grow").click();
  let d = await doc(page);
  expect(Object.values(d.states).map((s) => Object.keys(s.props))).toEqual([["transform.scale"]]);
  await card(page).getByRole("button", { name: "Remove Grow" }).click();
  d = await doc(page);
  expect([Object.keys(d.states).length, Object.keys(d.effects).length]).toEqual([0, 0]);
});

test("resting the pointer on a look shows it without adding it", async ({ page }) => {
  await pick(page, "Hero image");
  await look(page, "Swing").hover();
  await page.waitForTimeout(250);
  expect(await poses(drawn(page, "image"), 300)).toBeGreaterThan(4);
  expect(Object.keys((await doc(page)).effects)).toHaveLength(0);
});

test("several layers come one after another; text comes word by word", async ({ page }) => {
  await pick(page, "Subtitle");
  await pick(page, "Get started", true);
  await look(page, "Slide up").click();
  let d = await doc(page);
  const delay = (id: string) => Object.values(d.clips).find((c) => c.layerId === id && c.name === "Slide up")?.delay ?? 0;
  expect(delay("button")).toBeGreaterThan(delay("subtitle"));
  await expect(card(page).getByRole("slider", { name: "One by one" })).toBeVisible();

  await pick(page, "Headline");
  await look(page, "Pop").click();
  await card(page).getByText("Words", { exact: true }).click();
  await expect(row(page, "Design")).toBeVisible();
  d = await doc(page);
  const words = Object.values(d.effects).filter((fx) => fx.effectId === "fx_look_appear_pop");
  expect(words).toHaveLength(6);
  // one undo: the whole headline is back
  await page.keyboard.press("Control+z");
  await expect(row(page, "Headline")).toBeVisible();
});

test("Show me: a pose becomes the hover, and the design is untouched", async ({ page }) => {
  await pick(page, "Hero image");
  const before = (await doc(page)).layers.image.properties;
  await when(page, "Hover");
  await card(page).getByRole("button", { name: "Show me…" }).click();
  const turn = card(page).getByRole("slider", { name: "Turn" });
  await turn.focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press("ArrowRight");
  await card(page).getByRole("button", { name: "Done, play it" }).click();
  const d = await doc(page);
  expect(Object.values(d.states)[0]).toMatchObject({ layerId: "image", name: "hover", props: { "transform.rotate": 9 } });
  const design = (p: Record<string, unknown>) => Object.fromEntries(Object.entries(p).filter(([k]) => !k.startsWith("transition.")));
  expect(design(d.layers.image.properties)).toEqual(design(before));
});

test("Show me by dragging: where the layer is dropped is where it starts", async ({ page }) => {
  await pick(page, "Hero image");
  const x = (await doc(page)).layers.image.properties["frame.x"];
  await card(page).getByRole("button", { name: "Show me…" }).click();
  const b = (await drawn(page, "image").boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.3 - 90, b.y + b.height * 0.3 + 10, { steps: 8 });
  await page.mouse.up();
  await card(page).getByRole("button", { name: "Done, play it" }).click();
  const d = await doc(page);
  expect(d.layers.image.properties["frame.x"]).toBe(x);
  const fx = Object.values(d.effects).find((e) => e.effectId === "fx_look_appear_posed") as unknown as { propOverrides: { pose: Record<string, number> } };
  expect(fx.propOverrides.pose["transform.x"]).toBeLessThan(-100);
});

test("saying it fills in the same card, and nonsense is refused in words", async ({ page }) => {
  await pick(page, "Get started");
  const say = card(page).getByLabel("Say how it should move");
  await say.fill("grow on hover, bouncy");
  await say.press("Enter");
  await expect(look(page, "Grow")).toHaveAttribute("aria-pressed", "true");
  expect((await doc(page)).layers.button.properties["transition.bounce"]).toBe(0.55);
  await say.fill("purple elephants");
  await say.press("Enter");
  await expect(card(page).getByRole("status")).toContainText("No look matches");
});

test("the panel shows what the layer uses; the rest is one Add away, and can always be shown", async ({ page }) => {
  await pick(page, "Get started");
  const sections = () => page.getByTestId("right-panel").locator("[data-section-id]").evaluateAll((all) => all.map((e) => (e as HTMLElement).dataset.sectionId));
  const few = await sections();
  expect(few[0]).toBe("animate");
  expect(few.length).toBeLessThanOrEqual(8);
  expect(few).not.toContain("stroke");
  await page.getByTestId("add-section").click();
  await page.getByRole("menuitem", { name: "Stroke", exact: true }).click();
  expect(await sections()).toContain("stroke");
  await page.getByTestId("add-section").click();
  await page.getByRole("menuitemcheckbox", { name: "Always show everything" }).click();
  expect((await sections()).length).toBeGreaterThan(few.length + 4);
});

test("a finished piece opens moving, and hovering the real card in Preview lifts it", async ({ page }) => {
  await page.goto("/projects");
  await page.getByRole("button", { name: "Cards", exact: true }).click();
  await expect(page).toHaveURL(/\/editor\?projectId=/);
  await waitSaved(page);
  await row(page, "Studio card").click();
  await expect(look(page, "Slide up")).toHaveAttribute("aria-pressed", "true");
  const id = Object.values((await doc(page)).layers).find((l) => l.name === "Studio card")!.id;
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.waitForTimeout(1500); // the entrance is over
  const el = drawn(page, id);
  const rest = (await el.boundingBox())!;
  await page.mouse.move(rest.x + rest.width / 2, rest.y + rest.height / 2, { steps: 5 });
  await expect.poll(async () => rest.y - (await el.boundingBox())!.y, { timeout: 4000 }).toBeGreaterThan(3);
});

test("the exported page has the look, and nothing is left out", async ({ page }) => {
  await pick(page, "Get started");
  await look(page, "Pop").click();
  await when(page, "Always");
  await look(page, "Float").click();
  const site = await page.evaluate(() => (window as unknown as Win).__LL_EXPORT__.build({ target: "html", styling: "css" }));
  expect(site.warnings.filter((w) => w.includes("Get started"))).toEqual([]);
  expect(site.files.find((f) => f.path === "styles.css")!.text).toMatch(/animation: ll-motion-\d+ 0\.5s[^;]*, ll-motion-\d+ 3s linear 0\.5s infinite/);
});
