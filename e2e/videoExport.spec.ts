import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * Exporting a board as a video, frame by frame (`export/videoExport.ts`): every picture of
 * the video is put on the board, painted and taken, so the file has the length the scenes
 * say and not the length this machine happened to take.
 *
 * The two encoders are this project's own (`export/gif.ts`, `export/webm.ts`), tested in
 * node against readers written from the formats. Here the browser's own decoders are the
 * judges: a `<video>` plays the WebM, and an `ImageDecoder` counts the GIF's frames.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const takes = (page: Page) => inspector(page).getByRole("list", { name: "Recordings" });
const progress = (page: Page) => page.getByRole("dialog", { name: /^Exporting the video as / });

/** One scene: a box drawn in over 0.45 s, then held `holdMs`. */
function scene(holdMs: number): SceneElement[] {
  const frame = {
    ...rectangleElement("scene", 420, 200),
    type: "frame",
    width: 640,
    height: 320,
    name: "One",
    scene: { hold: holdMs },
  } as SceneElement;
  const box = {
    ...rectangleElement("a", 460, 300),
    width: 160,
    height: 120,
    backgroundColor: "#a5d8ff",
    frameId: "scene",
  } as SceneElement;
  return [frame, box];
}

async function exportAs(page: Page, format: "WebM" | "GIF"): Promise<Buffer> {
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page)
    .getByRole("button", { name: `Export as ${format}` })
    .click();
  await expect(progress(page)).toBeVisible();
  await expect(progress(page), "it ends by itself").toHaveCount(0, { timeout: 60_000 });
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);
  const downloading = page.waitForEvent("download");
  await takes(page)
    .getByRole("button", { name: /^Download / })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename().endsWith(`.${format.toLowerCase()}`)).toBe(true);
  return readFile(await download.path());
}

test("a WebM is as long as its scenes say, to the frame, and a player can seek in it", async ({
  page,
}) => {
  // 0.45 s of drawing and 0.55 s of hold: one second, thirty frames.
  await openBoard(page, "export", { scene: scene(550) });
  const bytes = await exportAs(page, "WebM");
  expect(bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))).toBe(true);

  const played = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const video = document.createElement("video");
    video.muted = true;
    video.src = URL.createObjectURL(new Blob([raw], { type: "video/webm" }));
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`cannot play: ${video.error?.message ?? "?"}`));
    });
    // Seek to the middle: it lands, which a file with no duration and no cues cannot do.
    video.currentTime = video.duration / 2;
    await new Promise<void>((resolve) => (video.onseeked = () => resolve()));
    return {
      duration: video.duration,
      width: video.videoWidth,
      height: video.videoHeight,
      at: video.currentTime,
    };
  }, bytes.toString("base64"));

  expect(Number.isFinite(played.duration), "it knows its own length").toBe(true);
  expect(played.duration).toBeGreaterThan(0.95);
  expect(played.duration).toBeLessThan(1.05);
  expect(played.width % 2).toBe(0);
  expect(played.height % 2).toBe(0);
  expect(played.width).toBeGreaterThan(600);
  expect(played.at).toBeGreaterThan(0.4);
  expect(played.at).toBeLessThan(0.6);

  // The take says how long it is, and the board is the board again.
  await expect(takes(page).getByRole("listitem")).toContainText("0:01 · ");
  await expect(page.getByRole("group", { name: "Presentation controls" })).toHaveCount(0);
});

test("a GIF has a frame for every tenth of a second, and a browser decodes every one", async ({
  page,
}) => {
  await openBoard(page, "export", { scene: scene(550) });
  const bytes = await exportAs(page, "GIF");
  expect(bytes.subarray(0, 6).toString("latin1")).toBe("GIF89a");

  const decoded = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    // The browser's own GIF decoder, not ours.
    const decoder = new ImageDecoder({ data: raw, type: "image/gif" });
    await decoder.tracks.ready;
    const frames = decoder.tracks.selectedTrack!.frameCount;
    const first = (await decoder.decode({ frameIndex: 0 })).image;
    const last = (await decoder.decode({ frameIndex: frames - 1 })).image;
    // The last frame has the box in it; the first has an empty scene. Compare their ink.
    const ink = (image: VideoFrame) => {
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      let blue = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 2]! > 200 && data[i]! < 200) blue += 1;
      }
      return blue;
    };
    return {
      frames,
      width: first.displayWidth,
      height: first.displayHeight,
      durationMs: (first.duration ?? 0) / 1000,
      firstInk: ink(first),
      lastInk: ink(last),
    };
  }, bytes.toString("base64"));

  expect(decoded.frames, "one second at ten frames a second").toBe(10);
  expect(decoded.width).toBeLessThanOrEqual(480);
  expect(decoded.width).toBeGreaterThan(200);
  expect(decoded.durationMs).toBe(100);
  expect(decoded.firstInk, "the scene starts empty").toBe(0);
  expect(decoded.lastInk, "and ends with its box filled in, in its own colour").toBeGreaterThan(
    200,
  );
});

test("an export can be cancelled: nothing is kept, and the board is hers again", async ({
  page,
}) => {
  // A long hold, so there is something to cancel.
  await openBoard(page, "export", { scene: scene(20_000) });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "Export as WebM" }).click();
  await expect(progress(page).getByRole("progressbar")).toBeVisible();
  await expect
    .poll(async () =>
      Number(await progress(page).getByRole("progressbar").getAttribute("aria-valuenow")),
    )
    .toBeGreaterThan(0);

  await progress(page).getByRole("button", { name: "Cancel" }).click();
  await expect(progress(page)).toHaveCount(0);
  await expect(page.getByRole("group", { name: "Presentation controls" })).toHaveCount(0);
  await expect(inspector(page).getByText("Nothing recorded yet.", { exact: false })).toBeVisible();
});
