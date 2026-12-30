import type { Page } from "@playwright/test";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";
import { expect, test } from "./fixtures.ts";
import { vectorPicture } from "./pictureFilm.ts";

/**
 * The gallery's picture made a step at a time is the picture made in one call.
 *
 * `engine.thumbnailStep` paints a run of the stack at a time, each run on a canvas of its
 * own laid over what is there (`engine/…/wasm/thumbnail.rs`), so that a heavy board's
 * picture never takes a third of a second of the page in one piece. What that must not
 * change is the picture: the stacking, a frame's clip, a frame's name, the paper.
 *
 * Read as pixels, both decoded by the page. A canvas keeps colour multiplied by alpha in
 * eight bits, so a translucent thing laid on in two goes can come out a few levels of 255
 * from one go (`docs/reference/rendering.md` › "A layer on nothing is not bit for bit a
 * full repaint"). This board is the worst case for that — every box is translucent and
 * lies on others — and measured 5 levels at most, in one pixel of seven; the bound is 8
 * levels, on every pixel. How many pixels differ is logged and not held: on this board it
 * is most of the ink, and at 5 levels of 255 nobody can see one.
 */

type Steps = {
  thumbnailStep(budgetMs: number): Promise<Blob | null> | null;
  exportThumbnail(): Promise<Blob | null>;
  picturesReady(): boolean;
  debugSnapshot(): { rendering: { picturePlaceholders: number } };
};

/**
 * Forty translucent boxes lying across each other, four pictures among them, and a named
 * frame holding three boxes that stick out of it: stacking, pictures, a clip and a name.
 */
function scene(nudge = 0): SceneElement[] {
  const colours = ["#e03131", "#1971c2", "#2f9e44", "#f08c00"];
  const boxes = Array.from({ length: 40 }, (_, index) => ({
    ...rectangleElement(
      `box-${index}`,
      (index % 8) * 70 + (index === 20 ? nudge : 0),
      Math.floor(index / 8) * 60,
    ),
    width: 130,
    height: 100,
    backgroundColor: colours[index % 4]!,
    opacity: 60,
  }));
  const pictures = Array.from({ length: 4 }, (_, index) => ({
    ...rectangleElement(`picture-${index}`, index * 150 + 30, 110),
    type: "image",
    width: 120,
    height: 70,
    dataUrl: vectorPicture(index + 1, 40),
  }));
  const frame = {
    ...rectangleElement("frame", 700, 0),
    type: "frame",
    width: 300,
    height: 220,
    name: "A named frame",
  };
  const held = Array.from({ length: 3 }, (_, index) => ({
    ...rectangleElement(`held-${index}`, 640 + index * 150, 40 + index * 60),
    width: 160,
    height: 90,
    backgroundColor: colours[index]!,
    frameId: "frame",
  }));
  // Pictures among the boxes, so each lies over some and under others.
  const stack = [...boxes.slice(0, 20), ...pictures, ...boxes.slice(20), ...held, frame];
  return stack as SceneElement[];
}

/** Both ways of making the picture, compared in the page: its size, and how far apart. */
function compare(page: Page) {
  return page.evaluate(async () => {
    const engine = window.__drawEngine! as unknown as Steps;
    const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)));
    const pixels = async (blob: Blob) => {
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, bitmap.width, bitmap.height);
    };
    const boxesBefore = engine.debugSnapshot().rendering.picturePlaceholders;
    // No budget at all: every call paints one run and stops, so the picture is made in
    // as many pieces as it can be.
    let calls = 0;
    let made: Promise<Blob | null> | null = null;
    while (made === null) {
      calls += 1;
      made = engine.thumbnailStep(0);
      if (made === null) await frame();
    }
    const stepped = await pixels((await made)!);
    const boxes = engine.debugSnapshot().rendering.picturePlaceholders - boxesBefore;
    while (!engine.picturesReady()) await frame();
    const whole = await pixels((await engine.exportThumbnail())!);
    let differ = 0;
    let worst = 0;
    let ink = 0;
    for (let i = 0; i < whole.data.length; i += 4) {
      const off = Math.max(
        Math.abs(whole.data[i]! - stepped.data[i]!),
        Math.abs(whole.data[i + 1]! - stepped.data[i + 1]!),
        Math.abs(whole.data[i + 2]! - stepped.data[i + 2]!),
        Math.abs(whole.data[i + 3]! - stepped.data[i + 3]!),
      );
      if (off > 0) differ += 1;
      worst = Math.max(worst, off);
      if (whole.data[i]! < 235 || whole.data[i + 1]! < 235 || whole.data[i + 2]! < 235) ink += 1;
    }
    return {
      calls,
      boxes,
      size: [whole.width, whole.height, stepped.width, stepped.height],
      pixels: whole.data.length / 4,
      differ,
      worst,
      ink,
    };
  });
}

test("the picture made a run at a time is the picture made in one call", async ({ page }) => {
  await openBoard(page, "thumbnail-step", { scene: scene() });
  const seen = await compare(page);
  console.log(
    `  48 elements in ${seen.calls} calls: ${seen.differ} of ${seen.pixels} pixels differ,` +
      ` by ${seen.worst} levels at most; ${seen.ink} hold ink`,
  );
  expect(seen.calls, "made in several calls, a run of the stack each").toBeGreaterThanOrEqual(6);
  expect(seen.size.slice(2), "the same size").toEqual(seen.size.slice(0, 2));
  expect(seen.ink, "and it is a picture of something").toBeGreaterThan(seen.pixels / 10);
  expect(seen.boxes, "no picture was painted as a faint box").toBe(0);
  expect(seen.worst, "a pixel is further off than eight bits of alpha explain").toBeLessThanOrEqual(
    8,
  );
});

test("and the comparison would notice: one box three units aside is not the same picture", async ({
  page,
}) => {
  await openBoard(page, "thumbnail-step", { scene: scene() });
  const moved = await page.evaluate(
    async (other) => {
      const engine = window.__drawEngine! as unknown as Steps;
      const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)));
      const pixels = async (blob: Blob) => {
        const bitmap = await createImageBitmap(blob);
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext("2d")!;
        context.drawImage(bitmap, 0, 0);
        return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
      };
      while (!engine.picturesReady()) await frame();
      const before = await pixels((await engine.exportThumbnail())!);
      window.__drawEngine!.loadScene(other);
      let made: Promise<Blob | null> | null = null;
      while (made === null) {
        made = engine.thumbnailStep(0);
        if (made === null) await frame();
      }
      const after = await pixels((await made)!);
      let worst = 0;
      for (let i = 0; i < before.length; i += 1)
        worst = Math.max(worst, Math.abs(before[i]! - after[i]!));
      return worst;
    },
    JSON.stringify({ type: "osidraw", version: 1, elements: scene(3) }),
  );
  expect(moved).toBeGreaterThan(8);
});

test("a theme changed while the picture is being made: it is the new theme's, all of it", async ({
  page,
}) => {
  await openBoard(page, "thumbnail-step", { scene: scene() });
  const seen = await page.evaluate(async () => {
    const engine = window.__drawEngine! as unknown as Steps & { setTheme(theme: object): void };
    const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)));
    /** The picture's top left corner: paper, whatever is on the board. */
    const corner = async (blob: Blob) => {
      const bitmap = await createImageBitmap(blob);
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const context = canvas.getContext("2d")!;
      context.drawImage(bitmap, 0, 0);
      return [...context.getImageData(0, 0, 1, 1).data];
    };
    while (!engine.picturesReady()) await frame();
    // Three runs of it are on the old paper.
    const early = [0, 1, 2].map(() => engine.thumbnailStep(0) === null);
    engine.setTheme({ background: "#123456", grid: "#223344", accent: "#6965db" });
    let made: Promise<Blob | null> | null = null;
    while (made === null) {
      made = engine.thumbnailStep(0);
      if (made === null) await frame();
    }
    const stepped = await corner((await made)!);
    while (!engine.picturesReady()) await frame();
    return { early, stepped, whole: await corner((await engine.exportThumbnail())!) };
  });
  expect(seen.early, "setup: it was part-way").toEqual([true, true, true]);
  expect(seen.whole, "setup: a picture is painted on the theme's paper").toEqual([
    0x12, 0x34, 0x56, 255,
  ]);
  expect(seen.stepped, "the picture was gone on with on the old paper").toEqual(seen.whole);
});
