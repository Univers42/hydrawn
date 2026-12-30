import { readFile } from "node:fs/promises";
import { expect, type Locator, type Page } from "@playwright/test";
import { rectangleElement, type SceneElement } from "./board.ts";
import { CLICKS, clickTrackWav } from "./voice.ts";

/**
 * A film whose every moment can be told from its picture and its sound alone, and the
 * Download rows as a person uses them (`docs/reference/export.md` › "Download").
 *
 * Each scene is one flat colour, the next another, and each voice is the click track
 * (`voice.ts`), whose first tone is at a known moment: so a cut and a voice's start are
 * both read off a decoded file, and neither is taken from what the app says.
 */

/** What the scenes are painted in, by turns. */
export const FILM_COLOURS = ["#e03131", "#2f9e44", "#1971c2", "#f08c00", "#212529"] as const;

/** One loop of the click track, as a scene keeps its sound. */
export const CLICK_SOUND = `data:audio/wav;base64,${clickTrackWav().toString("base64")}`;

export interface FilmScene {
  holdMs: number;
  width?: number;
  height?: number;
  voiced?: boolean;
  /** How it gives way: a cut when nothing is said. */
  transition?: "cut" | "fly";
  /** What is in the scene besides its colour, placed from the frame's corner. */
  holds?: SceneElement[];
  /** More of the frame's own timing. */
  timing?: Record<string, unknown>;
}

/** The scenes side by side, each a frame and a sheet of its colour that fills it. */
export function colourFilm(scenes: readonly FilmScene[]): SceneElement[] {
  let left = 0;
  return scenes.flatMap((scene, index) => {
    const { width = 1920, height = 1080 } = scene;
    const id = `scene-${index}`;
    const at = left;
    left += width + 200;
    const sheet = {
      ...rectangleElement(`sheet-${index}`, at, 0),
      width,
      height,
      strokeColor: "transparent",
      backgroundColor: FILM_COLOURS[index % FILM_COLOURS.length],
      fillStyle: "solid",
      roughness: 0,
      frameId: id,
      enter: { kind: "none" },
    };
    const frame = {
      ...rectangleElement(id, at, 0),
      type: "frame",
      width,
      height,
      name: `Scene ${index + 1}`,
      scene: {
        hold: scene.holdMs,
        transition: scene.transition ?? "cut",
        ...scene.timing,
        ...(scene.voiced ? { voice: { id: `take-${index}`, ms: CLICKS.loopMs } } : {}),
      },
      ...(scene.voiced ? { sound: CLICK_SOUND } : {}),
    };
    const holds = (scene.holds ?? []).map((element) => ({
      ...element,
      x: element.x + at,
      frameId: id,
    }));
    return [frame, sheet, ...holds] as unknown as SceneElement[];
  });
}

/** `count` scenes of lengths that are no whole number of pictures at any rate, each voiced. */
export function clickFilm(count: number): FilmScene[] {
  return Array.from({ length: count }, (_, index) => ({
    holdMs: 1_013 + ((index * 517) % 700),
    voiced: true,
  }));
}

export const boardPanel = (page: Page): Locator =>
  page.getByRole("complementary", { name: "Style inspector" });
export const filmProgress = (page: Page): Locator =>
  page.getByRole("dialog", { name: /^Making the video, / });
export const keptFilms = (page: Page): Locator =>
  boardPanel(page).getByRole("list", { name: "Recordings" });

/** Opens the board panel, if it is not, on whatever section shows the Download rows. */
export async function openDownload(page: Page): Promise<void> {
  const format = boardPanel(page).getByRole("group", { name: "Format", exact: true }).first();
  if (!(await boardPanel(page).isVisible())) {
    await page.getByRole("button", { name: "Board panel", exact: true }).click();
  }
  // Something is selected, and the panel is on its tab.
  const board = boardPanel(page).getByRole("tab", { name: "Board", selected: false });
  if (await board.isVisible()) await board.click();
  const step = boardPanel(page)
    .getByRole("button", { name: /Download$/ })
    .first();
  await expect(boardPanel(page)).toBeVisible();
  if (!(await format.isVisible()) && (await step.isVisible())) await step.click();
  // The browser is asked what it can make, by making a little of it.
  await expect(format).toBeVisible({ timeout: 30_000 });
}

export interface Picks {
  Shape?: "As my scenes" | "Landscape" | "Vertical" | "Square";
  Size?: "720" | "1080";
  "Pictures a second"?: "24" | "25" | "30" | "60";
  Format?: "MP4" | "WebM" | "GIF";
}

export async function pickFilm(page: Page, picks: Picks): Promise<void> {
  for (const [row, answer] of Object.entries(picks)) {
    const button = boardPanel(page)
      .getByRole("group", { name: row, exact: true })
      .first()
      .getByRole("button", { name: answer, exact: true });
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
}

/** Presses the button that makes the video, and hands back the file the browser was given. */
export async function downloadFilm(
  page: Page,
  options: { button?: string; timeout?: number } = {},
): Promise<{ bytes: Buffer; name: string }> {
  const timeout = options.timeout ?? 120_000;
  const downloading = page.waitForEvent("download", { timeout });
  await boardPanel(page)
    .getByRole("button", { name: options.button ?? "Download the video", exact: true })
    .click();
  const download = await downloading;
  await expect(filmProgress(page)).toHaveCount(0, { timeout });
  return { bytes: await readFile(await download.path()), name: download.suggestedFilename() };
}

/** One picture of a film as it was handed to the encoder. */
export interface TakenPicture {
  /** Its time in the film, in milliseconds. */
  ms: number;
  width: number;
  height: number;
  /** The colour in the middle, and a pixel in from each corner: `#rrggbb`. */
  middle: string;
  corners: string[];
  /** The whole picture as a number, small: two that differ to the eye differ in it. */
  digest: number;
}

/**
 * Watches the pictures a film is made of as they are handed to the browser's encoder: the
 * canvas and the time of each. (A `<video>` in a headless page draws a stale frame after a
 * seek, so a file is not read back for what is in its pictures; it is for its length, its
 * size and its sound.) The encoder's own trial, on a canvas of no page, is not among them.
 */
export async function watchPictures(page: Page): Promise<void> {
  await page.evaluate(() => {
    const seen: TakenPicture[] = [];
    Object.assign(window, { __pictures: seen });
    const small = new OffscreenCanvas(96, 96);
    const whole = small.getContext("2d", { willReadFrequently: true })!;
    const spots = new OffscreenCanvas(5, 1).getContext("2d", { willReadFrequently: true })!;
    const Real = window.VideoFrame;
    window.VideoFrame = class extends Real {
      constructor(source: CanvasImageSource, init?: VideoFrameInit) {
        super(source as HTMLCanvasElement, init);
        const canvas = source as HTMLCanvasElement;
        if (!(source instanceof HTMLCanvasElement) || !canvas.isConnected) return;
        const { width, height } = canvas;
        const at = [
          [width / 2, height / 2],
          [0, 0],
          [width - 1, 0],
          [0, height - 1],
          [width - 1, height - 1],
        ] as const;
        at.forEach(([x, y], i) => spots.drawImage(canvas, Math.floor(x), y, 1, 1, i, 0, 1, 1));
        const { data } = spots.getImageData(0, 0, 5, 1);
        const colours = at.map(
          (_, i) =>
            `#${[...data.subarray(i * 4, i * 4 + 3)]
              .map((value) => value.toString(16).padStart(2, "0"))
              .join("")}`,
        );
        whole.drawImage(canvas, 0, 0, 96, 96);
        let digest = 0;
        for (const value of whole.getImageData(0, 0, 96, 96).data) {
          digest = (Math.imul(digest, 31) + value) | 0;
        }
        seen.push({
          ms: (init?.timestamp ?? 0) / 1000,
          width,
          height,
          middle: colours[0]!,
          corners: colours.slice(1),
          digest,
        });
      }
    } as typeof VideoFrame;
  });
}

/** The pictures seen since they were last asked for. */
export function takenPictures(page: Page): Promise<TakenPicture[]> {
  return page.evaluate(() =>
    (window as unknown as { __pictures: TakenPicture[] }).__pictures.splice(0),
  );
}

/** When each scene of a {@link colourFilm} begins: where the colour in the middle changes. */
export function cutsIn(pictures: readonly TakenPicture[]): number[] {
  return pictures
    .filter(({ middle }, at) => at === 0 || middle !== pictures[at - 1]!.middle)
    .map(({ ms }) => ms);
}

/** What the browser's own player makes of a file: how long it is, and what size. */
export function played(
  page: Page,
  file: Buffer,
  type: string,
): Promise<{ duration: number; width: number; height: number; at: number }> {
  return page.evaluate(
    async ({ base64, type }) => {
      const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const video = document.createElement("video");
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([raw], { type }));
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
    },
    { base64: file.toString("base64"), type },
  );
}
