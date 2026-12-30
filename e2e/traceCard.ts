import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures.ts";
import { rectangleElement, type SceneElement } from "./board.ts";

/**
 * A picture to trace over, and how to find it in anything the app hands out.
 *
 * The card is the project's own and says nothing: four flat colours, one a quarter. Every
 * colour of it is far from grey, and everything else these specs put on a board is black on
 * white. So **a pixel with a colour in it is the card**, however faint it was painted, in a
 * PNG, a GIF, a video or on the screen — no matching, no tolerance to tune.
 */
export const CARD = {
  red: "#d43b3b",
  green: "#2f9e44",
  blue: "#1971c2",
  yellow: "#e8b91c",
} as const;

/** How far apart a pixel's channels are when it has a colour. At its faintest, 10 %, the
 *  card is 15 apart on paper; black on white, smoothed and packed into a video, stays under. */
const COLOURED = 12;

/** The card as a PNG, `width` by `height`, made by the page. */
export async function cardPng(page: Page, width = 640, height = 360): Promise<Buffer> {
  const base64 = await page.evaluate(
    ({ card, width, height }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;
      const [w, h] = [width / 2, height / 2];
      [card.red, card.green, card.blue, card.yellow].forEach((colour, i) => {
        ctx.fillStyle = colour;
        ctx.fillRect((i % 2) * w, Math.floor(i / 2) * h, w, h);
      });
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    { card: CARD, width, height },
  );
  return Buffer.from(base64, "base64");
}

/** The scene these specs trace in: 640 by 360 on the open canvas, as large as the card. */
export const SCENE = { x: 460, y: 190, width: 640, height: 360 } as const;
export const SCENE_ID = "scene-one";

export function sceneFrame(id = SCENE_ID, x: number = SCENE.x): SceneElement {
  return {
    ...rectangleElement(id, x, SCENE.y),
    type: "frame",
    width: SCENE.width,
    height: SCENE.height,
    name: "One",
    strokeColor: "#bbbbbb",
  } as SceneElement;
}

/** The middle of a quarter of the card, in the canvas's own pixels. */
export function quarter(colour: keyof typeof CARD): { x: number; y: number } {
  const i = Object.keys(CARD).indexOf(colour);
  return {
    x: SCENE.x + SCENE.width * (i % 2 ? 0.75 : 0.25),
    y: SCENE.y + SCENE.height * (i > 1 ? 0.75 : 0.25),
  };
}

/** Presses `button`, and gives the file picker it opens the card. */
export async function chooseCard(page: Page, button: Locator, card?: Buffer): Promise<void> {
  const buffer = card ?? (await cardPng(page));
  const opened = page.waitForEvent("filechooser");
  await page.evaluate(() => undefined);
  await button.click();
  await (await opened).setFiles({ name: "card.png", mimeType: "image/png", buffer });
}

interface TracingFacts {
  count: number;
  shown: boolean;
  hushed: boolean;
  scene: string | null;
  picture: { id: string; strength: number } | null;
  adjusting: string | null;
}

export function tracing(page: Page): Promise<TracingFacts> {
  return page.evaluate(() =>
    (window.__drawEngine as unknown as { tracingFacts(): TracingFacts }).tracingFacts(),
  );
}

/** Puts the card under the pen without the panel, for the specs that are not about it. */
export async function trace(page: Page, strength = 30): Promise<string> {
  const card = `data:image/png;base64,${(await cardPng(page)).toString("base64")}`;
  const id = await page.evaluate(
    ({ card, frame, strength }) => {
      const engine = window.__drawEngine as unknown as {
        insertUnderlay(url: string, w: number, h: number, frame: string): { id: string } | null;
        setUnderlayStrength(id: string, percent: number): void;
      };
      const placed = engine.insertUnderlay(card, 640, 360, frame)!;
      engine.setUnderlayStrength(placed.id, strength);
      return placed.id;
    },
    { card, frame: SCENE_ID, strength },
  );
  // Decoded and painted: until then there is only its faint box.
  await expect.poll(() => colouredOnScreen(page)).toBeGreaterThan(100_000);
  return id;
}

/** How many pixels of the board on screen have a colour. */
export function colouredOnScreen(page: Page): Promise<number> {
  return page.evaluate(async (least) => {
    await new Promise<void>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done())),
    );
    const canvas = document.querySelector("canvas")!;
    const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d")!;
    copy.drawImage(canvas, 0, 0);
    const { data } = copy.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let i = 0; i < data.length; i += 4) {
      const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
      if (data[i + 3]! > 0 && Math.max(r, g, b) - Math.min(r, g, b) > least) count += 1;
    }
    return count;
  }, COLOURED);
}

export interface Pixels {
  /** Those with a colour: the card. */
  coloured: number;
  /** Those that are nearly black: what was drawn. */
  ink: number;
  all: number;
}

/** What is in a picture file, as the browser decodes it: a PNG, an SVG as it ends, a GIF's
 *  every picture where the browser gives them, and its first where it does not. */
export function pixelsOf(page: Page, file: Buffer | string, type: string): Promise<Pixels> {
  const base64 = Buffer.from(file).toString("base64");
  return page.evaluate(
    async ({ base64, type, least }) => {
      const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const total = { coloured: 0, ink: 0, all: 0 };
      const count = (source: CanvasImageSource, width: number, height: number): void => {
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d")!;
        ctx.drawImage(source, 0, 0, width, height);
        const { data } = ctx.getImageData(0, 0, width, height);
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b, a] = [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!];
          if (a < 8) continue;
          total.all += 1;
          if (Math.max(r, g, b) - Math.min(r, g, b) > least) total.coloured += 1;
          else if (r < 100) total.ink += 1;
        }
      };
      if (type === "image/gif" && "ImageDecoder" in window) {
        const decoder = new ImageDecoder({ data: raw, type });
        await decoder.tracks.ready;
        const frames = decoder.tracks.selectedTrack!.frameCount;
        for (let i = 0; i < frames; i += 1) {
          const { image } = await decoder.decode({ frameIndex: i });
          count(image as unknown as CanvasImageSource, image.displayWidth, image.displayHeight);
          image.close();
        }
        return total;
      }
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([raw], { type }));
      await image.decode();
      // An SVG that draws itself is looked at once it has.
      if (type === "image/svg+xml") {
        document.body.append(image);
        await new Promise((done) => setTimeout(done, 3_000));
        image.remove();
      }
      count(image, image.naturalWidth, image.naturalHeight);
      return total;
    },
    { base64, type, least: COLOURED },
  );
}

/**
 * What is in a video file, played by the browser and looked at as it plays. **Chromium
 * alone**: the image's WebKit never comes to a video's end and draws nothing of it on a
 * canvas, which the same look at a file with the card in it is what showed.
 */
export function pixelsOfVideo(
  page: Page,
  file: Buffer,
  type: string,
): Promise<Pixels & { pictures: number }> {
  return page.evaluate(
    async ({ base64, type, least }) => {
      const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const video = document.createElement("video");
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([raw], { type }));
      document.body.append(video);
      const total = { coloured: 0, ink: 0, all: 0, pictures: 0 };
      const canvas = document.createElement("canvas");
      const each = (): void => {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(video, 0, 0);
        const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
        total.pictures += 1;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
          total.all += 1;
          if (Math.max(r, g, b) - Math.min(r, g, b) > least) total.coloured += 1;
          else if (r < 100) total.ink += 1;
        }
        video.requestVideoFrameCallback(each);
      };
      video.requestVideoFrameCallback(each);
      const over = new Promise<void>((done, fail) => {
        video.onended = () => done();
        video.onerror = () => fail(new Error(`cannot play: ${video.error?.message ?? "?"}`));
      });
      await video.play();
      await over;
      video.remove();
      return total;
    },
    { base64: file.toString("base64"), type, least: COLOURED },
  );
}

/**
 * Looks at every picture of a film as it is handed to the browser's encoder, on every
 * browser: what an MP4 or a WebM holds is these and nothing else. As `film.ts` ›
 * `watchPictures` does, which keeps a few pixels of each; this looks at them all.
 */
export async function watchEncoder(
  page: Page,
): Promise<() => Promise<Pixels & { pictures: number }>> {
  await page.evaluate((least) => {
    const total = { coloured: 0, ink: 0, all: 0, pictures: 0 };
    Object.assign(window, { __encoded: total });
    const Real = window.VideoFrame;
    window.VideoFrame = class extends Real {
      constructor(source: CanvasImageSource, init?: VideoFrameInit) {
        super(source as HTMLCanvasElement, init);
        const canvas = source as HTMLCanvasElement;
        // The encoder's own trial is on a canvas of no page.
        if (!(source instanceof HTMLCanvasElement) || !canvas.isConnected) return;
        const copy = new OffscreenCanvas(canvas.width, canvas.height).getContext("2d")!;
        copy.drawImage(canvas, 0, 0);
        const { data } = copy.getImageData(0, 0, canvas.width, canvas.height);
        total.pictures += 1;
        for (let i = 0; i < data.length; i += 4) {
          const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
          total.all += 1;
          if (Math.max(r, g, b) - Math.min(r, g, b) > least) total.coloured += 1;
          else if (r < 100) total.ink += 1;
        }
      }
    } as typeof VideoFrame;
  }, COLOURED);
  return () =>
    page.evaluate(
      () => (window as unknown as { __encoded: Pixels & { pictures: number } }).__encoded,
    );
}
