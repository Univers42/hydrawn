import { writeFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { downloadFilm, openDownload, pickFilm } from "./film.ts";
import { openFilm, pictureFilm } from "./pictureFilm.ts";

/**
 * A sixty-second film exported at 1920 by 1080: it finishes, in a time that is held, it
 * is as long as its scenes say, and every picture is whole in the pictures it is made of.
 *
 * The export steps the board through 1,800 pictures and waits for each to be painted
 * (`export/videoExport.ts`), so its cost is the board's paint, a copy and the browser's
 * encoder, 1,800 times. Nothing had held how long that takes, and nothing had held that a
 * scene's pictures are decoded before its first picture is taken: an exported film with a
 * faint box in it was only avoided by the people who built one, by hand.
 *
 * **The time is held against this machine's own encoder**, measured just before: what a
 * picture of the film costs, over what the same encoder takes for a picture of the same
 * size with nothing of the app round it. A number of seconds cannot hold it — GitHub's
 * runner is three to four times slower than a developer's machine, and a budget wide
 * enough for both let the export become twelve times slower before it failed. The limit
 * in film time is only there for a machine that stops.
 */

const SCENES = 60;
const SCENE_MS = 1000;
const PICTURES = (SCENES * SCENE_MS * 30) / 1000;
/** The scenes whose first and last pictures are looked at. */
const PROBED = [0, 1, 17, 38, SCENES - 1];
/**
 * What a picture of the film may cost, in pictures of the encoder alone. Measured: 1.3 to
 * 1.8 in the pinned image, whose encoder is the slower, 2.0 on a Mac.
 */
const TIMES_THE_ENCODER = 3;
/** And, whatever the encoder says of itself, as a multiple of the film's own length. */
const TIMES_ITS_LENGTH = process.env["CI"] ? 3 : 1;

/**
 * What this browser's encoder takes for a picture of 1920 by 1080, in milliseconds: the
 * app's own choice of encoder, given pictures as unlike one another as the film's — a
 * scene of fourteen shapes that come in by turns, then another scene — painted by nothing
 * but the canvas.
 */
const encoderAlone = (page: Page): Promise<number> =>
  page.evaluate(async (module) => {
    const { pictureEncoder } = (await import(/* @vite-ignore */ module)) as {
      pictureEncoder: (
        container: string,
        width: number,
        height: number,
        fps: number,
      ) => Promise<{ config: VideoEncoderConfig } | null>;
    };
    const [width, height, count] = [1920, 1080, 180];
    const { config } = (await pictureEncoder("webm", width, height, 30))!;
    const canvas = Object.assign(document.createElement("canvas"), { width, height });
    const context = canvas.getContext("2d")!;
    const encoder = new VideoEncoder({ output: () => undefined, error: () => undefined });
    encoder.configure(config);
    const began = performance.now();
    for (let index = 0; index < count; index++) {
      const at = index % 30;
      if (at === 0) {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, width, height);
      }
      if (at < 28 && at % 2 === 0) {
        for (let line = 0; line < 60; line++) {
          context.fillStyle = `hsl(${(index * 37 + line * 6) % 360} 60% 50%)`;
          context.fillRect(((at / 2) % 5) * 380 + 10, Math.floor(at / 10) * 350 + line * 5, 360, 4);
        }
      }
      const frame = new VideoFrame(canvas, { timestamp: (index * 1e6) / 30, alpha: "discard" });
      encoder.encode(frame, { keyFrame: at === 0 });
      frame.close();
      while (encoder.encodeQueueSize > 4) await new Promise((done) => setTimeout(done, 0));
    }
    await encoder.flush();
    encoder.close();
    return (performance.now() - began) / count;
  }, "/src/lib/export/encoders.ts");

const placeholders = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      (
        window.__drawEngine!.debugSnapshot().rendering as unknown as {
          picturePlaceholders: number;
        }
      ).picturePlaceholders,
  );

test.use({ viewport: { width: 1920, height: 1080 } });

test("a 60 s film of pictures exports at 1920 by 1080 in little more than its encoder takes, sixty seconds long, with every picture whole", async ({
  page,
}, testInfo) => {
  const budgetMs = TIMES_ITS_LENGTH * SCENES * SCENE_MS;
  test.setTimeout(budgetMs + 240_000);
  // 840 small vector pictures, fourteen a scene, each cutting in 45 ms after the one
  // before, the last of them 400 ms before its scene ends: 11 MB.
  const film = pictureFilm({
    scenes: SCENES,
    pictures: 14,
    regions: 60,
    holdMs: SCENE_MS,
    stepMs: 45,
  });
  await openFilm(page, film);
  await openDownload(page);
  await pickFilm(page, { Format: "WebM", Size: "1080" });
  const boxesBefore = await placeholders(page);
  // Read again as the export lets the board go, before the board is the editor's again:
  // back at rest the editor paints a faint box for a picture it no longer holds, as it
  // does when a board opens, and that is not the video's.
  await page.evaluate(() => {
    const engine = window.__drawEngine! as unknown as {
      endFilm: () => void;
      debugSnapshot: () => { rendering: { picturePlaceholders: number } };
    };
    const real = engine.endFilm.bind(engine);
    engine.endFilm = () => {
      Object.assign(window, {
        __boxesAtTheEnd: engine.debugSnapshot().rendering.picturePlaceholders,
      });
      real();
    };
  });
  // And the pictures themselves, as they are handed to the encoder: the share of each
  // that holds ink, for the first and the last picture of five scenes. (A `<video>` in a
  // headless page draws a stale frame after a seek, so the file is not read back for
  // this; it is read for its length and its size.)
  await page.evaluate(
    (wanted) => {
      const inks: Record<number, number> = {};
      Object.assign(window, { __inks: inks });
      const small = new OffscreenCanvas(480, 270);
      const context = small.getContext("2d", { willReadFrequently: true })!;
      const Real = window.VideoFrame;
      window.VideoFrame = class extends Real {
        constructor(source: CanvasImageSource, init?: VideoFrameInit) {
          super(source, init);
          // The encoder's own trial, on a canvas of no page, is not the film's.
          if (!(source as HTMLCanvasElement).isConnected) return;
          const index = Math.round(((init?.timestamp ?? 0) * 30) / 1e6);
          if (!wanted.includes(index)) return;
          context.drawImage(source, 0, 0, small.width, small.height);
          const { data } = context.getImageData(0, 0, small.width, small.height);
          let ink = 0;
          for (let i = 0; i < data.length; i += 4) {
            if (data[i]! < 225 || data[i + 1]! < 225 || data[i + 2]! < 225) ink += 1;
          }
          inks[index] = ink / (data.length / 4);
        }
      } as typeof VideoFrame;
    },
    PROBED.flatMap((scene) => [scene * 30, scene * 30 + 29]),
  );
  const alone = await encoderAlone(page);
  const started = Date.now();
  const { bytes } = await downloadFilm(page, { timeout: budgetMs + 120_000 });
  const took = Date.now() - started;
  const boxes =
    (await page.evaluate(
      () => (window as unknown as { __boxesAtTheEnd: number }).__boxesAtTheEnd,
    )) - boxesBefore;
  await writeFile(testInfo.outputPath("film.webm"), bytes);

  // The browser's own player, on a page of its own: the film's length and its size.
  const viewer = await page.context().newPage();
  await viewer.route("**/film.webm", (route) =>
    route.fulfill({ status: 200, contentType: "video/webm", body: bytes }),
  );
  await viewer.goto("about:blank");
  const played = await viewer.evaluate(async () => {
    const video = document.createElement("video");
    video.muted = true;
    video.src = "http://film.test/film.webm";
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`cannot play: ${video.error?.message ?? "?"}`));
    });
    return { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
  });
  await viewer.close();
  const inks = await page.evaluate(
    () => (window as unknown as { __inks: Record<number, number> }).__inks,
  );
  const first = PROBED.map((scene) => inks[scene * 30] ?? -1);
  const last = PROBED.map((scene) => inks[scene * 30 + 29] ?? -1);

  console.log(
    `  ${SCENES} scenes, ${film.elements.length} elements, ${(film.bytes / 1e6).toFixed(1)} MB:` +
      ` exported ${played.duration.toFixed(3)} s at ${played.width} by ${played.height} in` +
      ` ${(took / 1000).toFixed(1)} s (${(took / (SCENES * SCENE_MS)).toFixed(2)} times its length,` +
      ` held to ${TIMES_ITS_LENGTH}; ${(took / PICTURES).toFixed(1)} ms a picture, the encoder` +
      ` alone ${alone.toFixed(1)}: ${(took / PICTURES / alone).toFixed(2)} times it, held to` +
      ` ${TIMES_THE_ENCODER}), ${(bytes.length / 1e6).toFixed(2)} MB; faint boxes painted: ${boxes};` +
      ` ink in a scene's first picture ${first.map((ink) => (ink * 100).toFixed(0)).join(", ")}%` +
      ` and its last ${last.map((ink) => (ink * 100).toFixed(0)).join(", ")}%`,
  );
  expect(boxes, "a faint box was painted where a picture should be").toBe(0);
  expect([played.width, played.height]).toEqual([1920, 1080]);
  // Sixty seconds, to within one picture of a thirtieth.
  expect(Math.abs(played.duration - (SCENES * SCENE_MS) / 1000)).toBeLessThanOrEqual(
    1 / 30 + 0.001,
  );
  // One picture of fourteen is there from a scene's first moment: a fifteenth of the
  // frame, which fills the picture. All fourteen are there a moment before its end.
  for (const ink of first) {
    expect(ink, "a scene's first picture is in the first picture taken of it").toBeGreaterThan(
      0.05,
    );
    expect(ink, "and only that one").toBeLessThan(0.1);
  }
  for (const ink of last) {
    // Ten pictures of fifteen cells measured 61 %: fourteen are 85 %, thirteen 79 %.
    expect(ink, "all of them by the scene's end").toBeGreaterThan(0.82);
  }
  expect(
    took / PICTURES / alone,
    "a picture of the film costs too much beside what the encoder takes for one",
  ).toBeLessThan(TIMES_THE_ENCODER);
  expect(took, "the export took too long").toBeLessThan(budgetMs);
});
