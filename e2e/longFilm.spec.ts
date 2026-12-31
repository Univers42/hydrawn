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
 * what no count sees, and is loose: the last scene against the first on this machine.
 */

const SCENES = 34;
const LAST = SCENES - 1;
/** How many moments of a scene are shown. */
const MOMENTS = 40;
/** What a picture of the last scene may take to put together, in ones of the first. */
const DEARER = 3;
/** A clock's grain and a passing hiccup, in milliseconds: under it two times are the same. */
const GRAIN_MS = 2;

interface Engine {
  loadScene(json: string): boolean;
  setPlayback(frame: string, t: number, show: number): void;
  clearPlayback(): void;
  zoomToFitScene(frame: string): boolean;
  camera: { x: number; y: number; scale: number };
  cameraTarget: { x: number; y: number; scale: number };
  debugSnapshot(): {
    show: { thingsWorkedOut: number; scenesWorkedOut: number; timesWorkedOut: number };
    rendering: { frames: number; lastBuildMs: number; dirty: boolean };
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
  /** The median of what putting a picture together took, playback told included. */
  medianMs: number;
}

/** Shows `MOMENTS` moments of a scene, a frame each, and says what they cost. */
const play = (page: Page, index: number): Promise<Played> =>
  page.evaluate(
    async ([id, moments, from]) => {
      const engine = window.__drawEngine as unknown as Engine;
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      const took: number[] = [];
      engine.setPlayback(id, 500, from);
      await frame();
      await frame();
      const before = engine.debugSnapshot();
      for (let moment = 1; moment <= moments; moment += 1) {
        const begun = performance.now();
        engine.setPlayback(id, 500 + moment * 16, from + moment * 16);
        const told = performance.now() - begun;
        await frame();
        await frame();
        took.push(told + engine.debugSnapshot().rendering.lastBuildMs);
      }
      const after = engine.debugSnapshot();
      took.sort((a, b) => a - b);
      return {
        things: after.show.thingsWorkedOut,
        scenes: after.show.scenesWorkedOut,
        timesAPicture:
          (after.show.timesWorkedOut - before.show.timesWorkedOut) /
          (after.rendering.frames - before.rendering.frames),
        medianMs: took[Math.floor(took.length / 2)]!,
      };
    },
    [sceneId(index), MOMENTS, 500 + index * 2000] as [string, number, number],
  );

test("a picture of the last scene of a long film works out what one of the first does", async ({
  page,
}) => {
  await openFilm(page);
  await lookAt(page, 0);
  const first = await play(page, 0);
  await lookAt(page, LAST);
  const last = await play(page, LAST);
  console.log(`long film: first ${JSON.stringify(first)}, last ${JSON.stringify(last)}`);

  expect(first.things, "what moves in the first scene").toBe(MOVERS_A_SCENE);
  expect(last.things, `things worked out at scene ${SCENES}`).toBe(first.things);
  expect(last.scenes, "of the one scene on screen").toBe(1);
  expect(last.timesAPicture, "worked out once a picture").toBe(1);
  expect(last.medianMs, "and in about the time").toBeLessThan(first.medianMs * DEARER + GRAIN_MS);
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
