import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";

/**
 * Turning a text by a number (`docs/reference/text.md` › Turning): the row "Angle" of the
 * panel, the oracle's own field (`Stats/Angle.tsx@1118751f:29-103`).
 */

const TITLE = {
  ...rectangleElement("title", 0, 0),
  type: "text",
  text: "Wide open water",
  originalText: "Wide open water",
  fontSize: 40,
  fontFamily: 6,
  width: 300,
  height: 50,
} as unknown as SceneElement;

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const angleField = (page: Page) => panel(page).getByLabel("Angle, in degrees");

const degrees = async (page: Page, id = "title") => {
  const found = (await sceneElements(page)).find((element) => element.id === id)!;
  return Math.round((((found.angle ?? 0) * 180) / Math.PI) * 100) / 100;
};

async function open(page: Page, scene: SceneElement[] = [TITLE], ids = ["title"]) {
  const board = await openBoard(page, "text-angle", { scene });
  await page.evaluate((held) => {
    const engine = window.__drawEngine!;
    engine.panBy(640 - engine.camera.x, 380 - engine.camera.y);
    engine.select(held);
  }, ids);
  return board;
}

test("an angle typed in the panel turns the text", async ({ page }) => {
  await open(page);
  await page.evaluate(() => document.fonts.load("40px Nunito"));
  await expect(panel(page).getByText("Angle — 0°", { exact: true })).toBeVisible();
  const [before] = await sceneElements(page);

  // Turned about its middle by twelve degrees, its left end is thirty units higher: above
  // the box it had, where there was nothing.
  const above = { left: 645, top: 345, right: 700, bottom: 374 };
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await expect.poll(() => regionInk(page, above)).toBe(0);
  await page.evaluate(() => window.__drawEngine!.select(["title"]));

  await angleField(page).fill("12");
  await angleField(page).press("Enter");
  expect(await degrees(page)).toBe(12);
  await expect(panel(page).getByText("Angle — 12°", { exact: true })).toBeVisible();
  const [after] = await sceneElements(page);
  expect(after!.width, "the box is as it was").toBeCloseTo(before!.width, 9);
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await expect.poll(() => regionInk(page, above), "the ink left its box").toBeGreaterThan(0.01);

  await page.getByRole("application").focus();
  await page.keyboard.press("Control+z");
  expect(await degrees(page), "one step").toBe(0);
});

test("the arrow keys step it by one, and by fifteens with Shift", async ({ page }) => {
  await open(page);
  const field = angleField(page);
  await field.click();
  await field.press("ArrowUp");
  await field.press("ArrowUp");
  expect(await degrees(page)).toBe(2);
  await field.press("Shift+ArrowUp");
  expect(await degrees(page)).toBe(15);
  await field.press("Shift+ArrowUp");
  expect(await degrees(page)).toBe(30);
  await field.press("Shift+ArrowDown");
  await field.press("ArrowDown");
  expect(await degrees(page)).toBe(14);
  await expect(field, "and the field keeps the keys meanwhile").toBeFocused();
  await expect(field).toHaveValue("14");
});

test("there is a row for one thing that turns, and for nothing else", async ({ page }) => {
  const frame = {
    ...rectangleElement("frame", -300, 0),
    type: "frame",
    name: "One",
  } as SceneElement;
  await open(page, [TITLE, frame, rectangleElement("box", 0, 120)], ["box"]);
  await expect(angleField(page)).toBeVisible();
  for (const ids of [["frame"], ["title", "box"]]) {
    await page.evaluate((held) => window.__drawEngine!.select(held), ids);
    await expect.poll(async () => (await selection(page)).length).toBe(ids.length);
    await expect(angleField(page), ids.join()).toHaveCount(0);
  }
});

// It passed before there was a field, and says so: the handle was there all along, and this
// is so the next person does not have to ask.
test("the handle above a text turns it too, by hand", async ({ page }) => {
  const { box } = await open(page);
  const [title] = await sceneElements(page);
  const middle = { x: box.x + 640 + title!.width / 2, y: box.y + 380 + title!.height / 2 };
  // 26 above the row its corner handles are in, which is 8 outside the box
  // (`selection/handles.rs` › `HandleLayout::screen`).
  const handle = { x: middle.x, y: box.y + 380 - 34 };
  await page.mouse.move(handle.x, handle.y);
  await page.mouse.down();
  // A quarter of a turn, to the right of its middle.
  await page.mouse.move(middle.x + 60, middle.y - 40, { steps: 4 });
  await page.mouse.move(middle.x + 80, middle.y, { steps: 4 });
  await page.mouse.up();
  expect(await degrees(page)).toBeCloseTo(90, 0);
  await expect(angleField(page)).toHaveValue(/^(89|90|91)(\.\d+)?$/);
});
