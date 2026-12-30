import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect } from "./fixtures.ts";

/**
 * A board's files taken the way a person takes them — through the panel and the dialog,
 * out of the browser's own downloads — and looked at as pictures
 * (`docs/reference/export.md`).
 */

export const inspector = (page: Page) =>
  page.getByRole("complementary", { name: "Style inspector" });

/** The videos kept for this board, in the board tab's Video section. */
export const takes = (page: Page) => inspector(page).getByRole("list", { name: "Recordings" });

/** The dialog that says how far an export has got. */
export const progress = (page: Page) =>
  page.getByRole("dialog", { name: /^Exporting the video as / });

/** Exports the board from its panel, waits for it, and downloads the newest take. */
export async function exportedVideo(page: Page, format: "WebM" | "GIF"): Promise<Buffer> {
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page)
    .getByRole("button", { name: `Export as ${format}` })
    .click();
  await expect(progress(page)).toBeVisible({ timeout: 20_000 });
  await expect(progress(page), "it ends by itself").toHaveCount(0, { timeout: 120_000 });
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);
  // Before anything is pressed in it, or the pressing would have scrolled to it.
  await expect(
    takes(page).getByRole("listitem"),
    "the video just made is in sight",
  ).toBeInViewport();
  const downloading = page.waitForEvent("download");
  await takes(page)
    .getByRole("button", { name: /^Download / })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename().endsWith(`.${format.toLowerCase()}`)).toBe(true);
  return readFile(await download.path());
}

/** Opens Export by its chord, and has the scene written out as an SVG that draws itself. */
export async function exportedSceneSvg(page: Page): Promise<{ name: string; svg: string }> {
  await page.keyboard.press("Control+Shift+E");
  const dialog = page.getByRole("dialog", { name: "Export Drawing" });
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: /SVG that draws itself/ }).click(),
  ]);
  await expect(dialog).toHaveCount(0);
  return {
    name: download.suggestedFilename(),
    svg: await readFile((await download.path())!, "utf8"),
  };
}

/** A WebM's pictures at `shares` of its length, through the browser's own player. */
export function videoPictures(
  page: Page,
  webm: Buffer,
  shares: readonly number[],
): Promise<string[]> {
  return page.evaluate(
    async ({ base64, shares }) => {
      const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
      const video = document.createElement("video");
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([raw], { type: "video/webm" }));
      await new Promise<void>((resolve, reject) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => reject(new Error(`cannot play: ${video.error?.message ?? "?"}`));
      });
      const pictures: string[] = [];
      for (const share of shares) {
        const landed = new Promise<void>((resolve) => (video.onseeked = () => resolve()));
        // Never the very end: past the last frame a player shows what it likes.
        video.currentTime = Math.min(video.duration * share, video.duration - 0.05);
        await landed;
        const canvas = document.createElement("canvas");
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        canvas.getContext("2d")!.drawImage(video, 0, 0);
        pictures.push(canvas.toDataURL());
      }
      return pictures;
    },
    { base64: webm.toString("base64"), shares },
  );
}

/** What one moment of a scene shows. */
export interface Moment {
  /** How much of what the finished picture has is there, as a share of that. */
  drawn: number;
  /**
   * What crosses the foot of the sheet and is **not** in the finished picture, as a share of
   * that strip. A drawing has a margin there, so nothing of it ever does; the arm of whoever
   * draws it comes from under the picture and always does. (What only passes through anywhere
   * is no sign of a hand: a colour laid over another thing hides what was drawn of it.)
   */
  passing: number;
}

/**
 * Moments of one scene, each against its last picture: `pictures` are `data:` URLs of one
 * size, in order, the last of them the scene finished.
 */
export function momentsOf(page: Page, pictures: readonly string[]): Promise<Moment[]> {
  return page.evaluate(async (pictures) => {
    let foot = 0;
    const marked = async (url: string) => {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, 0, 0);
      foot = canvas.width * Math.ceil(canvas.height * 0.03);
      const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
      // Plainly not paper: a video's own softening round a line is neither.
      return Array.from({ length: data.length / 4 }, (_, at) =>
        [0, 1, 2].some((channel) => data[4 * at + channel]! < 215),
      );
    };
    const all = [];
    for (const picture of pictures) all.push(await marked(picture));
    const whole = all.at(-1)!;
    const clear = whole.slice(-foot).map((set) => !set);
    const inked = whole.filter(Boolean).length;
    return all.map((moment) => {
      if (moment.length !== whole.length) throw new Error("the pictures are not of one size");
      return {
        drawn: moment.filter((set, at) => set && whole[at]).length / inked,
        passing: moment.slice(-foot).filter((set, at) => set && clear[at]).length / foot,
      };
    });
  }, pictures);
}
