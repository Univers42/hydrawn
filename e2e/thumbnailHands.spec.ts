import { OPEN_CANVAS, openBoard, pickTool, rectangleElement, uploadedThumbnails } from "./board.ts";
import { expect, test } from "./fixtures.ts";
import { pageNow } from "./filmProbe.ts";

/**
 * The gallery's picture is not made under the person's hands
 * (`apps/web/src/lib/thumbnail/handsOn.ts`).
 *
 * The board opens with something on it and no stored picture, so one is due three seconds
 * later. The stroke is begun before that and kept up past it: one begun afterwards would
 * find the picture of so small a board already made, and no step to take with or without
 * the rule.
 */

/** Past the three seconds the picture is due after, with room for a step to be taken. */
const DRAWING_MS = 5_000;

test("no step of the gallery's picture is taken during a stroke, and it is made after", async ({
  page,
}) => {
  const board = await openBoard(page, "hands1", { scene: [rectangleElement("box", 500, 250)] });
  const opened = await pageNow(page);
  await page.evaluate(() => {
    const counted = window as unknown as { __steps: number };
    const engine = window.__drawEngine! as unknown as {
      thumbnailStep: (budgetMs: number) => unknown;
    };
    counted.__steps = 0;
    const step = engine.thumbnailStep.bind(engine);
    engine.thumbnailStep = (budgetMs) => {
      counted.__steps += 1;
      return step(budgetMs);
    };
  });
  const steps = () => page.evaluate(() => (window as unknown as { __steps: number }).__steps);

  await pickTool(page, "Draw");
  const from = { x: board.box.x + OPEN_CANVAS.left + 40, y: board.box.y + OPEN_CANVAS.top + 300 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  expect(uploadedThumbnails(page), "the picture was made before the stroke began").toHaveLength(0);
  for (let at = 0; (await pageNow(page)) - opened < DRAWING_MS; at += 1) {
    await page.mouse.move(from.x + (at % 100) * 4, from.y + (at % 7) * 10);
    await page.waitForTimeout(40);
  }
  expect(await steps()).toBe(0);
  await page.mouse.up();

  await expect.poll(steps, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => uploadedThumbnails(page).length, { timeout: 15_000 }).toBeGreaterThan(0);
});
