import type { Page } from "@playwright/test";
import type { SceneElement } from "./board.ts";
import { pictureScene, type Box } from "./pictures.ts";

/**
 * SVG pictures for the specs that bring one in: written here, of shapes whose places are
 * known, and the project's own (`docs/reference/images.md` › "An SVG's own shapes").
 */

/** The size {@link HARBOUR} is drawn at. */
export const HARBOUR_SIZE = { width: 320, height: 200 };

/**
 * A house on a hill by the sea: a sky over the whole of it, a sun with a line round it,
 * a hill with none, a house in a group that is moved, turned and enlarged, a lifebelt with
 * a hole in it, a bird that is only a line, and a broken line for the water.
 */
export const HARBOUR = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="200" viewBox="0 0 320 200">
  <rect width="320" height="200" fill="#dceefb"/>
  <circle cx="262" cy="44" r="22" fill="#ffd43b" stroke="#1e1e1e" stroke-width="3"/>
  <path d="M0 150C60 100 110 120 160 150S260 110 320 140V200H0Z" fill="#8ce99a"/>
  <g transform="translate(70 80) rotate(-4) scale(1.2)" stroke="#1e1e1e" stroke-width="2.5" stroke-linejoin="round">
    <rect y="20" width="50" height="40" fill="#ffe3e3"/>
    <path d="M-6 20L25-4L56 20Z" fill="#e03131"/>
    <rect x="18" y="36" width="14" height="24" fill="#a34e1d"/>
  </g>
  <path d="M240 150a22 22 0 1 0 .01 0ZM240 162a10 10 0 1 1-.01 0Z" fill="#e8590c" fill-rule="evenodd"/>
  <path d="M170 34q10-14 20 0q10-14 20 0" fill="none" stroke="#1e1e1e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M16 184C76 168 136 200 196 184" fill="none" stroke="#1971c2" stroke-width="4" stroke-dasharray="10 8"/>
</svg>`;

/** An SVG's text as the `data:` URL a picture on the board carries it by. */
export function svgUrl(svg: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

/** A scene `frame` wide with an SVG `picture` in it at `box`. */
export function svgScene(
  svg: string,
  frame: Box,
  box: Box,
  more: Partial<SceneElement> = {},
): SceneElement[] {
  return pictureScene(svgUrl(svg), frame, box, more);
}

/**
 * An SVG file loaded in a page of its own as a document, stopped, so that any moment of
 * its own clock can be asked for ({@link fileAt}).
 */
export async function openSvgFile(page: Page, svg: string): Promise<void> {
  await page.setContent(`<!doctype html><body style="margin:0;background:#fff">${svg}`);
  await page.evaluate(async () => {
    const root = document.querySelector("svg")!;
    root.style.display = "block";
    root.pauseAnimations();
    await document.fonts.ready;
  });
}

/** The file {@link openSvgFile} opened, `ms` after it began by its own clock. */
export async function fileAt(page: Page, ms: number): Promise<Buffer> {
  await page.evaluate((ms) => {
    document.querySelector("svg")!.setCurrentTime(ms / 1000);
    return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
  }, ms);
  return page.locator("svg").first().screenshot();
}

/** A region of the page's canvas (CSS pixels of the page) as a PNG `data:` URL. */
export function canvasPicture(page: Page, region: Box): Promise<string> {
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const rect = canvas.getBoundingClientRect();
    const ratio = canvas.width / rect.width;
    const out = document.createElement("canvas");
    out.width = width * ratio;
    out.height = height * ratio;
    const left = (x - rect.left) * ratio;
    const top = (y - rect.top) * ratio;
    out
      .getContext("2d")!
      .drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
    return out.toDataURL();
  }, region);
}

export const pngUrl = (png: Buffer) => `data:image/png;base64,${png.toString("base64")}`;

/**
 * Two pictures of one size, looked at in the page: how much of the first is not paper, and
 * how much of them is **plainly** not the same — a line's edge is softened here by one
 * rasteriser and there by another, and that is not a difference. Both as a share of all
 * of it.
 */
export async function compared(
  page: Page,
  first: string,
  second: string,
): Promise<{ ink: number; unlike: number }> {
  return page.evaluate(
    async ([first, second]) => {
      const read = async (url: string) => {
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
        return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      };
      const [a, b] = await Promise.all([read(first!), read(second!)]);
      if (a.length !== b.length) throw new Error("the two are not of one size");
      let [ink, unlike] = [0, 0];
      for (let at = 0; at < a.length; at += 4) {
        const off = [0, 1, 2].reduce((sum, i) => sum + Math.abs(a[at + i]! - b[at + i]!), 0);
        if (off > 120) unlike += 1;
        if (Math.min(a[at]!, a[at + 1]!, a[at + 2]!) < 250) ink += 1;
      }
      return { ink: (4 * ink) / a.length, unlike: (4 * unlike) / a.length };
    },
    [first, second],
  );
}
