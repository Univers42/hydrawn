import type { Browser, Page, WebSocketRoute } from "@playwright/test";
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

/** Someone opens `link` and is in the room with whoever `live` holds. */
async function joins(browser: Browser, link: string, live: ReturnType<typeof relay>) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await theirs.routeWebSocket(/\/ws$/, live.join);
  await theirs.goto(link);
  const theirBoard = await drawingReady(theirs);
  await acceptInvite(theirs, "Newcomer");
  return { context, theirs, theirBoard };
}

/** Draws a rectangle of 100 by 80 on the canvas, its corner at `x`, `y` of the open part. */
async function draw({ page, box }: Board, x: number, y: number): Promise<void> {
  await pickTool(page, "Rectangle");
  const from = { x: box.x + OPEN_CANVAS.left + x, y: box.y + OPEN_CANVAS.top + y };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 100, from.y + 80, { steps: 4 });
  await page.mouse.up();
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

  await draw(board, 240, 140);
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
  const { context, theirs, theirBoard } = await joins(browser, link, live);

  await restack(board, "top", TO_BACK);
  await expect.poll(() => stack(theirs)).toEqual(["top", "low", "middle"]);
  await expect(copyLine(page)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  await expect(copyLine(theirs), "a peer's order is not hers to write").toHaveText(
    "Shared copy saved",
  );

  // Without this the last line would hold for a copy that never took either order.
  expect(await stackInCopy(browser, link)).toEqual(["top", "low", "middle"]);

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

/**
 * The copy has the newcomer's shapes from the newcomer, in the order they were drawn in, and
 * the sharer's page has never written them: her order is all there is to send.
 */
test("shapes one person draws and another restacks", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const live = relay();
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board } = await openApp(page);
  await load(page, [rectangleElement("low", 0, 0)]);
  const link = await shareLive(page);
  const { context, theirs, theirBoard } = await joins(browser, link, live);

  await draw(theirBoard, 240, 140);
  const [first] = await selection(theirs);
  await draw(theirBoard, 280, 180);
  const [second] = await selection(theirs);
  await expect.poll(() => stack(page)).toEqual(["low", first, second]);
  await expect(copyLine(theirs)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(theirs)).toHaveText("Shared copy saved", WRITTEN);
  expect(await stackInCopy(browser, link)).toEqual(["low", first, second]);

  // Let go of there, or it is held and not hers to move; the command waits for that.
  await focusBoard(theirBoard);
  await theirs.keyboard.press("Escape");
  await expect
    .poll(async () => {
      await restack(board, first!, TO_FRONT);
      return stack(page);
    })
    .toEqual(["low", second, first]);
  await expect.poll(() => stack(theirs)).toEqual(["low", second, first]);
  await expect(copyLine(page)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  await context.close();
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual(["low", second, first]);
});

/**
 * She goes on drawing while the first copy is written, and the first save after it does not get
 * through. By the time one does, the copy has what the newcomer drew over her shape, and a save
 * that says only what is new puts hers on top (`Board.svelte` › `writeFirstCopy`).
 */
test("a shape drawn while the first copy is written stays under one drawn over it since", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const live = relay();
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board, slug } = await openApp(page);
  await load(page, [rectangleElement("low", 0, 0)]);

  // The first write waits until she has drawn; what follows it fails until `online`.
  let writes = 0;
  let online = false;
  let refused = 0;
  let release = (): void => {};
  const drawnMeanwhile = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/store/v1/drawings/${slug}`, async (route) => {
    if (route.request().method() !== "PUT") return route.continue();
    writes += 1;
    if (writes === 1) await drawnMeanwhile;
    else if (!online) {
      refused += 1;
      return route.abort();
    }
    return route.continue();
  });

  await page.getByRole("button", { name: "Share & collaborate" }).click();
  await page.getByRole("button", { name: "Share live" }).click();
  await expect.poll(() => writes).toBe(1);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await draw(board, 240, 140);
  const [mine] = await selection(page);
  expect(await stack(page)).toEqual(["low", mine]);
  release();
  await expect(page).toHaveURL(/#room=/);
  const link = page.url();

  // Somebody joining has her save at once, and that save fails.
  const { context, theirs, theirBoard } = await joins(browser, link, live);
  await expect.poll(() => stack(theirs)).toEqual(["low", mine]);
  await expect.poll(() => refused).toBeGreaterThan(0);
  await draw(theirBoard, 280, 180);
  const [over] = await selection(theirs);
  await expect.poll(() => stack(page)).toEqual(["low", mine, over]);
  await expect(copyLine(theirs)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(theirs)).toHaveText("Shared copy saved", WRITTEN);
  expect(await stackInCopy(browser, link), "hers is not in it yet").toEqual(["low", over]);

  online = true;
  // A retry waits up to thirty seconds.
  await expect(copyLine(page)).toHaveText("Shared copy saved", { timeout: 45_000 });
  await context.close();
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual(["low", mine, over]);
});

/**
 * No fault in this one: two people draw within one interval, and the page whose edits began
 * first saves first. Hers is held until then, which that order alone makes sure of.
 */
test("a shape one person draws stays under one another drew over it and saved first", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const live = relay();
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board, slug } = await openApp(page);
  await load(page, [rectangleElement("low", 0, 0)]);
  const link = await shareLive(page);
  const { context, theirs, theirBoard } = await joins(browser, link, live);

  let release = (): void => {};
  const theirsLanded = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/store/v1/drawings/${slug}`, async (route) => {
    if (route.request().method() === "PUT") await theirsLanded;
    return route.continue();
  });

  await draw(theirBoard, 200, 100);
  const [first] = await selection(theirs);
  await expect.poll(() => stack(page)).toEqual(["low", first]);
  await draw(board, 240, 140);
  const [mine] = await selection(page);
  await expect.poll(() => stack(theirs)).toEqual(["low", first, mine]);
  await draw(theirBoard, 280, 180);
  const [over] = await selection(theirs);
  await expect.poll(() => stack(page)).toEqual(["low", first, mine, over]);

  await expect(copyLine(theirs)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(theirs)).toHaveText("Shared copy saved", WRITTEN);
  await expect(copyLine(page)).not.toHaveText("Shared copy saved");
  release();
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  expect(await stack(page)).toEqual(["low", first, mine, over]);
  expect(await stack(theirs)).toEqual(["low", first, mine, over]);
  await context.close();
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual(["low", first, mine, over]);
});

/**
 * What the copy says of a shape drawn while a link was down is not where it is: she reads it on
 * top of her screen, over what she drew meanwhile, though the newcomer has it at the very back.
 */
test("a shape drawn while the link is down is not under a backdrop put at the back since", async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const live = relay();
  const sockets: WebSocketRoute[] = [];
  let down = false;
  await page.routeWebSocket(/\/ws$/, (socket) => {
    if (down) return void socket.close();
    sockets.push(socket);
    live.join(socket);
  });
  const { board } = await openApp(page);
  await load(page, [rectangleElement("low", 0, 0), rectangleElement("top", 30, 20)]);
  const link = await shareLive(page);
  const { context, theirs, theirBoard } = await joins(browser, link, live);

  down = true;
  for (const socket of sockets) await socket.close();
  await draw(theirBoard, 200, 100);
  const [backdrop] = await selection(theirs);
  await restack(theirBoard, backdrop!, TO_BACK);
  await expect.poll(() => stack(theirs)).toEqual([backdrop, "low", "top"]);
  await expect(copyLine(theirs)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(theirs)).toHaveText("Shared copy saved", WRITTEN);
  expect(await stack(page), "her link is down").toEqual(["low", "top"]);

  await draw(board, 240, 140);
  const [mine] = await selection(page);
  down = false;
  // The browser says its network is back, and the page need not wait out its next try.
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect.poll(() => stack(page)).toEqual(["low", "top", mine, backdrop]);
  await expect.poll(() => stack(theirs)).toEqual([backdrop, "low", "top", mine]);
  await expect(copyLine(page), "hers is not written yet").toHaveText(
    "Shared copy: unsaved changes",
  );
  await expect(copyLine(page)).toHaveText("Shared copy saved", WRITTEN);
  await context.close();
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual([backdrop, "low", "top", mine]);
});

/**
 * Somebody opens the link while the copy lacks a shape both others see. Joining, they hear it
 * without its place, on top of their screen, and undoing a deletion sends the room their stack.
 */
test("a shape not saved yet as somebody joins, who deletes another and undoes it", async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const live = relay();
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board, slug } = await openApp(page);
  await load(page, [rectangleElement("low", 0, 0)]);
  const link = await shareLive(page);
  const peer = await joins(browser, link, live);

  await draw(peer.theirBoard, 200, 100);
  const [theirs] = await selection(peer.theirs);
  await expect.poll(() => stack(page)).toEqual(["low", theirs]);
  await draw(board, 240, 140);
  const [mine] = await selection(page);
  await expect.poll(() => stack(peer.theirs)).toEqual(["low", theirs, mine]);
  // She looks at another tab, and her page saves at once.
  const writes = copyWrites(page, slug);
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    document.dispatchEvent(new Event("visibilitychange"));
    Reflect.deleteProperty(document, "visibilityState");
  });
  await expect.poll(() => writes).toEqual([204]);
  await expect(copyLine(peer.theirs)).toHaveText("Shared copy: unsaved changes");

  const third = await joins(browser, link, live);
  await expect.poll(() => stack(third.theirs)).toEqual(["low", mine, theirs]);
  await expect(copyLine(peer.theirs)).toHaveText("Shared copy saved");
  await restack(third.theirBoard, "low", "Delete");
  await expect.poll(() => stack(page)).toEqual([theirs, mine]);
  await third.theirs.keyboard.press("Control+z");
  const everybodys = ["low", mine, theirs];
  for (const each of [page, peer.theirs]) await expect.poll(() => stack(each)).toEqual(everybodys);
  await expect(copyLine(third.theirs)).toHaveText("Shared copy: unsaved changes");
  await expect(copyLine(third.theirs)).toHaveText("Shared copy saved", WRITTEN);
  await third.context.close();
  await peer.context.close();
  await page.close();

  expect(await stackInCopy(browser, link)).toEqual(everybodys);
});
