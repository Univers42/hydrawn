import type { Locator, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import {
  clickElement,
  inkArea,
  openBoard,
  pixelColor,
  regionInk,
  sceneElements,
  selection,
  type SceneElement,
  pickWay,
  way,
  wayChoice,
  wayRow,
} from "../board.ts";
import {
  CARD,
  GROUP,
  PIECES,
  SCENE_ID,
  TITLE,
  card,
  house,
  titleLine,
  type Box,
  type Piece,
} from "./cutOut/drawing.ts";

/**
 * A cut-out film, made through the panel alone (`docs/reference/playback.md` › "Cut in, in
 * pieces, uncovered", "The rhythm", "Things that leave").
 *
 * The drawing is a neutral one of the project's own — a house on a hill, seventeen flat
 * pieces in one group and a title of two lines (`cutOut/drawing.ts`) — and it opens with
 * nothing animated. Everything that then makes it a film is a press in the panel: how the
 * group and the title enter, the scene's rhythm, how long a card stays. Nothing is
 * written by a script, and no element is ever given an act.
 *
 * What the panel wrote is read off the document. What it looks like is read off the
 * canvas, a step at a time: the engine's reveal is tested natively (`ci_entrances.rs`),
 * and what no native test reaches is the painter — that a piece not yet there is not
 * painted, that a line of a title is whole or absent, that an uncover's edge is hard.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const rows = (page: Page, name: string) => inspector(page).getByRole("group", { name });
const pick = (group: Locator, name: string) => group.getByRole("button", { name, exact: true });

const byId = async (page: Page, id: string): Promise<SceneElement> =>
  (await sceneElements(page)).find((element) => element.id === id)!;

type Region = { left: number; top: number; right: number; bottom: number };

/** Where a box of the board is on the canvas, `inset` in from each of its sides. */
function onCanvas(page: Page, box: Box, inset = 0): Promise<Region> {
  return page.evaluate(
    ({ world, margin }) => {
      const { x, y, scale } = window.__drawEngine!.camera;
      return {
        left: world.x * scale + x + margin,
        top: world.y * scale + y + margin,
        right: (world.x + world.width) * scale + x - margin,
        bottom: (world.y + world.height) * scale + y - margin,
      };
    },
    { world: box, margin: inset },
  );
}

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** The scene as it looks `at` milliseconds after it began. */
async function show(page: Page, at: number): Promise<void> {
  await page.evaluate(([id, t]) => window.__drawEngine!.setPlayback(id!, t!), [
    SCENE_ID,
    at,
  ] as const);
  await painted(page);
}

/** What one step of the selected scene lasts, as the engine says: nothing here knows a rate. */
const stepOf = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.selectionStyle().scene!.stepMs!);

const drawMs = (page: Page) =>
  page.evaluate(
    (id) => window.__drawEngine!.scenePlan().find((scene) => scene.frameId === id)!.drawMs,
    SCENE_ID,
  );

/** Whether a piece is painted: the pixel at its middle is its own flat colour. */
async function isPainted(page: Page, piece: Piece): Promise<boolean> {
  const { left, top, right, bottom } = await onCanvas(page, piece.box);
  const [r, g, b] = await pixelColor(page, (left + right) / 2, (top + bottom) / 2);
  const want = [1, 3, 5].map((at) => Number.parseInt(piece.colour.slice(at, at + 2), 16));
  return [r, g, b].every((channel, index) => Math.abs(channel - want[index]!) <= 6);
}

/** How much of one line of the title is ink: none when the line is not there. */
async function lineInk(page: Page, index: number): Promise<number> {
  return regionInk(page, await onCanvas(page, titleLine(index), 5));
}

/** Clicks the middle of a box of the board: a text is hit anywhere in its box. */
async function clickMiddle(page: Page, box: Box): Promise<void> {
  const region = await onCanvas(page, box);
  const canvas = (await page.locator("canvas").first().boundingBox())!;
  await page.mouse.click(
    canvas.x + (region.left + region.right) / 2,
    canvas.y + (region.top + region.bottom) / 2,
  );
}

const TITLE_BOX: Box = {
  x: TITLE.x,
  y: TITLE.y,
  width: TITLE.width,
  height: titleLine(0).height * TITLE.lines.length,
};

test("through the panel alone: a group of seventeen comes in pieces and a title line by line, each first painted on its own step, and nothing carries an act", async ({
  page,
}) => {
  const board = await openBoard(page, "cut-out", { scene: house() });
  await page.evaluate((size) => document.fonts.load(`${size}px "Excalifont"`), TITLE.fontSize);

  // One click on a piece takes the whole drawing: it is one group.
  await clickElement(board, 1);
  expect((await selection(page)).sort(), "the group, as one").toEqual(
    PIECES.map((piece) => piece.id).sort(),
  );
  await pickWay(inspector(page), "How it enters", "In pieces");
  await expect(way(inspector(page), "How it enters", "In pieces")).toHaveAttribute(
    "aria-checked",
    "true",
  );

  await clickMiddle(page, TITLE_BOX);
  expect(await selection(page)).toEqual([TITLE.id]);
  await pickWay(inspector(page), "How it enters", "In pieces");

  // The scene is its frame: a click on its edge.
  await clickElement(board, 0);
  expect(await selection(page)).toEqual([SCENE_ID]);
  await pick(rows(page, "The rhythm of the scene"), "In steps").click();

  // What the panel wrote, and nothing else: no act, no motion, nothing told to leave.
  const drawn = await sceneElements(page);
  for (const element of drawn) {
    expect(element.acts, `${element.id} carries an act`).toBeUndefined();
    expect(element.motion, `${element.id} moves`).toBeUndefined();
    expect(element.leave, `${element.id} leaves`).toBeUndefined();
  }
  for (const piece of PIECES) {
    const element = drawn.find((each) => each.id === piece.id)!;
    expect(element.enter, piece.id).toEqual({ kind: "pieces" });
    expect(element.groupIds, piece.id).toEqual([GROUP]);
  }
  expect(drawn.find((each) => each.id === TITLE.id)!.enter).toEqual({ kind: "pieces" });
  expect(drawn.find((each) => each.id === SCENE_ID)!.scene, "on twos").toEqual({ step: 2 });

  // Seventeen pieces, one a step from the first; then the title's two lines, a step each.
  const step = await stepOf(page);
  const titleFrom = PIECES.length;
  expect(await drawMs(page), "the last line is the scene's last step").toBeCloseTo(
    (titleFrom + 1) * step,
    6,
  );
  for (let at = 0; at <= titleFrom + 2; at++) {
    // Part-way through the step: all through a step the picture is the same one.
    await show(page, at * step + step * 0.6);
    for (const [index, piece] of PIECES.entries()) {
      expect(await isPainted(page, piece), `step ${at}: ${piece.id}, piece ${index}`).toBe(
        index <= at,
      );
    }
    for (const line of [0, 1]) {
      const ink = await lineInk(page, line);
      if (at >= titleFrom + line) {
        expect(ink, `step ${at}: line ${line} of the title is there`).toBeGreaterThan(0.02);
      } else {
        expect(ink, `step ${at}: line ${line} of the title is not there yet`).toBe(0);
      }
    }
  }

  // At rest the drawing is whole, and it is the drawing: playing wrote nothing.
  await page.evaluate(() => window.__drawEngine!.clearPlayback());
  await painted(page);
  expect(JSON.stringify(await sceneElements(page))).toBe(JSON.stringify(drawn));
  expect(await isPainted(page, PIECES.at(-1)!)).toBe(true);
});

test("a card cut in and told to stay 0.12 s is there for that many pictures of the film and gone on the next", async ({
  page,
}) => {
  const board = await openBoard(page, "cut-out", { scene: card() });
  await clickElement(board, 1);
  await pickWay(inspector(page), "How it enters", "Cut in");
  await pick(rows(page, "How long it stays"), "For a while").click();
  const stay = inspector(page).getByLabel("How long it stays, in seconds");
  await expect(stay, "what a stay is when nobody says").toHaveValue("1.2");
  await stay.fill("0.12");
  await stay.blur();
  await expect
    .poll(async () => (await byId(page, CARD.id)).leave)
    .toEqual({
      kind: "cut",
      stay: 120,
    });
  await expect(stay, "the hundredth is shown, not rounded away").toHaveValue("0.12");

  // On ones: a step is one picture of the film.
  await clickElement(board, 0);
  await pick(rows(page, "The rhythm of the scene"), "In steps").click();
  const pictures = inspector(page).getByLabel("How many pictures of the video a step lasts");
  await pictures.fill("1");
  await pictures.blur();
  await expect.poll(async () => (await byId(page, SCENE_ID)).scene).toEqual({ step: 1 });
  expect((await byId(page, CARD.id)).acts, "no act hides it: it leaves").toBeUndefined();

  // The engine's rule: the whole number of steps nearest its stay, and never none. At
  // twenty-five pictures a second that is three; the film's own rate is the engine's.
  const picture = await stepOf(page);
  const stays = Math.max(1, Math.round(120 / picture));
  expect(stays, "a few pictures, whatever the rate").toBeGreaterThanOrEqual(3);
  for (let at = 0; at <= stays + 2; at++) {
    // The moment an export takes picture `at`: its number over the rate, to the bit.
    await show(page, at * picture);
    expect(await isPainted(page, CARD), `picture ${at}`).toBe(at < stays);
    if (at >= stays) {
      expect(
        await regionInk(page, await onCanvas(page, CARD.box, -12)),
        `picture ${at}: nothing of it is left, line or colour`,
      ).toBe(0);
    }
  }
});

test("an uncover is one hard edge from the side it was told, whole where it has passed and paper where it has not; going round, the top right quarter comes first", async ({
  page,
}) => {
  const board = await openBoard(page, "cut-out", { scene: card() });
  await clickElement(board, 1);
  await pickWay(inspector(page), "How it enters", "Uncover");
  const from = wayRow(inspector(page), "Where it is uncovered from");
  await expect(wayChoice(from, "Left"), "the left, when nothing is said").toHaveAttribute(
    "aria-checked",
    "true",
  );
  await wayChoice(from, "Right").click();
  expect((await byId(page, CARD.id)).enter).toEqual({ kind: "wipe", from: "right" });

  const whole = await drawMs(page);
  const { x, y, width, height } = CARD.box;
  // Inside the line round it, where a pixel is the card's colour or paper.
  const inside = await onCanvas(page, CARD.box, 6);
  const area = (inside.right - inside.left) * (inside.bottom - inside.top);
  const third = width / 3;

  await show(page, 0);
  expect(await regionInk(page, await onCanvas(page, CARD.box, -12)), "covered, all of it").toBe(0);

  await show(page, whole / 2);
  const covered = await regionInk(page, inside);
  expect(covered, "half of it uncovered").toBeGreaterThan(0.42);
  expect(covered, "and half still covered").toBeLessThan(0.58);
  // Never a strength: what is there is there at full colour. A fade at half would be all
  // of it at half strength — every pixel ink, and half the colour.
  const colour = (await inkArea(page, inside, CARD.colour)) / area;
  expect(Math.abs(colour - covered), "the edge is a pixel wide, not a wash").toBeLessThan(0.02);
  expect(
    await regionInk(page, await onCanvas(page, { x, y, width: third, height }, 6)),
    "from the right: the left third is still paper",
  ).toBe(0);
  expect(
    await regionInk(page, await onCanvas(page, { x: x + 2 * third, y, width: third, height }, 6)),
    "and the right third is whole",
  ).toBeGreaterThan(0.99);

  // Going round, a quarter of the way: the top right quarter of its box, and no other.
  await page.evaluate(() => window.__drawEngine!.clearPlayback());
  await wayChoice(from, "Round").click();
  expect((await byId(page, CARD.id)).enter).toEqual({ kind: "wipe", from: "round" });
  await show(page, whole / 4);
  const quarter = (right: boolean, bottom: boolean): Box => ({
    x: right ? x + width / 2 : x,
    y: bottom ? y + height / 2 : y,
    width: width / 2,
    height: height / 2,
  });
  expect(
    await regionInk(page, await onCanvas(page, quarter(true, false), 10)),
    "top right",
  ).toBeGreaterThan(0.99);
  for (const [name, at] of [
    ["bottom right", quarter(true, true)],
    ["bottom left", quarter(false, true)],
    ["top left", quarter(false, false)],
  ] as const) {
    expect(await regionInk(page, await onCanvas(page, at, 10)), name).toBe(0);
  }

  // The left again is what nothing said means: the word is not kept.
  await page.evaluate(() => window.__drawEngine!.clearPlayback());
  await wayChoice(from, "Left").click();
  expect((await byId(page, CARD.id)).enter).toEqual({ kind: "wipe" });
});

test("a scene told that everything in it cuts in: nothing in it keeps a word, all of it is there at its turn, and a thing told to be drawn is drawn", async ({
  page,
}) => {
  const board = await openBoard(page, "cut-out", { scene: house() });
  await page.evaluate((size) => document.fonts.load(`${size}px "Excalifont"`), TITLE.fontSize);

  // As it opens, everything is drawn in, a piece after a piece: a moment in, the last of
  // them has not begun.
  await show(page, 30);
  expect(await isPainted(page, PIECES.at(-1)!), "drawn in: not all there at once").toBe(false);
  await page.evaluate(() => window.__drawEngine!.clearPlayback());

  await clickElement(board, 0);
  await pick(rows(page, "How everything in the scene enters"), "Cut in").click();
  expect((await byId(page, SCENE_ID)).scene).toEqual({ enter: "cut" });
  for (const element of await sceneElements(page)) {
    expect(element.enter, `${element.id}: the scene says it for all of them`).toBeUndefined();
  }

  // The group is one thing: all seventeen are there on the scene's first moment.
  await show(page, 0);
  for (const piece of PIECES) expect(await isPainted(page, piece), piece.id).toBe(true);
  expect(await lineInk(page, 0), "the title has its turn after the group").toBe(0);
  await show(page, await drawMs(page));
  expect(await lineInk(page, 0)).toBeGreaterThan(0.02);
  expect(await lineInk(page, 1), "whole, both lines at once").toBeGreaterThan(0.02);
  await page.evaluate(() => window.__drawEngine!.clearPlayback());

  // The title's own row shows what the scene says; told to be drawn, it keeps the word.
  await clickMiddle(page, TITLE_BOX);
  const enter = wayRow(inspector(page), "How it enters");
  await expect(wayChoice(enter, "Cut in"), "as its scene says").toHaveAttribute(
    "aria-checked",
    "true",
  );
  await wayChoice(enter, "Draw").click();
  expect((await byId(page, TITLE.id)).enter).toEqual({ kind: "draw" });
  await expect(wayChoice(enter, "Draw")).toHaveAttribute("aria-checked", "true");

  // Written letter by letter again: part-way through, its first line and not its second.
  const all = await drawMs(page);
  expect(all, "it takes time to write").toBeGreaterThan(200);
  await show(page, all * 0.45);
  expect(await lineInk(page, 0)).toBeGreaterThan(0.01);
  expect(await lineInk(page, 1), "the second line is not written yet").toBe(0);
});
