import type { Page } from "@playwright/test";

/**
 * What a budget reads off a page while a board is open and while it is played: the gaps
 * between animation frames, every moment the player showed, and how much of each scene's
 * first picture was on the canvas in the first frame painted of that scene.
 *
 * Two halves. `watchFrames` goes in before the page loads — it has to be under the
 * engine's own `requestAnimationFrame` to know when a frame's work is done. `watchFilm`
 * goes in once the board is open.
 */

export interface FrameGap {
  /** When the frame before it ran, on the page's clock. */
  at: number;
  /** How long until the next one, in milliseconds. */
  long: number;
}

export interface FirstFrame {
  frameId: string;
  /** When the scene was first shown, on the page's clock. */
  at: number;
  /** The scene's clock at that first showing. */
  tMs: number;
  /** The share of the probed patch of its first picture that holds ink, 0 to 1. */
  ink: number;
}

export interface FilmWatch {
  /** Every `setPlayback`: when, the scene, its clock, the show's clock. */
  calls: Array<[at: number, frameId: string, tMs: number, showMs: number | undefined]>;
  firsts: FirstFrame[];
  /** When the last click landed before the first moment was shown. */
  pressedAt: number | null;
  /** How many steps of the gallery's picture the page has taken (`thumbnailStep`). */
  thumbnailSteps: number;
}

interface Watching {
  __gaps: FrameGap[];
  __afterFrameWork: (() => void) | null;
  __film: FilmWatch;
}

/** The gap between two animation frames past which the page has visibly stopped. */
export const GAP_MS = 100;

/**
 * Before the page loads: records every gap over `GAP_MS` between two animation frames,
 * and runs a hook after each callback the page hands to `requestAnimationFrame` — the
 * engine paints in one of them, so the hook can look at the canvas the moment a frame is
 * on it, and not a frame later when a picture that was missing has arrived.
 */
export async function watchFrames(page: Page): Promise<void> {
  await page.addInitScript((gapMs) => {
    const w = window as unknown as Watching;
    w.__gaps = [];
    w.__afterFrameWork = null;
    const real = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (work) =>
      real((time) => {
        work(time);
        w.__afterFrameWork?.();
      });
    let last = performance.now();
    const tick = (): void => {
      const now = performance.now();
      if (now - last > gapMs) w.__gaps.push({ at: Math.round(last), long: Math.round(now - last) });
      last = now;
      real(tick);
    };
    real(tick);
  }, GAP_MS);
}

/** The gaps recorded since the page loaded that began at or after `since`. */
export const frameGaps = (page: Page, since = 0): Promise<FrameGap[]> =>
  page.evaluate(
    (from) => (window as unknown as Watching).__gaps.filter((gap) => gap.at >= from),
    since,
  );

/** The page's clock, now. */
export const pageNow = (page: Page): Promise<number> => page.evaluate(() => performance.now());

/**
 * From now on: every moment the player shows, and for each scene the ink in a patch at
 * the middle of its first picture, read in the first frame the engine painted after the
 * scene was first shown. `firstPictures` is that picture's box on the board, by scene.
 */
export async function watchFilm(
  page: Page,
  firstPictures: Record<string, { x: number; y: number; width: number; height: number }>,
): Promise<void> {
  await page.evaluate((boxes) => {
    const w = window as unknown as Watching;
    const engine = window.__drawEngine! as unknown as {
      setPlayback: (frameId: string, tMs: number, showMs?: number) => void;
      camera: { x: number; y: number; scale: number };
      debugSnapshot: () => { rendering: { frames: number } };
    };
    const film: FilmWatch = { calls: [], firsts: [], pressedAt: null, thumbnailSteps: 0 };
    w.__film = film;
    const stepper = window.__drawEngine! as unknown as {
      thumbnailStep: (...said: unknown[]) => unknown;
    };
    const step = stepper.thumbnailStep.bind(stepper);
    stepper.thumbnailStep = (...said) => {
      film.thumbnailSteps += 1;
      return step(...said);
    };
    const canvas = document.querySelector("canvas")!;
    const context = canvas.getContext("2d")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    /** The share of a 24-pixel patch at the middle of `box` that is not paper. */
    const inkAt = (box: { x: number; y: number; width: number; height: number }): number => {
      const { x, y, scale } = engine.camera;
      const cx = Math.round(((box.x + box.width / 2) * scale + x) * ratio);
      const cy = Math.round(((box.y + box.height / 2) * scale + y) * ratio);
      const { data } = context.getImageData(cx - 12, cy - 12, 24, 24);
      let ink = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i]! < 235 || data[i + 1]! < 235 || data[i + 2]! < 235) ink += 1;
      }
      return ink / (data.length / 4);
    };
    const seen = new Set<string>();
    let waiting: { frameId: string; at: number; tMs: number; frames: number } | null = null;
    const real = engine.setPlayback.bind(engine);
    engine.setPlayback = (frameId, tMs, showMs) => {
      film.calls.push([performance.now(), frameId, tMs, showMs]);
      real(frameId, tMs, showMs);
      if (seen.has(frameId)) return;
      seen.add(frameId);
      waiting = {
        frameId,
        at: performance.now(),
        tMs,
        frames: engine.debugSnapshot().rendering.frames,
      };
    };
    w.__afterFrameWork = () => {
      if (!waiting || engine.debugSnapshot().rendering.frames === waiting.frames) return;
      const { frameId, at, tMs } = waiting;
      waiting = null;
      const box = boxes[frameId];
      film.firsts.push({ frameId, at, tMs, ink: box ? inkAt(box) : -1 });
    };
    document.addEventListener(
      "click",
      () => {
        if (film.calls.length === 0) film.pressedAt = performance.now();
      },
      true,
    );
  }, firstPictures);
}

export const filmWatched = (page: Page): Promise<FilmWatch> =>
  page.evaluate(() => (window as unknown as Watching).__film);

/** The share of a PNG's pixels that are not white paper, decoded by the page. */
export function inkShare(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let ink = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3]! > 0 && (data[i]! < 235 || data[i + 1]! < 235 || data[i + 2]! < 235))
        ink += 1;
    }
    return ink / (data.length / 4);
  }, png.toString("base64"));
}
