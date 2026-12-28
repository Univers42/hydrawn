import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  camera,
  focusBoard,
  openBoard,
  sceneElements,
  waitForCameraStable,
  type Board,
} from "./board.ts";

/**
 * Depth (`docs/reference/depth.md`): the camera goes ten decades each way of 100%, and
 * the board is the same board at every one of them.
 *
 * The engine proves the drawing — one session, run at the oracle's limit and ten thousand
 * times past it, makes one scene (`ci_depth.rs`). What only a browser can say is here:
 * that the canvas paints a text stored at two ten-thousandths of a pixel of font, that
 * the editor over it is one a person can read while typing, and that the control says
 * where they are.
 */

/** A hundred thousand times in, and a hundred thousand times out. */
const DEPTHS = [
  { zoom: 100_000, shown: "×100k", spoken: "100 thousand times" },
  { zoom: 0.00001, shown: "÷100k", spoken: "1 over 100 thousand" },
] as const;

/** The camera taken to `zoom` about a point of the canvas, as a wheel held there would. */
async function zoomAbout(board: Board, at: { x: number; y: number }, zoom: number): Promise<void> {
  await board.page.evaluate(
    ([sx, sy, to]) => {
      const engine = window.__drawEngine!;
      // A few steps: one call asks for the whole way, and the engine may stop short of a
      // depth it cannot place the anchor at exactly.
      for (let step = 0; step < 4; step += 1) {
        engine.zoomAt(sx, sy, to / engine.camera.scale);
      }
    },
    [at.x, at.y, zoom] as const,
  );
  await waitForCameraStable(board.page);
}

/** How many dark pixels the page shows in `clip`: ink, as against paper. */
async function inkIn(
  page: Page,
  clip: { x: number; y: number; width: number; height: number },
): Promise<number> {
  const png = await page.screenshot({ clip });
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, image.width, image.height);
    let dark = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i]! + data[i + 1]! + data[i + 2]! < 300) dark += 1;
    }
    return dark;
  }, png.toString("base64"));
}

for (const { zoom, shown, spoken } of DEPTHS) {
  test(`at ${shown} a hand draws, types and reads what it does at 100%`, async ({ page }) => {
    const board = await openBoard(page);
    await focusBoard(board);
    const { box } = board;
    const middle = {
      x: (OPEN_CANVAS.left + OPEN_CANVAS.right) / 2,
      y: (OPEN_CANVAS.top + OPEN_CANVAS.bottom) / 2,
    };
    await zoomAbout(board, middle, zoom);
    expect((await camera(page)).scale).toBeCloseTo(zoom, zoom > 1 ? 0 : 12);

    // The control says where the board is, in a number that can be read.
    const readout = page.getByRole("button", { name: /^Zoom .+ — reset/ });
    await expect(readout).toHaveText(shown);
    await expect(readout).toHaveAttribute("aria-label", new RegExp(`^Zoom ${spoken} —`));

    // A box, 240 by 140 on screen.
    const corner = { x: box.x + OPEN_CANVAS.left + 40, y: box.y + OPEN_CANVAS.top + 60 };
    await page.keyboard.press("2");
    await page.mouse.move(corner.x, corner.y);
    await page.mouse.down();
    await page.mouse.move(corner.x + 240, corner.y + 140, { steps: 8 });
    await page.mouse.up();
    const [shape] = await sceneElements(page);
    expect(shape?.type).toBe("rectangle");
    // The size it was dragged to, whatever that is in board units; and its outline the
    // width it has at 100%, which is what its scale is for.
    expect(shape!.width * zoom).toBeCloseTo(240, 0);
    expect(shape!.height * zoom).toBeCloseTo(140, 0);
    expect(shape!.sizeScale! * zoom).toBeCloseTo(1, 6);
    expect(shape!.strokeWidth! * zoom).toBeCloseTo(2, 6);

    // Its label, typed. The editor is the browser's own, and a browser draws no text at
    // two ten-thousandths of a pixel of font: it has to be handed a size it lays out.
    await page.keyboard.press("Enter");
    const editor = page.locator("textarea");
    await expect(editor).toBeFocused();
    await page.keyboard.type("Deep");
    const typed = await editor.evaluate((area) => {
      const rect = area.getBoundingClientRect();
      return { height: rect.height, font: Number.parseFloat(getComputedStyle(area).fontSize) };
    });
    expect(typed.font).toBeGreaterThanOrEqual(1);
    expect(typed.font).toBeLessThanOrEqual(1000);
    expect(typed.height, "the line being typed, on screen").toBeGreaterThan(12);
    expect(typed.height).toBeLessThan(120);
    await page.keyboard.press("Escape");
    await waitForCameraStable(page);

    // And painted once it is committed: there is ink in the middle of the box, where
    // there was none before the label and where the outline does not reach.
    const scene = await sceneElements(page);
    const label = scene.find((element) => element.type === "text");
    expect(label, "the label is in the scene").toBeTruthy();
    const now = await camera(page);
    const onScreen = {
      x: box.x + label!.x * now.scale + now.x,
      y: box.y + label!.y * now.scale + now.y,
      width: label!.width * now.scale,
      height: label!.height * now.scale,
    };
    expect(onScreen.height, "a line of 20px text").toBeGreaterThan(15);
    expect(onScreen.height).toBeLessThan(40);
    expect(await inkIn(page, onScreen), "the label's glyphs are painted").toBeGreaterThan(60);

    // A stroke by hand, under the box: drawn, and painted.
    await page.keyboard.press("7");
    const from = { x: corner.x, y: corner.y + 220 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let step = 1; step <= 30; step += 1) {
      await page.mouse.move(from.x + step * 8, from.y + Math.sin(step / 4) * 30);
    }
    await page.mouse.up();
    const stroke = (await sceneElements(page)).find((element) => element.type === "freedraw");
    expect(stroke?.points?.length).toBeGreaterThan(20);
    // 240px of travel, less what the pen's smoothing holds back at the end of it.
    expect(stroke!.width * zoom).toBeGreaterThan(220);
    expect(stroke!.width * zoom).toBeLessThan(245);
    const band = { x: from.x - 4, y: from.y - 40, width: 250, height: 80 };
    expect(await inkIn(page, band), "the stroke is painted").toBeGreaterThan(150);
  });
}

test("a fit brings what was drawn far in back to the size it was drawn at", async ({ page }) => {
  const board = await openBoard(page);
  await focusBoard(board);
  const { box } = board;
  const middle = {
    x: (OPEN_CANVAS.left + OPEN_CANVAS.right) / 2,
    y: (OPEN_CANVAS.top + OPEN_CANVAS.bottom) / 2,
  };
  await zoomAbout(board, middle, 50_000);
  await page.keyboard.press("2");
  await page.mouse.move(box.x + middle.x - 60, box.y + middle.y - 40);
  await page.mouse.down();
  await page.mouse.move(box.x + middle.x + 60, box.y + middle.y + 40, { steps: 6 });
  await page.mouse.up();
  await page.keyboard.press("Escape");

  // Back out to 100%, where the box is a four-hundredth of a pixel across.
  await zoomAbout(board, middle, 1);
  // Shift+1 comes "in, up to 100%" — and 100% of this box is the 5,000,000% it was drawn
  // at. Stopped at the board's 100% it would be fitted to a speck nobody could find.
  await page.keyboard.press("Shift+Digit1");
  await expect
    .poll(async () => (await camera(page)).scale, { timeout: 5_000 })
    .toBeCloseTo(50_000, 0);
  const [shape] = await sceneElements(page);
  const settled = await waitForCameraStable(page);
  expect(shape!.width * settled.scale).toBeCloseTo(120, 0);
  // In the middle of the room the chrome leaves, as any fit is.
  const centre = (shape!.x + shape!.width / 2) * settled.scale + settled.x;
  expect(centre).toBeGreaterThan(OPEN_CANVAS.left);
  expect(centre).toBeLessThan(OPEN_CANVAS.right);
});

test("a shape forty thousand pixels across is painted where its own geometry is", async ({
  page,
}) => {
  // The canvas, handed this rectangle's outline whole at 100×, painted one of its
  // sketch's two passes and not the other: the ink along its left side began 28 pixels
  // late, with nothing to say so. Its geometry is taken through the camera in the engine
  // now and only what is in view handed over (`render/deep.rs`), and the engine's own
  // arithmetic for this seed says where the ink begins (`ci_depth.rs` runs the same
  // geometry against a brute-force measure).
  const board = await openBoard(page);
  await focusBoard(board);
  const { box } = board;
  const loaded = await page.evaluate((json) => window.__drawEngine!.loadScene(json), SEEDED);
  expect(loaded).toBe(true);
  // The left side, at 100×: board x 299 put 300 pixels into the open canvas.
  const at = { x: OPEN_CANVAS.left + 300, y: (OPEN_CANVAS.top + OPEN_CANVAS.bottom) / 2 };
  await page.evaluate(
    ([sx, sy]) => {
      const engine = window.__drawEngine!;
      const put = (): void => {
        const camera = engine.camera;
        engine.panBy(sx - (299 * camera.scale + camera.x), sy - (400 * camera.scale + camera.y));
      };
      put();
      for (let step = 0; step < 4; step += 1) engine.zoomAt(sx, sy, 100 / engine.camera.scale);
      put();
    },
    [at.x, at.y] as const,
  );
  await waitForCameraStable(page);
  expect((await camera(page)).scale).toBeCloseTo(100, 6);

  // Along the row through the middle of that side: paper, then ink from 28 pixels before
  // board x 299 — where the second pass of the sketch runs — for the width of both.
  const strip = { x: box.x + OPEN_CANVAS.left, y: box.y + at.y, width: 700, height: 1 };
  const firstInk = await page.evaluate(
    async ([base64]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = 1;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, image.width, 1);
      for (let x = 0; x < image.width; x += 1) {
        if (data[x * 4]! + data[x * 4 + 1]! + data[x * 4 + 2]! < 384) return x;
      }
      return -1;
    },
    [(await page.screenshot({ clip: strip })).toString("base64")] as const,
  );
  expect(firstInk, "where the ink begins, in pixels from board x 296").toBeGreaterThanOrEqual(270);
  expect(firstInk).toBeLessThanOrEqual(273);
});

/** One rectangle, with the seed whose sketch the canvas dropped a pass of. */
const SEEDED = JSON.stringify({
  type: "osidraw",
  version: 1,
  elements: [
    {
      id: "seeded",
      type: "rectangle",
      x: 300,
      y: 250,
      width: 400,
      height: 300,
      angle: 0,
      strokeColor: "#1e1e1e",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      roundness: 8,
      seed: 296098727,
      version: 1,
      versionNonce: 1,
      isDeleted: false,
      groupIds: [],
      updated: 1,
    },
  ],
});
