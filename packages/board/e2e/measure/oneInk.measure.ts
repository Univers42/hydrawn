import { expect, test, type Page } from "@playwright/test";
import { element, openSeeded } from "../seeded.ts";

/**
 * What a frame costs with `oneInk` on, against the same board with it off: 10 000 shapes
 * under the dark theme, each frame a full redraw, 40 frames a run, two runs a side,
 * interleaved. The bound is the one the change was accepted under: the 95th
 * percentile with the option on is within 5 % or 1 ms of the one with it off.
 *
 * Caveat: the time is the page's own animation-frame callbacks, where the engine issues
 * its canvas commands. The browser's raster of those commands is not in it; it does not
 * depend on which colour was asked for. A busy machine moves both sides, which is why the
 * runs are interleaved and why this is a measure and not part of the gate.
 */

const STROKES = ["#1e1e1e", "#e03131", "#2f9e44", "#1971c2", "#f08c00", "#9c36b5", "#0c8599"];
const FILLS = ["transparent", "#ffc9c9", "#b2f2bb", "#a5d8ff", "#ffec99"];
const COUNT = 10_000;
const FRAMES = 40;

/** 100 columns of 10 x 6 boxes: 1200 x 800, all of it inside the 1280 x 800 window. */
const SCENE = Array.from({ length: COUNT }, (_, index) =>
  element(`box-${index}`, "rectangle", [(index % 100) * 12, Math.floor(index / 100) * 8, 10, 6], {
    strokeColor: STROKES[index % STROKES.length],
    backgroundColor: FILLS[index % FILLS.length],
    strokeWidth: 1,
  }),
);

const percentile = (values: number[], at: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * at) - 1)] ?? 0;
};

/** The longest animation-frame callback after each of `FRAMES` forced redraws, in ms. */
async function frameTimes(page: Page, oneInk: boolean): Promise<number[]> {
  await page.addInitScript(() => {
    const spent: number[] = [];
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) =>
      request((time) => {
        const start = performance.now();
        callback(time);
        spent.push(performance.now() - start);
      });
    (window as never as { __spent: number[] }).__spent = spent;
  });
  await openSeeded(page, SCENE, { theme: "dark", oneInk });
  const times: number[] = [];
  // The first steps warm the engine's caches; they are not counted.
  for (let step = -5; step < FRAMES; step += 1) {
    // The grid's colour is part of what the painted layer is good for (`chrome_digest`),
    // so a new one makes the next frame draw every shape again.
    const longest = await page.evaluate(
      (line) =>
        new Promise<number>((done) => {
          const fixture = window as never as {
            __spent: number[];
            __board: { refreshTheme(): void };
          };
          fixture.__spent.length = 0;
          document.getElementById("host")?.style.setProperty("--hydrawn-line", line);
          fixture.__board.refreshTheme();
          const after = (frames: number): void => {
            if (frames === 0) done(Math.max(0, ...fixture.__spent));
            else requestAnimationFrame(() => after(frames - 1));
          };
          after(3);
        }),
      step % 2 === 0 ? "rgb(90, 90, 90)" : "rgb(91, 91, 91)",
    );
    if (step >= 0) times.push(longest);
  }
  await page.evaluate(() =>
    (window as never as { __board: { destroy(): Promise<void> } }).__board.destroy(),
  );
  return times;
}

test("a frame of 10 000 shapes costs the same with one ink as without", async ({ browser }) => {
  const runs: { oneInk: boolean; median: number; p95: number }[] = [];
  for (const oneInk of [false, true, false, true]) {
    const page = await browser.newPage();
    const times = await frameTimes(page, oneInk);
    await page.close();
    runs.push({ oneInk, median: percentile(times, 0.5), p95: percentile(times, 0.95) });
  }
  for (const run of runs) {
    console.log(
      `oneInk ${run.oneInk ? "on " : "off"}  median ${run.median.toFixed(2)} ms  p95 ${run.p95.toFixed(2)} ms  (${FRAMES} frames, ${COUNT} shapes)`,
    );
  }
  const off = runs.filter((run) => !run.oneInk).map((run) => run.p95);
  const on = runs.filter((run) => run.oneInk).map((run) => run.p95);
  // A frame that paints nothing takes microseconds: the steps did redraw the board.
  expect(Math.min(...off)).toBeGreaterThan(1);
  on.forEach((p95, pair) => {
    const base = off[pair] ?? 0;
    expect(p95, `pair ${pair + 1}`).toBeLessThanOrEqual(Math.max(base * 1.05, base + 1));
  });
});
