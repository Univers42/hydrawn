import type { Page } from "@playwright/test";
import { OPEN_CANVAS, openBoard, pickTool, rectangleElement, uploadedThumbnails } from "./board.ts";
import { expect, test } from "./fixtures.ts";
import { pageNow } from "./filmProbe.ts";

/**
 * The gallery's picture is not made under the person's hands
 * (`apps/web/src/lib/thumbnail/handsOn.ts`): it is not begun, and one that was begun before
 * they came back waits for them. And one that waits is still made when the board is left.
 *
 * The board opens with something on it and no stored picture, so one is due three seconds
 * later. So small a board's is made in a step or two: the tests about one that was begun have
 * the engine say "not yet" until they let it finish, which is what a heavy board says.
 */

/** Past the three seconds the picture is due after, with room for a step to be taken. */
const DRAWING_MS = 5_000;

type Watched = {
  __steps: number;
  /** While true no step finishes the picture. */
  __unfinished: boolean;
};

const openWithPictureDue = async (page: Page, { unfinished }: { unfinished: boolean }) => {
  const board = await openBoard(page, "hands1", { scene: [rectangleElement("box", 500, 250)] });
  await page.evaluate((unfinished) => {
    const watched = window as unknown as Watched;
    const engine = window.__drawEngine! as unknown as {
      thumbnailStep: (budgetMs: number) => unknown;
    };
    watched.__steps = 0;
    watched.__unfinished = unfinished;
    const step = engine.thumbnailStep.bind(engine);
    engine.thumbnailStep = (budgetMs) => {
      watched.__steps += 1;
      return watched.__unfinished ? null : step(budgetMs);
    };
  }, unfinished);
  const from = { x: board.box.x + OPEN_CANVAS.left + 40, y: board.box.y + OPEN_CANVAS.top + 300 };
  /** Moves without half a second's pause for `ms`. */
  const moveFor = async (ms: number) => {
    const until = (await pageNow(page)) + ms;
    for (let at = 0; (await pageNow(page)) < until; at += 1) {
      await page.mouse.move(from.x + (at % 100) * 4, from.y + (at % 7) * 10);
      await page.waitForTimeout(40);
    }
  };
  return { from, moveFor, steps: () => page.evaluate(() => (window as never as Watched).__steps) };
};

test("no step of the gallery's picture is taken during a stroke, and it is made after", async ({
  page,
}) => {
  const { from, moveFor, steps } = await openWithPictureDue(page, { unfinished: false });
  await pickTool(page, "Draw");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  expect(uploadedThumbnails(page), "the picture was made before the stroke began").toHaveLength(0);
  await moveFor(DRAWING_MS);
  expect(await steps()).toBe(0);
  await page.mouse.up();

  await expect.poll(steps, { timeout: 15_000 }).toBeGreaterThan(0);
  await expect.poll(() => uploadedThumbnails(page).length, { timeout: 15_000 }).toBeGreaterThan(0);
});

test("a picture that was begun waits for the stroke, unless the tab is hidden", async ({
  page,
}) => {
  const { from, moveFor, steps } = await openWithPictureDue(page, { unfinished: true });
  await pickTool(page, "Draw");
  await expect.poll(steps, { message: "begun", timeout: 15_000 }).toBeGreaterThan(0);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const begun = await steps();
  await moveFor(2_000);
  expect(await steps(), "steps taken between the points of the stroke").toBe(begun);

  // What a hidden tab answers; the page is not told (`visibilitychange`), so that it is the
  // same picture that goes on and not one asked for at once.
  await page.evaluate(() =>
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true }),
  );
  await moveFor(1_500);
  expect(await steps(), "a hidden tab has no hands on it").toBeGreaterThan(begun);
  await page.evaluate(() => Reflect.deleteProperty(document, "hidden"));

  await page.mouse.move(from.x, from.y);
  const held = await steps();
  await moveFor(1_000);
  expect(await steps(), "in sight again").toBe(held);
  await page.mouse.up();
  await expect.poll(steps, { message: "after the stroke", timeout: 15_000 }).toBeGreaterThan(held);
  expect(uploadedThumbnails(page)).toHaveLength(0);
  await page.evaluate(() => ((window as unknown as Watched).__unfinished = false));
  await expect.poll(() => uploadedThumbnails(page).length, { timeout: 15_000 }).toBeGreaterThan(0);
});

test("a picture that was begun and waits for the hands is made when the board is left", async ({
  page,
}) => {
  const { moveFor, steps } = await openWithPictureDue(page, { unfinished: true });
  await expect.poll(steps, { message: "begun", timeout: 15_000 }).toBeGreaterThan(0);
  await moveFor(1_000);
  expect(uploadedThumbnails(page)).toHaveLength(0);

  await page.route(/\/v1\/boards(\?.*)?$/, (route) =>
    route.fulfill({ json: { boards: [], nextCursor: null } }),
  );
  // Nothing was edited since the picture was begun: only its never having been sent says
  // that the stored one is out of date.
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "My drawings" }).click();
  await expect(page).toHaveURL(/\/gallery$/);
  await expect.poll(() => uploadedThumbnails(page).length).toBe(1);
});
