import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * The canvas is drawn in the chrome's accent: the frame round a selection is the colour of
 * a chosen button (`docs/reference/theme.md` › "The canvas follows when told"). The engine
 * has a palette of its own for each mode, in Excalidraw's violet, and the app used to hand
 * that back to it on every theme change — so the frame was one colour on the page that
 * opened and another after the switch.
 */
const box = (): SceneElement =>
  ({
    ...rectangleElement("box", 560, 320),
    width: 200,
    height: 140,
  }) as SceneElement;

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** The accent the chrome is drawn in now, as the browser resolves the token. */
function chromeAccent(page: Page): Promise<[number, number, number]> {
  return page.evaluate(() => {
    const probe = document.createElement("i");
    probe.style.color = "var(--accent)";
    document.body.append(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    const channels = resolved.match(/\d+(\.\d+)?/g)?.map(Number) ?? [];
    return [channels[0] ?? -1, channels[1] ?? -1, channels[2] ?? -1] as [number, number, number];
  });
}

/** How many of the canvas's pixels are one colour, to within two a channel. */
async function pixelsOf(page: Page, colour: [number, number, number]): Promise<number> {
  await painted(page);
  return page.evaluate(([r, g, b]) => {
    const canvas = document.querySelector("canvas")!;
    const { data } = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
    let count = 0;
    for (let at = 0; at < data.length; at += 4) {
      if (
        Math.abs(data[at]! - r) <= 2 &&
        Math.abs(data[at + 1]! - g) <= 2 &&
        Math.abs(data[at + 2]! - b) <= 2
      ) {
        count += 1;
      }
    }
    return count;
  }, colour);
}

/**
 * The least of the frame that is the accent and nothing else. Most of a one-pixel frame is
 * the accent thinned into the paper at its edge; some thirty to forty pixels of a frame
 * this size are the colour itself.
 */
const FRAME = 20;

async function pickTheme(page: Page, name: "Light" | "Dark"): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name }).click();
  await page.getByRole("button", { name: "Open main menu" }).click();
}

test("the frame round a selection is the chrome's accent, before a theme change and after it", async ({
  page,
}) => {
  await openBoard(page, "canvas-accent", { scene: [box()] });

  const light = await chromeAccent(page);
  expect(await pixelsOf(page, light), "nothing selected: no accent on the canvas").toBe(0);
  await page.evaluate(() => window.__drawEngine!.select(["box"]));
  await expect
    .poll(() => pixelsOf(page, light), { message: "the frame, in the light accent" })
    .toBeGreaterThan(FRAME);

  await pickTheme(page, "Dark");
  const dark = await chromeAccent(page);
  expect(dark, "the dark theme has an accent of its own").not.toEqual(light);
  await expect
    .poll(() => pixelsOf(page, dark), { message: "the frame, in the dark accent" })
    .toBeGreaterThan(FRAME);
  expect(await pixelsOf(page, light), "and none of the light one left").toBe(0);

  await pickTheme(page, "Light");
  await expect
    .poll(() => pixelsOf(page, light), { message: "back in the light accent" })
    .toBeGreaterThan(FRAME);
  expect(await pixelsOf(page, dark), "and none of the dark one left").toBe(0);
});
