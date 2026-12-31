import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { camera, focusBoard, openBoard, sceneElements, type Board } from "./board.ts";

/**
 * The presentation path, Prezi's way: the frames as camera stops in an order the path
 * editor sets, and the camera flying between them — out and back in, van Wijk & Nuij's
 * path (`camera.ts` › `flight`). See `docs/reference/presentation.md`.
 *
 * Motion is on here, unlike `presentation.spec.ts`: what is under test is the flight
 * itself — that it lands on the stop to the pixel, and that every frame it draws on the
 * way fits in a 60Hz frame.
 */

const FRAME_BUDGET_MS = 1000 / 60;
const PRESENT_MARGIN = 24;

type Frame = { id: string; name: string; x: number; y: number; width: number; height: number };

/**
 * Ten frames, nested three deep: an overview, two acts in it, scenes in each act and a
 * detail in a scene — the shape a Prezi takes. "Close" is drawn first, so the path the
 * board opens with (the order frames were made) puts it first; the editor moves it last.
 */
const CLOSE: Frame = { id: "close", name: "Close", x: 2700, y: 300, width: 600, height: 400 };
const PATH: Frame[] = [
  { id: "overview", name: "Overview", x: 0, y: 0, width: 6000, height: 3600 },
  { id: "act1", name: "Act 1", x: 200, y: 900, width: 2400, height: 1500 },
  { id: "scene1", name: "Scene 1", x: 400, y: 1200, width: 800, height: 500 },
  { id: "detail1", name: "Detail 1", x: 500, y: 1300, width: 200, height: 120 },
  { id: "scene2", name: "Scene 2", x: 1500, y: 1200, width: 800, height: 500 },
  { id: "act2", name: "Act 2", x: 3300, y: 1800, width: 2400, height: 1500 },
  { id: "scene3", name: "Scene 3", x: 3500, y: 2000, width: 800, height: 500 },
  { id: "scene4", name: "Scene 4", x: 4600, y: 2600, width: 800, height: 500 },
  { id: "detail4", name: "Detail 4", x: 4800, y: 2750, width: 240, height: 150 },
  CLOSE,
];

const STYLE = {
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 1,
  opacity: 100,
  roundness: null,
  seed: 1,
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
};

/** The frames, in the order they were drawn, and ~400 shapes across the board to draw. */
function scene(frames: Frame[]) {
  const shapes = Array.from({ length: 400 }, (_, i) => ({
    id: `r${i}`,
    type: i % 3 === 0 ? "ellipse" : "rectangle",
    x: 60 + (i % 25) * 235,
    y: 60 + Math.floor(i / 25) * 215,
    width: 140,
    height: 90,
    backgroundColor: i % 2 ? "#a5d8ff" : "transparent",
    fillStyle: "hachure",
  }));
  return [
    ...frames.map((frame) => ({ ...STYLE, ...frame, type: "frame" })),
    ...shapes.map((shape) => ({ ...STYLE, ...shape, seed: 7 + Number(shape.id.slice(1)) })),
  ];
}

/** The board tab of the one panel: the scene list lives there, not in a panel of its own. */
const panel = (page: Page) => page.getByRole("dialog", { name: "Board" });

async function openPathEditor(board: Board): Promise<void> {
  await focusBoard(board);
  await board.page.keyboard.press("Control+/");
  await board.page.keyboard.type("scenes");
  await board.page.keyboard.press("Enter");
  await expect(panel(board.page)).toBeVisible();
}

/** The stops as the editor lists them. */
async function stopNames(page: Page): Promise<string[]> {
  const labels = await panel(page).locator(".stop .name").allTextContents();
  return labels.map((label) => label.trim());
}

/** The camera `fitCamera` gives a frame — a second copy, as `presentation.spec.ts` keeps. */
function fitFor(frame: Frame, board: Board) {
  const { width, height } = board.box;
  const scale = Math.min(
    (width - PRESENT_MARGIN * 2) / frame.width,
    (height - PRESENT_MARGIN * 2) / frame.height,
  );
  return {
    scale,
    x: width / 2 - (frame.x + frame.width / 2) * scale,
    y: height / 2 - (frame.y + frame.height / 2) * scale,
  };
}

/** Where a frame's edges are on screen under `view`. */
function edges(frame: Frame, view: { x: number; y: number; scale: number }): number[] {
  return [
    frame.x * view.scale + view.x,
    frame.y * view.scale + view.y,
    (frame.x + frame.width) * view.scale + view.x,
    (frame.y + frame.height) * view.scale + view.y,
  ];
}

/** Waits for the flight to end, then says how far each of the frame's edges is from
 *  where the fit puts it, in screen pixels. */
async function landingError(board: Board, frame: Frame): Promise<number> {
  const want = edges(frame, fitFor(frame, board));
  let error = Infinity;
  await expect
    .poll(
      async () => {
        const got = edges(frame, await camera(board.page));
        error = Math.max(...got.map((edge, i) => Math.abs(edge - want[i]!)));
        return error;
      },
      { timeout: 5_000 },
    )
    .toBeLessThanOrEqual(1);
  return error;
}

interface Rendering {
  frames: number;
  p95CpuMs: number;
}

const rendering = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.debugSnapshot().rendering as unknown as Rendering);

/**
 * Detail 1 → Scene 2 is the longest a flight of this depth takes, 1800ms, and it stays
 * under 0.9 of the landing scale for 566ms of them, from 861ms to 1426ms (worked out from
 * `flight` for this 1280×800 board on an Apple-silicon Mac, 2026-12-31). A page that went
 * a quarter of the flight or less without a frame has a sample in there, if the view went
 * there at all. A longer blind stretch can hide it, and then "no sample pulled back" says
 * nothing about the view.
 */
const FLIGHT_MS = 1800;
const LONGEST_BLIND_MS = FLIGHT_MS / 4;
const FLIGHT_TRIES = 3;

interface ScaleSample {
  t: number;
  scale: number;
}

const atScale = (sample: ScaleSample, scale: number) =>
  Math.abs(sample.scale - scale) <= scale * 1e-4;

/**
 * What one flight's samples can say. The flight is between the last sample still at the
 * starting scale and the first of those that stay at the landing one; `seen` is whether
 * the page painted often enough in there to have caught a pull-back.
 *
 * In a frame the sampler runs before the flight's own callback, so it reads what the frame
 * before drew: a page that stalls right after the flight starts still shows the starting
 * scale in its first sample back. The window opens one sample earlier to keep that gap.
 */
function readFlight(samples: ScaleSample[], landing: number) {
  let start = 0;
  while (start + 1 < samples.length && atScale(samples[start + 1]!, samples[0]!.scale)) start += 1;
  let end = samples.length - 1;
  while (end - 1 > start && atScale(samples[end - 1]!, landing)) end -= 1;
  const way = samples.slice(Math.max(0, start - 1), end + 1);
  const longestGapMs = Math.max(0, ...way.slice(1).map((sample, i) => sample.t - way[i]!.t));
  return {
    seen: longestGapMs <= LONGEST_BLIND_MS,
    lowest: Math.min(...samples.map((sample) => sample.scale)),
    longestGapMs,
    flightMs: way.at(-1)!.t - way[0]!.t,
  };
}

type Sampled = { __flightSamples: ScaleSample[] };

/** Samples the zoom at every frame from now on; returns once the first one is taken. */
const sampleScales = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((begun) => {
        const w = window as unknown as Sampled;
        const samples: ScaleSample[] = [];
        w.__flightSamples = samples;
        const sample = () => {
          // Read, or a later try has taken its place: this one is over.
          if (w.__flightSamples !== samples) return;
          samples.push({ t: performance.now(), scale: window.__drawEngine!.camera.scale });
          begun();
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }),
  );

/** The samples, once one has been taken with the camera landed; sampling stops. */
async function sampledScales(page: Page, landing: number): Promise<ScaleSample[]> {
  await page.waitForFunction((scale) => {
    const last = (window as unknown as Sampled).__flightSamples.at(-1)!;
    return Math.abs(last.scale - scale) <= scale * 1e-4;
  }, landing);
  return page.evaluate(() => {
    const w = window as unknown as Sampled;
    const samples = w.__flightSamples;
    w.__flightSamples = [];
    return samples;
  });
}

test("ten nested frames: the path is set in the editor, and each stop lands to the pixel in budget", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const board = await openBoard(page, "prezi", { scene: scene([CLOSE, ...PATH.slice(0, -1)]) });

  // The editor lists the frames as they were drawn: Close first.
  await openPathEditor(board);
  const drawn = [CLOSE, ...PATH.slice(0, -1)].map((frame) => frame.name);
  expect(await stopNames(page)).toEqual(drawn);
  await expect(page.locator(".path-badge")).toHaveCount(10);

  // A drag moves Close to the end.
  // The Scenes section's own rows: the board tab has other lists (the strip of steps).
  const rows = panel(page).locator("li:has(.stop)");
  // The strip and the Script section are above the list now, and ten scenes no longer
  // end inside the panel: she scrolls to see both ends before dragging one to the other.
  await rows.last().scrollIntoViewIfNeeded();
  await rows.first().dragTo(rows.last());
  await expect.poll(() => stopNames(page)).toEqual(PATH.map((frame) => frame.name));
  const steps = new Map((await sceneElements(page)).map((el) => [el.id, el.pathStep]));
  expect(PATH.map((frame) => steps.get(frame.id))).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

  // Present from the editor, and walk the path.
  await panel(page).getByRole("button", { name: "Present", exact: true }).click();
  await expect(page.getByText("1 / 10")).toBeVisible();

  const worst = { landing: 0, p95: 0, frames: 0 };
  let lowest = Infinity;
  /** One step along the path to `frame`, landed, with what it cost. */
  const flyTo = async (index: number, frame: Frame) => {
    const before = await rendering(page);
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText(`${index + 1} / 10`)).toBeVisible();
    worst.landing = Math.max(worst.landing, await landingError(board, frame));
    const after = await rendering(page);
    worst.frames = Math.max(worst.frames, after.frames - before.frames);
    worst.p95 = Math.max(worst.p95, after.p95CpuMs);
  };
  for (const [index, frame] of PATH.entries()) {
    if (index === 0) {
      worst.landing = Math.max(worst.landing, await landingError(board, frame));
    } else if (frame.id !== "scene2") {
      await flyTo(index, frame);
    } else {
      // Detail 1 → Scene 2, siblings apart: the view pulls back past both on the way.
      // Flown again only when the page painted too few frames to say whether it did.
      const landing = fitFor(frame, board).scale;
      for (let attempt = 1; ; attempt += 1) {
        await sampleScales(page);
        await flyTo(index, frame);
        const flown = readFlight(await sampledScales(page, landing), landing);
        lowest = flown.lowest;
        if (lowest < landing * 0.9 || flown.seen) break;
        const starved =
          `try ${attempt}: no frame for ${flown.longestGapMs.toFixed(0)}ms of a ` +
          `${flown.flightMs.toFixed(0)}ms flight, lowest sample ${lowest.toFixed(3)}x`;
        if (attempt === FLIGHT_TRIES) {
          throw new Error(
            `the page painted no frame in the middle of the flight ${FLIGHT_TRIES} times, ` +
              `so whether the view pulls back was not measured (${starved})`,
          );
        }
        console.log(`  starved, flying Detail 1 → Scene 2 again (${starved})`);
        testInfo.annotations.push({ type: "flown again", description: starved });
        await page.keyboard.press("ArrowLeft");
        await expect(page.getByText(`${index} / 10`)).toBeVisible();
        await landingError(board, PATH[index - 1]!);
      }
      expect(lowest).toBeLessThan(landing * 0.9);
    }
    if (index === 3 || index === 9) {
      await testInfo.attach(`stop ${index + 1} — ${frame.name}`, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
    }
  }

  console.log(
    `  10-stop path: worst landing ${worst.landing.toFixed(3)}px, worst p95 cpu ` +
      `${worst.p95.toFixed(2)}ms, up to ${worst.frames} frames a flight; ` +
      `Detail 1 → Scene 2 pulled back to ${lowest.toFixed(3)}x`,
  );
  expect(worst.landing).toBeLessThanOrEqual(1);
  expect(worst.p95).toBeLessThan(FRAME_BUDGET_MS);
});

test("Alt+↑/↓ and the arrow buttons move a stop, the focus goes with it, one undo each", async ({
  page,
}) => {
  const three = PATH.slice(1, 4);
  const board = await openBoard(page, "prezi", { scene: scene(three) });
  await openPathEditor(board);
  expect(await stopNames(page)).toEqual(["Act 1", "Scene 1", "Detail 1"]);
  await panel(page).getByRole("button", { name: "Scene 1: Act 1" }).focus();

  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => stopNames(page)).toEqual(["Scene 1", "Act 1", "Detail 1"]);
  await expect(panel(page).getByRole("button", { name: "Scene 2: Act 1" })).toBeFocused();

  await panel(page).getByRole("button", { name: "Move Detail 1 earlier" }).click();
  await expect.poll(() => stopNames(page)).toEqual(["Scene 1", "Detail 1", "Act 1"]);

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect.poll(() => stopNames(page)).toEqual(["Scene 1", "Act 1", "Detail 1"]);

  // Escape goes to the board, then closes it, and the numbers on the board go with it.
  await panel(page).getByRole("button", { name: "Scene 1: Scene 1" }).focus();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel(page)).toHaveCount(0);
  await expect(page.locator(".path-badge")).toHaveCount(0);
});

test("B blanks the screen until the next key, W likewise in white, and 3 then Enter goes to slide 3", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const three = PATH.slice(5, 8);
  const board = await openBoard(page, "prezi", { scene: scene(three) });
  await focusBoard(board);
  await page.keyboard.press("Control+Alt+p");
  await expect(page.getByText("1 / 3")).toBeVisible();

  await page.keyboard.press("b");
  const blank = page.locator(".present-blank");
  await expect(blank).toBeVisible();
  await expect(blank).toHaveCSS("background-color", "rgb(0, 0, 0)");
  await page.keyboard.press("ArrowRight");
  await expect(blank).toHaveCount(0);
  await expect(page.getByText("1 / 3"), "the key that unblanks does not also step").toBeVisible();

  await page.keyboard.press("w");
  await expect(blank).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await page.keyboard.press("w");
  await expect(blank).toHaveCount(0);

  await page.keyboard.press("3");
  await page.keyboard.press("Enter");
  await expect(page.getByText("3 / 3")).toBeVisible();
  await landingError(board, three[2]!);
});
