import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import { puppet } from "./library.ts";

/**
 * An item's picture is of the item and of nothing else: not of what the drawing it is made
 * in has in the same place, nor of that drawing's theme. The engine paints it from a board
 * of its own (`engine/library.rs` › `item_board`).
 */

/** The item's picture, as the page would show it: its bytes. */
const pictured = (page: Page, item: string): Promise<string> =>
  page.evaluate(async (json) => {
    const engine = window.__drawEngine as unknown as {
      itemThumbnail(item: string): Promise<Blob | null> | null | "unreadable";
    };
    for (;;) {
      const picture = engine.itemThumbnail(json);
      if (picture === "unreadable") return picture;
      if (picture !== null) {
        const bytes = new Uint8Array(await (await picture)!.arrayBuffer());
        return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
      }
      await new Promise((later) => setTimeout(later, 20));
    }
  }, item);

/** The pixels the board's own painter gives for the puppet: what the picture must not be. */
const paintedByTheBoard = (page: Page): Promise<string> =>
  page.evaluate(async () => {
    const engine = window.__drawEngine as unknown as {
      select(ids: string[]): void;
      exportPng(options: { selectionOnly: boolean }): Promise<Blob | null>;
    };
    engine.select(["body", "arm"]);
    // The pixels: the file holds the scene as well.
    const image = await createImageBitmap((await engine.exportPng({ selectionOnly: true }))!);
    const pen = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 0, image.width, image.height);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
    return `${image.width}x${image.height} ${Array.from(digest).join()}`;
  });

const item = (elements: SceneElement[]): string =>
  JSON.stringify({ type: "osidraw", version: 1, elements });

/** A named scene whose corner, and so its edge and name, is over the puppet, and one thing in it. */
const sceneOverIt = [
  {
    ...rectangleElement("scene", 600, 300),
    type: "frame",
    width: 400,
    height: 300,
    name: "Opening",
  },
  { ...rectangleElement("other", 640, 340), backgroundColor: "#b2f2bb" },
] as SceneElement[];

test("has nothing of the board it is made on, and is the same in the dark", async ({ page }) => {
  await openBoard(page, "empty");
  const alone = await pictured(page, item(puppet()));
  expect(alone.length, "a picture").toBeGreaterThan(500);
  expect(alone, "and one of the item").not.toBe(await pictured(page, item(puppet().slice(0, 1))));

  await openBoard(page, "scenes", { scene: [...sceneOverIt, ...puppet()] });
  expect(await pictured(page, item(puppet()))).toBe(alone);
  const withScene = await paintedByTheBoard(page);
  await openBoard(page, "puppet", { scene: puppet() });
  expect(withScene, "setup: that scene is in a picture this board would paint").not.toBe(
    await paintedByTheBoard(page),
  );

  await page.addInitScript(() => localStorage.setItem("drawnosaurus:theme", "dark"));
  await openBoard(page, "dark", { scene: [...sceneOverIt, ...puppet()] });
  await expect(page.locator("html")).toHaveClass(/dark/);
  expect(await pictured(page, item(puppet()))).toBe(alone);
  expect(await pictured(page, "{ not a drawing")).toBe("unreadable");
});
