import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  openBoard,
  rectangleElement,
  sceneElements,
  type SceneElement,
} from "./board.ts";
import { regionMarks, showAt } from "./pictures.ts";
import { canvasPicture, compared, fileAt, openSvgFile, pngUrl } from "./svgPictures.ts";

/**
 * The hand that draws (`docs/reference/hand.md`). The engine proves where it is and when
 * (`ci_hand.rs`); only the canvas shows that it is painted there, over the drawing and not
 * in it, and only the panel that a person can choose it.
 */

type Box = { x: number; y: number; width: number; height: number };

const FRAME: Box = { x: 440, y: 170, width: 680, height: 420 };
const RED = "#e03131";
/** A line across the scene, in red: the marker writes in red and nothing else is. */
const LINE = { from: 500, to: 1000, y: 260 };

function scene(pen?: string, box: Box = FRAME, scaled = 1): SceneElement[] {
  const place = (x: number, y: number) => ({
    x: box.x + (x - FRAME.x) * scaled,
    y: box.y + (y - FRAME.y) * scaled,
  });
  const from = place(LINE.from, LINE.y);
  const long = (LINE.to - LINE.from) * scaled;
  return [
    {
      ...rectangleElement("scene", box.x, box.y),
      ...box,
      type: "frame",
      name: "One",
      pathStep: 0,
      ...(pen ? { scene: { pen } } : {}),
    },
    {
      ...rectangleElement("line", from.x, from.y),
      type: "freedraw",
      width: long,
      height: 0,
      strokeColor: RED,
      strokeWidth: 6 * scaled,
      points: Array.from({ length: 51 }, (_, i) => [(long * i) / 50, 0]),
      pressures: Array.from({ length: 51 }, () => 1),
      frameId: "scene",
    },
  ] as SceneElement[];
}

/** How many of a region's pixels are not paper. */
async function inkIn(page: Page, region: Box): Promise<number> {
  const { all, paper } = await regionMarks(page, region);
  return all - paper;
}

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const drawMs = (page: Page) => page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);

/** How far to the right the red ink goes on the canvas, in CSS pixels of the page, in a band. */
async function redReaches(page: Page, band: Box): Promise<number> {
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    const ratio = canvas.width / rect.width;
    const wide = Math.round(width * ratio);
    const { data } = canvas
      .getContext("2d")!
      .getImageData((x - rect.left) * ratio, (y - rect.top) * ratio, wide, height * ratio);
    let last = -1;
    for (let at = 0; at < data.length; at += 4) {
      if (data[at]! > 200 && data[at + 1]! < 90 && data[at + 2]! < 90) {
        last = Math.max(last, (at / 4) % wide);
      }
    }
    return last < 0 ? -1 : x + last / ratio;
  }, band);
}

/** The line's own band on the page: thin, so that of the hand only the nib is in it. */
const BAND: Box = { x: FRAME.x, y: LINE.y - 2, width: FRAME.width, height: 4 };

test("a hand rides the end of the line it draws, comes in before it and is gone after it", async ({
  page,
}) => {
  await openBoard(page, "hand", { scene: scene("right") });
  // Under the line and inside the frame's own border.
  const arm = { x: FRAME.x + 8, y: FRAME.y + 200, width: FRAME.width - 16, height: 200 };
  const clean = await inkIn(page, arm);
  expect(clean, "a board at rest has no hand on it").toBe(0);

  const total = await drawMs(page);
  await showAt(page, "scene", 0);
  expect(await inkIn(page, arm), "nor has the first moment").toBe(0);
  await showAt(page, "scene", 200);
  expect(await inkIn(page, arm), "then it comes in").toBeGreaterThan(300);
  expect(await redReaches(page, BAND), "with nothing drawn yet").toBeLessThan(LINE.from + 40);

  // The line begins when the hand is there: the same ink a line with no hand has at the
  // same share of its drawing, and the nib at the end of it.
  const starts = total - 300;
  for (const share of [0.25, 0.5, 0.75]) {
    await showAt(page, "scene", starts + 300 * share);
    const end = LINE.from + (LINE.to - LINE.from) * share;
    const reaches = await redReaches(page, BAND);
    expect(reaches, `the ink ends at the nib, ${share} of the way`).toBeGreaterThan(end - 4);
    // The nib is red too, and goes a few pixels up and to the right of its own tip.
    expect(reaches, "and not past it").toBeLessThan(end + 14);
    expect(await inkIn(page, arm), "an arm under it").toBeGreaterThan(300);
  }

  await showAt(page, "scene", total + 1000);
  expect(await inkIn(page, arm), "it has left").toBe(0);
  await page.evaluate(() => window.__drawEngine!.clearPlayback());
});

test("it is as large on the screen over a scene a hundred times smaller", async ({ page }) => {
  await openBoard(page, "hand", { scene: scene("right") });
  /** How much of the picture the hand marks, with the camera brought to the scene. */
  const marks = async (elements: SceneElement[], zoom: number, frame: Box) => {
    await page.evaluate(
      ({ json, zoom, frame }) => {
        const engine = window.__drawEngine!;
        engine.loadScene(json);
        engine.panBy(
          200 - frame.x * zoom - engine.camera.x,
          100 - frame.y * zoom - engine.camera.y,
        );
        engine.zoomAt(engine.camera.x, engine.camera.y, zoom / engine.camera.scale);
      },
      {
        json: JSON.stringify({ type: "osidraw", version: 1, source: "e2e", elements }),
        zoom,
        frame,
      },
    );
    await page.waitForTimeout(250);
    await showAt(page, "scene", 320);
    return inkIn(page, { x: 200, y: 260, width: 680, height: 260 });
  };
  const near = await marks(scene("right"), 1, FRAME);
  const small = { x: 40, y: 30, width: 6.8, height: 4.2 };
  const far = await marks(scene("right", small, 0.01), 100, small);
  expect(near).toBeGreaterThan(300);
  expect(Math.abs(far - near) / near, `${near} and ${far}`).toBeLessThan(0.03);
});

test("a person chooses it for the whole video in one step, and Nothing writes nothing", async ({
  page,
}) => {
  const two = scene();
  two.push({
    ...rectangleElement("other", 440, 700),
    width: 680,
    height: 420,
    type: "frame",
    name: "Two",
    pathStep: 1,
  } as SceneElement);
  const board = await openBoard(page, "hand", { scene: two });
  const penOf = async (id: string) =>
    (await sceneElements(page)).find((element) => element.id === id)!.scene;
  await clickElement(board, 0);
  const row = inspector(page).getByRole("group", {
    name: "What the whole video is seen drawn with",
  });
  await expect(row.getByRole("button")).toHaveText(["Nothing", "Pen", "Right hand", "Left hand"]);
  await expect(row.getByRole("button", { name: "Nothing" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const [name, pen] of [
    ["Pen", "pen"],
    ["Left hand", "left"],
    ["Right hand", "right"],
  ] as const) {
    await row.getByRole("button", { name }).click();
    await expect(row.getByRole("button", { name })).toHaveAttribute("aria-pressed", "true");
    expect([await penOf("scene"), await penOf("other")], "every scene of it").toEqual([
      { pen },
      { pen },
    ]);
  }
  await row.getByRole("button", { name: "Nothing" }).click();
  expect([await penOf("scene"), await penOf("other")]).toEqual([undefined, undefined]);
  await board.canvas.focus();
  await page.keyboard.press("Control+z");
  await expect
    .poll(async () => [await penOf("scene"), await penOf("other")], "one step of undo for both")
    .toEqual([{ pen: "right" }, { pen: "right" }]);
});

test("the SVG that draws itself has the same hand at the same moments, and none at rest", async ({
  page,
  context,
}) => {
  const board = await openBoard(page, "hand", { scene: scene("right") });
  const svg = await page.evaluate(() =>
    (window.__drawEngine as unknown as { exportSceneSvg(id: string): string }).exportSceneSvg(
      "scene",
    ),
  );
  const camera = await page.evaluate(() => window.__drawEngine!.camera);
  expect(camera.scale, "a pixel of the board is a pixel of the file").toBe(1);
  const total = await drawMs(page);
  const region = {
    x: board.box.x + FRAME.x + camera.x,
    y: board.box.y + FRAME.y + camera.y,
    width: FRAME.width,
    height: FRAME.height,
  };
  const reader = await context.newPage();
  await openSvgFile(reader, svg);
  for (const [t, hand] of [
    [240, true],
    [total - 120, true],
    [total + 1000, false],
  ] as const) {
    await showAt(page, "scene", t);
    const file = pngUrl(await fileAt(reader, t));
    // The board's hand is sized for the board's picture and the file's for the file's: in
    // one and in the other there is one, or there is none.
    const { ink } = await compared(reader, file, file);
    const shown = await canvasPicture(page, region);
    const onBoard = (await compared(reader, shown, shown)).ink;
    if (hand) {
      expect(ink, `a hand in the file at ${t}`).toBeGreaterThan(0.03);
      expect(onBoard, `and on the board at ${t}`).toBeGreaterThan(0.03);
    } else {
      expect(ink, "the line and nothing else").toBeLessThan(0.02);
      expect(onBoard).toBeLessThan(0.02);
    }
  }
});

test("an exported video has the hand in it while it draws, and not in its first picture or its last", async ({
  page,
}) => {
  await openBoard(page, "hand", { scene: scene("right") });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "Export as GIF" }).click();
  const takes = inspector(page).getByRole("list", { name: "Recordings" });
  await expect(takes.getByRole("listitem")).toHaveCount(1, { timeout: 60_000 });
  const downloading = page.waitForEvent("download");
  await takes.getByRole("button", { name: /^Download / }).click();
  const bytes = readFileSync(await (await downloading).path());
  // What is under the line in each picture, through the browser's own decoder: an arm.
  const under = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const decoder = new ImageDecoder({ data: raw, type: "image/gif" });
    await decoder.tracks.ready;
    const marks: number[] = [];
    for (let at = 0; at < decoder.tracks.selectedTrack!.frameCount; at += 1) {
      const { image } = await decoder.decode({ frameIndex: at });
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const half = Math.round(canvas.height / 2);
      const { data } = context.getImageData(0, half, canvas.width, half - 8);
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! < 120 && data[i + 1]! < 120 && data[i + 2]! < 120) dark += 1;
      }
      marks.push(dark);
    }
    return marks;
  }, bytes.toString("base64"));
  expect(under[0], "it has not come in").toBe(0);
  expect(Math.min(...under.slice(3, 6)), `drawing: ${under}`).toBeGreaterThan(60);
  expect(under.at(-1), "it has left").toBe(0);
});
