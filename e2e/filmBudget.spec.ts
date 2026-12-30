import type { Page } from "@playwright/test";
import { uploadedThumbnails } from "./board.ts";
import {
  GAP_MS,
  filmWatched,
  frameGaps,
  inkShare,
  pageNow,
  watchFilm,
  watchFrames,
} from "./filmProbe.ts";
import { expect, test } from "./fixtures.ts";
import { FIFTY_MEGABYTES, openFilm, pictureFilm, type PictureFilm } from "./pictureFilm.ts";

/**
 * A heavy board of pictures neither freezes nor shows a grey box, opened or played.
 *
 * Measured first on a private board (a finished film rebuilt in the app: 529 elements, 490
 * of them vector pictures, 80 MB) and reproduced on the generated one of `pictureFilm.ts`:
 *
 * - **left alone after it opened**, the page ran no animation frame for 2.1 to 2.7 s,
 *   three seconds in. The gallery's small picture was being made: it paints the whole
 *   board, so it handed all 490 pictures to the browser to decode at once, and then
 *   painted a faint box for each of the 476 that were not on screen;
 * - **played**, a scene's pictures were decoded when its first frame was painted: a grey
 *   outline where a picture should be, and the page stalled 0.12 to 0.46 s at each large
 *   scene's start, so the film ended 3.3 to 5.4 s late. Play pressed while the gallery's
 *   picture was being made froze on a scene for 3 to 4.5 s;
 * - and Play flew to the first scene, whose clock stood at 0 for 0.41 s.
 *
 * What holds it now: a scene's pictures are decoded a few at a time while the scene before
 * it plays and no scene is shown before it is whole (`engine.sceneReady`, `scenePlayer.ts`);
 * the gallery's picture is made in idle time, a step at a time, and never during a show
 * (`engine.thumbnailStep`, `thumbnail/idleThumbnail.ts`); Play cuts to its first scene.
 *
 * The times are the page's own clock and the gaps are between animation frames, which is
 * what a person sees stop. A headless browser paints in software and GitHub's runner is
 * three to four times slower than a developer's machine, so `CI` has headroom — the
 * defects were twenty times the local budget, and no machine is that slow. What the
 * engine counts (`picturePlaceholders`) has no headroom anywhere: a faint box painted in
 * place of a picture is one too many on any machine.
 */

/** The longest the page may go without an animation frame. */
const GAP_BUDGET_MS = process.env["CI"] ? 300 : GAP_MS;
/** How far from its plan a played film may end, and any scene of it begin. */
const LATE_BUDGET_MS = process.env["CI"] ? 300 : 100;
/** How long after Play is pressed the first scene's clock may start. */
const START_BUDGET_MS = process.env["CI"] ? 1200 : 400;

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const bar = (page: Page) => page.getByRole("group", { name: "Presentation controls" });

const placeholders = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (
        window.__drawEngine!.debugSnapshot().rendering as unknown as {
          picturePlaceholders: number;
        }
      ).picturePlaceholders,
  );

/** The box on the board of each scene's first picture: the one there from its first moment. */
function firstPictures(film: PictureFilm) {
  return Object.fromEntries(
    film.frameIds.map((frameId, scene) => {
      const first = film.elements.find((element) => element.id === film.pictureIds[scene]![0])!;
      return [frameId, { x: first.x, y: first.y, width: first.width, height: first.height }];
    }),
  );
}

// The study's own window: a scene of 960 by 540 with a margin of 24 round it.
test.use({ viewport: { width: 1008, height: 588 } });

test("a 50 MB board of pictures, opened and left alone, never stops for 100 ms, and its gallery picture is whole", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await watchFrames(page);
  const film = pictureFilm(FIFTY_MEGABYTES);
  await openFilm(page, film);
  const opened = await pageNow(page);
  const boxesAtOpen = await placeholders(page);

  // Three seconds of quiet, then the gallery's picture, in idle time.
  await expect
    .poll(() => uploadedThumbnails(page).length, {
      message: "the gallery's picture was never uploaded",
      timeout: 180_000,
      intervals: [500],
    })
    .toBe(1);
  const made = await pageNow(page);
  const gaps = await frameGaps(page, opened);
  const thumbnail = uploadedThumbnails(page)[0]!;
  const ink = await inkShare(page, thumbnail);
  const boxes = (await placeholders(page)) - boxesAtOpen;
  console.log(
    `  ${film.elements.length} elements, ${(film.bytes / 1e6).toFixed(1)} MB: the gallery's picture` +
      ` (${thumbnail.length} bytes, ${(ink * 100).toFixed(0)}% ink) uploaded ${Math.round(made - opened)} ms` +
      ` after the board opened; frame gaps over ${GAP_MS} ms in between: ${JSON.stringify(gaps)};` +
      ` faint boxes painted: ${boxes}; held to ${GAP_BUDGET_MS} ms`,
  );
  expect(
    gaps.filter((gap) => gap.long > GAP_BUDGET_MS),
    "the page stopped while the gallery's picture was made",
  ).toEqual([]);
  // The frames cover two fifths of the board and the pictures fourteen fifteenths of a
  // frame: a picture of all 22 scenes is a third ink. Of the one scene on screen — every
  // other picture a faint box, as it was — it is under a fiftieth.
  expect(ink, "every scene's pictures are in the gallery's picture").toBeGreaterThan(0.3);
  expect(boxes, "and no faint box was painted for one that was not ready").toBe(0);
});

test("a film of 22 scenes of pictures, played: every scene's first picture is whole in its first frame, and it ends on its plan", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await watchFrames(page);
  const film = pictureFilm(FIFTY_MEGABYTES);
  await openFilm(page, film);
  await watchFilm(page, firstPictures(film));
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  const lengths = film.frameIds.map((frameId) => {
    const scene = plan.find((each) => each.frameId === frameId)!;
    return scene.drawMs + scene.holdMs;
  });
  const whole = lengths.reduce((sum, each) => sum + each, 0);
  expect(whole, "the fixture's own plan").toBe(film.options.scenes * film.options.holdMs);

  // Play is pressed while the gallery's picture is being made: the worst moment there
  // was, a freeze of three to four and a half seconds on a scene.
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await expect
    .poll(async () => (await filmWatched(page)).thumbnailSteps, {
      message: "the gallery's picture was never begun",
      timeout: 60_000,
    })
    .toBeGreaterThan(10);
  const boxesBefore = await placeholders(page);
  await inspector(page).getByRole("button", { name: "▶ Play" }).click();
  await expect(bar(page)).toBeVisible();
  const stepsAtPlay = (await filmWatched(page)).thumbnailSteps;

  const last = film.frameIds.at(-1)!;
  await expect
    .poll(
      async () => {
        const call = (await filmWatched(page)).calls.at(-1);
        return call?.[1] === last && call[2] === lengths.at(-1);
      },
      { message: "the film never reached its end", timeout: 120_000, intervals: [500] },
    )
    .toBe(true);
  await expect(bar(page).getByRole("button", { name: "Play the video" })).toBeVisible();

  const watch = await filmWatched(page);
  const boxes = (await placeholders(page)) - boxesBefore;
  const began = watch.calls[0]![0];
  const ended = watch.calls.at(-1)![0];
  const gaps = (await frameGaps(page, began)).filter((gap) => gap.at <= ended);
  // When each scene was first shown, against the sum of the scenes before it.
  let due = 0;
  const late = film.frameIds.map((frameId, scene) => {
    const first = watch.calls.find((call) => call[1] === frameId)!;
    const by = first[0] - began - due;
    due += lengths[scene]!;
    return Math.round(by);
  });
  const inks = film.frameIds.map(
    (frameId) => watch.firsts.find((first) => first.frameId === frameId)?.ink ?? -1,
  );
  const startedAfter = began - (watch.pressedAt ?? began);
  console.log(
    `  ${film.frameIds.length} scenes, ${(film.bytes / 1e6).toFixed(1)} MB, ${whole} ms planned:` +
      ` the first scene's clock started ${Math.round(startedAfter)} ms after Play was pressed;` +
      ` the film ended ${Math.round(ended - began - whole)} ms after its plan;` +
      ` latest scene start ${Math.max(...late)} ms; frame gaps over ${GAP_MS} ms: ${JSON.stringify(gaps)};` +
      ` least ink in a scene's first frame ${(Math.min(...inks) * 100).toFixed(0)}%;` +
      ` faint boxes painted: ${boxes}; steps of the gallery's picture during the show:` +
      ` ${watch.thumbnailSteps - stepsAtPlay}`,
  );

  expect(boxes, "a faint box was painted where a picture should be").toBe(0);
  expect(
    inks.map((ink, scene) => (ink >= 0.99 ? null : `scene ${scene + 1}: ${ink}`)).filter(Boolean),
    "a scene's first picture was not whole in the first frame painted of it",
  ).toEqual([]);
  expect(
    watch.firsts.map((first) => first.tMs),
    "every scene begins at its own first moment",
  ).toEqual(film.frameIds.map(() => 0));
  expect(Math.max(...late), "a scene began late").toBeLessThanOrEqual(LATE_BUDGET_MS);
  expect(ended - began - whole, "the film ended late").toBeLessThanOrEqual(LATE_BUDGET_MS);
  expect(ended - began - whole, "or before its plan").toBeGreaterThanOrEqual(-1);
  expect(
    gaps.filter((gap) => gap.long > GAP_BUDGET_MS),
    "the page stopped during the show",
  ).toEqual([]);
  expect(startedAfter, "Play waited before its first scene").toBeLessThanOrEqual(START_BUDGET_MS);
  expect(
    watch.thumbnailSteps - stepsAtPlay,
    "the gallery's picture was worked on during the show",
  ).toBeLessThanOrEqual(1);
});

test("the same board presented by hand straight after it opened: no step shows an empty box, and each lands where it was asked", async ({
  page,
}) => {
  test.setTimeout(300_000);
  await watchFrames(page);
  const film = pictureFilm(FIFTY_MEGABYTES);
  await openFilm(page, film);
  // From here, and not from the opening: what is on screen as a board opens is the
  // editor's, which shows where a picture will land. A presentation shows no such thing.
  await page.keyboard.press("ControlOrMeta+Alt+p");
  await expect(bar(page)).toBeVisible();
  const before = await placeholders(page);
  const waits: number[] = [];
  /** Waits for the camera to be at rest on scene `at`: its middle in the window's. */
  const landed = async (at: number) => {
    const asked = Date.now();
    const frame = film.elements.find((element) => element.id === film.frameIds[at])!;
    await expect
      .poll(
        () =>
          page.evaluate((box) => {
            const { camera, cameraTarget } = window.__drawEngine!;
            const middle = (box.x + box.width / 2) * camera.scale + camera.x;
            return (
              camera.scale === cameraTarget.scale &&
              Math.abs(middle - document.querySelector("canvas")!.clientWidth / 2) < 2
            );
          }, frame),
        { message: `never came to scene ${at + 1}`, timeout: 60_000, intervals: [20] },
      )
      .toBe(true);
    waits.push(Date.now() - asked);
  };
  await landed(0);
  // One step, one more before anything has been given time, then many as fast as they are
  // pressed: only the last of those is waited for.
  await page.keyboard.press("ArrowRight");
  await landed(1);
  await page.keyboard.press("ArrowRight");
  await landed(2);
  for (let step = 0; step < 15; step++) await page.keyboard.press("ArrowRight");
  await landed(17);
  await page.keyboard.press("ArrowLeft");
  await landed(16);
  const boxes = (await placeholders(page)) - before;
  console.log(
    `  presented by hand, five moves: faint boxes painted ${boxes};` +
      ` each was there after ${waits.join(", ")} ms`,
  );
  expect(boxes, "a faint box was painted where a picture should be").toBe(0);
});
