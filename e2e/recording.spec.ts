import { readFile } from "node:fs/promises";
import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * Recording the board to a video file, in the browser: the panel's Video section
 * (`PanelVideo.svelte`, `recording/session.ts`). Nothing is uploaded — the take is kept
 * in this browser's IndexedDB and leaves it only as a download.
 *
 * What a browser records is the browser's choice (`recording/recorder.ts`), so the format
 * is read off the file and not assumed: WebM here, MP4 where there is an H.264 encoder.
 */

const SCENE: SceneElement[] = [rectangleElement("box", 560, 240)];

/** One scene to present: a frame around nothing in particular. */
const FRAME = {
  ...rectangleElement("intro", 760, 380),
  type: "frame",
  width: 260,
  height: 180,
  name: "Intro",
} as SceneElement;

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const takes = (page: Page) => inspector(page).getByRole("list", { name: "Recordings" });
const pill = (page: Page) => page.getByRole("status", { name: /^Recording, / });

async function openVideo(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await expect(inspector(page).getByRole("button", { name: "Video", exact: true })).toBeVisible();
}

/** The container a file is, from its first bytes — never from its name. */
function container(bytes: Buffer): "webm" | "mp4" | "unknown" {
  if (bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return "webm";
  if (bytes.subarray(4, 8).toString("latin1") === "ftyp") return "mp4";
  return "unknown";
}

test("a recording is made, kept through a reload, downloaded as a real video, and deleted", async ({
  page,
}) => {
  await openBoard(page, "rec", { scene: SCENE });
  await openVideo(page);
  await expect(inspector(page).getByText("Nothing recorded yet.", { exact: false })).toBeVisible();

  await inspector(page).getByRole("button", { name: "Record the board" }).click();
  await expect(pill(page), "a recording is never running unseen").toBeVisible();
  await expect(inspector(page).getByRole("button", { name: /^Stop · 0:0\d$/ })).toBeVisible();

  // Long enough for the board, which nothing is repainting, to still be a video.
  await page.waitForTimeout(1500);
  await pill(page).getByRole("button", { name: "Stop recording" }).click();
  await expect(pill(page)).toHaveCount(0);

  const row = takes(page).getByRole("listitem");
  await expect(row).toHaveCount(1);
  await expect(row).toContainText(/\.(webm|mp4)/);
  await expect(row, "it ran for as long as it was left to").toContainText(/0:0[1-3] · /);

  // Kept in this browser: a reload lists it again.
  await page.reload();
  await openVideo(page);
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);

  const downloading = page.waitForEvent("download");
  await takes(page)
    .getByRole("button", { name: /^Download / })
    .click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/-\d{4}-\d{2}-\d{2}-\d{4}\.(webm|mp4)$/);
  const bytes = await readFile(await download.path());
  expect(bytes.byteLength, "a video, not a header").toBeGreaterThan(1000);
  const kind = container(bytes);
  expect(kind).not.toBe("unknown");
  expect(download.suggestedFilename().endsWith(`.${kind}`), "the name says what it is").toBe(true);

  await takes(page)
    .getByRole("button", { name: /^Delete / })
    .click();
  await expect(takes(page)).toHaveCount(0);
  await expect(inspector(page).getByText("Nothing recorded yet.", { exact: false })).toBeVisible();
});

test("the downloaded file plays: a video element reads its size and its picture", async ({
  page,
}) => {
  await openBoard(page, "rec", { scene: SCENE });
  await openVideo(page);
  await inspector(page).getByRole("button", { name: "Record the board" }).click();
  await page.waitForTimeout(1200);
  await inspector(page)
    .getByRole("button", { name: /^Stop · / })
    .click();
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);

  const downloading = page.waitForEvent("download");
  await takes(page)
    .getByRole("button", { name: /^Download / })
    .click();
  const bytes = await readFile(await (await downloading).path());

  // Played back in the page itself: what the recorder wrote, a decoder accepts, and the
  // picture is the canvas's own size — the board, not the window.
  const played = await page.evaluate(async (base64) => {
    const raw = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
    const video = document.createElement("video");
    video.muted = true;
    video.src = URL.createObjectURL(new Blob([raw]));
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error(`cannot play: ${video.error?.message ?? "?"}`));
    });
    const canvas = document.querySelector("canvas")!;
    return {
      width: video.videoWidth,
      height: video.videoHeight,
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
    };
  }, bytes.toString("base64"));
  expect(played.width).toBeGreaterThan(0);
  expect({ width: played.width, height: played.height }).toEqual({
    width: played.canvasWidth,
    height: played.canvasHeight,
  });
});

test("a presentation is recorded from its own bar, where the panel is out of sight", async ({
  page,
}) => {
  await openBoard(page, "rec", { scene: [...SCENE, FRAME] });
  await openVideo(page);
  await inspector(page).getByRole("button", { name: "Present", exact: true }).click();
  const bar = page.getByRole("group", { name: "Presentation controls" });
  await expect(bar).toBeVisible();
  await expect(inspector(page), "presenting hides the panel").toHaveCount(0);

  await bar.getByRole("button", { name: "Record the presentation" }).click();
  await expect(pill(page)).toBeVisible();
  await expect(bar.getByRole("button", { name: "Stop recording" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.waitForTimeout(1200);
  await bar.getByRole("button", { name: "Stop recording" }).click();
  await expect(pill(page)).toHaveCount(0);

  // The panel comes back as it was left, with the take in it.
  await bar.getByRole("button", { name: "Exit presentation" }).click();
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);
});
