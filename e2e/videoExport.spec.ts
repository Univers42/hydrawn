import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import { drawnPicture, pictureScene } from "./pictures.ts";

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

test("an export waits for a picture's plan: the video is the length the drawn picture takes, not a scribble's", async ({
  page,
}) => {
  // A picture of two lines in a scene that holds 0.3 s. Drawn along its lines it takes
  // 0.6 s; scribbled in, as it is while its plan is not read yet, 0.9 s.
  const dataUrl = await drawnPicture(page, { width: 600, height: 300 }, [
    { from: [60, 150], to: [240, 150], width: 10 },
    { from: [360, 150], to: [540, 150], width: 10 },
  ]);
  const elements = pictureScene(
    dataUrl,
    { x: 420, y: 200, width: 680, height: 380 },
    { x: 460, y: 240, width: 600, height: 300 },
  );
  elements[0] = { ...elements[0]!, scene: { hold: 300 } } as SceneElement;
  // Told to fade, a picture is not drawn in and nothing reads its plan.
  elements[1] = { ...elements[1]!, enter: { kind: "fade" } } as SceneElement;
  await openBoard(page, "export", { scene: elements });
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  const wanting = () => page.evaluate(() => window.__drawEngine!.picturesWantingPlan().length);
  expect(await wanting(), "setup: a picture that fades wants no plan").toBe(0);

  // Now it is to be drawn — and the video is asked for in the same breath, before the
  // plan can have been read.
  await page.evaluate(() => {
    const engine = window.__drawEngine!;
    engine.select(["picture"]);
    engine.setEntrance({ kind: "draw" });
  });
  expect(await wanting(), "setup: it has no plan yet").toBe(1);
  await inspector(page).getByRole("button", { name: "Export as WebM" }).click();

  await expect(progress(page)).toBeVisible({ timeout: 20_000 });
  expect(await wanting(), "the plan was read before the first picture was taken").toBe(0);
  await expect(progress(page), "it ends by itself").toHaveCount(0, { timeout: 60_000 });
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);
  const downloading = page.waitForEvent("download");
  await takes(page)
    .getByRole("button", { name: /^Download / })
    .click();
  const bytes = await readFile(await (await downloading).path());
  const duration = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const video = document.createElement("video");
    video.muted = true;
    video.src = URL.createObjectURL(new Blob([raw], { type: "video/webm" }));
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`cannot play: ${video.error?.message ?? "?"}`));
    });
    return video.duration;
  }, bytes.toString("base64"));
  // 0.6 s of drawing and 0.3 s of hold; a scribble would make it 1.2 s.
  expect(duration).toBeGreaterThan(0.85);
  expect(duration).toBeLessThan(0.97);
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

test("an exported video has one clock: a cloud of the first scene drifts on through the flight and into the next, and never jumps", async ({
  page,
}) => {
  // A small scene inside a large one, so what the first holds is still in the picture
  // while the second is flown to and shown: a red cloud that drifts — Big and Fast, 80
  // units each way in 4.5 s — and two dots that do not, 300 units apart.
  const part = (
    id: string,
    type: string,
    at: { x: number; y: number; width: number; height: number },
    more: Partial<SceneElement> = {},
  ): SceneElement =>
    ({ ...rectangleElement(id, at.x, at.y), type, ...at, ...more }) as SceneElement;
  const dot = (id: string, x: number, colour: string) =>
    part(
      id,
      "rectangle",
      { x, y: 440, width: 16, height: 16 },
      { strokeColor: colour, backgroundColor: colour, frameId: "one", enter: { kind: "none" } },
    );
  await openBoard(page, "export", {
    scene: [
      part("one", "frame", { x: 500, y: 300, width: 400, height: 200 }, { scene: { hold: 1700 } }),
      part("two", "frame", { x: 300, y: 150, width: 800, height: 500 }, { scene: { hold: 1000 } }),
      dot("left", 540, "#2f9e44"),
      dot("right", 840, "#1971c2"),
      part(
        "cloud",
        "ellipse",
        { x: 670, y: 360, width: 60, height: 36 },
        {
          strokeColor: "#e03131",
          backgroundColor: "#e03131",
          frameId: "one",
          enter: { kind: "none" },
          motion: [{ kind: "drift", speed: "fast", amount: "big" }],
        },
      ),
      part(
        "later",
        "rectangle",
        { x: 400, y: 560, width: 80, height: 50 },
        { backgroundColor: "#ffec99", frameId: "two" },
      ),
    ],
  });
  const bytes = await exportAs(page, "GIF");

  // Every frame, through the browser's own decoder: where the cloud is between the two
  // dots, in board units, read off the picture alone — wherever the camera was.
  const frames = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const decoder = new ImageDecoder({ data: raw, type: "image/gif" });
    await decoder.tracks.ready;
    const count = decoder.tracks.selectedTrack!.frameCount;
    const seen: Array<{ cloud: number | null; apart: number }> = [];
    for (let frameIndex = 0; frameIndex < count; frameIndex++) {
      const { image } = await decoder.decode({ frameIndex });
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight);
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      image.close();
      const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
      const sums = { red: [0, 0, 0], green: [0, 0, 0], blue: [0, 0, 0] };
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4;
          const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
          const which =
            r > 190 && g < 90 && b < 90
              ? sums.red
              : g > 130 && r < 90 && b < 110
                ? sums.green
                : b > 160 && r < 70 && g < 150
                  ? sums.blue
                  : null;
          if (!which) continue;
          which[0]! += x;
          which[1]! += y;
          which[2]! += 1;
        }
      }
      if (!sums.red[2] || !sums.green[2] || !sums.blue[2]) {
        seen.push({ cloud: null, apart: 0 });
        continue;
      }
      const at = (sum: number[]) => [sum[0]! / sum[2]!, sum[1]! / sum[2]!] as const;
      const [red, green, blue] = [at(sums.red), at(sums.green), at(sums.blue)];
      const along = [blue[0] - green[0], blue[1] - green[1]] as const;
      const from = [red[0] - green[0], red[1] - green[1]] as const;
      const length = Math.hypot(along[0], along[1]);
      seen.push({
        cloud: ((from[0] * along[0] + from[1] * along[1]) / (length * length)) * 300,
        apart: length,
      });
    }
    return seen;
  }, bytes.toString("base64"));

  expect(frames.filter((frame) => frame.cloud === null).length, "frames with no cloud").toBe(0);
  const cloud = frames.map((frame) => frame.cloud!);
  // The first scene is its 1.7 s; the dots are closest in the picture once the camera
  // has pulled back to the second, so the flight and the second scene are both in it.
  expect(frames.length, "a frame for every tenth of a second of both scenes").toBeGreaterThan(24);
  expect(frames.at(-1)!.apart, "the camera pulled back").toBeLessThan(frames[0]!.apart * 0.7);
  expect(Math.max(...cloud) - Math.min(...cloud), "the cloud drifted at all").toBeGreaterThan(60);

  // A tenth of a second apart, a drift at its fastest is 11 units on. A clock that began
  // again with the flight would put the cloud back where its drift starts — some 60 units,
  // in one frame, at the end of a first scene of 1.7 s.
  const fastest = ((80 * 2 * Math.PI) / 4500) * 100;
  const jumps = cloud
    .slice(1)
    .map((at, index) => ({ frame: index + 1, moved: Math.abs(at - cloud[index]!) }))
    .filter((step) => step.moved > fastest * 1.5 + 3);
  expect(jumps, "the cloud jumped").toEqual([]);

  // And it does not stand still while the camera is on its way: the frames in which the
  // dots are neither as far apart as in the first scene nor as near as in the second.
  const near = frames.at(-1)!.apart;
  const far = frames[0]!.apart;
  const flying = frames
    .map((frame, index) => ({ ...frame, index }))
    .filter((frame) => frame.apart > near * 1.01 && frame.apart < far * 0.99);
  expect(flying.length, "frames of the flight").toBeGreaterThan(1);
  const travelled = cloud[flying.at(-1)!.index + 1]! - cloud[flying[0]!.index - 1]!;
  expect(Math.abs(travelled), "how far the cloud went over the flight, in units").toBeGreaterThan(
    15,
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
