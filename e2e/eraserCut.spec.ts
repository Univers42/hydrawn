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
 * stroke back. A hollow shape is cut as the strokes it is (`ci_eraser_cut_shapes.rs`), and a
 * filled one is carved and stays filled (`ci_eraser_carve.rs`). Trim, the third mode, takes a
 * stroke back to what it crosses (`ci_eraser_trim.rs`).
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

  test("a hollow rectangle cut through one side is one open line, and undo makes it a rectangle again", async ({
    page,
  }) => {
    const board = await openBoard(page);
    // From (600, 340) to (800, 460): its top side runs through the cut at x = 700.
    await pickTool(page, "Rectangle");
    await page.mouse.move(board.box.x + 600, board.box.y + 340);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 800, board.box.y + 460, { steps: 4 });
    await page.mouse.up();
    const [shape] = await sceneElements(page);
    expect(shape?.type).toBe("rectangle");

    await pickCut(page);
    // Down through the top side only, stopping well inside.
    await page.mouse.move(board.box.x + CUT_X, board.box.y + 300);
    await page.mouse.down();
    await page.mouse.move(board.box.x + CUT_X, board.box.y + 370, { steps: 6 });
    await page.mouse.up();

    const left = await sceneElements(page);
    expect(left, "a box cut once is one thing").toHaveLength(1);
    expect(left[0]!.type, "it is still a rectangle").toBe("line");
    expect(left[0]!.id).toBe(shape!.id);
    expect(left[0]!.polygon ?? false).toBe(false);

    // On the glass: the top side is open where the ring went, and the bottom side is whole.
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    const side = (y: number) => ({ left: CUT_X - 6, right: CUT_X + 6, top: y - 8, bottom: y + 8 });
    await expect.poll(() => regionInk(page, side(340)), "the top side, under the ring").toBe(0);
    expect(await regionInk(page, side(460)), "the bottom side").toBeGreaterThan(0);

    await focusBoard(board);
    await page.keyboard.press("Control+z");
    const back = await sceneElements(page);
    expect(back).toHaveLength(1);
    expect(back[0]!.type).toBe("rectangle");
    await expect
      .poll(() => regionInk(page, side(340)), "the top side, restored")
      .toBeGreaterThan(0);
  });

  for (const [tool, type] of [
    ["Ellipse", "ellipse"],
    ["Diamond", "diamond"],
  ] as const) {
    test(`a hollow ${type} cut through its top is a line`, async ({ page }) => {
      const board = await openBoard(page);
      // In the box from (600, 340) to (800, 460): its top point is at the cut, x = 700.
      await pickTool(page, tool);
      await page.mouse.move(board.box.x + 600, board.box.y + 340);
      await page.mouse.down();
      await page.mouse.move(board.box.x + 800, board.box.y + 460, { steps: 4 });
      await page.mouse.up();
      expect((await sceneElements(page)).map((el) => el.type)).toEqual([type]);

      await pickCut(page);
      await page.mouse.move(board.box.x + CUT_X, board.box.y + 300);
      await page.mouse.down();
      await page.mouse.move(board.box.x + CUT_X, board.box.y + 370, { steps: 6 });
      await page.mouse.up();

      expect((await sceneElements(page)).map((el) => el.type)).toEqual(["line"]);
    });
  }

  /** A rectangle from (600, 340) to (800, 460), filled solid, left selected. */
  async function drawFilledBox(page: Page, board: Board): Promise<SceneElement> {
    await pickTool(page, "Rectangle");
    await page.mouse.move(board.box.x + 600, board.box.y + 340);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 800, board.box.y + 460, { steps: 4 });
    await page.mouse.up();
    // As the style panel would: the rectangle just drawn is the selection.
    await page.evaluate(() =>
      window.__drawEngine!.applyStyle({ backgroundColor: "#ffec99", fillStyle: "solid" }),
    );
    const [shape] = await sceneElements(page);
    expect(shape?.backgroundColor, "setup: the rectangle is not filled").toBe("#ffec99");
    return shape!;
  }

  /** How much of a 6 × 6 patch round a canvas point is painted: 0 for none, 1 for all. */
  const patch = (page: Page, x: number, y: number) =>
    regionInk(page, { left: x - 3, right: x + 3, top: y - 3, bottom: y + 3 });

  test("a bite out of a filled rectangle leaves it filled, with a notch", async ({ page }) => {
    const board = await openBoard(page);
    const shape = await drawFilledBox(page, board);
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    await expect.poll(() => patch(page, 790, 400), "setup: the fill is painted").toBeGreaterThan(0);

    await pickCut(page);
    // One dab on its right-hand side.
    await page.mouse.move(board.box.x + 800, board.box.y + 400);
    await page.mouse.down();
    await page.mouse.up();

    const left = await sceneElements(page);
    expect(left, "a notch is not a second thing").toHaveLength(1);
    expect(left[0]!.id).toBe(shape.id);
    expect(left[0]!.type, "a notched box is still a rectangle").toBe("line");
    expect(left[0]!.backgroundColor, "the fill went").toBe("#ffec99");
    expect(
      await page.evaluate(() => window.__drawEngine!.debugSnapshot().interaction.carvesRefused),
    ).toBe(0);

    // On the glass: nothing where the bite is, and the fill everywhere else.
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    // The ring reached 11 from (800, 400): the patch is well inside the bite.
    await expect.poll(() => patch(page, 796, 400), "the bite").toBe(0);
    expect(await patch(page, 700, 400), "the middle").toBeGreaterThan(0.9);
    expect(await patch(page, 780, 360), "beside the bite").toBeGreaterThan(0.9);
  });

  test("a dab in the middle of a filled rectangle is a hole, and undo fills it", async ({
    page,
  }) => {
    const board = await openBoard(page);
    const shape = await drawFilledBox(page, board);
    await pickCut(page);
    await page.mouse.move(board.box.x + 700, board.box.y + 400);
    await page.mouse.down();
    await page.mouse.up();

    // A stroked fill with a hole: the fill, and a line round each of its edges, as one group.
    const parts = await sceneElements(page);
    expect(parts).toHaveLength(3);
    expect(parts.filter((part) => part.backgroundColor === "#ffec99")).toHaveLength(1);
    const group = parts[0]!.groupIds?.[0];
    expect(group, "the parts are not grouped").toBeTruthy();
    expect(parts.map((part) => part.groupIds?.[0])).toEqual([group, group, group]);

    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    await expect.poll(() => patch(page, 700, 400), "the hole").toBe(0);
    expect(await patch(page, 640, 400), "beside the hole").toBeGreaterThan(0.9);

    await focusBoard(board);
    await page.keyboard.press("Control+z");
    const back = await sceneElements(page);
    expect(back).toHaveLength(1);
    expect(back[0]!.id).toBe(shape.id);
    expect(back[0]!.type).toBe("rectangle");
    await expect.poll(() => patch(page, 700, 400), "the hole, undone").toBeGreaterThan(0.9);
  });

  test("trim takes a line back to the line it crosses, and leaves that one alone", async ({
    page,
  }) => {
    const board = await openBoard(page);
    await drawLine(page, board);
    // An upright through it at x = 800, a hundred short of its right-hand end.
    await pickTool(page, "Line");
    await page.mouse.move(board.box.x + 800, board.box.y + 300);
    await page.mouse.down();
    await page.mouse.move(board.box.x + 800, board.box.y + 500, { steps: 6 });
    await page.mouse.up();
    const [across, upright] = await sceneElements(page);

    await pickTool(page, "Eraser");
    await modeButton(page, "Trim").click();
    expect(await engineMode(page)).toBe("trim");
    // One click on the overhang, between the upright and the end.
    await page.mouse.move(board.box.x + 850, board.box.y + LINE.y);
    await page.mouse.down();
    await page.mouse.up();

    const after = await sceneElements(page);
    expect(after, "a trim made or took an element").toHaveLength(2);
    const trimmed = after.find((el) => el.id === across!.id)!;
    expect(trimmed.width, "the overhang is still there").toBeLessThan(across!.width - 50);
    expect(after.find((el) => el.id === upright!.id)!.points, "what bounds was cut").toEqual(
      upright!.points,
    );

    // On the glass: the overhang is gone, and the line up to the upright is not.
    await page.mouse.move(board.box.x + 460, board.box.y + 250);
    await expect.poll(() => inkBetween(page, 830, 890), "the overhang").toBe(0);
    expect(await inkBetween(page, LINE.from + 20, 760), "the rest of the line").toBeGreaterThan(0);

    await focusBoard(board);
    await page.keyboard.press("Control+z");
    const back = (await sceneElements(page)).find((el) => el.id === across!.id)!;
    expect(back.points).toEqual(across!.points);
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
