import type { Page } from "@playwright/test";
import { buildHeavyScene } from "../perf/scene-heavy.ts";
import { openBoard, rectangleElement, waitForCameraLanded, type SceneElement } from "./board.ts";
import { expect, test } from "./fixtures.ts";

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

async function openHeavyBoard(page: Page, scene: SceneElement[]): Promise<void> {
  // The camera lands at once. And the gallery's small picture is put off: it is a minute of
  // idle work on this board, on paths of its own, in the middle of whatever is counted.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    window.requestIdleCallback = () => 0;
  });
  await openBoard(page, "heavy", { scene });
  await page.keyboard.press("Shift+Digit1");
  await waitForCameraLanded(page);
  await atRest(page);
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
  expect(second!.mostElementsPainted, "setup: it ends on the whole board").toBeGreaterThanOrEqual(
    SHAPES,
  );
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
