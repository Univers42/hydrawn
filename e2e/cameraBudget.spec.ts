import type { Page } from "@playwright/test";
import { buildScene } from "../perf/scene.ts";
import { focusBoard, openBoard, wheelAt } from "./board.ts";
import { expect, test } from "./fixtures.ts";

/**
 * Panning and zooming a board of thousands of elements stays inside a frame.
 *
 * Held against our own CPU per frame — building the display list and issuing the drawing
 * (`debugSnapshot().rendering.p95CpuMs`) — never against the rAF interval: CI and the lab
 * machines rasterise through SwiftShader, where the interval measures the compositor
 * rather than the page (`perf/measure.ts`). `perf/` compares the same gestures against
 * Excalidraw; this is the budget the gate keeps.
 */

const FRAME_BUDGET_MS = 1000 / 60;

interface Rendering {
  frames: number;
  p95CpuMs: number;
  p95PaintMs: number;
  medianBuildMs: number;
  medianPaintMs: number;
  p95FrameMs: number;
  elementsRendered: number;
  redraws: number;
}

/**
 * The boards held. 2,000 is a large drawing; 5,000 is a board zoomed all the way out, a
 * quarter of what one may hold. Both go through the same gestures.
 *
 * A frame with nothing new to show is neither painted nor counted (the engine's
 * `frame_due`), so the frames a phase is read from are the ones its wheel steps asked for,
 * about one a step. They are of two kinds, and each is held on its own:
 *
 * - **The ordinary frame moves the picture it had.** Its build and its paint are the
 *   medians, a fraction of a millisecond together, and are held to one frame on every
 *   machine. If every frame painted the board again, this is what would say so.
 * - **A full repaint**, when a zoom has stretched the kept picture too far. It comes once in
 *   seven or eight wheel steps — 21 of 150 frames for 2,000 and 18 for 5,000 — which is more
 *   than one frame in twenty, so the zoom's p95 **is** a full repaint: 4.7 ms for 2,000 and
 *   6.4 ms for 5,000, in the Playwright image on a developer's machine (2027-01-02). With
 *   2,000 or more in sight the picture is kept stretched to three times (`Reach::HEAVY`);
 *   this zoom goes in to where fewer are, and a frame that light keeps the light rule. A pan has none until it
 *   rests: the picture follows it (`pannedPicture.spec.ts`), and its p95 is a strip painted,
 *   1 ms. It had 16 of 151 until then, 10.2 and 19.1 ms each. How often is held by
 *   `REPAINTS_AT_MOST`; what one costs by `repaintMs`, three to four times dearer on
 *   GitHub's shared runner, so `CI` gets a tripwire and not a promise of sixty a second there.
 *
 * Until 2027-01-01 the repeats after each wheel step were painted and counted, four or so
 * a step, and hid the full repaints past the 95th percentile: the same 15 and 24 repaints
 * among 591 and 604 frames. What the device in her hand does is `/bench`'s to say.
 */
const CI = Boolean(process.env["CI"]);
const BOARDS = [
  { count: 2000, name: "2,000", repaintMs: (CI ? 4 : 1) * FRAME_BUDGET_MS },
  { count: 5000, name: "5,000", repaintMs: (CI ? 6 : 2) * FRAME_BUDGET_MS },
] as const;

/**
 * Of a phase's 150 wheel steps, how many may paint the whole board again: one in five of a
 * zoom's, and of a pan's only the picture it rests on, with one more for a slow machine.
 */
const REPAINTS_AT_MOST = { pan: 2, zoom: 30 };

for (const { count, name, repaintMs } of BOARDS) {
  test(`${name} elements, all on screen, pan and zoom inside a 60Hz frame`, async ({ page }) =>
    panAndZoom(page, count, name, repaintMs));
}

async function panAndZoom(page: Page, count: number, name: string, repaintMs: number) {
  test.setTimeout(180_000);
  // The camera lands at once, so what is timed is the frames the wheel asks for.
  await page.emulateMedia({ reducedMotion: "reduce" });
  // A grid of ordinary shapes, 40 across, half of them hachure-filled.
  const board = await openBoard(page, "budget", { scene: buildScene(count, "small") });
  await focusBoard(board);
  // Everything on screen at once, so culling cannot do the work for us.
  await page.keyboard.press("Shift+Digit1");
  const rendering = () =>
    page.evaluate(() => window.__drawEngine!.debugSnapshot().rendering as unknown as Rendering);
  await expect.poll(async () => (await rendering()).elementsRendered).toBe(count);
  const middle = { x: board.box.width / 2, y: board.box.height / 2 };

  // The engine keeps the last 120 frames it painted. Each phase asks for more than that, a
  // frame for a wheel step, so the window it is judged on holds its own frames only —
  // never the first paint's.
  const phase = async (gesture: keyof typeof REPAINTS_AT_MOST, run: () => Promise<void>) => {
    const before = await rendering();
    await run();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    const after = await rendering();
    console.log(
      `  ${name} elements, ${gesture}: p95 cpu ${after.p95CpuMs.toFixed(2)}ms` +
        ` (p95 paint ${after.p95PaintMs.toFixed(2)}ms, median build ${after.medianBuildMs.toFixed(2)}ms,` +
        ` median paint ${after.medianPaintMs.toFixed(2)}ms)` +
        ` over ${after.frames - before.frames} frames, ${after.elementsRendered} drawn;` +
        ` p95 interval ${after.p95FrameMs.toFixed(1)}ms, ${after.redraws - before.redraws} repainted in full`,
    );
    expect(after.frames - before.frames).toBeGreaterThanOrEqual(120);
    expect(after.elementsRendered).toBe(count);
    expect(after.medianBuildMs + after.medianPaintMs).toBeLessThan(FRAME_BUDGET_MS);
    expect(after.redraws - before.redraws).toBeLessThanOrEqual(REPAINTS_AT_MOST[gesture]);
    expect(after.p95CpuMs).toBeLessThan(repaintMs);
    return after;
  };

  // Back and forth, so every element stays on screen throughout.
  await phase("pan", async () => {
    for (let i = 0; i < 150; i += 1) {
      const way = i % 20 < 10 ? 1 : -1;
      await wheelAt(board, middle, { x: 14 * way, y: 9 * way });
    }
  });

  // In to about 1.7x and back out to everything.
  await phase("zoom", async () => {
    for (let i = 0; i < 75; i += 1) await wheelAt(board, middle, { y: -40 }, { ctrl: true });
    for (let i = 0; i < 75; i += 1) await wheelAt(board, middle, { y: 40 }, { ctrl: true });
  });
}
