import { expect, test } from "./fixtures.ts";
import { sceneElements, selection } from "./board.ts";
import {
  SMALL_SCREENS,
  draw,
  drawThrough,
  keysToBoard,
  level,
  sceneFrame,
  shapeRows,
  strokesOf,
  widthAt,
} from "./pen.ts";

/**
 * The Width row: S, M and L, a number, a slider, and always the words that say what the
 * number counts (`docs/reference/drawing.md` › The pen's rows).
 *
 * The engine proves the arithmetic (`ci_pen_width.rs`, `ci_dynamic_size.rs`). What is held
 * here is what only a page shows: what is typed is what is on the glass, a drag is one step
 * of undo, and the board has the keys back.
 */

const FIELD = "Width, as a number";

test("a typed width is the width on the glass, and the next key is the board's", async ({
  page,
}) => {
  const board = await draw(page);
  await expect(page.getByText("Width — 2 px on screen", { exact: true })).toBeVisible();
  const field = page.getByLabel(FIELD);
  await field.fill("7,4");
  await field.press("Enter");
  await expect(page.getByText("Width — 7.4 px on screen", { exact: true })).toBeVisible();
  await expect(field).toHaveValue("7.4");
  await drawThrough(board, level(500, 300, 160));
  expect((await strokesOf(page))[0]!.strokeWidth).toBe(7.4);
  for (const x of [510, 580, 650]) {
    expect(Math.abs((await widthAt(page, x, 300)) - 7.4), `at ${x}`).toBeLessThan(0.3);
  }
  // The keys went back with Enter: a chord is the board's.
  await field.fill("3");
  await field.press("Enter");
  await expect(field).not.toBeFocused();
  await page.keyboard.press("ControlOrMeta+a");
  expect(await selection(page)).toHaveLength(1);
});

test("out of range is the nearest it takes, no number is none, and the arrows step", async ({
  page,
}) => {
  await draw(page);
  const field = page.getByLabel(FIELD);
  for (const [typed, kept] of [
    ["500", "100"],
    ["0.1", "0.5"],
    ["wide", "0.5"],
    ["2.4", "2.4"],
  ]) {
    await field.fill(typed!);
    await field.press("Enter");
    await expect(field, typed).toHaveValue(kept!);
  }
  await field.press("ArrowUp");
  await expect(field).toHaveValue("2.9");
  await field.press("ArrowDown");
  await field.press("ArrowDown");
  await expect(field).toHaveValue("1.9");
  // Escape gives back the width it had when she came to it.
  await field.press("Escape");
  await expect(page.getByText("Width — 2.4 px on screen", { exact: true })).toBeVisible();
});

test("the slider shows the width as it is dragged and is one step of undo", async ({ page }) => {
  const board = await draw(page);
  await drawThrough(board, level(500, 300, 160));
  await keysToBoard(page);
  await page.keyboard.press("ControlOrMeta+a");
  const slider = page.getByRole("slider", { name: "Width", exact: true });
  await expect(slider).toHaveValue("2");
  const at = (await slider.boundingBox())!;
  await page.mouse.move(at.x + at.width * 0.1, at.y + at.height / 2);
  await page.mouse.down();
  for (const share of [0.3, 0.5, 0.7]) {
    await page.mouse.move(at.x + at.width * share, at.y + at.height / 2);
  }
  const previewed = (await strokesOf(page))[0]!.strokeWidth!;
  expect(previewed, "seen before it is let go").toBeGreaterThan(10);
  await page.mouse.up();
  expect((await strokesOf(page))[0]!.strokeWidth).toBe(previewed);
  await keysToBoard(page);
  await page.keyboard.press("ControlOrMeta+z");
  expect((await strokesOf(page))[0]!.strokeWidth, "one undo").toBe(2);
  const sizes = page.getByRole("group", { name: "Stroke width" });
  await sizes.getByRole("button", { name: "L", exact: true }).click();
  expect((await strokesOf(page))[0]!.strokeWidth).toBe(4);
});

test("in a scene the number is pixels of the video, at any zoom, and the words say so", async ({
  page,
}) => {
  // 270 high: a quarter of the 1,080 the video's picture is.
  const board = await draw(page, [sceneFrame(500, 220, 480, 270)]);
  const field = page.getByLabel(FIELD);
  await field.fill("8");
  await field.press("Enter");
  await drawThrough(board, level(560, 300, 160));
  await expect(page.getByText("Width — 8 px in the video", { exact: true })).toBeVisible();
  // Closer in, for a detail: the same line in the film.
  await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 3));
  await drawThrough(board, level(560, 420, 160));
  const strokes = await strokesOf(page);
  expect(strokes.map((stroke) => stroke.strokeWidth)).toEqual([2, 2]);
  expect(strokes.map((stroke) => stroke.frameId)).toEqual(["scene", "scene"]);

  // On the board, beside it, it is pixels of the screen again.
  await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 1 / 3));
  await drawThrough(board, level(560, 560, 160));
  await expect(page.getByText("Width — 8 px on screen", { exact: true })).toBeVisible();
  expect((await strokesOf(page)).at(-1)!.strokeWidth).toBe(8);
});

test("S, M and L are three times as wide in a scene, and are pressed by name", async ({ page }) => {
  const board = await draw(page, [sceneFrame(500, 220, 480, 270)]);
  const sizes = page.getByRole("group", { name: "Stroke width" });
  const pressed = (name: string) => sizes.getByRole("button", { name, exact: true });
  await drawThrough(board, level(560, 300, 160));
  await expect(page.getByText("Width — 6 px in the video", { exact: true })).toBeVisible();
  await expect(pressed("M")).toHaveAttribute("aria-pressed", "true");
  await pressed("L").click();
  await expect(page.getByText("Width — 12 px in the video", { exact: true })).toBeVisible();
  await drawThrough(board, level(560, 400, 160));
  // Beside it, the same button is the board's own.
  await drawThrough(board, level(560, 560, 160));
  await expect(page.getByText("Width — 4 px on screen", { exact: true })).toBeVisible();
  await expect(pressed("L")).toHaveAttribute("aria-pressed", "true");
  // A quarter of the video's picture: 6 and 12 of its pixels are 1.5 and 3 here.
  expect((await strokesOf(page)).map((stroke) => stroke.strokeWidth)).toEqual([1.5, 3, 4]);
});

test("with dynamic size off, the words are the board's", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("drawnosaurus:dynamic-size", "false"));
  await draw(page);
  await expect(page.getByText("Width — 2 on the board", { exact: true })).toBeVisible();
});

test("things of several widths show none, and take one together", async ({ page }) => {
  const board = await draw(page);
  await drawThrough(board, level(500, 300, 80));
  await page
    .getByRole("group", { name: "Stroke width" })
    .getByRole("button", { name: "L", exact: true })
    .click();
  await drawThrough(board, level(500, 360, 80));
  await keysToBoard(page);
  await page.keyboard.press("ControlOrMeta+a");
  await expect(page.getByText("Width — mixed", { exact: true })).toBeVisible();
  const field = page.getByLabel(FIELD);
  await expect(field).toHaveValue("");
  await field.fill("6");
  await field.press("Enter");
  expect((await sceneElements(page)).map((element) => element.strokeWidth)).toEqual([6, 6]);
});

for (const form of SMALL_SCREENS) {
  test.describe(form.name, () => {
    test.use(form.use);

    test("has the number with S, M and L", async ({ page }) => {
      await draw(page);
      await form.opener(page).tap();
      const rows = shapeRows(page);
      const field = rows.getByLabel(FIELD);
      await field.tap();
      await field.fill("5,5");
      await field.press("Enter");
      await expect(rows.getByText("Width — 5.5 px on screen", { exact: true })).toBeVisible();
      await rows.getByRole("button", { name: "M", exact: true }).tap();
      await expect(field).toHaveValue("2");
      // A phone's sheet has no room for the slider.
      await expect(rows.getByRole("slider", { name: "Width", exact: true })).toHaveCount(
        form.name === "a phone" ? 0 : 1,
      );
    });
  });
}
