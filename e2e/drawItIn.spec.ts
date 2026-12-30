import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  byName,
  focusBoard,
  listenForPicker,
  openBoard,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";
import {
  exportedSceneSvg,
  exportedVideo,
  inspector,
  momentsOf,
  videoPictures,
  type Moment,
} from "./exports.ts";
import { drawnPicture, type Box } from "./pictures.ts";
import { HARBOUR, canvasPicture, fileAt, openSvgFile, pngUrl } from "./svgPictures.ts";

/**
 * From a picture to a film that draws it, all of it by hand: brought in through the file
 * picker, made lines through the dialog, put in a scene, given a hand, played, and taken
 * away as a video and as an SVG that draws itself.
 *
 * Every other spec of the round takes one of these steps with the others set up for it;
 * this one is the proof that a person gets from the first to the last with no help. So it
 * presses, and calls nothing of the engine: it reads the scene only to know where to
 * press, and what it asserts is what the canvas shows and what is in the two files.
 */

/** Brings a file in as a person does: the picker behind More tools. */
async function bringIn(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByRole("button", { name: "More tools" }).click();
  const { opened } = await listenForPicker(page);
  await page.getByRole("menuitemradio", { name: /Insert image/ }).click();
  await (await opened).setFiles(file);
  await expect
    .poll(async () => (await sceneElements(page)).map((el) => el.type))
    .toEqual(["image"]);
}

/** Where a thing of the board is on the page. */
async function onPage(board: Board, el: SceneElement): Promise<Box> {
  const { x, y, scale } = await board.page.evaluate(() => window.__drawEngine!.camera);
  return {
    x: board.box.x + x + el.x * scale,
    y: board.box.y + y + el.y * scale,
    width: el.width * scale,
    height: el.height * scale,
  };
}

/** Makes the one picture on the board lines, as `choice` says in the dialog. */
async function vectorizedAs(board: Board, choice: string): Promise<void> {
  const { page } = board;
  const at = await onPage(board, (await sceneElements(page))[0]!);
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2, { button: "right" });
  await page.getByRole("menuitem", { name: "Vectorize image…" }).click();
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await dialog.getByRole("radio", { name: choice }).check();
  await expect(dialog.getByRole("status")).toHaveText(/^\d+ (line|shape)s? · /, {
    timeout: 20_000,
  });
  await dialog.getByRole("button", { name: "Insert" }).click();
  await expect(dialog).toBeHidden();
}

/** Has what is in a scene drawn in, and a right hand draw it. Where the scene is. */
async function drawnByAHand(board: Board): Promise<Box> {
  const { page } = board;
  const draw = inspector(page)
    .getByRole("group", { name: "How it enters" })
    .getByRole("button", { name: "Draw", exact: true });
  await draw.click();
  await expect(draw).toHaveAttribute("aria-pressed", "true");
  // The scene itself is picked by its border, and has the rows of the whole video.
  const frame = await onPage(
    board,
    (await sceneElements(page)).find((el) => el.type === "frame")!,
  );
  await focusBoard(board);
  await page.mouse.click(frame.x, frame.y + frame.height / 2);
  const hand = inspector(page)
    .getByRole("group", { name: "What the whole video is seen drawn with" })
    .getByRole("button", { name: "Right hand" });
  await hand.click();
  await expect(hand).toHaveAttribute("aria-pressed", "true");
  return frame;
}

/** Plays the scene from its row, and keeps what the canvas shows until it is over. */
async function played(page: Page, region: Box): Promise<string[]> {
  const row = inspector(page);
  await row.getByRole("button", { name: "Play this scene" }).click();
  const stop = row.getByRole("button", { name: "Stop", exact: true });
  await expect(stop).toBeVisible();
  const seen: string[] = [];
  while ((await stop.count()) > 0) seen.push(await canvasPicture(page, region));
  await expect(row.getByRole("button", { name: "Play this scene" })).toBeVisible();
  seen.push(await canvasPicture(page, region));
  // The row says Stop a frame or two before the canvas has the show's first picture.
  return seen.slice(seen.findIndex((picture) => picture !== seen[0]));
}

/**
 * What a drawing drawn in by a hand looks like, wherever it is looked at: it begins with
 * nothing, there is a moment with part of it and a hand over it, and it ends whole.
 */
function isDrawnInByAHand(moments: readonly Moment[], where: string): void {
  const said = `${where}: ${moments.map((m) => `${m.drawn.toFixed(2)}/${m.passing.toFixed(3)}`).join(" ")}`;
  expect(moments[0]!.drawn, `it begins with next to nothing — ${said}`).toBeLessThan(0.15);
  const part = moments.filter((m) => m.drawn > 0.1 && m.drawn < 0.9);
  expect(part.length, `it is never seen half drawn — ${said}`).toBeGreaterThan(0);
  expect(
    Math.max(...part.map((m) => m.passing)),
    `no hand is over it while it is — ${said}`,
  ).toBeGreaterThan(0.002);
}

/** Plays it, and takes it away as a video and as an SVG: the same show three times. */
async function theThreeShowsOf(board: Board, frame: Box): Promise<void> {
  const { page } = board;
  // Inside the frame's own border, which is the board's and in no file.
  const region = {
    x: frame.x + 3,
    y: frame.y + 3,
    width: frame.width - 6,
    height: frame.height - 6,
  };
  // Standing still: what was last pressed is a frame or two in reaching the canvas.
  let rest = "";
  await expect.poll(async () => rest === (rest = await canvasPicture(page, region))).toBe(true);
  const seen = await played(page, region);
  isDrawnInByAHand(await momentsOf(page, seen), "played");
  await expect
    .poll(() => canvasPicture(page, region), { message: "the board is as it was" })
    .toBe(rest);

  const { svg } = await exportedSceneSvg(page);
  const file = await page.context().newPage();
  await openSvgFile(file, svg);
  // Longer than any of these drawings takes: the file stands still when it is done.
  const pictures: string[] = [];
  for (const ms of [0, 300, 600, 900, 1200, 1500, 1800, 2400, 3000, 60_000]) {
    pictures.push(pngUrl(await fileAt(file, ms)));
  }
  isDrawnInByAHand(await momentsOf(file, pictures), "the SVG");
  await file.close();

  const webm = await exportedVideo(page, "WebM");
  const shares = [0, 0.15, 0.3, 0.45, 0.6, 1];
  isDrawnInByAHand(await momentsOf(page, await videoPictures(page, webm, shares)), "the video");
}

test("a line drawing brought in is drawn again by a hand, on the board, in a video and in an SVG", async ({
  page,
}) => {
  test.slow();
  const board = await openBoard(page, "draw-it-in");
  // Two lines and a sun: the project's own, and nothing but marks whose places are known.
  const url = await drawnPicture(
    page,
    { width: 480, height: 320 },
    [
      { from: [40, 40], to: [440, 40], width: 6 },
      { from: [40, 280], to: [440, 240], width: 6, colour: "#e03131" },
    ],
    [{ at: [140, 150], radius: 60, colour: "#ffd43b" }],
  );
  await bringIn(page, {
    name: "sun.png",
    mimeType: "image/png",
    buffer: Buffer.from(url.split(",")[1]!, "base64"),
  });
  await vectorizedAs(board, "Drawn lines");
  const kinds = (await sceneElements(page)).map((el) => el.type);
  expect(kinds.sort(byName)).toEqual(["freedraw", "freedraw", "freedraw", "line"]);
  // From the rows that say it is in no scene yet: it stays selected, and they stay open.
  await inspector(page).getByRole("button", { name: "Put it in a scene of its own" }).click();
  await theThreeShowsOf(board, await drawnByAHand(board));
});

test("an SVG brought in is drawn again from its own shapes, on the board, in a video and in an SVG", async ({
  page,
}) => {
  test.slow();
  const board = await openBoard(page, "draw-it-in");
  // With no sky over the whole of it, so that what is drawn is seen against the paper.
  const svg = HARBOUR.replace(/<rect width="320" height="200"[^>]*>/, "");
  expect(svg).not.toBe(HARBOUR);
  await bringIn(page, {
    name: "harbour.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
  await vectorizedAs(board, "Use its own shapes");
  expect((await sceneElements(page)).length, "shapes, not one picture").toBeGreaterThan(8);
  // By the canvas menu this time, which selects the frame it makes: back to the shapes.
  const at = await onPage(board, (await sceneElements(page))[0]!);
  const middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
  await page.mouse.click(middle.x, middle.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Wrap selection in frame" }).click();
  await focusBoard(board);
  await page.mouse.click(middle.x, middle.y);
  await theThreeShowsOf(board, await drawnByAHand(board));
});
