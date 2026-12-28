import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  focusBoard,
  openBoard,
  pickTool,
  regionInk,
  sceneElements,
  type Board,
  type SceneElement,
} from "./board.ts";

/**
 * The eraser in Cut mode: only what is under the ring goes.
 *
 * What a cut does to each kind of element is the engine's (`ci_eraser_cut.rs`). What is
 * held here is what a person sees and does: the mode is picked in the panel and reaches
 * the engine; while the button is down the pieces are what is on the glass and the
 * document is untouched; the release writes them, Escape does not, and one undo puts the
 * stroke back.
 */

const modeButton = (page: Page, label: string) =>
  page
    .getByRole("group", { name: "Eraser mode" })
    .getByRole("button", { name: label, exact: true });
const engineMode = (page: Page) => page.evaluate(() => window.__drawEngine!.eraserMode());
const cutPreview = (page: Page) =>
  page.evaluate(() => window.__drawEngine!.debugSnapshot().interaction.cutPreview);
const document_ = (page: Page) => page.evaluate(() => window.__drawEngine!.exportJson());

/** Where the line every test cuts is drawn: along y = 400, from x = 500 to 900. */
const LINE = { from: 500, to: 900, y: 400 } as const;
/** Where it is cut: straight down through the middle of it. */
const CUT_X = 700;

/** One straight line, drawn in a single drag. */
async function drawLine(page: Page, board: Board): Promise<void> {
  await pickTool(page, "Line");
  await page.mouse.move(board.box.x + LINE.from, board.box.y + LINE.y);
  await page.mouse.down();
  await page.mouse.move(board.box.x + LINE.to, board.box.y + LINE.y, { steps: 6 });
  await page.mouse.up();
}

/** A freehand stroke along the same path, as a hand would draw it: many samples. */
async function drawStroke(page: Page, board: Board): Promise<void> {
  await pickTool(page, "Draw");
  await page.mouse.move(board.box.x + LINE.from, board.box.y + LINE.y);
  await page.mouse.down();
  await page.mouse.move(board.box.x + LINE.to, board.box.y + LINE.y, { steps: 40 });
  await page.mouse.up();
}

async function pickCut(page: Page): Promise<void> {
  await pickTool(page, "Eraser");
  await modeButton(page, "Cut").click();
}

/** The sweep: down through the line at `CUT_X`. `release` false leaves the button held. */
async function sweepThrough(page: Page, board: Board, release = true): Promise<void> {
  await page.mouse.move(board.box.x + CUT_X, board.box.y + LINE.y - 80);
  await page.mouse.down();
  await page.mouse.move(board.box.x + CUT_X, board.box.y + LINE.y + 80, { steps: 8 });
  if (release) await page.mouse.up();
}

/** Ink along the line's path between two x, in a band tall enough for a sketchy stroke. */
const inkBetween = (page: Page, left: number, right: number) =>
  regionInk(page, { left, right, top: LINE.y - 8, bottom: LINE.y + 8 });

const ofType = (elements: SceneElement[], type: string) =>
  elements.filter((el) => el.type === type);

test.describe("the eraser's cut mode", () => {
  test("the mode is picked in the panel, and reaches the engine", async ({ page }) => {
    await openBoard(page);
    await pickTool(page, "Eraser");
    expect(await engineMode(page)).toBe("object");
    await expect(modeButton(page, "Object")).toHaveAttribute("aria-pressed", "true");

    await modeButton(page, "Cut").click();
    expect(await engineMode(page)).toBe("cut");
    await expect(modeButton(page, "Cut")).toHaveAttribute("aria-pressed", "true");
    await expect(modeButton(page, "Object")).toHaveAttribute("aria-pressed", "false");
  });

  test("a sweep across a stroke leaves two strokes, and one undo gives it back", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await drawStroke(page, board);
    const [whole] = await sceneElements(page);
    expect(whole?.type).toBe("freedraw");

    await pickCut(page);
    await sweepThrough(page, board);

    const pieces = ofType(await sceneElements(page), "freedraw");
    expect(pieces, "one stroke cut once is two strokes").toHaveLength(2);
    // Each on its own side of where the ring went through.
    const sides = pieces
      .map((piece) => ({ left: piece.x, right: piece.x + piece.width }))
      .sort((a, b) => a.left - b.left);
    const cutAt = (await page.evaluate((x) => window.__drawEngine!.screenToWorld(x, 0), CUT_X)).x;
    expect(sides[0]!.right).toBeLessThan(cutAt);
    expect(sides[1]!.left).toBeGreaterThan(cutAt);
    expect(pieces.map((piece) => piece.strokeColor)).toEqual([
      whole!.strokeColor,
      whole!.strokeColor,
    ]);

    await focusBoard(board);
    await page.keyboard.press("Control+z");
    const back = await sceneElements(page);
    expect(back, "one undo did not give the stroke back whole").toHaveLength(1);
    expect(back[0]!.id).toBe(whole!.id);
    expect(back[0]!.points).toEqual(whole!.points);

    await page.keyboard.press("Control+Shift+z");
    expect(ofType(await sceneElements(page), "freedraw")).toHaveLength(2);
  });

  test("while the button is down the pieces are on the glass and the document is not touched", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await drawLine(page, board);
    const before = await document_(page);
    // The whole line is drawn, through where the cut will be.
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    await expect.poll(() => inkBetween(page, CUT_X - 6, CUT_X + 6)).toBeGreaterThan(0);

    await pickCut(page);
    await sweepThrough(page, board, false);

    // The engine holds the cut beside the scene: two pieces of one element.
    const [cut] = await cutPreview(page);
    expect(cut?.pieces).toBe(2);
    expect(await document_(page), "the document changed before the release").toBe(before);
    // And the painter was handed them: nothing under the ring, the line either side.
    await expect.poll(() => inkBetween(page, CUT_X - 6, CUT_X + 6), "under the ring").toBe(0);
    expect(await inkBetween(page, LINE.from + 20, CUT_X - 40), "left of it").toBeGreaterThan(0);
    expect(await inkBetween(page, CUT_X + 40, LINE.to - 20), "right of it").toBeGreaterThan(0);

    await page.mouse.up();
    expect(ofType(await sceneElements(page), "line")).toHaveLength(2);
    expect(await cutPreview(page)).toEqual([]);
    // Written as it was shown. The pointer is moved off so its ring is not in the probe.
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    await expect.poll(() => inkBetween(page, CUT_X - 6, CUT_X + 6), "after the release").toBe(0);
    expect(await inkBetween(page, LINE.from + 20, CUT_X - 40)).toBeGreaterThan(0);
    expect(await inkBetween(page, CUT_X + 40, LINE.to - 20)).toBeGreaterThan(0);
  });

  test("Escape mid-sweep cuts nothing, and puts the line back on the glass", async ({ page }) => {
    const board = await openBoard(page);
    await drawLine(page, board);
    const before = await document_(page);
    await pickCut(page);
    await sweepThrough(page, board, false);
    await expect.poll(() => inkBetween(page, CUT_X - 6, CUT_X + 6)).toBe(0);

    await page.keyboard.press("Escape");
    await page.mouse.up();

    expect(await cutPreview(page)).toEqual([]);
    expect(await document_(page)).toBe(before);
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    await expect
      .poll(() => inkBetween(page, CUT_X - 6, CUT_X + 6), "the gap stayed")
      .toBeGreaterThan(0);
    // Nothing to undo but the line itself.
    await focusBoard(board);
    await page.keyboard.press("Control+z");
    expect(await sceneElements(page)).toHaveLength(0);
  });

  test("an arrow cut in two keeps its hold on the shape, on the half that reaches it", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await pickTool(page, "Rectangle");
    await page.mouse.move(board.box.x + 900, board.box.y + 340);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 1020, board.box.y + 460, { steps: 4 });
    await page.mouse.up();
    const [shape] = await sceneElements(page);

    await pickTool(page, "Arrow");
    await page.mouse.move(board.box.x + LINE.from, board.box.y + LINE.y);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 960, board.box.y + LINE.y, { steps: 8 });
    await page.mouse.up();
    const arrow = ofType(await sceneElements(page), "arrow")[0];
    expect(arrow?.endBinding, "setup: the arrow did not take hold of the shape").toBe(shape!.id);

    await pickCut(page);
    await sweepThrough(page, board);

    const halves = ofType(await sceneElements(page), "arrow");
    expect(halves).toHaveLength(2);
    expect(halves.filter((half) => half.endBinding === shape!.id)).toHaveLength(1);
    expect(halves.filter((half) => half.endBinding == null)).toHaveLength(1);

    await focusBoard(board);
    await page.keyboard.press("Control+z");
    const back = ofType(await sceneElements(page), "arrow");
    expect(back).toHaveLength(1);
    expect(back[0]!.endBinding).toBe(shape!.id);
  });

  test("the mode is kept across a reload, and Object still takes the line whole", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await drawLine(page, board);
    await pickCut(page);

    await page.reload();
    await page.waitForFunction(() => window.__drawEngine !== undefined);
    await expect.poll(() => engineMode(page)).toBe("cut");
    await pickTool(page, "Eraser");
    await expect(modeButton(page, "Cut")).toHaveAttribute("aria-pressed", "true");

    // Back to the eraser as it always was: the reloaded board is empty, so draw again.
    await modeButton(page, "Object").click();
    await drawLine(page, board);
    await pickTool(page, "Eraser");
    await sweepThrough(page, board);
    expect(await sceneElements(page)).toHaveLength(0);
  });
});
