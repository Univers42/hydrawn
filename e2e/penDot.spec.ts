import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { activeTool, inkArea, type Board } from "./board.ts";
import { SMALL_SCREENS, draw, drawThrough, nextFrame, shapeRows, strokesOf } from "./pen.ts";

/**
 * A tap is a dot (`docs/reference/drawing.md` › A tap is a dot), and a tap that only shut a
 * popover is not one (`closingPress.ts`). `ci_pen_dot.rs` has the disc and the document.
 */

const click = async (board: Board, x: number, y: number) => {
  await board.page.mouse.click(board.box.x + x, board.box.y + y);
  await nextFrame(board.page);
};

test("ten taps are ten dots, as wide as the pen, on the glass and in the file", async ({
  page,
}) => {
  const board = await draw(page);
  const field = page.getByLabel("Width, as a number");
  await field.fill("8");
  await field.press("Enter");
  // As fast as a hand can, two of them the halves of a double click.
  for (let i = 0; i < 10; i++) await click(board, 500 + 20 * i, 300);
  const dots = await strokesOf(page);
  expect(dots).toHaveLength(10);
  expect(await activeTool(page)).toBe("freedraw");
  for (let i = 0; i < 10; i++) {
    const [x, y] = [500 + 20 * i, 300];
    const area = await inkArea(page, { left: x - 8, right: x + 8, top: y - 8, bottom: y + 8 });
    expect(Math.abs(area / (Math.PI * 16) - 1), `dot ${i}: ${area}`).toBeLessThan(0.06);
  }
  const svg = await page.evaluate(() => window.__drawEngine!.exportSvg()!);
  expect(svg.match(/<circle [^>]*r="4"/g)).toHaveLength(10);
  await page.keyboard.press("ControlOrMeta+z");
  expect(await strokesOf(page), "one undo, one dot").toHaveLength(9);
});

test("on the laptop, a click that shuts the colour picker leaves nothing; the next leaves a dot", async ({
  page,
}) => {
  const board = await draw(page);
  await page
    .getByRole("button", { name: /^Stroke:|Stroke color|Stroke$/ })
    .last()
    .click();
  const picker = page.getByRole("dialog", { name: /Stroke/ });
  await expect(picker).toBeVisible();
  await click(board, 760, 300);
  await expect(picker).toBeHidden();
  expect(await strokesOf(page)).toHaveLength(0);
  await click(board, 760, 300);
  expect(await strokesOf(page)).toHaveLength(1);
});

test("a stroke that shuts the picker as it begins is a stroke", async ({ page }) => {
  const board = await draw(page);
  await page
    .getByRole("button", { name: /^Stroke:|Stroke color|Stroke$/ })
    .last()
    .click();
  await expect(page.getByRole("dialog", { name: /Stroke/ })).toBeVisible();
  await drawThrough(board, [
    [700, 300],
    [740, 300],
    [780, 310],
  ]);
  await expect(page.getByRole("dialog", { name: /Stroke/ })).toBeHidden();
  expect(await strokesOf(page)).toHaveLength(1);
});

test("a click that shuts the tool menu leaves nothing", async ({ page }) => {
  const board = await draw(page);
  await page.getByRole("button", { name: /More tools/ }).click();
  const menu = page.getByRole("menu", { name: /More tools/ });
  await expect(menu).toBeVisible();
  await click(board, 760, 500);
  await expect(menu).toBeHidden();
  expect(await strokesOf(page)).toHaveLength(0);
});

test("a click that only leaves a field or a slider leaves nothing; the next leaves a dot", async ({
  page,
}) => {
  const board = await draw(page);
  const field = page.getByLabel("Width, as a number");
  await field.fill("9");
  await click(board, 760, 300);
  await expect(field).not.toBeFocused();
  expect(await strokesOf(page), "done with the field").toHaveLength(0);
  await click(board, 760, 300);
  expect(
    (await strokesOf(page)).map((dot) => dot.strokeWidth),
    "what was typed",
  ).toEqual([9]);

  await page.getByRole("slider", { name: "Smoothing" }).click();
  await click(board, 860, 300);
  expect(await strokesOf(page), "done with the slider").toHaveLength(1);
  await click(board, 860, 300);
  expect(await strokesOf(page)).toHaveLength(2);
});

test("a press the system takes away is no dot", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium's protocol can cancel a touch");
  const board = await draw(page);
  const cdp = await page.context().newCDPSession(page);
  const at = { x: board.box.x + 760, y: board.box.y + 300 };
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
  await nextFrame(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await nextFrame(page);
  expect(await strokesOf(page)).toHaveLength(0);
  expect(await activeTool(page), "and the pen is still in hand").toBe("freedraw");
  await click(board, 760, 300);
  expect(await strokesOf(page)).toHaveLength(1);
});

for (const form of SMALL_SCREENS) {
  test.describe(form.name, () => {
    test.use(form.use);

    test("a tap that shuts the rows leaves nothing, and the next one leaves a dot", async ({
      page,
    }) => {
      const board = await draw(page);
      await form.opener(page).tap();
      const rows = shapeRows(page);
      await expect(rows).toBeVisible();
      const tap = async (page: Page) => {
        await page.touchscreen.tap(board.box.x + 300, board.box.y + 200);
        await nextFrame(page);
      };
      await tap(page);
      await expect(rows).toBeHidden();
      expect(await strokesOf(page)).toHaveLength(0);
      await tap(page);
      expect(await strokesOf(page)).toHaveLength(1);
      // Large enough to pick with a finger that misses it by a few pixels.
      await page.evaluate(() => {
        (window.__drawEngine as unknown as { setTool(tool: string): void }).setTool("select");
      });
      await page.touchscreen.tap(board.box.x + 306, board.box.y + 204);
      expect(await page.evaluate(() => window.__drawEngine!.getSelection())).toHaveLength(1);
    });
  });
}
