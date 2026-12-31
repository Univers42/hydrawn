import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { camera, openBoard, rectangleElement, type SceneElement } from "./board.ts";
import { boardPanel, filmProgress, openDownload } from "./film.ts";

/**
 * An embed's page while a film is being made, and after: the window resized meanwhile.
 *
 * The engine keeps the new size for afterwards and shows the film through a camera of its
 * own, and says nothing when it gives the board back. Read meanwhile, an embed was put where
 * the film's camera had it, and left there when the film was over.
 */

const SCENE = {
  ...rectangleElement("scene", 380, 160),
  type: "frame",
  width: 280,
  height: 160,
  name: "One",
  // Long, so that it is still being made when the window has its new size.
  scene: { hold: 400_000 },
} as SceneElement;

const embedAt = (x: number): SceneElement =>
  ({
    ...rectangleElement("video", x, 380),
    type: "embed",
    width: 240,
    height: 135,
    embedUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ?enablejsapi=1",
  }) as SceneElement;

/** Where the embeds' pages are, on the canvas. */
const shown = (page: Page): Promise<number[][]> =>
  page.evaluate(() => {
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    return [...document.querySelectorAll(".embed-frame")].map((frame) => {
      const box = frame.getBoundingClientRect();
      return [box.x - canvas.x, box.y - canvas.y, box.width, box.height].map(Math.round);
    });
  });

/** Two frames: whatever a resize asked to be read has been. */
const settled = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

for (const [what, x, before] of [
  ["that a larger window brings into view", 1100, []],
  ["that was on screen all along", 720, [[720, 380, 240, 135]]],
] as const) {
  test(`the page of an embed ${what} is on its box once the film is over`, async ({ page }) => {
    await page.route(/^https:\/\/www\.youtube\.com\//, (route) =>
      route.fulfill({ status: 200, contentType: "text/html", body: "<p>player</p>" }),
    );
    await page.setViewportSize({ width: 1000, height: 700 });
    await openBoard(page, "e2e", { scene: [SCENE, embedAt(x)] });
    await expect.poll(() => shown(page)).toEqual(before);
    const held = await camera(page);

    await openDownload(page);
    await boardPanel(page).getByRole("button", { name: "Download the video", exact: true }).click();
    const bar = filmProgress(page).getByRole("progressbar");
    await expect(bar).toBeVisible();
    await expect
      .poll(async () => Number(await bar.getAttribute("aria-valuenow")))
      .toBeGreaterThan(0);

    await page.setViewportSize({ width: 1500, height: 800 });
    await settled(page);
    expect(await shown(page), "moved by the film's camera").toEqual(before);

    await filmProgress(page).getByRole("button", { name: "Cancel" }).click();
    await expect(filmProgress(page)).toHaveCount(0);
    await expect
      .poll(() => shown(page), "the embed's page is not on its box")
      .toEqual([[x, 380, 240, 135]]);
    expect(await camera(page)).toEqual(held);
  });
}
