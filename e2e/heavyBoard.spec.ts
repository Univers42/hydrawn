import type { Page } from "@playwright/test";
import { buildHeavyScene } from "../perf/scene-heavy.ts";
import {
  openBoard,
  rectangleElement,
  waitForCameraLanded,
  type Board,
  type SceneElement,
} from "./board.ts";
import { expect, test } from "./fixtures.ts";
import { forceFullRedraw, pixels } from "./redraw.ts";

/**
 * A board of 15,740 shapes, zoomed all the way out: a repaint of it does no work that paints
 * nothing (`docs/reference/rendering.md` › "The ruler", "What is not stroked", "How many
 * paths are kept").
 *
 * What is held is **counts**, which are the same on every machine: this browser paints in
 * software, and says nothing of how long a frame takes in one that does not. The one time
 * in here is a tripwire. The board is made up (`perf/scene-heavy.ts`) and as heavy as the
 * one this was first measured on.
 */

const SHAPES = 15_740;
/** One wheel event a frame, as a browser hands over a trackpad's. */
const STEPS = 150;
/** A place in the crowded part of the board, in the world: what the zooms are about. */
const AIM = { x: 5660, y: 4540 };

/** What the board's frames did since `resetDebugCounters`. */
interface Ruler {
  longestFrameMs: number;
  mostElementsPainted: number;
  wholeRepaints: number;
  clearStrokes: number;
  pathsMade: number;
  boxesWorkedOut: number;
}

interface Engine {
  camera: { x: number; y: number; scale: number };
  setGrid(grid: { enabled: boolean }): void;
  resetDebugCounters(): void;
  debugSnapshot(): { rendering: Ruler & { frames: number; dirty: boolean } };
}

async function openHeavyBoard(page: Page, scene: SceneElement[]): Promise<Board> {
  // The camera lands at once. And the gallery's small picture is put off: it is idle work on
  // paths of its own, in the middle of whatever is counted.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  const board = await openBoard(page, "heavy", { scene });
  await page.keyboard.press("Shift+Digit1");
  await waitForCameraLanded(page);
  await atRest(page);
  return board;
}

/** Until no frame is owed: the hand has let go, and the picture after it is painted. */
const atRest = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const engine = window.__drawEngine as unknown as Engine;
    do await new Promise((done) => requestAnimationFrame(done));
    while (engine.debugSnapshot().rendering.dirty);
  });

/** Zooms by `STEPS` wheel events, one a frame, lets go, and says what the frames did. */
async function zoom(page: Page, way: "in" | "out"): Promise<Ruler> {
  await page.evaluate(
    async ([steps, deltaY, aim]) => {
      const engine = window.__drawEngine as unknown as Engine;
      const canvas = document.querySelector("canvas")!;
      const { left, top } = canvas.getBoundingClientRect();
      const { x, y, scale } = engine.camera;
      const at = { clientX: left + aim.x * scale + x, clientY: top + aim.y * scale + y };
      engine.resetDebugCounters();
      for (let step = 0; step < steps; step += 1) {
        canvas.dispatchEvent(
          new WheelEvent("wheel", {
            ...at,
            deltaY,
            ctrlKey: true,
            bubbles: true,
            cancelable: true,
          }),
        );
        await new Promise((done) => requestAnimationFrame(done));
      }
    },
    [STEPS, way === "in" ? -25 : 25, AIM] as const,
  );
  await atRest(page);
  return page.evaluate(() => (window.__drawEngine as unknown as Engine).debugSnapshot().rendering);
}

test("a repaint strokes nothing in a colour nobody can see", async ({ page }) => {
  test.setTimeout(180_000);
  const scene = buildHeavyScene() as unknown as SceneElement[];
  expect(scene.length).toBe(SHAPES);
  const clear = scene.filter((element) => element.strokeColor === "transparent").length;
  expect(clear, "setup: outlines in no colour").toBeGreaterThan(9_000);
  await openHeavyBoard(page, scene);

  const seen = await page.evaluate(async () => {
    const engine = window.__drawEngine as unknown as Engine;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    engine.setGrid({ enabled: true });
    await frame();
    await frame();
    // What reaches the canvas, asked of the canvas: a clear colour reads back with no alpha
    // however it was written.
    const pen = CanvasRenderingContext2D.prototype;
    const { stroke, fill } = pen;
    const calls = { strokes: 0, clearStrokes: 0, clearFills: 0 };
    const isClear = (style: unknown) => /^rgba\(.*, 0\)$/.test(String(style));
    pen.stroke = function (this: CanvasRenderingContext2D, ...path: [Path2D]) {
      calls.strokes += 1;
      if (isClear(this.strokeStyle)) calls.clearStrokes += 1;
      stroke.apply(this, path);
    } as typeof stroke;
    pen.fill = function (this: CanvasRenderingContext2D, ...path: [Path2D]) {
      if (isClear(this.fillStyle)) calls.clearFills += 1;
      fill.apply(this, path);
    } as typeof fill;
    engine.resetDebugCounters();
    const { rendering: reset } = engine.debugSnapshot();
    engine.setGrid({ enabled: false });
    await frame();
    await frame();
    Object.assign(pen, { stroke, fill });
    return { calls, reset, rendering: engine.debugSnapshot().rendering };
  });

  const { calls, reset, rendering } = seen;
  console.log(
    `  one repaint: ${calls.strokes} strokes, ${calls.clearStrokes} of them and ` +
      `${calls.clearFills} fills in no colour; the engine counts ${rendering.clearStrokes}, ` +
      `${rendering.pathsMade} paths, ${rendering.boxesWorkedOut} boxes, ` +
      `${rendering.longestFrameMs.toFixed(0)} ms`,
  );
  expect(reset, "a reset").toMatchObject({
    longestFrameMs: 0,
    mostElementsPainted: 0,
    wholeRepaints: 0,
    clearStrokes: 0,
    pathsMade: 0,
    boxesWorkedOut: 0,
  });
  expect(rendering.wholeRepaints, "one repaint").toBe(1);
  expect(rendering.mostElementsPainted, "of the whole board").toBe(SHAPES);
  expect(calls.strokes, "with the outlines there are").toBeGreaterThan(1_000);
  expect(calls.clearStrokes, "strokes in no colour, as the canvas has them").toBe(0);
  expect(rendering.clearStrokes, "and as the engine counts them").toBe(0);
});

test("a second zoom out finds the paths the first one made", async ({ page }) => {
  test.setTimeout(240_000);
  await openHeavyBoard(page, buildHeavyScene() as unknown as SceneElement[]);
  const zooms = [];
  for (const way of ["in", "out", "in", "out"] as const) {
    const ruler = await zoom(page, way);
    console.log(
      `  zoom ${way}: ${ruler.pathsMade} paths made, ${ruler.wholeRepaints} whole repaints, ` +
        `${ruler.clearStrokes} strokes in no colour, at most ${ruler.mostElementsPainted} ` +
        `painted in a frame, ${ruler.boxesWorkedOut} boxes, longest ${ruler.longestFrameMs.toFixed(0)} ms`,
    );
    zooms.push(ruler);
  }
  const [firstIn, firstOut, , second] = zooms;
  expect(
    firstIn!.pathsMade + firstOut!.pathsMade,
    "setup: paths of their own for the details a zoom goes through",
  ).toBeGreaterThan(1_000);
  // Never in one frame, in nor out: a part a frame, until the picture is whole.
  expect(second!.wholeRepaints, "setup: the board is painted on the way out").toBeGreaterThan(0);
  for (const [index, { mostElementsPainted }] of zooms.entries()) {
    expect(mostElementsPainted, `shapes painted in one frame, zoom ${index}`).toBeLessThanOrEqual(
      2_000,
    );
  }
  expect(second!.pathsMade, "paths made again in the second zoom out").toBeLessThan(1_000);
  expect(second!.clearStrokes).toBe(0);
  // Not a promise, which no browser painting in software can hold: a tripwire.
  expect(second!.longestFrameMs).toBeLessThan(2_000);
});

test("a board of coloured loops keeps their paths too", async ({ page }) => {
  test.setTimeout(120_000);
  // Drawn by hand and filled: the colour has a path of its own, beside the ink's.
  const across = 25;
  const loops = Array.from({ length: 400 }, (_, index) => {
    const points = Array.from({ length: 30 }, (_, step) => {
      const turn = (step / 29) * 2 * Math.PI;
      // Each of a size of its own: loops alike would share one path.
      return [(150 + index / 10) * (Math.cos(turn) - 1), 150 * Math.sin(turn)];
    });
    points[points.length - 1] = [...points[0]!];
    return {
      ...rectangleElement(
        `loop-${index}`,
        (index % across) * 480,
        Math.floor(index / across) * 480,
      ),
      type: "freedraw",
      backgroundColor: "#ffd43b",
      width: 300,
      height: 300,
      points,
    } as SceneElement;
  });
  await openHeavyBoard(page, loops);
  const zooms = [];
  for (const way of ["in", "out", "in", "out"] as const) zooms.push(await zoom(page, way));
  const second = zooms[3]!;
  expect(second.mostElementsPainted, "setup: it ends on all of them").toBe(loops.length);
  expect(second.pathsMade, "paths made again in the second zoom out").toBe(0);
});

for (const dpr of [1, 2]) {
  test.describe(`a pan over the whole board, at ${dpr} device pixels a pixel`, () => {
    test.use({ deviceScaleFactor: dpr });

    test("paints strips of it, and all of it only at rest", async ({ page }) => {
      test.setTimeout(240_000);
      await openHeavyBoard(page, buildHeavyScene() as unknown as SceneElement[]);
      // With everything in sight, and then at a zoom of 7.4%, a little nearer.
      for (const scale of [null, 0.074]) {
        const pan = await page.evaluate(
          async ([steps, scale]) => {
            const engine = window.__drawEngine as unknown as Engine & {
              zoomAt(x: number, y: number, factor: number): void;
            };
            const canvas = document.querySelector("canvas")!;
            const { left, top, width, height } = canvas.getBoundingClientRect();
            if (scale) engine.zoomAt(width / 2, height / 2, scale / engine.camera.scale);
            // At rest for a second: the first step is to be one in motion all the same.
            await new Promise((done) => setTimeout(done, 1_000));
            const seen = { scale: engine.camera.scale, first: 0, whole: 0, late: 0, longestMs: 0 };
            for (let step = 0; step < steps; step += 1) {
              // Counted a frame at a time: one that painted strips is told from one that did not.
              engine.resetDebugCounters();
              const turned = performance.now();
              const way = step % 50 < 25 ? 1 : -1;
              canvas.dispatchEvent(
                new WheelEvent("wheel", {
                  deltaX: -28 * way,
                  deltaY: -12 * way,
                  clientX: left + width / 2,
                  clientY: top + height / 2,
                  bubbles: true,
                  cancelable: true,
                }),
              );
              await new Promise((done) => requestAnimationFrame(done));
              const { wholeRepaints, longestFrameMs } = engine.debugSnapshot().rendering;
              if (step === 0) seen.first = wholeRepaints;
              // In motion for 140 ms after a step; a frame later than that is one at rest.
              if (performance.now() - turned >= 140) seen.late += 1;
              seen.whole += wholeRepaints;
              if (wholeRepaints === 0) seen.longestMs = Math.max(seen.longestMs, longestFrameMs);
            }
            engine.resetDebugCounters();
            return seen;
          },
          [STEPS, scale] as const,
        );
        await atRest(page);
        const { wholeRepaints: rest } = await page.evaluate(
          () => (window.__drawEngine as unknown as Engine).debugSnapshot().rendering,
        );
        console.log(
          `  a pan at ${(pan.scale * 100).toFixed(1)}%, dpr ${dpr}:`,
          pan,
          `rest ${rest}`,
        );
        // At any number of pixels a pixel: a heavy board moves at the size it rests at.
        expect(pan.first, "whole repaints in the first frame").toBe(0);
        expect(pan.whole, "and on the way").toBeLessThanOrEqual(pan.late);
        // With everything in sight the picture the pan began with holds the whole board: it is
        // moved, never carried, and where the pan ends, which is where it began, it is the
        // exact one.
        expect(rest, "and at rest").toBe(scale === null ? 0 : 1);
        // A time, and this machine's, painting in software: a strip fits in a frame, where the
        // whole board took several. GitHub's runner is three to four times slower.
        // And by the pixels: at two a pixel the picture moved and the strips painted are four
        // times as many, where they were as many while the board moved at a lower resolution —
        // which cost the whole board painted as the move began, and again as it ended.
        expect(pan.longestMs, "the longest frame that painted strips").toBeLessThan(
          (process.env["CI"] ? 50 : 16.7) * dpr * dpr,
        );
      }
    });
  });
}

/**
 * The camera is at rest 140 ms after each notch of a wheel, and the exact picture of the board
 * was painted in that one frame: every shape in sight, at every notch. It is painted a part a
 * frame under the picture the board had (`render/append.rs` › `plan_slices`), and is the
 * board painted whole all the same.
 */
test("the board come to rest after a notch of zoom is painted a part a frame, and exactly", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const board = await openHeavyBoard(page, buildHeavyScene() as unknown as SceneElement[]);
  await page.evaluate(async () => {
    const engine = window.__drawEngine as unknown as Engine & {
      zoomAt(x: number, y: number, factor: number): void;
    };
    const { width, height } = document.querySelector("canvas")!.getBoundingClientRect();
    engine.zoomAt(width / 2, height / 2, 1.1);
    // The frame of the notch shows the picture it had, stretched. What is counted comes after.
    await new Promise((done) => requestAnimationFrame(done));
    engine.resetDebugCounters();
  });
  await atRest(page);
  const { wholeRepaints, mostElementsPainted } = await page.evaluate(
    () => (window.__drawEngine as unknown as Engine).debugSnapshot().rendering,
  );
  console.log(`  at rest after a notch: at most ${mostElementsPainted} painted in a frame`);
  expect(wholeRepaints, "the picture is whole once").toBe(1);
  expect(mostElementsPainted, "setup: it was painted").toBeGreaterThan(0);
  expect(mostElementsPainted, "shapes painted in one frame").toBeLessThanOrEqual(2_000);
  const shown = await pixels(board);
  await forceFullRedraw(board);
  expect(shown === (await pixels(board)), "what is shown differs from drawing it all again").toBe(
    true,
  );
});

test("the board drawn back from is painted further out a part a frame, and exactly", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const board = await openHeavyBoard(page, buildHeavyScene() as unknown as SceneElement[]);
  // Closer first, so that there is a board around the screen to draw back into.
  await page.evaluate(() => {
    const engine = window.__drawEngine as unknown as Engine & {
      zoomAt(x: number, y: number, factor: number): void;
    };
    const { width, height } = document.querySelector("canvas")!.getBoundingClientRect();
    engine.zoomAt(width / 2, height / 2, 3);
  });
  await atRest(page);
  await page.evaluate(async () => {
    const engine = window.__drawEngine as unknown as Engine & {
      zoomAt(x: number, y: number, factor: number): void;
    };
    const { width, height } = document.querySelector("canvas")!.getBoundingClientRect();
    engine.resetDebugCounters();
    // Four notches of a wheel, a few frames apart: each one while the last is still in hand.
    for (let notch = 0; notch < 4; notch += 1) {
      engine.zoomAt(width / 2, height / 2, 1 / 1.2);
      for (let frame = 0; frame < 3; frame += 1) {
        await new Promise((done) => requestAnimationFrame(done));
      }
    }
  });
  await atRest(page);
  const { mostElementsPainted } = await page.evaluate(
    () => (window.__drawEngine as unknown as Engine).debugSnapshot().rendering,
  );
  console.log(`  drawn back from: at most ${mostElementsPainted} painted in a frame`);
  expect(mostElementsPainted, "setup: it was painted").toBeGreaterThan(0);
  expect(mostElementsPainted, "shapes painted in one frame").toBeLessThanOrEqual(2_000);
  const shown = await pixels(board);
  await forceFullRedraw(board);
  expect(shown === (await pixels(board)), "what is shown differs from drawing it all again").toBe(
    true,
  );
});
