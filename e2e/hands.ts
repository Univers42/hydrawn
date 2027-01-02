import { expect, type Page } from "@playwright/test";
import { activeTool, sceneElements, type Board } from "./board.ts";

/**
 * A hand on glass, for the two small screens (`mobile.spec.ts`, `tablet.spec.ts`): what two
 * fingers and a finger at rest may do to the tool in hand, which is nothing
 * (`docs/reference/mobile.md` › "The touch").
 *
 * Through CDP, the only way to hold two fingers down: the page sees the pointer events, and
 * the compatibility clicks, a real finger makes.
 */
type Point = { x: number; y: number };

export async function fingers(page: Page) {
  const session = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", points: Point[]) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map((at, id) => ({ x: Math.round(at.x), y: Math.round(at.y), id })),
    });
  return {
    down: (...points: Point[]) => send("touchStart", points),
    move: (...points: Point[]) => send("touchMove", points),
    up: () => send("touchEnd", []),
  };
}

const openPoint = (board: Board): Point => ({
  x: board.box.x + board.box.width / 2,
  y: board.box.y + board.box.height / 2 - 60,
});

const drawn = async (page: Page) =>
  (await sceneElements(page)).filter((element) => !element.isDeleted);

const at = (from: Point, dx: number, dy: number): Point => ({ x: from.x + dx, y: from.y + dy });

/** One finger down, along and up. */
async function stroke(page: Page, from: Point): Promise<void> {
  const hand = await fingers(page);
  await hand.down(from);
  for (let step = 1; step <= 6; step += 1) await hand.move(at(from, step * 12, step * 8));
  await hand.up();
}

/** A stroke begun, a second finger, and the two of them spread: `tool` is still in hand. */
export async function aPinchLeavesTheTool(page: Page, board: Board, tool: string): Promise<void> {
  await page.evaluate((name) => window.__drawEngine!.setTool(name), tool);
  const from = openPoint(board);
  const zoom = () => page.evaluate(() => window.__drawEngine!.camera.scale);
  const before = await zoom();
  const hand = await fingers(page);
  await hand.down(from);
  await hand.move(at(from, 6, 6));
  await hand.move(at(from, 14, 10));
  await hand.down(at(from, 14, 10), at(from, 80, 10));
  for (let step = 1; step <= 4; step += 1) {
    await hand.move(at(from, 14 - step * 10, 10), at(from, 80 + step * 10, 10));
  }
  await hand.up();
  expect(await zoom(), "the two fingers zoomed").toBeGreaterThan(before);
  expect(await drawn(page), `${tool}: the stroke just begun is dropped`).toEqual([]);
  expect(await activeTool(page), `${tool} is still in hand`).toBe(tool);

  await stroke(page, from);
  expect((await drawn(page)).map((element) => element.type)).toEqual([tool]);
  await page.evaluate(() => window.__drawEngine!.undo());
  expect(await drawn(page)).toEqual([]);
}

/**
 * Two fingers land, at `first` and at `second`, and come a third of the way together: a pinch
 * that leaves neither finger anywhere it was not already between.
 *
 * `creeps`: the first is alone on the glass for 140 ms and slides 6 px along and 3 down before
 * the second lands, a finger not yet still: the gesture a drag was first seen kept by (made
 * fingers, in Android's Chrome, 2027-01-02). The waits are a frame and more each, so the
 * board has made every move the finger has.
 */
export async function pinchBetween(
  page: Page,
  first: Point,
  second: Point,
  creeps = false,
): Promise<void> {
  const hand = await fingers(page);
  let from = first;
  if (creeps) {
    await hand.down(first);
    await page.waitForTimeout(50);
    await hand.move(at(first, 3, 2));
    await page.waitForTimeout(45);
    from = at(first, 6, 3);
    await hand.move(from);
    await page.waitForTimeout(45);
  }
  await hand.down(from, second);
  const sixth = { x: (second.x - from.x) / 6, y: (second.y - from.y) / 6 };
  for (let step = 1; step <= 4; step += 1) {
    const by = step / 4;
    await hand.move(at(from, sixth.x * by, sixth.y * by), at(second, -sixth.x * by, -sixth.y * by));
  }
  await hand.up();
}

/** A finger that rests before it draws: no menu, and the line from where it rested. */
export async function aSlowStartIsAStroke(page: Page, board: Board): Promise<void> {
  await page.evaluate(() => window.__drawEngine!.setTool("freedraw"));
  const from = openPoint(board);
  const hand = await fingers(page);
  await hand.down(from);
  await page.waitForTimeout(800);
  await expect(page.getByRole("menu", { name: "Canvas menu" })).toHaveCount(0);
  for (let step = 1; step <= 6; step += 1) await hand.move(at(from, step * 12, step * 8));
  await hand.up();
  const [line, ...others] = await drawn(page);
  expect(others).toEqual([]);
  expect(line?.type).toBe("freedraw");
  expect(line!.width, "all of it, from where the finger rested").toBeGreaterThan(60);
  expect(await activeTool(page)).toBe("freedraw");
}

/** With Select a long press opens the menu, and one tap beside it shuts it. */
export async function oneTapShutsTheMenu(page: Page, board: Board): Promise<void> {
  await page.evaluate(() => window.__drawEngine!.setTool("select"));
  const from = openPoint(board);
  const menu = page.getByRole("menu", { name: "Canvas menu" });
  const hand = await fingers(page);
  await hand.down(from);
  await expect(menu).toBeVisible();
  // The finger slides before it lifts, so its lift makes no click.
  await hand.move(at(from, 20, 20));
  await hand.move(at(from, 40, 40));
  await hand.up();
  await expect(menu).toBeVisible();
  const box = (await menu.boundingBox())!;
  const beside = { x: Math.max(6, box.x - 20), y: box.y + 4 };
  await hand.down(beside);
  await hand.up();
  await expect(menu, "one tap").toHaveCount(0);
}
