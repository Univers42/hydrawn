import type { Page } from "@playwright/test";
import { buildScene } from "../perf/scene.ts";
import { focusBoard, openBoard, type SceneElement } from "./board.ts";
import { expect, test } from "./fixtures.ts";

/**
 * A held scene of 2,000 elements with one of them moving paints that one, inside a 60Hz
 * frame.
 *
 * `cameraBudget.spec.ts` holds the path a board rests on: a pan or a zoom reuses the layer
 * it has, and repaints a handful of times in 150 frames. A played scene with a mover in it
 * used to be the other thing entirely: a new moment in which something has moved is a new
 * picture (`engine/playback.rs` › `set_playback_at`), and a new picture was every element
 * on screen painted again — 7 ms a frame in the Playwright image on a developer's machine,
 * and 18 to 28 ms on GitHub's shared runner, which is over a frame.
 *
 * Now what the show moves is live for the painter, as what a drag holds is
 * (`engine/live.rs`, `docs/reference/rendering.md` › "While a show is on"): everything
 * under the mover is one kept picture, everything over it another, and a moment copies
 * the two and paints the mover. So this holds three things, and the first two are what
 * make the third true on any machine:
 *
 * - a moment paints **the mover and nothing else** — one element, not 2,001;
 * - neither kept picture is painted again while only the mover moves;
 * - and the frame fits a 60Hz budget — **the same budget on CI as anywhere**.
 *
 * Held against our own CPU per frame, never the rAF interval, for `cameraBudget.spec.ts`'s
 * reason.
 */

const FRAME_BUDGET_MS = 1000 / 60;
/**
 * What a moment of the show may cost: one 60Hz frame, with no exception for `CI`.
 *
 * While a moment was a full repaint this was three frames on GitHub's shared runner, a
 * tripwire and not a promise (18.0, 18.0 and 27.8 ms p95 there, runs 52380850049,
 * 52380859159 and 52380377894, 2026-12-28). A moment is one element now, and a fourfold
 * slower machine has room to spare. If this ever needs a `process.env.CI` branch again,
 * the kept layers have stopped being kept: read the counts this test logs first.
 */
const REPAINT_BUDGET_MS = FRAME_BUDGET_MS;
/** How many moments are shown. The engine keeps the last 120 frames; these are all of them. */
const MOMENTS = 150;
/** The shape that bobs: in the middle of the stack, so there is a layer under it and one over. */
const MOVER = 1020;

interface Rendering {
  frames: number;
  p95CpuMs: number;
  p95PaintMs: number;
  medianBuildMs: number;
  medianPaintMs: number;
  elementsRendered: number;
  elementsPainted: number;
  elementsPaintedTotal: number;
  redraws: number;
  reuses: number;
}

const rendering = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.debugSnapshot().rendering as unknown as Rendering);

/**
 * The budget board's 40x50 grid of ordinary shapes, all of them in one scene and there at
 * once — and one in the middle of it told to bob, when `moving`.
 */
function heldScene(moving: boolean): SceneElement[] {
  const shapes = buildScene(2000, "small").map((element) => ({
    ...element,
    frameId: "scene",
    enter: { kind: "none" },
  })) as unknown as SceneElement[];
  const [left, top, right, bottom] = shapes.reduce<[number, number, number, number]>(
    ([x0, y0, x1, y1], shape) => [
      Math.min(x0, shape.x),
      Math.min(y0, shape.y),
      Math.max(x1, shape.x + shape.width),
      Math.max(y1, shape.y + shape.height),
    ],
    [Infinity, Infinity, -Infinity, -Infinity],
  );
  const frame = {
    ...shapes[0]!,
    id: "scene",
    type: "frame",
    x: left - 40,
    y: top - 40,
    width: right - left + 80,
    height: bottom - top + 80,
    backgroundColor: "transparent",
    frameId: null,
    enter: undefined,
    name: "scene",
    pathStep: 0,
  } as unknown as SceneElement;
  if (moving) shapes[MOVER]!.motion = [{ kind: "bob" }];
  return [frame, ...shapes];
}

/** Until no frame has been painted for a while: the camera has landed and nothing is owed. */
async function settled(page: Page): Promise<Rendering> {
  let last = -1;
  await expect
    .poll(
      async () => {
        const { frames } = await rendering(page);
        const still = frames === last;
        last = frames;
        return still;
      },
      { intervals: [200] },
    )
    .toBe(true);
  return rendering(page);
}

/**
 * The first moment of the held scene, then `MOMENTS` more, 16.7 ms apart, one a frame as
 * the player shows them. What is counted is the moments after the first: that one is the
 * show beginning, which paints both kept pictures as it must.
 */
async function hold(page: Page) {
  // Long after everything has arrived.
  await page.evaluate(() =>
    (window.__drawEngine as unknown as { setPlayback(frame: string, t: number): void }).setPlayback(
      "scene",
      1e6,
    ),
  );
  const before = await settled(page);
  await page.evaluate(async (moments) => {
    const engine = window.__drawEngine as unknown as {
      setPlayback(frame: string, t: number): void;
    };
    const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)));
    for (let moment = 1; moment <= moments; moment += 1) {
      engine.setPlayback("scene", 1e6 + moment * 16.7);
      await frame();
    }
    await frame();
  }, MOMENTS);
  const after = await rendering(page);
  return {
    after,
    frames: after.frames - before.frames,
    redraws: after.redraws - before.redraws,
    reuses: after.reuses - before.reuses,
    painted: after.elementsPaintedTotal - before.elementsPaintedTotal,
  };
}

async function open(page: Page, moving: boolean) {
  // The camera lands at once, so what is timed is the show and not the fit.
  await page.emulateMedia({ reducedMotion: "reduce" });
  const board = await openBoard(page, "motion-budget", { scene: heldScene(moving) });
  await focusBoard(board);
  // Everything on screen at once, so culling cannot do the work for us.
  await page.keyboard.press("Shift+Digit1");
  // The 2,000 shapes and the frame they are in.
  await expect.poll(async () => (await rendering(page)).elementsRendered).toBe(2001);
  await settled(page);
}

test("2,000 elements held in a scene with one of them bobbing: a moment paints the one that moved and neither kept layer, inside one 60Hz frame on every machine", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await open(page, true);
  const { after, frames, redraws, reuses, painted } = await hold(page);
  console.log(
    `  2,000 elements, one bobbing: p95 cpu ${after.p95CpuMs.toFixed(2)}ms` +
      ` (p95 paint ${after.p95PaintMs.toFixed(2)}ms, median paint ${after.medianPaintMs.toFixed(2)}ms,` +
      ` median build ${after.medianBuildMs.toFixed(2)}ms)` +
      ` over ${frames} frames; ${after.elementsRendered} on screen, ${painted} painted in all,` +
      ` ${(painted / frames).toFixed(2)} a frame; ${redraws} frames painted a kept layer,` +
      ` ${reuses} kept both; held to ${REPAINT_BUDGET_MS.toFixed(1)}ms`,
  );
  // The window the figure is read from holds this show's frames and no others.
  expect(frames).toBeGreaterThanOrEqual(120);
  // All of it is still on screen: nothing was culled to make the frame cheap.
  expect(after.elementsRendered).toBe(2001);
  // What the gate is on. One element a frame: the one that moved.
  expect(after.elementsPainted, "the last moment painted the mover").toBe(1);
  expect(painted, "and so did every moment before it: one element a frame").toBe(frames);
  expect(redraws, "neither kept layer was painted again").toBe(0);
  expect(reuses, "every moment copied the two it had").toBe(frames);
  expect(after.p95CpuMs).toBeLessThan(REPAINT_BUDGET_MS);
});

test("the same 2,000 with nothing moving are painted once, however many moments go by", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await open(page, false);
  const { redraws, painted } = await hold(page);
  // The first moment is the played scene's own picture — no frame has a border in a show —
  // and it was painted before the count began. Nothing is live, so there is one layer and
  // it is kept: no moment after it paints anything.
  expect(redraws, "a held scene of still things is one picture").toBe(0);
  expect(painted, "and none of it is painted again").toBe(0);
});
