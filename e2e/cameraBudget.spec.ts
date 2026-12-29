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
  p95FrameMs: number;
  elementsRendered: number;
  redraws: number;
}

/**
 * The boards held. 2,000 is a large drawing; 5,000 is a board zoomed all the way out, a
 * quarter of what one may hold. Both go through the same gestures.
 *
 * 2,000 is held to one frame on every machine: its p95 is a frame that moved the picture
 * it had (0.5 to 1.3 ms here). 5,000 is not the same promise. In a zoom, one frame in
 * twenty of the window the figure is read from paints all 5,000 again, so its p95 **is** a
 * full repaint: 9.9 ms in the Playwright image on a developer's machine (2026-12-29),
 * inside one frame — and three to four times that on GitHub's shared runner, which is
 * over one. So `CI` holds it to four frames: a tripwire for "every frame repaints", not a
 * promise of sixty a second there. What the device in her hand does is `/bench`'s to say.
 */
const BOARDS = [
  { count: 2000, name: "2,000", budgetMs: FRAME_BUDGET_MS },
  { count: 5000, name: "5,000", budgetMs: (process.env["CI"] ? 4 : 1) * FRAME_BUDGET_MS },
] as const;

for (const { count, name, budgetMs } of BOARDS) {
  test(`${name} elements, all on screen, pan and zoom inside a 60Hz frame`, async ({ page }) =>
    panAndZoom(page, count, name, budgetMs));
}

async function panAndZoom(page: Page, count: number, name: string, budgetMs: number) {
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

  // The engine keeps the last 120 frames. Each phase asks for more than that, so the
  // window it is judged on holds its own frames only — never the first paint's.
  const phase = async (gesture: string, run: () => Promise<void>) => {
    const before = await rendering();
    await run();
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    const after = await rendering();
    console.log(
      `  ${name} elements, ${gesture}: p95 cpu ${after.p95CpuMs.toFixed(2)}ms` +
        ` (p95 paint ${after.p95PaintMs.toFixed(2)}ms, median build ${after.medianBuildMs.toFixed(2)}ms)` +
        ` over ${after.frames - before.frames} frames, ${after.elementsRendered} drawn;` +
        ` p95 interval ${after.p95FrameMs.toFixed(1)}ms, ${after.redraws - before.redraws} repainted in full`,
    );
    expect(after.frames - before.frames).toBeGreaterThanOrEqual(120);
    return after;
  };

  // Back and forth, so every element stays on screen throughout.
  const pan = await phase("pan", async () => {
    for (let i = 0; i < 150; i += 1) {
      const way = i % 20 < 10 ? 1 : -1;
      await wheelAt(board, middle, { x: 14 * way, y: 9 * way });
    }
  });
  expect(pan.elementsRendered).toBe(count);
  expect(pan.p95CpuMs).toBeLessThan(budgetMs);

  // In to about 1.7x and back out to everything.
  const zoom = await phase("zoom", async () => {
    for (let i = 0; i < 75; i += 1) await wheelAt(board, middle, { y: -40 }, { ctrl: true });
    for (let i = 0; i < 75; i += 1) await wheelAt(board, middle, { y: 40 }, { ctrl: true });
  });
  expect(zoom.elementsRendered).toBe(count);
  expect(zoom.p95CpuMs).toBeLessThan(budgetMs);
}
