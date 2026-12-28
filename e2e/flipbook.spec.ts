import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  openBoard,
  rectangleElement,
  regionInk,
  sceneElements,
  type SceneElement,
} from "./board.ts";

/**
 * The flipbook (`docs/reference/playback.md` › Flipbook): frames made one after another,
 * each shown whole and replaced by the next, with the one before ghosted under the one
 * being drawn. A flipbook frame is a scene like any other; its timing is what makes it one.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

const FRAME = {
  ...rectangleElement("one", 300, 220),
  type: "frame",
  width: 300,
  height: 220,
  name: "Walk",
} as SceneElement;

/** A filled box in the first frame: ink in its middle, and in its ghost's. */
const BOX = {
  ...rectangleElement("a", 360, 280),
  width: 120,
  height: 90,
  backgroundColor: "#1971c2",
  frameId: "one",
} as SceneElement;

const frames = async (page: Page) =>
  (await sceneElements(page)).filter((element) => element.type === "frame");

/** A square in the middle of where `id`'s box would be if it sat in the frame `frameId`. */
function ghostOf(page: Page, id: string, frameId: string) {
  return page.evaluate(
    ([which, frame]) => {
      const engine = window.__drawEngine!;
      const elements = JSON.parse(engine.exportJson()).elements as Array<{
        id: string;
        x: number;
        y: number;
        width: number;
        height: number;
        frameId?: string;
      }>;
      const element = elements.find((each) => each.id === which)!;
      const home = elements.find((each) => each.id === element.frameId)!;
      const there = elements.find((each) => each.id === frame)!;
      const { x, y, scale } = engine.camera;
      const cx = (element.x - home.x + there.x + element.width / 2) * scale + x;
      const cy = (element.y - home.y + there.y + element.height / 2) * scale + y;
      const half = (Math.min(element.width, element.height) * scale) / 4;
      return { left: cx - half, top: cy - half, right: cx + half, bottom: cy + half };
    },
    [id, frameId] as const,
  );
}

test("Add next frame puts an empty frame beside this one, and both become a flipbook's", async ({
  page,
}) => {
  const board = await openBoard(page, "flip", { scene: [FRAME, BOX] });
  await clickElement(board, 0);

  await inspector(page).getByRole("button", { name: "Add next frame" }).click();
  await expect.poll(async () => (await frames(page)).length).toBe(2);
  const [one, two] = await frames(page);
  expect(two!.name).toBe("Walk 2");
  expect(two!.x, "to the right, a gap away").toBe(one!.x + one!.width + 40);
  expect([two!.y, two!.width, two!.height]).toEqual([one!.y, one!.width, one!.height]);
  expect(one!.scene).toEqual({ hold: 125, transition: "cut", instant: true });
  expect(two!.scene).toEqual({ hold: 125, transition: "cut", instant: true, after: "one" });
  expect(
    (await sceneElements(page)).filter((element) => element.frameId === two!.id),
    "empty: to be drawn over the ghost",
  ).toEqual([]);

  // The new frame is the one selected, so the next press goes on from it.
  await inspector(page).getByRole("button", { name: "Add next frame" }).click();
  await expect
    .poll(async () => (await frames(page)).map((frame) => frame.name))
    .toEqual(["Walk", "Walk 2", "Walk 3"]);
});

test("Duplicate as next copies what the frame holds, to be changed", async ({ page }) => {
  const board = await openBoard(page, "flip", { scene: [FRAME, BOX] });
  await clickElement(board, 0);
  await inspector(page).getByRole("button", { name: "Duplicate as next" }).click();
  await expect.poll(async () => (await frames(page)).length).toBe(2);
  const two = (await frames(page))[1]!;
  const copies = (await sceneElements(page)).filter((element) => element.frameId === two.id);
  expect(copies).toHaveLength(1);
  expect(copies[0]!.id).not.toBe("a");
  expect(copies[0]!.x - two.x, "in the same place in its frame").toBe(BOX.x - FRAME.x);
});

test("the frame before shows through the next one, faintly, until the onion skin is off", async ({
  page,
}) => {
  const board = await openBoard(page, "flip", { scene: [FRAME, BOX] });
  await clickElement(board, 0);
  await inspector(page).getByRole("button", { name: "Add next frame" }).click();
  await expect.poll(async () => (await frames(page)).length).toBe(2);
  const two = (await frames(page))[1]!;

  // Where the box would be in the second frame: its ghost, and nothing of the scene's.
  const onion = inspector(page).getByLabel("Onion skin: show the frame before, faintly");
  await expect(onion).toBeChecked();
  await expect
    .poll(async () => regionInk(page, await ghostOf(page, "a", two.id)), {
      message: "no ghost of the frame before",
    })
    .toBeGreaterThan(0.5);

  await onion.uncheck();
  await expect
    .poll(async () => regionInk(page, await ghostOf(page, "a", two.id)), {
      message: "the ghost stayed with the onion skin off",
    })
    .toBe(0);

  // And it is only a way of looking: the second frame still holds nothing.
  expect((await sceneElements(page)).filter((element) => element.frameId === two.id)).toEqual([]);
});

test("a flipbook frame is shown whole when played, and can be told to draw in again", async ({
  page,
}) => {
  const board = await openBoard(page, "flip", { scene: [FRAME, BOX] });
  await clickElement(board, 0);
  const shows = inspector(page).getByRole("group", { name: "Whether what it holds is drawn in" });
  await expect(shows.getByRole("button", { name: "Drawn in" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  await shows.getByRole("button", { name: "At once" }).click();
  await expect.poll(async () => (await frames(page))[0]!.scene).toEqual({ instant: true });
  const plan = await page.evaluate(() => window.__drawEngine!.scenePlan());
  expect(plan[0]!.drawMs, "nothing to draw in: it is a picture").toBe(0);

  await shows.getByRole("button", { name: "Drawn in" }).click();
  await expect.poll(async () => (await frames(page))[0]!.scene).toBeUndefined();
});
