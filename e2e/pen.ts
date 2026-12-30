import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  inkArea,
  openBoard,
  rectangleElement,
  sceneElements,
  uploadedThumbnails,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * Drawing with the Draw tool as a hand does, for the four specs of the pen
 * (`penWidth`, `penMarker`, `penCorners`, `penDot`). Places are canvas-relative pixels.
 */

/** One frame: the host hands the engine one move a frame, the last it was given. */
export const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

/** A mouse drawn through `places`, a frame let pass at each so that each is a point. */
export async function drawThrough(
  board: Board,
  places: readonly (readonly [number, number])[],
): Promise<void> {
  const { page, box } = board;
  const [first, ...rest] = places;
  await page.mouse.move(box.x + first![0], box.y + first![1]);
  await page.mouse.down();
  for (const [x, y] of rest) {
    await page.mouse.move(box.x + x, box.y + y);
    await nextFrame(page);
  }
  await page.mouse.up();
  await nextFrame(page);
}

/** A level line `length` long from (x, y), a step every 8. */
export const level = (x: number, y: number, length: number): [number, number][] =>
  Array.from({ length: length / 8 + 1 }, (_, i) => [x + 8 * i, y]);

/** How wide the ink is across a level line at `x`: the mean of three pixel columns. */
export const widthAt = async (page: Page, x: number, y: number, reach = 20) =>
  (await inkArea(page, { left: x - 1, right: x + 2, top: y - reach, bottom: y + reach })) / 3;

export const strokesOf = async (page: Page) =>
  (await sceneElements(page)).filter((element) => element.type === "freedraw");

/** Takes the Draw tool: the same button on every form, with its keys or without. */
export const takePen = (page: Page) =>
  page
    .getByRole("button", { name: /^Draw( \(|$)/ })
    .first()
    .click();

/** A board with the Draw tool in hand, and `scene` on it. */
export async function draw(page: Page, scene: SceneElement[] = []): Promise<Board> {
  const board = await openBoard(page, "pen", { scene });
  await takePen(page);
  return board;
}

/** Longer than the page leaves between two pictures of a drawing (`thumbnailUploader.ts`). */
const QUIET_MS = 12_000;

/**
 * The page again, as she left it, with the Draw tool in hand. The drawing and its picture
 * are let go up first: a page that is left sends what is still to send, and Safari's
 * engine reports a request cut off by the reload as an error of the page's. The picture
 * may come long after the drawing, so what is waited for is a while with nothing sent.
 */
export async function comeBack(page: Page): Promise<void> {
  test.slow();
  await expect
    .poll(() => uploadedThumbnails(page).length, { message: "saved", timeout: 15_000 })
    .toBeGreaterThan(0);
  let last = Date.now();
  const heard = () => (last = Date.now());
  page.on("request", heard);
  page.on("requestfinished", heard);
  await expect
    .poll(() => Date.now() - last, { message: "nothing more to send", timeout: 40_000 })
    .toBeGreaterThan(QUIET_MS);
  page.off("request", heard);
  page.off("requestfinished", heard);
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await takePen(page);
}

/**
 * Gives the board the keys without touching it: a click with the pen in hand is a dot
 * (`focusBoard` clicks).
 */
export const keysToBoard = (page: Page) =>
  page.evaluate(() =>
    document.querySelector("canvas")!.closest<HTMLElement>("[tabindex]")!.focus(),
  );

/** A frame, which is a scene of a video. */
export const sceneFrame = (x: number, y: number, width: number, height: number): SceneElement =>
  ({
    ...rectangleElement("scene", x, y),
    type: "frame",
    width,
    height,
    name: "scene",
  }) as SceneElement;

/** The two small screens, and how each opens the rows of the Draw tool. */
export const SMALL_SCREENS = [
  {
    name: "a tablet",
    use: { viewport: { width: 820, height: 1180 }, hasTouch: true },
    opener: (page: Page): Locator =>
      page
        .getByRole("complementary", { name: "Style panel" })
        .getByRole("button", { name: "Shape properties", exact: true }),
  },
  {
    name: "a phone",
    use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true },
    opener: (page: Page): Locator =>
      page
        .getByRole("toolbar", { name: "Shape actions" })
        .getByRole("button", { name: "Shape properties", exact: true }),
  },
] as const;

/** What the opener opens: a popover on a tablet, a sheet on a phone. */
export const shapeRows = (page: Page): Locator =>
  page.getByRole("dialog", { name: "Shape properties", exact: true });
