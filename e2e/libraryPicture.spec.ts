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

interface Pictures {
  itemThumbnail(item: string): Promise<Blob | null> | null | "unreadable";
  picturesReady(): boolean;
  exportThumbnail(): Promise<Blob | null>;
  debugSnapshot(): { rendering: { redraws: number } };
}

/** One colour all over, in as many characters as any other. */
const flat = (colour: string): string =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><path fill="${colour}" d="M0 0h8v8H0z"/></svg>`,
  )}`;

const imageElement = (id: string, dataUrl: string, x = 560, y = 260): SceneElement =>
  ({
    ...rectangleElement(id, x, y),
    type: "image",
    width: 100,
    height: 100,
    dataUrl,
  }) as SceneElement;

test("two items whose pictures have one id and one length have each its own", async ({ page }) => {
  // Ids are kept as they were drawn, so two files that began as one drawing give this.
  const [red, blue] = [flat("#e03131"), flat("#1971c2")];
  expect(red.length, "setup").toBe(blue.length);
  const of = (dataUrl: string) => item([imageElement("pic", dataUrl)]);
  await openBoard(page, "blue");
  const alone = await pictured(page, of(blue));
  await openBoard(page, "both", { scene: [imageElement("pic", red)] });
  const first = await pictured(page, of(red));
  const second = await pictured(page, of(blue));
  expect(second, "it shows the other's").not.toBe(first);
  expect(second).toBe(alone);
  expect(await pictured(page, of(red)), "asked for again").toBe(first);
});

test("an item pictured meanwhile leaves the board the pictures it has ready", async ({ page }) => {
  // Counted as they are handed to the browser: one handed over again was let go of. Whether
  // it is then a faint box in the drawing's picture is the browser's: this one still has a
  // small one at hand, and had 39 of 40 no more when they were 1 MB each.
  await page.addInitScript(() => {
    const counted = window as unknown as { handed: number };
    counted.handed = 0;
    window.Image = class extends Image {
      constructor() {
        super();
        counted.handed += 1;
      }
    };
  });
  // More than are kept once out of sight (`paint.rs` › `MAX_CACHED_IMAGES`).
  const PICTURES = 40;
  const scene = Array.from({ length: PICTURES }, (_, at) =>
    imageElement(`far-${at}`, flat("#e03131"), (at % 8) * 120, Math.floor(at / 8) * 120),
  );
  await openBoard(page, "far", { scene });
  const seen = await page.evaluate(async (json) => {
    const engine = window.__drawEngine as unknown as Pictures;
    const handed = () => (window as unknown as { handed: number }).handed;
    const redraws = () => engine.debugSnapshot().rendering.redraws;
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    while (!engine.picturesReady()) await frame();
    const before = handed();
    await engine.itemThumbnail(json);
    // Out of sight and painted anew, which is when what nobody waits for is let go of.
    const drawn = redraws();
    window.__drawEngine!.panBy(-50_000, 0);
    while (redraws() === drawn) await frame();
    await engine.exportThumbnail();
    return { before, after: handed() };
  }, item(puppet()));
  expect(seen).toEqual({ before: PICTURES, after: PICTURES });
});

test("an item's picture is its own work: not in what the board's frames did, nor its paths kept", async ({
  page,
}) => {
  // Of another size than the item's two, so it has none of their paths.
  const alone = { ...rectangleElement("alone", 560, 260), width: 333, height: 111 };
  await openBoard(page, "one", { scene: [alone] });
  const { before, after } = await page.evaluate(async (json) => {
    interface Rendering {
      redraws: number;
      wholeRepaints: number;
      mostElementsPainted: number;
      pathsMade: number;
      pathCacheLen: number;
    }
    const engine = window.__drawEngine as unknown as {
      itemThumbnail: Pictures["itemThumbnail"];
      setGrid(grid: { enabled: boolean }): void;
      resetDebugCounters(): void;
      debugSnapshot(): { rendering: Rendering };
    };
    const rendering = () => engine.debugSnapshot().rendering;
    const repaint = async (enabled: boolean) => {
      const { redraws } = rendering();
      engine.setGrid({ enabled });
      while (rendering().redraws === redraws)
        await new Promise((done) => requestAnimationFrame(done));
    };
    await repaint(true);
    engine.resetDebugCounters();
    const before = rendering();
    await engine.itemThumbnail(json);
    await repaint(false);
    return { before, after: rendering() };
  }, item(puppet()));
  expect(before.pathCacheLen, "setup: the board's one").toBe(1);
  expect(after).toMatchObject({
    wholeRepaints: 1,
    mostElementsPainted: 1,
    pathsMade: 0,
    pathCacheLen: 1,
  });
});

test("a browser that gives no canvas has no picture of an item, and the item is sound", async ({
  page,
}) => {
  await openBoard(page, "empty");
  const answer = await page.evaluate(async (json) => {
    const engine = window.__drawEngine as unknown as Pictures;
    const real = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = () => null;
    try {
      return await engine.itemThumbnail(json);
    } finally {
      HTMLCanvasElement.prototype.getContext = real;
    }
  }, item(puppet()));
  expect(answer).toBeNull();
});
