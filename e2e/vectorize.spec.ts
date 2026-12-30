import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  byName,
  clickElement,
  focusBoard,
  listenForPicker,
  openBoard,
  patchedElements,
  pickTool,
  rectangleElement,
  sceneElements,
  selection,
  type Board,
  type SceneElement,
} from "./board.ts";

import { drawnPicture, INK, pictureScene, type Box } from "./pictures.ts";

/**
 * Vectorize: an image on the board, traced in a worker and put back in its place — as
 * editable shapes or as one SVG picture — in one undoable step. See
 * `docs/reference/vectorize.md`.
 *
 * The picture is flat colour made by the browser — paper, a red disc, a blue square — so
 * "the trace is there" is a colour at a known point, and a blurred edge is measurable.
 */

const PICTURE = { width: 240, height: 160 };
const RED = [200, 60, 60] as const;
const BLUE = [40, 90, 200] as const;
const PAPER = [240, 240, 240] as const;
/** The disc and the square, in the picture's own pixels. */
const DISC = { x: 80, y: 80, r: 50 };
const SQUARE = { x: 160, y: 40, size: 60 };

async function flatPng(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(
    ({ width, height, disc, square }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "rgb(240, 240, 240)";
      ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = "rgb(200, 60, 60)";
      ctx.beginPath();
      ctx.arc(disc.x, disc.y, disc.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgb(40, 90, 200)";
      ctx.fillRect(square.x, square.y, square.size, square.size);
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    { ...PICTURE, disc: DISC, square: SQUARE },
  );
  return Buffer.from(base64, "base64");
}

async function insertPicture(board: Board): Promise<SceneElement> {
  const { page } = board;
  const listening = await listenForPicker(page);
  await pickTool(page, "Insert image");
  await (
    await listening.opened
  ).setFiles({
    name: "flat.png",
    mimeType: "image/png",
    buffer: await flatPng(page),
  });
  await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
  return (await sceneElements(page))[0]!;
}

/** Page coordinates of a point of the picture, through the element's box and the camera. */
async function onPage(board: Board, image: SceneElement, px: number, py: number) {
  const { x, y, scale } = await board.page.evaluate(() => window.__drawEngine!.camera);
  const wx = image.x + (px / PICTURE.width) * image.width;
  const wy = image.y + (py / PICTURE.height) * image.height;
  return { x: board.box.x + wx * scale + x, y: board.box.y + wy * scale + y };
}

/** The canvas colour under a page point. */
function colourAt(page: Page, at: { x: number; y: number }): Promise<number[]> {
  return page.evaluate((point) => {
    const canvas = document.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    const k = canvas.width / rect.width;
    const ctx = canvas.getContext("2d")!;
    const { data } = ctx.getImageData(
      Math.round((point.x - rect.left) * k),
      Math.round((point.y - rect.top) * k),
      1,
      1,
    );
    return [data[0]!, data[1]!, data[2]!];
  }, at);
}

/** A `#rrggbb` colour as its three numbers. */
const rgbOf = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

function near(colour: number[], target: readonly number[], tolerance = 24): boolean {
  return colour.every((c, i) => Math.abs(c - target[i]!) <= tolerance);
}

/** Waits until the canvas under `at` is `target`, give or take antialiasing. */
async function expectColour(
  page: Page,
  at: { x: number; y: number },
  target: readonly number[],
  message: string,
): Promise<void> {
  await expect.poll(async () => near(await colourAt(page, at), target), { message }).toBe(true);
}

/**
 * How many pixels, along a horizontal run across the square's right edge, are neither its
 * blue nor the paper — the width of the edge, in device pixels. The edge is on a pixel
 * boundary of the picture, so it is sharp in the source: enlarged eight times, a raster
 * smears it across the interpolation; a vector redrawn at the zoom keeps it to the one or
 * two pixels of antialiasing.
 */
function edgeWidth(page: Page, from: { x: number; y: number }, length: number): Promise<number> {
  return page.evaluate(
    ({ from, length, blue, paper }) => {
      const canvas = document.querySelector("canvas")!;
      const rect = canvas.getBoundingClientRect();
      const k = canvas.width / rect.width;
      const ctx = canvas.getContext("2d")!;
      const { data } = ctx.getImageData(
        Math.round((from.x - rect.left) * k),
        Math.round((from.y - rect.top) * k),
        Math.round(length * k),
        1,
      );
      const close = (i: number, c: readonly number[]) =>
        Math.abs(data[i]! - c[0]!) <= 16 &&
        Math.abs(data[i + 1]! - c[1]!) <= 16 &&
        Math.abs(data[i + 2]! - c[2]!) <= 16;
      let between = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (!close(i, blue) && !close(i, paper)) between += 1;
      }
      return between;
    },
    { from, length, blue: BLUE, paper: PAPER },
  );
}

async function openVectorize(board: Board, image: SceneElement): Promise<void> {
  const { page } = board;
  const middle = await onPage(board, image, PICTURE.width / 2, PICTURE.height / 2);
  expect(
    middle.x - board.box.x > OPEN_CANVAS.left && middle.x - board.box.x < OPEN_CANVAS.right,
    "setup: the picture is on open canvas",
  ).toBe(true);
  await page.mouse.click(middle.x, middle.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Vectorize image…" }).click();
  await expect(page.getByRole("dialog", { name: "Vectorize image" })).toBeVisible();
}

const STATS_LINE = /shapes · |One picture · /;

/** Waits for the trace to finish, and returns the stats line it shows. */
async function traced(page: Page): Promise<string> {
  const stats = page.getByRole("dialog").getByRole("status");
  // One read, returned as read: a line matched and then read again is two moments.
  let line = "";
  await expect
    .poll(async () => (line = (await stats.textContent()) ?? ""), { timeout: 15_000 })
    .toMatch(STATS_LINE);
  return line;
}

/**
 * Makes a pick that retraces, waits for the trace that pick starts, and returns the stats
 * line it ends on.
 *
 * A pick does not start its trace at once: `VectorizeDialog.svelte` › `retrace` hands it to
 * a timer, and until the timer fires the line still shows the trace before it. Read in
 * that moment it is a finished trace's line — the one before the pick — and read again it
 * is the new trace half way ("Finding colours…"), which is how this failed on CI. So what
 * the line shows is recorded from before the pick, and the trace is over when a stats line
 * comes after a progress line.
 */
async function tracedAfter(page: Page, pick: () => Promise<void>): Promise<string> {
  const stats = page.getByRole("dialog").getByRole("status");
  await stats.evaluate((node) => {
    const shown: string[] = [];
    (window as unknown as { __statsShown: string[] }).__statsShown = shown;
    new MutationObserver(() => shown.push(node.textContent ?? "")).observe(node, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });
  await pick();
  let line = "";
  await expect
    .poll(
      async () => {
        const shown = await page.evaluate(
          () => (window as unknown as { __statsShown: string[] }).__statsShown,
        );
        const started = shown.findIndex((text) => text.endsWith("…"));
        line = started < 0 ? "" : (shown.at(-1) ?? "");
        return line;
      },
      { timeout: 15_000, message: "the pick's own trace runs and ends on a stats line" },
    )
    .toMatch(STATS_LINE);
  return line;
}

test("an image becomes grouped editable shapes, and one undo gives it back", async ({ page }) => {
  const board = await openBoard(page);
  const image = await insertPicture(board);
  const inDisc = await onPage(board, image, DISC.x, DISC.y);
  await expectColour(page, inDisc, RED, "the picture is painted");
  // Saved first, so there is something on the server for the trace to replace.
  await expect
    .poll(async () => (await patchedElements(page)).some((el) => el.id === image.id))
    .toBe(true);

  await openVectorize(board, image);
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  // The first trace, the dialog's own, is let finish: the pick then starts exactly one more.
  await traced(page);
  const poster = await tracedAfter(page, () =>
    dialog.getByRole("button", { name: "Poster" }).click(),
  );
  expect(poster).toMatch(/^\d+ shapes · [\d,]+ points$/);
  await expect(dialog.getByRole("radio", { name: "Editable shapes" })).toBeChecked();
  await expect(dialog.getByRole("checkbox", { name: "Keep the original image" })).not.toBeChecked();
  await dialog.getByRole("button", { name: "Insert" }).click();
  await expect(dialog).toBeHidden();

  const after = await sceneElements(page);
  expect(
    after.some((el) => el.type === "image"),
    "the image was replaced",
  ).toBe(false);
  expect(after.length).toBeGreaterThanOrEqual(3);
  expect(new Set(after.map((el) => el.type))).toEqual(new Set(["line"]));
  const group = after[0]!.groupIds?.[0];
  expect(group, "the trace is one group").toBeTruthy();
  expect(after.every((el) => el.groupIds?.[0] === group)).toBe(true);
  const colours = after.map((el) => el.backgroundColor ?? "");
  const rgb = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  expect(
    colours.some((hex) => near(rgb(hex), RED, 8)),
    `a region in the disc's red: ${colours.join(" ")}`,
  ).toBe(true);
  expect((await selection(page)).sort(byName)).toEqual(after.map((el) => el.id).sort(byName));
  await expectColour(page, inDisc, RED, "the disc is still red where it was, painted by the trace");
  // And saved: the new shapes and the image's tombstone went to the server.
  await expect
    .poll(async () => {
      const sent = await patchedElements(page);
      return (
        sent.some((el) => el.id === image.id && el.isDeleted) &&
        after.every((el) => sent.some((s) => s.id === el.id))
      );
    })
    .toBe(true);

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  const undone = await sceneElements(page);
  expect(undone.map((el) => el.id)).toEqual([image.id]);
  await expectColour(page, inDisc, RED, "the picture is back");
});

test("an image becomes one SVG picture that stays sharp when zoomed", async ({ page }) => {
  const board = await openBoard(page);
  const image = await insertPicture(board);
  const scale = (await page.evaluate(() => window.__drawEngine!.camera)).scale;

  // The square's right edge, half way down, zoomed eight times about itself.
  const EDGE = { x: SQUARE.x + SQUARE.size, y: SQUARE.y + SQUARE.size / 2 };
  const zoomAtEdge = async (factor: number) => {
    const edge = await onPage(board, image, EDGE.x, EDGE.y);
    await page.evaluate(
      ({ x, y, factor, box }) => window.__drawEngine!.zoomAt(x - box.x, y - box.y, factor),
      { ...edge, factor, box: board.box },
    );
    await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
    return onPage(board, image, EDGE.x, EDGE.y);
  };
  const rasterEdge = await zoomAtEdge(8);
  await expectColour(
    page,
    { x: rasterEdge.x - 20, y: rasterEdge.y },
    BLUE,
    "setup: zoomed in on the square",
  );
  const rasterWidth = await edgeWidth(page, { x: rasterEdge.x - 40, y: rasterEdge.y }, 80);
  await page.evaluate(
    ({ box, scale }) => {
      const engine = window.__drawEngine!;
      engine.zoomAt(box.width / 2, box.height / 2, scale / engine.camera.scale);
    },
    { box: board.box, scale },
  );

  await openVectorize(board, image);
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await dialog.getByRole("radio", { name: "One vector picture" }).check();
  expect(await traced(page)).toMatch(/^One picture · [\d.]+ MB · \d+ regions$/);
  await dialog.getByRole("button", { name: "Insert" }).click();
  await expect(dialog).toBeHidden();

  const after = await sceneElements(page);
  expect(after).toHaveLength(1);
  const picture = after[0]! as SceneElement & { dataUrl?: string };
  expect(picture.id).not.toBe(image.id);
  expect(picture.type).toBe("image");
  expect(picture.dataUrl).toMatch(/^data:image\/svg\+xml;base64,/);
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(picture[key]).toBeCloseTo(image[key], 6);
  }
  await expectColour(
    page,
    await onPage(board, picture, DISC.x, DISC.y),
    RED,
    "the picture is painted",
  );

  const vectorEdge = await zoomAtEdge(8);
  await expectColour(
    page,
    { x: vectorEdge.x - 20, y: vectorEdge.y },
    BLUE,
    "zoomed in on the square",
  );
  const vectorWidth = await edgeWidth(page, { x: vectorEdge.x - 40, y: vectorEdge.y }, 80);
  expect(rasterWidth, "control: the raster's edge is smeared when enlarged").toBeGreaterThan(4);
  expect(
    vectorWidth,
    `the vector edge: ${vectorWidth}px, the raster's ${rasterWidth}px`,
  ).toBeLessThanOrEqual(3);

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  const undone = await sceneElements(page);
  expect(undone.map((el) => el.id)).toEqual([image.id]);
});

// --- Drawn lines (`docs/reference/vectorize.md` › "Drawn lines") -----------------------------

/** How wide a stroke that carries its own width is where the pen pressed `p` (`drawing.md`). */
const widthAt = (strokeWidth: number, p: number) => strokeWidth * Math.max(0.25, 1 - 0.6 * (1 - p));

type Stroke = SceneElement & { points: [number, number][]; pressures?: number[] };

/** A stroke's points on the board. */
const onBoard = (stroke: Stroke): [number, number][] =>
  stroke.points.map(([x, y]) => [stroke.x + x, stroke.y + y]);

const lengthOf = (points: [number, number][]) =>
  points
    .slice(1)
    .reduce((sum, p, i) => sum + Math.hypot(p[0] - points[i]![0], p[1] - points[i]![1]), 0);

/** How far `p` is from the nearest place on the line `points`. */
function farFrom(p: [number, number], points: [number, number][]): number {
  let nearest = Infinity;
  for (let i = 1; i < points.length; i += 1) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(
      0,
      Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
    );
    nearest = Math.min(nearest, Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t));
  }
  return nearest;
}

/** A picture on the bare board, in no scene: `pictureScene`'s picture, out of its frame. */
function loosePicture(dataUrl: string, box: Box): SceneElement {
  const around = { x: box.x - 20, y: box.y - 20, width: box.width + 40, height: box.height + 40 };
  return { ...pictureScene(dataUrl, around, box)[1]!, frameId: null };
}

/**
 * Opens the Vectorize dialog on the selected picture at `at`, and chooses Drawn lines.
 * Answers the dialog, and what its preview showed before — the traced regions' picture.
 */
async function drawnLinesDialog(page: Page, at: { x: number; y: number }) {
  await page.mouse.click(at.x, at.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Vectorize image…" }).click();
  const dialog = page.getByRole("dialog", { name: "Vectorize image" });
  await expect(dialog).toBeVisible();
  await traced(page);
  const traceShown = await dialog
    .getByRole("img", { name: "Preview of the trace" })
    .getAttribute("src");
  await dialog.getByRole("radio", { name: "Drawn lines" }).check();
  await expect(dialog.getByRole("status")).toHaveText(/^\d+ lines? · /, { timeout: 15_000 });
  return { dialog, traceShown };
}

test("a picture becomes drawn lines over its colour, with a count, a preview and what is not kept", async ({
  page,
}) => {
  // Three lines and a green disc with a ring round it, on a white sheet.
  const dataUrl = await drawnPicture(
    page,
    { width: 480, height: 320 },
    [
      { from: [40, 40], to: [240, 40], width: 6 },
      { from: [40, 80], to: [40, 280], width: 6 },
      { from: [300, 260], to: [440, 200], width: 6, colour: "#e03131" },
    ],
    [{ at: [340, 100], radius: 60, colour: "#b2f2bb" }],
  );
  const box = { x: 520, y: 240, width: 480, height: 320 };
  const board = await openBoard(page, "lines", { scene: [loosePicture(dataUrl, box)] });
  await clickElement(board, 0);
  const { dialog, traceShown } = await drawnLinesDialog(page, {
    x: box.x + 240,
    y: box.y + 160,
  });

  // Its count: the three lines and the ring, one colour area.
  await expect(dialog.getByRole("status")).toHaveText(/^4 lines · 1 colour area · [\d,]+ points$/);
  // Its preview is the plan's own picture, not the traced regions'.
  const shown = await dialog.getByRole("img", { name: "Preview of the trace" }).getAttribute("src");
  expect(shown).toMatch(/^blob:/);
  expect(shown, "the preview is still the traced regions'").not.toBe(traceShown);
  // What is not kept, said before it is inserted.
  await expect(dialog.getByRole("list", { name: "What is not kept" })).toContainText(
    "A colour area is one flat colour",
  );
  // The dials are the traced regions': they are out of reach here, and it says why.
  await expect(dialog.getByRole("slider", { name: "Detail" })).toBeDisabled();
  await expect(dialog).toContainText("Drawn lines have nothing to set");

  await dialog.getByRole("button", { name: "Insert" }).click();
  await expect(dialog).toBeHidden();
  const after = (await sceneElements(page)) as Stroke[];
  expect(after.map((el) => el.type).sort(byName)).toEqual([
    "freedraw",
    "freedraw",
    "freedraw",
    "freedraw",
    "line",
  ]);
  const group = after[0]!.groupIds?.[0];
  expect(group, "one group").toBeTruthy();
  expect(after.every((el) => el.groupIds?.[0] === group)).toBe(true);
  expect((await selection(page)).sort(byName)).toEqual(after.map((el) => el.id).sort(byName));
  // The colour is a filled shape with no line, directly under the ring drawn round it.
  const colour = after.findIndex((el) => el.type === "line");
  expect(after[colour]!.strokeColor).toBe("transparent");
  expect(near(rgbOf(after[colour]!.backgroundColor ?? ""), [178, 242, 187], 12)).toBe(true);
  const ring = onBoard(after[colour + 1]!);
  expect(
    ring.every(([x, y]) => Math.abs(Math.hypot(x - box.x - 340, y - box.y - 100) - 60) < 3),
    "the line over the colour is its ring",
  ).toBe(true);
  // Each line carries its own width.
  for (const stroke of after.filter((el) => el.type === "freedraw")) {
    expect(stroke.pressures, "one pressure for each point").toHaveLength(stroke.points.length);
    expect(stroke.strokeWidth, "about the widths the lines were drawn with").toBeGreaterThan(3);
    expect(stroke.strokeWidth).toBeLessThan(8);
  }
  const red = after.filter((el) => near(rgbOf(el.strokeColor ?? ""), [224, 49, 49], 40));
  expect(red, "the red line is red").toHaveLength(1);
  // And they are where the picture's marks were: the green of the disc, the red line.
  await expectColour(page, { x: box.x + 340, y: box.y + 100 }, [178, 242, 187], "the disc");
  await expectColour(page, { x: box.x + 370, y: box.y + 230 }, [224, 49, 49], "the red line");

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  expect((await sceneElements(page)).map((el) => el.type)).toEqual(["image"]);
});

test("on a dark board the dialog says that black lines will not show there", async ({ page }) => {
  const dataUrl = await drawnPicture(page, { width: 480, height: 320 }, [
    { from: [40, 40], to: [240, 40], width: 6 },
    { from: [40, 80], to: [40, 280], width: 6 },
  ]);
  const box = { x: 520, y: 240, width: 480, height: 320 };
  const board = await openBoard(page, "lines", { scene: [loosePicture(dataUrl, box)] });
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page
    .getByRole("radiogroup", { name: "Theme" })
    .getByRole("radio", { name: "Dark" })
    .click();
  await page.getByRole("button", { name: "Open main menu" }).click();
  await clickElement(board, 0);
  const { dialog } = await drawnLinesDialog(page, { x: box.x + 240, y: box.y + 160 });
  await expect(
    dialog.getByRole("list", { name: "What is not kept" }).getByRole("listitem"),
  ).toHaveText(["This board is dark: black lines keep their colour, and do not show on it."]);
});

test("white chalk on a dark board comes back as its lines on its board", async ({ page }) => {
  const chalk = "#f1f3f5";
  const dataUrl = await drawnPicture(
    page,
    { width: 480, height: 320 },
    [
      { from: [60, 80], to: [420, 80], width: 6, colour: chalk },
      { from: [60, 240], to: [420, 180], width: 6, colour: chalk },
    ],
    [],
    INK,
  );
  const box = { x: 520, y: 240, width: 480, height: 320 };
  const board = await openBoard(page, "chalk", { scene: [loosePicture(dataUrl, box)] });
  await clickElement(board, 0);
  const { dialog } = await drawnLinesDialog(page, { x: box.x + 240, y: box.y + 160 });
  await expect(dialog.getByRole("status")).toHaveText(/^2 lines · [\d,]+ points$/);
  // Nothing of it is lost, so nothing is said to be: the board comes with the lines.
  await expect(dialog.getByRole("list", { name: "What is not kept" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Insert" }).click();
  await expect(dialog).toBeHidden();

  const after = (await sceneElements(page)) as Stroke[];
  // The board first, so under the lines: a filled shape the size of the picture, in its
  // own dark. Without it the lines are white on a white board.
  expect(after.map((el) => el.type)).toEqual(["line", "freedraw", "freedraw"]);
  const ground = after[0]!;
  expect(ground.strokeColor).toBe("transparent");
  expect(near(rgbOf(ground.backgroundColor ?? ""), [30, 30, 30], 6)).toBe(true);
  for (const key of ["x", "y", "width", "height"] as const) {
    expect(ground[key], key).toBeCloseTo(box[key], 0);
  }
  expect(after.every((el) => el.groupIds?.[0] === ground.groupIds?.[0])).toBe(true);
  for (const line of after.slice(1)) {
    expect(near(rgbOf(line.strokeColor ?? ""), [241, 243, 245], 12), "chalk white").toBe(true);
  }
  await expectColour(page, { x: box.x + 240, y: box.y + 290 }, [30, 30, 30], "the board");
  await expectColour(page, { x: box.x + 240, y: box.y + 80 }, [241, 243, 245], "a chalk line");
});

test("the board's own strokes, made a picture, come back as the same lines: where they were and as wide", async ({
  page,
}) => {
  // Eight strokes that carry their width, as a marker's do: every pressure 1.
  const marker = (
    id: string,
    points: [number, number][],
    strokeWidth: number,
    strokeColor = "#1e1e1e",
  ): Stroke =>
    ({
      ...rectangleElement(id, points[0]![0], points[0]![1]),
      type: "freedraw",
      width: 0,
      height: 0,
      points: points.map(([x, y]) => [x - points[0]![0], y - points[0]![1]]),
      pressures: points.map(() => 1),
      strokeColor,
      strokeWidth,
      roughness: 0,
      roundness: null,
    }) as Stroke;
  const wave: [number, number][] = [];
  for (let x = 480; x <= 760; x += 6) wave.push([x, 420 + 25 * Math.sin((x - 480) / 22)]);
  const ring: [number, number][] = [];
  for (let i = 0; i <= 48; i += 1) {
    const a = (i / 48) * Math.PI * 2;
    ring.push([930 + 60 * Math.cos(a), 290 + 60 * Math.sin(a)]);
  }
  const drawn: Stroke[] = [
    marker(
      "flat",
      [
        [480, 230],
        [700, 230],
      ],
      4,
    ),
    marker(
      "slant",
      [
        [480, 270],
        [650, 360],
      ],
      6,
    ),
    marker("wave", wave, 4, "#e03131"),
    marker("ring", ring, 5),
    marker(
      "cross-a",
      [
        [790, 440],
        [910, 560],
      ],
      4,
    ),
    marker(
      "cross-b",
      [
        [910, 440],
        [790, 560],
      ],
      4,
    ),
    marker(
      "corner",
      [
        [480, 480],
        [480, 525],
        [480, 570],
        [540, 570],
        [600, 570],
      ],
      5,
    ),
    // No wider than the lines are: a dot twice as wide as a picture's lines is a blob to
    // the plan, and comes back as a colour area.
    marker(
      "dot",
      [
        [1010, 520],
        [1010.5, 520],
      ],
      6,
    ),
  ];
  // A box nobody sees says how far the picture reaches, so where it goes back is known.
  const reach = {
    ...rectangleElement("reach", 460, 200),
    width: 600,
    height: 400,
    strokeColor: "transparent",
    roughness: 0,
  } as SceneElement;
  const board = await openBoard(page, "lines", { scene: [reach, ...drawn] });

  // The board, as the Export dialog makes a picture of it: ten units of margin all round.
  const picture = await page.evaluate(async () => {
    const blob = await window.__drawEngine!.exportPng({ scale: 2 });
    const bitmap = await createImageBitmap(blob!);
    const url = await new Promise<string>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as string);
      reader.readAsDataURL(blob!);
    });
    return { url, width: bitmap.width, height: bitmap.height };
  });
  expect(picture.width / 2, "setup: the picture is the box and its margin").toBeCloseTo(620, 0);
  expect(picture.height / 2).toBeCloseTo(420, 0);
  const box = { x: 450, y: 190, width: picture.width / 2, height: picture.height / 2 };
  await page.evaluate(
    (json) => window.__drawEngine!.loadScene(json),
    JSON.stringify({
      type: "osidraw",
      version: 1,
      source: "e2e",
      elements: [
        {
          ...rectangleElement("picture", box.x, box.y),
          ...box,
          type: "image",
          roundness: null,
          dataUrl: picture.url,
        },
      ],
    }),
  );
  await clickElement(board, 0);
  const { dialog } = await drawnLinesDialog(page, { x: 700, y: 330 });
  await expect(dialog.getByRole("status")).toHaveText(/^8 lines · /);
  await dialog.getByRole("button", { name: "Insert" }).click();
  await expect(dialog).toBeHidden();

  const back = ((await sceneElements(page)) as Stroke[]).filter((el) => el.type === "freedraw");
  expect(back, "as many lines as were drawn").toHaveLength(drawn.length);
  for (const stroke of drawn) {
    const was = onBoard(stroke);
    // The lines that came back along this stroke: every point of them within a unit and
    // a half of it. (A unit is 1.6 pixels of the picture as it was read.)
    const along = back.filter((line) => onBoard(line).every((p) => farFrom(p, was) <= 1.5));
    expect(along, `${stroke.id}: one line came back along it`).toHaveLength(1);
    const line = along[0]!;
    if (stroke.id !== "dot") {
      // All of it, from end to end. (One arm of the cross came back a twelfth short, 14
      // units, until thinning stopped eating slanted lines from one end.)
      const covered = lengthOf(onBoard(line)) / lengthOf(was);
      expect(covered, `${stroke.id}: how much of its length`).toBeGreaterThan(0.97);
      expect(covered).toBeLessThan(1.03);
      for (const end of [was[0]!, was[was.length - 1]!]) {
        expect(farFrom(end, onBoard(line)), `${stroke.id}: it reaches its end`).toBeLessThan(1.5);
      }
    }
    // As wide: within a fifth and a third of a unit.
    const widths = line.pressures!.map((p) => widthAt(line.strokeWidth!, p));
    const mean = widths.reduce((sum, width) => sum + width, 0) / widths.length;
    expect(
      Math.abs(mean - stroke.strokeWidth!),
      `${stroke.id}: ${mean.toFixed(2)} wide, drawn ${stroke.strokeWidth}`,
    ).toBeLessThan(stroke.strokeWidth! * 0.2 + 0.33);
  }
  const red = back.filter((el) => near(rgbOf(el.strokeColor ?? ""), [224, 49, 49], 40));
  expect(red.map((line) => onBoard(line).every((p) => farFrom(p, wave) <= 1.5))).toEqual([true]);
});
