/**
 * Links between pages in the new editor, set and followed with the mouse: the Link section sends a layer to another page
 * and sets how that page is entered; in Preview a click goes there, the two pages move together, and leaving Preview goes
 * back to the page it began on. Nothing is recorded as an edit by looking around.
 */
import { test, expect, type Page } from "@playwright/test";
import { chooseOption, openBlankEditor, pickShape } from "./support/editor";

test.use({ viewport: { width: 1600, height: 1000 } });

const stage = (page: Page) => page.locator('[data-testid="stage-page"]');
const shownPage = (page: Page) => stage(page).evaluate((el) => el.querySelector("[data-archetype][data-element-id]")?.getAttribute("data-element-id"));
const copies = (page: Page) => page.locator("[data-page-transition]");

/** Draws a shape over part of the canvas (fractions of the artboard). Returns its place on screen. */
async function draw(page: Page, shape: string, x: number, y: number, w: number, h: number) {
  const layers = stage(page).locator("[data-archetype][data-element-id]");
  const before = await layers.count();
  await pickShape(page, shape);
  const board = (await page.locator("[data-stage=artboard]").boundingBox())!;
  const at = { x: board.x + board.width * x, y: board.y + board.height * y, w: board.width * w, h: board.height * h };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + at.w, at.y + at.h, { steps: 6 });
  await page.mouse.up();
  await expect(layers).toHaveCount(before + 1);
  return { x: at.x + at.w / 2, y: at.y + at.h / 2 };
}

async function openPage(page: Page, name: string) {
  await page.getByTestId("pages-trigger").click();
  await page.getByTestId("page-row").filter({ hasText: name }).click();
  await expect(page.getByTestId("pages-trigger")).toContainText(name);
  await expect(page.getByTestId("pages-popover")).toHaveCount(0);
}

/** Two pages, Home with a box and Details with an ellipse; the box links to Details, entered with Push in one second. */
async function twoLinkedPages(page: Page) {
  await openBlankEditor(page);
  const box = await draw(page, "Rectangle", 0.1, 0.2, 0.3, 0.2);
  const home = await shownPage(page);
  await page.getByTestId("pages-trigger").click();
  await page.getByTestId("pages-add").click();
  await page.getByTestId("page-rename").fill("Details");
  await page.getByTestId("page-rename").press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("pages-popover")).toHaveCount(0);
  await openPage(page, "Details");
  await expect.poll(() => shownPage(page)).not.toBe(home);
  const dot = await draw(page, "Ellipse", 0.6, 0.5, 0.2, 0.2);
  const details = await shownPage(page);

  await openPage(page, "Home");
  await expect.poll(() => shownPage(page)).toBe(home);
  await page.mouse.click(box.x, box.y);
  await chooseOption(page, "What a click does", "Go to a page");
  await chooseOption(page, "Page to go to", "Details");
  await chooseOption(page, "How this page is entered", "Push");
  const time = page.getByLabel("Page transition time");
  await time.fill("1");
  await time.press("Enter");
  return { home, details, box, dot };
}

test("a layer links to a page, and Preview goes there with that page's transition, then back where it began", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const { home, details, box } = await twoLinkedPages(page);

  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.mouse.click(box.x, box.y);
  await expect(copies(page), "the old page leaves beside the new one").toHaveCount(1);
  expect(await shownPage(page)).toBe(details);
  // both pages are moving, one page width apart
  const gap = await page.evaluate(() => {
    const left = (el: Element | null | undefined) => el?.getBoundingClientRect().left ?? NaN;
    const now = document.querySelector('[data-testid="stage-page"] [data-archetype]');
    const old = document.querySelector("[data-page-transition]")?.firstElementChild;
    return { between: (left(now) - left(old)) / now!.getBoundingClientRect().width, shift: left(now) };
  });
  expect(gap.between).toBeCloseTo(1, 1);
  await expect(copies(page), "the copy is gone when it ends").toHaveCount(0);
  expect(await shownPage(page)).toBe(details);

  // Esc leaves Preview, as its banner says, even with a layer selected (Select None used to take the key first)
  await page.keyboard.press("Escape");
  await expect(page.getByRole("status", { name: "Preview mode active" })).toHaveCount(0);
  await expect.poll(() => shownPage(page), "leaving Preview returns to the page it began on").toBe(home);
  expect(errors).toEqual([]);
});

test("in Design a click on a linked layer only selects it", async ({ page }) => {
  const { home, box } = await twoLinkedPages(page);
  await page.mouse.click(box.x, box.y);
  await page.waitForTimeout(300);
  expect(await shownPage(page)).toBe(home);
});
