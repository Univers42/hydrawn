import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  inkArea,
  openBoard,
  pickEraser,
  pickTool,
  rectangleElement,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * A stroke carries its own width (`docs/reference/drawing.md` › "A stroke carries its own
 * width").
 *
 * The engine proves the law and every carry (`ci_freehand_pressure.rs`): how wide a
 * pressure is, that a stroke with none is the stroke it always was, that a cut, a piece and
 * a point taken out keep the two lists one for one. What is held here is what only the
 * canvas and a real pointer show: a pen's pressure reaches the stroke through the host,
 * the ink is as wide on the glass as the document says, a marker's line has round ends
 * where a mouse's is drawn to a point, and the Draw entrance draws it as wide as it will be.
 *
 * The pen is the browser's own: `Input.dispatchMouseEvent` with `pointerType: "pen"` and a
 * `force`, which the page receives as pointer events of a pen with that `pressure`. No
 * event is made up in the page.
 */

type Sample = { x: number; y: number; pressure: number };

const NO_PEN = "only Chromium's protocol has a pen";

/** One frame: the host hands the engine one move a frame, the last it was given. */
const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

/**
 * A pen drawn through `samples`, canvas-relative, pressed as each says. A frame is let
 * pass after every move so that every sample is a point of the stroke.
 */
async function penStroke(page: Page, board: Board, samples: readonly Sample[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const event = (type: "mousePressed" | "mouseMoved" | "mouseReleased", sample: Sample) =>
    cdp.send("Input.dispatchMouseEvent", {
      type,
      x: board.box.x + sample.x,
      y: board.box.y + sample.y,
      button: "left",
      buttons: type === "mouseReleased" ? 0 : 1,
      clickCount: type === "mouseMoved" ? 0 : 1,
      pointerType: "pen",
      // A pen that has left the glass presses on nothing.
      force: type === "mouseReleased" ? 0 : sample.pressure,
    });
  const [first, ...rest] = samples;
  await event("mousePressed", first!);
  for (const sample of rest) {
    await event("mouseMoved", sample);
    await nextFrame(page);
  }
  await event("mouseReleased", samples.at(-1)!);
  await nextFrame(page);
  await cdp.detach();
}

/**
 * Sixty-one samples 6 apart along y = 400, from x = 500, each pressed as `press` says.
 *
 * Six apart on purpose. A stroke with no pressures is as wide as its samples are close:
 * at 6 a sample it is about three quarters of its width, which no part of a stroke pressed
 * from a light touch to a hard one is except its very middle. So a stroke drawn from its
 * speed and one drawn from its pressures cannot be mistaken for each other at either end.
 */
const SAMPLES = 61;
const STEP = 6;
const along = (press: (share: number) => number): Sample[] =>
  Array.from({ length: SAMPLES }, (_, i) => ({
    x: 500 + STEP * i,
    y: 400,
    pressure: press(i / (SAMPLES - 1)),
  }));

/** From a light touch where it begins to as hard as a pen goes where it ends. */
const harder = along((share) => 0.1 + 0.9 * share);

/** How wide the ink is across the line at `x`: the mean of three pixel columns. */
const widthAt = async (page: Page, x: number, y: number, reach = 12) => {
  const column = Math.round(x);
  const area = await inkArea(page, {
    left: column - 1,
    right: column + 2,
    top: Math.round(y) - reach,
    bottom: Math.round(y) + reach,
  });
  return area / 3;
};

/** How long the ink is along the row at `y`, between two x: the mean of three pixel rows. */
const lengthAlong = async (page: Page, y: number, left: number, right: number) =>
  (await inkArea(page, { left, right, top: y - 1, bottom: y + 2 })) / 3;

const strokesOf = async (page: Page) =>
  (await sceneElements(page)).filter((element) => element.type === "freedraw");

const strokeWidthButton = (page: Page, label: string) =>
  page.getByRole("group", { name: "Stroke width" }).getByRole("button", { name: label });

/** A straight freehand stroke of sixteen samples 20 apart, 12 wide, as a document has one. */
const straight = (id: string, x: number, y: number, more: Partial<SceneElement> = {}) =>
  ({
    ...rectangleElement(id, x, y),
    type: "freedraw",
    width: 300,
    height: 1,
    strokeWidth: 12,
    points: Array.from({ length: 16 }, (_, i) => [i * 20, 0]),
    ...more,
  }) as SceneElement;

const ALL_THE_WAY = Array.from({ length: 16 }, () => 1);

test("a pen's stroke is thin where it touched lightly and thick where it pressed", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", NO_PEN);
  const board = await openBoard(page);
  await pickTool(page, "Draw");
  await strokeWidthButton(page, "L").click();
  await penStroke(page, board, harder);

  const [stroke, ...others] = await strokesOf(page);
  expect(others, "one stroke").toEqual([]);
  expect(stroke!.strokeWidth).toBe(4);
  const points = stroke!.points!;
  expect(stroke!.pressures, "the pen's pressure reached the stroke").toBeDefined();
  const pressures = stroke!.pressures!;
  // The pen is lifted where it last moved, and the release is a point of its own there, pressed
  // on nothing, as the oracle writes one (`App.tsx@1118751f:11670-11698`).
  expect(points.length, "a point for every sample, and one for the release").toBe(
    harder.length + 1,
  );
  expect(pressures.at(-1), "pressed on nothing as it was lifted").toBe(0);
  // One for each point, in the order drawn, as the pen pressed: to a thousandth.
  expect(pressures.length).toBe(points.length);
  for (const [index, sample] of harder.entries()) {
    expect(pressures[index], `sample ${index}`).toBeCloseTo(sample.pressure, 2);
  }
  expect(stroke!.simulatePressure, "and they are what it is drawn from").toBeUndefined();

  // On the glass, at three of its points: as wide as that point was pressed. The whole of
  // its width at 1, two fifths of it at 0 (`freehand.rs` › `radius_for_pressure`).
  const measured: number[] = [];
  for (const index of [6, 30, 54]) {
    const [x, y] = [stroke!.x + points[index]![0], stroke!.y + points[index]![1]];
    const wide = await widthAt(page, x, y);
    const told = 4 * (0.4 + 0.6 * pressures[index]!);
    expect(
      Math.abs(wide - told),
      `point ${index}: ${wide} on the glass, ${told} told`,
    ).toBeLessThan(0.3);
    measured.push(wide);
  }
  expect(
    measured[2]! / measured[0]!,
    "thick where it pressed, thin where it did not",
  ).toBeGreaterThan(1.5);

  // And written out, it is its outline: a line of one width cannot be it.
  const svg = await page.evaluate(() =>
    (window.__drawEngine as unknown as { exportSvg(): string | null }).exportSvg(),
  );
  expect(svg).toContain("<path ");
  expect(svg).not.toContain("<polyline");
});

test("with Pressure at Variable, a mouse and a pen that says one number all the way draw the stroke they always drew", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", NO_PEN);
  const board = await openBoard(page);
  await pickTool(page, "Draw");
  await strokeWidthButton(page, "L").click();
  // The row's other choice, Constant, is the default and an even line (`penMarker.spec.ts`).
  await page
    .getByRole("group", { name: "Pressure" })
    .getByRole("button", { name: "Variable" })
    .click();
  // One smoothing for both: until it is set, a pen's is less than a mouse's.
  await page.getByRole("slider", { name: "Smoothing" }).fill("50");
  // A mouse reports a half for as long as its button is down.
  await page.mouse.move(board.box.x + 500, board.box.y + 300);
  await page.mouse.down();
  for (let i = 1; i < SAMPLES; i++) {
    await page.mouse.move(board.box.x + 500 + STEP * i, board.box.y + 300);
    await nextFrame(page);
  }
  await page.mouse.up();
  // And a pen whose pressure never changes has told nothing: it is a finger on most glass.
  await penStroke(
    page,
    board,
    along(() => 0.8),
  );

  const strokes = await strokesOf(page);
  expect(strokes.length).toBe(2);
  for (const stroke of strokes) {
    expect("pressures" in stroke, "nothing of pressure is written").toBe(false);
    expect("simulatePressure" in stroke).toBe(false);
  }
  // The same gesture, the same line: drawn by the same samples they are the same points.
  expect(strokes[1]!.points).toEqual(strokes[0]!.points);

  // Drawn to a point: no ink past its last sample, where a marker's line has a round end.
  for (const stroke of strokes) {
    const last = stroke.points!.at(-1)!;
    const [x, y] = [Math.round(stroke.x + last[0]), Math.round(stroke.y + last[1])];
    const past = await inkArea(page, { left: x + 1, right: x + 5, top: y - 4, bottom: y + 4 });
    expect(past, "ink past the end").toBeLessThan(0.5);
  }
});

test("a stroke pressed the same all the way is one width with round ends, and one with no pressures is as it was", async ({
  page,
}) => {
  await openBoard(page, "marker", {
    scene: [straight("marker", 520, 300, { pressures: ALL_THE_WAY }), straight("plain", 520, 360)],
  });
  // The marker's line: 12 wide wherever it is measured.
  for (const x of [522, 560, 660, 780, 818]) {
    expect(Math.abs((await widthAt(page, x, 300)) - 12), `at x = ${x}`).toBeLessThan(0.5);
  }
  // Round ends: it reaches half its width past its first sample and past its last…
  expect(Math.abs((await lengthAlong(page, 300, 500, 840)) - 312), "end to end").toBeLessThan(1.5);
  expect(
    await inkArea(page, { left: 823, right: 825, top: 299, bottom: 301 }),
    "ink at the tip of the round end",
  ).toBeGreaterThan(3.6);
  // …and is round there, not square: nothing in the corner a square end would fill.
  for (const corner of [
    { left: 825, right: 826, top: 294, bottom: 295 },
    { left: 825, right: 826, top: 305, bottom: 306 },
    { left: 514, right: 515, top: 294, bottom: 295 },
    { left: 514, right: 515, top: 305, bottom: 306 },
  ]) {
    expect(await inkArea(page, corner), JSON.stringify(corner)).toBeLessThan(0.1);
  }

  // The same points with no pressures: a stroke a mouse drew. Its samples are far apart,
  // so it is thin — two fifths of its width — and it ends on its last sample, in a point.
  expect(Math.abs((await widthAt(page, 660, 360)) - 4.8), "thinned by its speed").toBeLessThan(0.5);
  expect(
    await inkArea(page, { left: 821, right: 827, top: 354, bottom: 366 }),
    "no ink past its end",
  ).toBeLessThan(0.6);
  expect(
    await inkArea(page, { left: 821, right: 827, top: 294, bottom: 306 }),
    "where the marker's line has half a disc of it",
  ).toBeGreaterThan(35);
});

test("the Draw entrance draws a pressed stroke as wide as it will be, round at the nib", async ({
  page,
}) => {
  await openBoard(page, "drawn-in", {
    scene: [
      {
        ...rectangleElement("scene", 440, 190),
        type: "frame",
        width: 480,
        height: 360,
        name: "scene",
        pathStep: 0,
      } as SceneElement,
      straight("marker", 520, 300, { pressures: ALL_THE_WAY, frameId: "scene" }),
    ],
  });
  const show = (at: number) =>
    page
      .evaluate((t) => window.__drawEngine!.setPlayback("scene", t), at)
      .then(() => nextFrame(page))
      .then(() => nextFrame(page));
  const drawMs = await page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);
  expect(drawMs, "the stroke takes time to draw").toBeGreaterThan(0);

  // Part of the way: part of the line, and what there is of it at its whole width.
  await show(drawMs * 0.5);
  const soFar = await lengthAlong(page, 300, 500, 840);
  expect(soFar, "some of it").toBeGreaterThan(40);
  expect(soFar, "and not all of it").toBeLessThan(290);
  expect(Math.abs((await widthAt(page, 530, 300)) - 12), "as wide as it will be").toBeLessThan(0.5);
  // The line so far is its round start, what is drawn, and the round nib: so the nib's
  // middle is half a width short of where the ink stops, and nothing is past it.
  const inkStops = 514 + soFar;
  expect(
    await inkArea(page, { left: Math.ceil(inkStops) + 1, right: 840, top: 290, bottom: 310 }),
    "nothing past the nib",
  ).toBeLessThan(0.5);
  // Round, as the end will be: the corner a square nib would fill, beside the nib, is paper.
  const beside = Math.floor(inkStops) - 1;
  expect(
    await inkArea(page, { left: beside, right: beside + 1, top: 294, bottom: 295 }),
    "the corner beside the nib",
  ).toBeLessThan(0.15);

  // And at the end it is the line it is at rest.
  await show(drawMs + 10_000);
  expect(Math.abs((await lengthAlong(page, 300, 500, 840)) - 312), "all of it").toBeLessThan(1.5);
});

test("a pen's stroke cut by the eraser is two strokes, each pressed as it was", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", NO_PEN);
  const board = await openBoard(page);
  await pickTool(page, "Draw");
  await penStroke(page, board, harder);
  const [whole] = await strokesOf(page);

  await pickEraser(page, "cut");
  await page.mouse.move(board.box.x + 680, board.box.y + 320);
  await page.mouse.down();
  await page.mouse.move(board.box.x + 680, board.box.y + 480, { steps: 8 });
  await page.mouse.up();

  const pieces = (await strokesOf(page)).sort((a, b) => a.x - b.x);
  expect(pieces.length, "cut in two").toBe(2);
  for (const piece of pieces) {
    expect(piece.pressures?.length, `${piece.id}: one pressure for each point`).toBe(
      piece.points!.length,
    );
  }
  const [before, after] = pieces as [SceneElement, SceneElement];
  // Each keeps the pressures of the samples it kept, and the end the cut made is pressed
  // as the stroke was there: between the samples either side of it.
  const kept = before.points!.length - 1;
  expect(before.pressures!.slice(0, kept)).toEqual(whole!.pressures!.slice(0, kept));
  expect(before.pressures!.at(-1)!).toBeGreaterThan(before.pressures!.at(-2)!);
  expect(after.pressures![0]!).toBeGreaterThan(before.pressures!.at(-1)!);
  expect(after.pressures!.slice(1)).toEqual(whole!.pressures!.slice(-(after.points!.length - 1)));
});
