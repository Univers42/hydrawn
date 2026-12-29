import type { Page } from "@playwright/test";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import { GAP_MS, filmWatched, frameGaps, watchFilm, watchFrames } from "./filmProbe.ts";
import { expect, test } from "./fixtures.ts";

/**
 * Ten seconds of the camera flying through nested scenes, in a show.
 *
 * The known worst case of the renderer: under a moving camera a show keeps no layer, so
 * every frame of a flight paints everything on screen again (`docs/reference/rendering.md`
 * › "Under a moving camera a show keeps nothing"). Nothing had measured it. This does, on
 * a story that zooms in — twelve scenes, each a fifth the size of the one it sits in, each
 * holding a hundred shapes, eleven flights of 0.95 s — and holds two things: the page
 * never goes without a frame for `GAP_MS`, and the worst flight's p95 of our own CPU a
 * frame stays inside one 60 Hz frame (three on `CI`, whose runner is three to four times
 * slower). Measured in the Playwright image on a developer's machine, 2026-12-29: 2.5 to
 * 2.7 ms a frame, sixty moments a second shown, no gap.
 *
 * What it does not say: this is 100 to 200 shapes on screen. A flight over a scene of
 * thousands, or of hundreds of pictures, paints them all each frame and is not measured
 * here; the cheap fix for a moving camera is not built.
 */

/** Our CPU a frame, at the 95th percentile, in the worst flight. See the log for today's. */
const FLIGHT_BUDGET_MS = (process.env["CI"] ? 3 : 1) * (1000 / 60);
const GAP_BUDGET_MS = process.env["CI"] ? 300 : GAP_MS;
const DEPTH = 12;
const INTO = 5;
const HOLD_MS = 200;

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const bar = (page: Page) => page.getByRole("group", { name: "Presentation controls" });

/** Twelve scenes, each inside the one before at a fifth of its size, a hundred shapes in each. */
function nested(): SceneElement[] {
  const elements: SceneElement[] = [];
  let [left, top, width, height] = [0, 0, 1600, 900];
  for (let depth = 0; depth < DEPTH; depth += 1) {
    const frameId = `scene-${depth}`;
    const unit = width / 1600;
    for (let index = 0; index < 100; index += 1) {
      // A ten by ten grid over the left three fifths: the next scene goes in the rest.
      elements.push({
        ...rectangleElement(
          `${frameId}-${index}`,
          left + (0.03 + (index % 10) * 0.055) * width,
          top + (0.05 + Math.floor(index / 10) * 0.09) * height,
        ),
        type: index % 2 === 0 ? "rectangle" : "ellipse",
        width: 0.04 * width,
        height: 0.06 * height,
        // Drawn at that depth: its line and everything measured about it are to scale
        // (`docs/reference/depth.md`).
        strokeWidth: 2 * unit,
        sizeScale: unit,
        backgroundColor: index % 3 === 0 ? "#a5d8ff" : "transparent",
        frameId,
        enter: { kind: "none" },
      } as SceneElement);
    }
    elements.push({
      ...rectangleElement(frameId, left, top),
      type: "frame",
      width,
      height,
      name: `Scene ${depth + 1}`,
      sizeScale: unit,
      pathStep: depth,
      scene: { hold: HOLD_MS, transition: "fly", instant: true },
    } as SceneElement);
    left += 0.7 * width;
    top += 0.4 * height;
    width /= INTO;
    height /= INTO;
  }
  return elements;
}

test("ten seconds of flight through twelve nested scenes: no frame goes missing, and a frame of flight stays in its budget", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await watchFrames(page);
  await openBoard(page, "flight-budget", { scene: nested() });
  await watchFilm(page, {});
  // At each landing, what the flight just flown cost: the engine keeps its last 120 frames.
  await page.evaluate(() => {
    const engine = window.__drawEngine! as unknown as {
      setPlayback: (frameId: string, tMs: number, showMs?: number) => void;
      debugSnapshot: () => { rendering: { p95CpuMs: number; frames: number } };
    };
    const landings: Array<{ frameId: string; p95CpuMs: number; frames: number }> = [];
    Object.assign(window, { __landings: landings });
    const landed = new Set<string>();
    const real = engine.setPlayback.bind(engine);
    engine.setPlayback = (frameId, tMs, showMs) => {
      if (tMs > 0 && !landed.has(frameId)) {
        landed.add(frameId);
        const { p95CpuMs, frames } = engine.debugSnapshot().rendering;
        landings.push({ frameId, p95CpuMs, frames });
      }
      real(frameId, tMs, showMs);
    };
  });

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();
  const last = `scene-${DEPTH - 1}`;
  await expect
    .poll(
      async () => {
        const call = (await filmWatched(page)).calls.at(-1);
        return call?.[1] === last && call[2] === HOLD_MS;
      },
      { message: "the show never reached its end", timeout: 120_000, intervals: [500] },
    )
    .toBe(true);

  const watch = await filmWatched(page);
  const landings = await page.evaluate(
    () =>
      (
        window as unknown as {
          __landings: Array<{ frameId: string; p95CpuMs: number; frames: number }>;
        }
      ).__landings,
  );
  // A flight is from a scene's first showing, at 0, to the first moment past 0.
  const flights = Array.from({ length: DEPTH - 1 }, (_, index) => {
    const frameId = `scene-${index + 1}`;
    const of = watch.calls.filter((call) => call[1] === frameId);
    const landed = of.find((call) => call[2] > 0)!;
    return { frameId, ms: landed[0] - of[0]![0], shown: of.filter((call) => call[2] === 0).length };
  });
  const flown = flights.reduce((sum, flight) => sum + flight.ms, 0);
  const began = watch.calls[0]![0];
  const ended = watch.calls.at(-1)![0];
  const gaps = (await frameGaps(page, began)).filter((gap) => gap.at <= ended);
  const worst = Math.max(...landings.slice(1).map((landing) => landing.p95CpuMs));
  const rate = flights.reduce((sum, flight) => sum + flight.shown, 0) / (flown / 1000);
  console.log(
    `  ${DEPTH - 1} flights, ${Math.round(flown)} ms in all` +
      ` (${flights.map((flight) => Math.round(flight.ms)).join(", ")}):` +
      ` ${rate.toFixed(1)} moments a second shown in flight;` +
      ` p95 cpu a frame at each landing ${landings
        .slice(1)
        .map((landing) => landing.p95CpuMs.toFixed(1))
        .join(", ")} ms, held to ${FLIGHT_BUDGET_MS.toFixed(1)};` +
      ` frame gaps over ${GAP_MS} ms: ${JSON.stringify(gaps)}`,
  );
  expect(flown, "the fixture's own: ten seconds of flight").toBeGreaterThanOrEqual(10_000);
  expect(landings.length, "every scene was landed on").toBe(DEPTH);
  expect(worst, "a frame of flight cost more than its budget").toBeLessThan(FLIGHT_BUDGET_MS);
  expect(
    gaps.filter((gap) => gap.long > GAP_BUDGET_MS),
    "the page stopped during a flight",
  ).toEqual([]);
});
