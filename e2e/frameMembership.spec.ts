import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  focusBoard,
  openBoard,
  pickEraser,
  pickTool,
  pixelColor,
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * What a frame holds sticks out of it and is cut off at its edge: it stays the frame's, and
 * what nobody sees of it is out of the reach of a click and of the eraser. Which frame a thing
 * is in is the engine's (`engine/membership.rs`, `ci_frame.rs`, `ci_group_locks_frames.rs`); here
 * it is what a hand does and what is then on the glass.
 */

const FILL = [0xc2, 0x41, 0x0c];
/** The scene: its right edge is at x = 960. */
const SCENE = { x: 480, y: 220, width: 480, height: 340 } as const;

const theScene = {
  ...rectangleElement("scene", SCENE.x, SCENE.y),
  type: "frame",
  name: "One",
  width: SCENE.width,
  height: SCENE.height,
} as unknown as SceneElement;

/** A filled box of the scene's, 700 to 900 across and 300 to 400 down. */
const box: SceneElement = {
  ...rectangleElement("box", 700, 300),
  width: 200,
  height: 100,
  backgroundColor: "#c2410c",
  frameId: "scene",
};

async function drag(page: Page, board: Board, from: [number, number], to: [number, number]) {
  await page.mouse.move(board.box.x + from[0], board.box.y + from[1]);
  await page.mouse.down();
  await page.mouse.move(board.box.x + to[0], board.box.y + to[1], { steps: 8 });
}

const named = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id);

test("a frame shrunk across a box keeps it, cuts it off, and hides the rest from a click", async ({
  page,
}) => {
  const board = await openBoard(page, "membership", { scene: [box, theScene] });
  await focusBoard(board);
  const click = (x: number, y: number) => page.mouse.click(board.box.x + x, board.box.y + y);

  // By its border, then by its corner, eight pixels outside it, to a right edge near 800.
  await click(SCENE.x, 500);
  expect(await selection(page)).toEqual(["scene"]);
  await drag(page, board, [968, 568], [808, 568]);
  await page.mouse.up();

  const edge = SCENE.x + (await named(page, "scene"))!.width;
  expect(edge, "the frame's new edge crosses the box").toBeGreaterThan(760);
  expect(edge).toBeLessThan(840);
  expect((await named(page, "box"))?.frameId, "still the frame's").toBe("scene");
  expect(await pixelColor(page, 730, 350), "in sight").toEqual(FILL);
  await expect
    .poll(() => pixelColor(page, 870, 350), { message: "past the edge" })
    .not.toEqual(FILL);

  await page.keyboard.press("Escape");
  await click(870, 350);
  expect(await selection(page), "nobody sees it there").toEqual([]);
  await click(730, 350);
  expect(await selection(page)).toEqual(["box"]);
});

test("a frame moved keeps what sticks out of it and picks nothing up", async ({ page }) => {
  const across: SceneElement = { ...box, x: 860 };
  const loose: SceneElement = { ...rectangleElement("loose", 500, 600), width: 60, height: 30 };
  const board = await openBoard(page, "membership-moved", { scene: [loose, across, theScene] });
  await focusBoard(board);
  await page.mouse.click(board.box.x + SCENE.x, board.box.y + 300);
  await drag(page, board, [SCENE.x, 300], [SCENE.x, 390]);
  await page.mouse.up();

  expect((await named(page, "scene"))?.y).toBeCloseTo(SCENE.y + 90, 0);
  const moved = await named(page, "box");
  expect(moved?.y).toBeCloseTo(box.y + 90, 0);
  expect(moved?.frameId).toBe("scene");
  expect((await named(page, "loose"))?.frameId ?? null, "it lies in the frame now").toBeNull();
  expect(await pixelColor(page, 900, 440), "in sight").toEqual(FILL);
  expect(await pixelColor(page, 1000, 440), "cut off").not.toEqual(FILL);
});

test("the eraser takes nothing the frame hides, and brings nothing of it out", async ({ page }) => {
  // A line that runs off the scene: along y = 450, from 600 to 1140.
  const line = {
    ...rectangleElement("line", 600, 450),
    type: "line",
    width: 540,
    height: 0,
    strokeWidth: 4,
    points: [
      [0, 0],
      [540, 0],
    ],
    frameId: "scene",
  } as unknown as SceneElement;
  // Locked: the sweeps along its edge are not of the frame itself.
  const fixed = { ...theScene, locked: true } as SceneElement;
  const board = await openBoard(page, "membership-eraser", { scene: [line, fixed] });
  await focusBoard(board);
  const hidden = { left: 1000, right: 1150, top: 440, bottom: 460 };
  const seen = { left: 610, right: 900, top: 440, bottom: 460 };
  expect(await regionInk(page, hidden), "cut off to begin with").toBe(0);

  await pickTool(page, "Eraser");
  await drag(page, board, [1080, 400], [1080, 500]);
  await page.mouse.up();
  expect(await named(page, "line"), "a sweep over bare paper").toBeDefined();

  await pickEraser(page, "cut");
  await drag(page, board, [SCENE.x + SCENE.width, 400], [SCENE.x + SCENE.width, 500]);
  await expect
    .poll(() =>
      page.evaluate(() => window.__drawEngine!.debugSnapshot().interaction.cutPreview.length),
    )
    .toBe(1);
  expect(await regionInk(page, hidden), "nothing comes out while it is held").toBe(0);
  await page.mouse.up();
  await expect.poll(async () => (await named(page, "line"))?.width ?? 0).toBeLessThan(361);
  expect(await sceneElements(page), "one piece is left").toHaveLength(2);
  expect(await regionInk(page, hidden), "nor once it is let go").toBe(0);
  expect(await regionInk(page, seen)).toBeGreaterThan(0);

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await named(page, "line"))?.width).toBe(540);
});

test("a double click on what the frame hides writes on the bare paper it looks like", async ({
  page,
}) => {
  const across: SceneElement = { ...box, x: 860, width: 260 };
  const board = await openBoard(page, "membership-text", { scene: [across, theScene] });
  await focusBoard(board);
  await page.mouse.dblclick(board.box.x + 1050, board.box.y + 350);
  await page.keyboard.type("a note");
  await page.keyboard.press("Escape");

  const text = async () => (await sceneElements(page)).find((element) => element.type === "text");
  await expect.poll(async () => (await text())?.text).toBe("a note");
  expect((await text())?.containerId ?? null, "not in the box nobody sees there").toBeNull();
  expect((await named(page, "box"))?.boundTextId ?? null).toBeNull();
});

/** The blue on the border of the frame that would take what is dragged, on the light board. */
const marked = async (page: Page) => {
  const [r, g, b] = await pixelColor(page, SCENE.x, 520);
  return b > 200 && r < 80 && g > 90 && g < 150;
};

test("a box dragged across the edge is the frame's while the pointer is in it", async ({
  page,
}) => {
  const loose: SceneElement = { ...box, frameId: null };
  const board = await openBoard(page, "membership-dragged", { scene: [loose, theScene] });
  await focusBoard(board);
  // Of what the box covers once dragged: clear of the outline and the handles of the selection.
  const past = { left: 966, right: 1040, top: 320, bottom: 380 };
  expect(await marked(page), "nothing is dragged yet").toBe(false);

  // To 850..1050 across, the pointer still in the frame: cut off and marked before it is let go.
  await drag(page, board, [780, 350], [930, 350]);
  await expect.poll(() => marked(page), { message: "the frame that would take it" }).toBe(true);
  expect(await pixelColor(page, 900, 350), "in sight").toEqual(FILL);
  // Polled: the picture before the last move has the outline of the selection in there.
  await expect.poll(() => regionInk(page, past), { message: "past the edge, held" }).toBe(0);
  await page.mouse.up();
  await expect.poll(async () => (await named(page, "box"))?.frameId).toBe("scene");
  await expect.poll(() => marked(page), { message: "the mark goes with the drag" }).toBe(false);
  expect(await pixelColor(page, 900, 350)).toEqual(FILL);
  expect(await regionInk(page, past), "and once it is let go of").toBe(0);

  // On with the pointer out of the frame, the box still across its edge: whole, and in none.
  await drag(page, board, [930, 350], [1000, 350]);
  await expect.poll(() => pixelColor(page, 1080, 350), { message: "whole, held" }).toEqual(FILL);
  expect(await marked(page), "the frame would not take it").toBe(false);
  await page.mouse.up();
  await expect.poll(async () => (await named(page, "box"))?.frameId ?? null).toBeNull();
  expect(await pixelColor(page, 1080, 350)).toEqual(FILL);

  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await named(page, "box"))?.frameId, "in one step").toBe("scene");
  await expect.poll(() => regionInk(page, past)).toBe(0);
});

test("a box resized across the edge stays the frame's and is cut off", async ({ page }) => {
  const board = await openBoard(page, "membership-resized", { scene: [box, theScene] });
  await focusBoard(board);
  await page.mouse.click(board.box.x + 800, board.box.y + 350);
  expect(await selection(page)).toEqual(["box"]);
  await drag(page, board, [908, 408], [1108, 408]);
  await page.mouse.up();

  await expect.poll(async () => (await named(page, "box"))?.width ?? 0).toBeGreaterThan(300);
  expect((await named(page, "box"))?.frameId).toBe("scene");
  expect(await pixelColor(page, 930, 350), "in sight").toEqual(FILL);
  expect(await regionInk(page, { left: 966, right: 1070, top: 320, bottom: 380 })).toBe(0);
});

/** Two filled boxes of one group: one across the scene's right edge, one past it. */
const across: SceneElement = { ...box, id: "across", x: 860, groupIds: ["pair"] };
const past: SceneElement = {
  ...box,
  id: "past",
  x: 1000,
  y: 450,
  width: 80,
  height: 60,
  groupIds: ["pair"],
};
const IN_PAST = [1040, 480] as const;

test("one of a group past the edge comes into sight as the other is dragged clear of it", async ({
  page,
}) => {
  const board = await openBoard(page, "membership-group", { scene: [past, across, theScene] });
  await focusBoard(board);
  expect(await pixelColor(page, 900, 350), "in sight").toEqual(FILL);
  expect(await pixelColor(page, ...IN_PAST), "out of it, with its group").not.toEqual(FILL);

  await page.mouse.dblclick(board.box.x + 900, board.box.y + 350);
  await expect
    .poll(() => selection(page), { message: "stepped into the group" })
    .toEqual(["across"]);
  // To 1010..1210 across, the pointer out of the scene: none of the group is in it any more.
  await drag(page, board, [900, 350], [1050, 350]);
  await expect.poll(() => pixelColor(page, ...IN_PAST), { message: "while held" }).toEqual(FILL);
  await page.mouse.move(board.box.x + 900, board.box.y + 350, { steps: 8 });
  await expect
    .poll(() => pixelColor(page, ...IN_PAST), { message: "and gone again, still held" })
    .not.toEqual(FILL);
  await page.mouse.up();
  expect((await named(page, "past"))?.frameId).toBe("scene");
});

test("a label typed on one of a group across the edge leaves the group in the frame", async ({
  page,
}) => {
  const board = await openBoard(page, "membership-label", { scene: [past, across, theScene] });
  await focusBoard(board);
  await page.mouse.dblclick(board.box.x + 900, board.box.y + 350);
  await expect.poll(() => selection(page)).toEqual(["across"]);
  await page.keyboard.press("Enter");
  await page.keyboard.type("hello");
  await page.keyboard.press("Escape");

  const text = async () => (await sceneElements(page)).find((element) => element.type === "text");
  await expect.poll(async () => (await text())?.text).toBe("hello");
  expect((await text())?.containerId).toBe("across");
  expect((await named(page, "across"))?.frameId).toBe("scene");
  expect((await named(page, "past"))?.frameId).toBe("scene");
  expect(await pixelColor(page, ...IN_PAST), "still cut off").not.toEqual(FILL);
});
