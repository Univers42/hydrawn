import type { Browser, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import {
  acceptInvite,
  camera,
  focusBoard,
  OPEN_CANVAS,
  pickTool,
  rectangleElement,
  relay,
  sceneElements,
  selection,
  type Board,
  type SceneElement,
  type SelectHandle,
} from "../board.ts";
import { drawingReady, openApp, shareLive } from "./drawing.ts";

/**
 * The order of a shared drawing's shapes, in its online copy.
 *
 * A z-order command changes no element, so the engine says only the order
 * (`docs/reference/zorder.md`), and a copy told of changed elements alone was never written:
 * whoever opened the link later, with nobody in the room, had the old order.
 */

/** The copy is written up to twenty seconds after an edit (`draw-chrome/onlineCopy.ts`). */
const WRITTEN = { timeout: 30_000 };

const TO_BACK = "Control+Shift+BracketLeft";
const TO_FRONT = "Control+Shift+BracketRight";

const copyLine = (page: Page) => page.getByLabel("Shared copy", { exact: true });

const stack = async (page: Page): Promise<string[]> =>
  (await sceneElements(page)).map(({ id }) => id);

/** Loads `elements`, bottom first, into the board. */
async function load(page: Page, elements: SceneElement[]): Promise<void> {
  await page.evaluate((elements) => {
    window.__drawEngine!.loadScene(
      JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
    );
  }, elements);
}

/** Selects `id` and presses `chord`, the command's own keys. */
async function restack(board: Board, id: string, chord: string): Promise<void> {
  await focusBoard(board);
  await board.page.evaluate((id) => {
    (window.__drawEngine as unknown as SelectHandle).select([id]);
  }, id);
  await board.page.keyboard.press(chord);
}

/** Three rectangles, each over a part of the one before. */
const OVERLAPPING = [
  rectangleElement("low", 0, 0),
  rectangleElement("middle", 30, 20),
  rectangleElement("top", 60, 40),
];

/** The writes of the drawing's copy that landed, from here on. */
function copyWrites(page: Page, slug: string): number[] {
  const landed: number[] = [];
  page.on("response", (response) => {
    if (response.request().method() !== "PUT") return;
    if (new URL(response.url()).pathname !== `/store/v1/drawings/${slug}`) return;
    landed.push(response.status());
  });
  return landed;
}

/** The stack someone finds at `link` with nobody in the room: what the copy holds. */
async function stackInCopy(browser: Browser, link: string): Promise<string[]> {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await theirs.routeWebSocket(/\/ws$/, relay().join);
  await theirs.goto(link);
  await drawingReady(theirs);
  const found = await stack(theirs);
  await context.close();
  return found;
}

test("a shape sent to the back is at the back for whoever opens the link later", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await page.routeWebSocket(/\/ws$/, relay().join);
  const { board, slug } = await openApp(page);
  await load(page, OVERLAPPING);
  const link = await shareLive(page);
  const writes = copyWrites(page, slug);

  await restack(board, "top", TO_BACK);
  expect(await stack(page)).toEqual(["top", "low", "middle"]);
  await expect(copyLine(page)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  const landed = [...writes];
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual(["top", "low", "middle"]);
  expect(landed, "it read as saved, and this is what had been written").toEqual([204]);
});

test("a shape drawn into a frame is under the frame's top for whoever opens it later", async ({
  page,
  browser,
}) => {
  test.setTimeout(90_000);
  await page.routeWebSocket(/\/ws$/, relay().join);
  const { board } = await openApp(page);
  const { x, y, scale } = await camera(page);
  const at = { x: (OPEN_CANVAS.left + 40 - x) / scale, y: (OPEN_CANVAS.top + 40 - y) / scale };
  await load(page, [
    {
      ...rectangleElement("frame", at.x, at.y),
      type: "frame",
      width: 400,
      height: 300,
      name: "Frame 1",
    } as SceneElement,
    rectangleElement("beside", at.x + 460, at.y + 40),
  ]);
  const link = await shareLive(page);

  await pickTool(page, "Rectangle");
  const from = { x: board.box.x + OPEN_CANVAS.left + 240, y: board.box.y + OPEN_CANVAS.top + 140 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 100, from.y + 80, { steps: 4 });
  await page.mouse.up();
  const [drawn] = await selection(page);
  expect(await stack(page)).toEqual([drawn, "frame", "beside"]);
  await expect(copyLine(page)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual([drawn, "frame", "beside"]);
});

/**
 * The stack ends as it was when the newcomer opened the link, so to a page that remembers only
 * the order it came in on there is nothing to write. The copy has the sharer's by then.
 */
test("a shape one person sends to the back and another brings back to the front", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const live = relay();
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board } = await openApp(page);
  await load(page, OVERLAPPING);
  const link = await shareLive(page);

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await theirs.routeWebSocket(/\/ws$/, live.join);
  await theirs.goto(link);
  const theirBoard = await drawingReady(theirs);
  await acceptInvite(theirs, "Newcomer");

  await restack(board, "top", TO_BACK);
  await expect.poll(() => stack(theirs)).toEqual(["top", "low", "middle"]);
  await expect(copyLine(page)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  await expect(copyLine(theirs), "a peer's order is not hers to write").toHaveText(
    "Shared copy saved",
  );

  // Let go of here, or it is held and not theirs to move; the command waits for that.
  await focusBoard(board);
  await expect
    .poll(async () => {
      await restack(theirBoard, "top", TO_FRONT);
      return stack(theirs);
    })
    .toEqual(["low", "middle", "top"]);
  await expect.poll(() => stack(page)).toEqual(["low", "middle", "top"]);
  await expect(copyLine(theirs)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(theirs)).toHaveText("Shared copy saved", WRITTEN);
  await context.close();
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual(["low", "middle", "top"]);
});
