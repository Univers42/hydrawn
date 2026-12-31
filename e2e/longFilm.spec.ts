import type { Page } from "@playwright/test";
import { openBoard } from "./board.ts";
import { expect, test } from "./fixtures.ts";
import { MOVERS_A_SCENE, longFilm, sceneId } from "./longFilm.ts";

/**
 * A long film keeps its pace: a picture of its last scene costs what one of its first does
 * (`docs/reference/playback.md` › "What a picture works out").
 *
 * Every picture used to work out where each moving thing of every scene already told was, on
 * screen or not. So each scene made the next one dearer: a real film of 34 scenes played at
 * 40 pictures a second in its first and at 5 in its last.
 *
 * What is held is a **count**, which is the same on every machine: how many things a picture
 * works out, of how many scenes, and how many times. The time beside it is a tripwire for
 * what no count sees, and is loose: the last scene against the first in the same page.
 */

const SCENES = 34;
const LAST = SCENES - 1;
/** How many moments of a scene are shown. */
const MOMENTS = 40;
/** How many runs of `MOMENTS` moments are timed, one after the other: the median counts. */
const RUNS = 9;
/**
 * What telling a moment of the last scene may take, in ones of the first. Measured in Chrome
 * on 2026-12-31: 1.7 to 2.1 with every scene told worked out, 0.4 to 0.6 since.
 */
const DEARER = 1.4;

interface Engine {
  loadScene(json: string): boolean;
  setPlayback(frame: string, t: number, show: number): void;
  clearPlayback(): void;
  zoomToFitScene(frame: string): boolean;
  zoomAt(x: number, y: number, factor: number): void;
  panBy(dx: number, dy: number): void;
  camera: { x: number; y: number; scale: number };
  cameraTarget: { x: number; y: number; scale: number };
  debugSnapshot(): {
    show: { thingsWorkedOut: number; scenesWorkedOut: number; timesWorkedOut: number };
    rendering: { frames: number; dirty: boolean };
  };
}

async function openFilm(page: Page): Promise<void> {
  await openBoard(page);
  await load(page);
}

/** The film on the board, at rest: and nothing of what was painted before it. */
async function load(page: Page): Promise<void> {
  const film = { type: "osidraw", version: 1, source: "e2e", elements: longFilm(SCENES) };
  await page.evaluate((json) => {
    const engine = window.__drawEngine as unknown as Engine;
    engine.clearPlayback();
    engine.loadScene(json);
  }, JSON.stringify(film));
}

/** The camera on a scene, and landed: no frame is owed. */
async function lookAt(page: Page, index: number): Promise<void> {
  await page.evaluate((id) => {
    (window.__drawEngine as unknown as Engine).zoomToFitScene(id);
  }, sceneId(index));
  await expect
    .poll(() =>
      page.evaluate(() => {
        const engine = window.__drawEngine as unknown as Engine;
        const there = JSON.stringify(engine.camera) === JSON.stringify(engine.cameraTarget);
        return there && !engine.debugSnapshot().rendering.dirty;
      }),
    )
    .toBe(true);
}

interface Played {
  things: number;
  scenes: number;
  /** Times anything was worked out, for each picture painted. */
  timesAPicture: number;
}

/** Shows `MOMENTS` moments of a scene, a frame each, and says what each worked out. */
const play = (page: Page, index: number): Promise<Played> =>
  page.evaluate(
    async ([id, moments, from]) => {
      const engine = window.__drawEngine as unknown as Engine;
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      engine.setPlayback(id, 500, from);
      await frame();
      await frame();
      const before = engine.debugSnapshot();
      for (let moment = 1; moment <= moments; moment += 1) {
        engine.setPlayback(id, 500 + moment * 16, from + moment * 16);
        await frame();
        await frame();
      }
      const after = engine.debugSnapshot();
      return {
        things: after.show.thingsWorkedOut,
        scenes: after.show.scenesWorkedOut,
        timesAPicture:
          (after.show.timesWorkedOut - before.show.timesWorkedOut) /
          (after.rendering.frames - before.rendering.frames),
      };
    },
    [sceneId(index), MOMENTS, 500 + index * 2000] as [string, number, number],
  );

/**
 * How long `MOMENTS` moments of a scene take to tell, in milliseconds: the median of `RUNS`.
 * One moment is less than the clock's grain, and a frame between two would be most of it.
 */
const tellMs = (page: Page, index: number): Promise<number> =>
  page.evaluate(
    ([id, moments, runs, from]) => {
      const engine = window.__drawEngine as unknown as Engine;
      const took: number[] = [];
      for (let run = 0; run < runs; run += 1) {
        const begun = performance.now();
        for (let moment = 0; moment < moments; moment += 1) {
          const on = (run * moments + moment) * 8;
          engine.setPlayback(id, 500 + on, from + on);
        }
        took.push(performance.now() - begun);
      }
      took.sort((a, b) => a - b);
      return took[Math.floor(took.length / 2)]!;
    },
    [sceneId(index), MOMENTS, RUNS, 500 + index * 2000] as [string, number, number, number],
  );

test("a picture of the last scene of a long film works out what one of the first does", async ({
  page,
}) => {
  await openFilm(page);
  await lookAt(page, 0);
  const first = await play(page, 0);
  await lookAt(page, LAST);
  const last = await play(page, LAST);

  expect(first.things, "what moves in the first scene").toBe(MOVERS_A_SCENE);
  expect(last.things, `things worked out at scene ${SCENES}`).toBe(first.things);
  expect(last.scenes, "of the one scene on screen").toBe(1);
  expect(last.timesAPicture, "worked out once a picture").toBe(1);
});

test("a moment of the last scene of a long film is told in the time one of the first takes", async ({
  page,
}) => {
  await openFilm(page);
  await lookAt(page, 0);
  const first = await tellMs(page, 0);
  await lookAt(page, LAST);
  const last = await tellMs(page, LAST);
  console.log(`long film: ${MOMENTS} moments of scene 1 in ${first} ms, of ${SCENES} in ${last}`);
  expect(last).toBeLessThan(first * DEARER);
});

/** The board's pixels, as one string. */
const pixels = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    await frame();
    await frame();
    return document.querySelector("canvas")!.toDataURL();
  });

const show = (page: Page, index: number, t: number, at: number) =>
  page.evaluate(
    ([id, scene, film]) => (window.__drawEngine as unknown as Engine).setPlayback(id, scene, film),
    [sceneId(index), t, at] as [string, number, number],
  );

test("paused, taken back to an earlier scene and played on, the picture is the one painted afresh", async ({
  page,
}) => {
  await openFilm(page);
  await lookAt(page, LAST);
  await show(page, LAST, 600, 60_000);
  await pixels(page);
  // The camera goes back while nothing plays: the third scene stands as it is at that moment.
  await lookAt(page, 2);
  const paused = await pixels(page);
  // Played on, a moment at a time, and every one of them is another picture.
  const played: string[] = [];
  for (const on of [130, 260, 390]) {
    await show(page, LAST, 600 + on, 60_000 + on);
    played.push(await pixels(page));
  }
  expect(new Set([paused, ...played]).size, "it moves again").toBe(4);

  // The same moments on a board opened anew, with the camera there from the start.
  await load(page);
  await lookAt(page, 2);
  const afresh: string[] = [];
  for (const on of [130, 260, 390]) {
    await show(page, LAST, 600 + on, 60_000 + on);
    afresh.push(await pixels(page));
  }
  played.forEach((picture, at) => {
    expect(picture === afresh[at], `moment ${at + 1} is the picture painted afresh`).toBe(true);
  });
});

/**
 * Seen on the canvas: something walked out of the window on a moment told after the camera
 * had been moved to it. The moment before was told with it out of sight, and the picture it
 * had been painted into stayed.
 */
test("what a pan brought on screen while paused is gone when the slider takes it away", async ({
  page,
}) => {
  await openFilm(page);
  const cart = { left: 480, top: 380 };
  // Two windows onto the first scene, a hand's breadth wide: beside the cart, and on it.
  const look = (left: number) =>
    page.evaluate(
      async ([x, y]) => {
        const engine = window.__drawEngine as unknown as Engine;
        engine.zoomAt(0, 0, 12 / engine.camera.scale);
        engine.panBy(-x * 12 - engine.camera.x, -y * 12 - engine.camera.y);
        // Painted at every frame until a moving camera has settled: then nothing is owed.
        for (let still = 0, seen = -1; still < 5;) {
          await new Promise((done) => requestAnimationFrame(done));
          const { frames } = engine.debugSnapshot().rendering;
          still = frames === seen ? still + 1 : 0;
          seen = frames;
        }
      },
      [left, cart.top - 10] as [number, number],
    );
  await look(cart.left + 180);
  await show(page, 0, 300, 300);
  const empty = await pixels(page);
  await look(cart.left);
  const there = await pixels(page);
  expect(there === empty, "the cart is on screen").toBe(false);
  await show(page, 0, 3400, 3400);
  const gone = await pixels(page);
  // The same moment on a board opened anew.
  await load(page);
  await look(cart.left);
  await show(page, 0, 3400, 3400);
  expect(gone === (await pixels(page)), "the canvas is the picture painted afresh").toBe(true);
  expect(gone === there, "and the cart has left it").toBe(false);
});
