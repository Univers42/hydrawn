import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  openBoard,
  pickTool,
  rectangleElement,
  sceneElements,
  type Board,
} from "./board.ts";

/**
 * Picking a shape up from the middle of it.
 *
 * `ci_grab_selected.rs` pins the rule; this checks that a real drag in a real browser
 * reaches it. The two halves are not redundant here: the engine test drives
 * `begin_pointer`/`move_pointer` directly, while this one goes through the canvas
 * listeners, the pointer-capture and the WASM boundary, and a fix that never reached the
 * host would pass the first and fail this.
 *
 * A shape with no fill is hit on its outline only, so the middle of one is a hole. That
 * is deliberate — an empty rectangle over a diagram must not swallow every click in the
 * area it covers — but it was applied to the *selected* shape too, where it meant an
 * empty rectangle could only be moved by aiming at its outline.
 *
 * A drag from the hole moves the selection; a click there, with no drag, is a click on
 * nothing and lets it go, as Excalidraw does (`App.tsx@1118751f:12352-12395`).
 */

/** Canvas-relative, clear of every floating panel. */
const RECT = {
  left: OPEN_CANVAS.left + 80,
  top: OPEN_CANVAS.top + 90,
  right: OPEN_CANVAS.left + 460,
  bottom: OPEN_CANVAS.top + 330,
};

const MIDDLE = {
  x: (RECT.left + RECT.right) / 2,
  y: (RECT.top + RECT.bottom) / 2,
};

function at(board: Board, x: number, y: number): { x: number; y: number } {
  return { x: board.box.x + x, y: board.box.y + y };
}

/** Draws a transparent rectangle and leaves nothing selected. */
async function drawEmptyRect(board: Board): Promise<void> {
  const { page } = board;
  await pickTool(page, "Rectangle");
  const from = at(board, RECT.left, RECT.top);
  const to = at(board, RECT.right, RECT.bottom);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 8 });
  await page.mouse.up();

  // Drawing leaves the new shape selected, which is the state half these tests must
  // *not* start in.
  await pickTool(page, "Select");
  await page.mouse.click(
    board.box.x + OPEN_CANVAS.right - 30,
    board.box.y + OPEN_CANVAS.bottom - 30,
  );
  await page.waitForTimeout(120);
}

async function dragFrom(
  board: Board,
  from: { x: number; y: number },
  by: { x: number; y: number },
): Promise<void> {
  const start = at(board, from.x, from.y);
  await board.page.mouse.move(start.x, start.y);
  await board.page.mouse.down();
  // In steps, so the engine sees a drag rather than a teleport.
  for (let i = 1; i <= 5; i += 1) {
    await board.page.mouse.move(start.x + (by.x * i) / 5, start.y + (by.y * i) / 5);
  }
  await board.page.mouse.up();
  await board.page.waitForTimeout(120);
}

async function rect(board: Board) {
  const found = (await sceneElements(board.page)).find((el) => el.type === "rectangle");
  expect(found, "the rectangle should still be on the board").toBeTruthy();
  return found!;
}

/** Selects it the only way an unselected empty shape can be: by its outline. */
async function selectByOutline(board: Board): Promise<void> {
  await pickTool(board.page, "Select");
  const onTheEdge = at(board, MIDDLE.x, RECT.top);
  await board.page.mouse.click(onTheEdge.x, onTheEdge.y);
  await board.page.waitForTimeout(120);
  expect(
    await board.page.evaluate(() => window.__drawEngine!.getSelection().length),
    "clicking the outline should have selected it",
  ).toBe(1);
}

test.describe("an empty shape nobody has selected", () => {
  test("ignores a drag through its middle", async ({ page }) => {
    const board = await openBoard(page);
    await drawEmptyRect(board);
    const before = await rect(board);

    await dragFrom(board, MIDDLE, { x: 60, y: 40 });

    const after = await rect(board);
    expect(after.x, "the hole in an unselected shape must stay a hole").toBeCloseTo(before.x, 1);
    expect(after.y).toBeCloseTo(before.y, 1);
    expect(await page.evaluate(() => window.__drawEngine!.getSelection())).toEqual([]);
  });
});

test.describe("an empty shape that is selected", () => {
  test("can be dragged from its middle", async ({ page }) => {
    const board = await openBoard(page);
    await drawEmptyRect(board);
    const before = await rect(board);
    await selectByOutline(board);

    await dragFrom(board, MIDDLE, { x: 60, y: 40 });

    const after = await rect(board);
    expect(after.x - before.x, "it should have moved with the pointer").toBeCloseTo(60, 0);
    expect(after.y - before.y).toBeCloseTo(40, 0);
  });

  test("lets go when the middle is merely clicked", async ({ page }) => {
    const board = await openBoard(page);
    await drawEmptyRect(board);
    await selectByOutline(board);
    const before = await rect(board);

    const middle = at(board, MIDDLE.x, MIDDLE.y);
    await page.mouse.click(middle.x, middle.y);
    await page.waitForTimeout(150);

    expect(
      await page.evaluate(() => window.__drawEngine!.getSelection()),
      "a click in the hole, with no drag, is a click on nothing",
    ).toEqual([]);
    const after = await rect(board);
    expect(after.x, "a click is not a drag").toBeCloseTo(before.x, 1);
  });

  /**
   * The other half of the rule. If the whole selection box became a drag target with no
   * way out, clicking the canvas could never deselect — so this is what keeps the fix
   * from being a trap.
   */
  test("still lets go when the click lands outside it", async ({ page }) => {
    const board = await openBoard(page);
    await drawEmptyRect(board);
    await selectByOutline(board);

    const away = at(board, OPEN_CANVAS.right - 40, OPEN_CANVAS.bottom - 40);
    await page.mouse.click(away.x, away.y);
    await page.waitForTimeout(150);

    expect(await page.evaluate(() => window.__drawEngine!.getSelection())).toEqual([]);
  });
});

test.describe("a shape with a background", () => {
  /**
   * The control, and the case that already worked. A fill makes the shape solid, so the
   * middle of it is the shape whether or not anything is selected — this must keep
   * behaving the way it did.
   */
  test("is grabbed from inside without being selected first", async ({ page }) => {
    const board = await openBoard(page);
    await pickTool(page, "Rectangle");
    // A background, chosen before drawing, so the shape is solid from the start. The
    // swatch is named by its colour; this one appears only in the
    // background row, so it needs no further scoping.
    await page.getByRole("button", { name: "Red, shade 2", exact: true }).click();
    const from = at(board, RECT.left, RECT.top);
    const to = at(board, RECT.right, RECT.bottom);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 8 });
    await page.mouse.up();

    await pickTool(page, "Select");
    await page.mouse.click(
      board.box.x + OPEN_CANVAS.right - 30,
      board.box.y + OPEN_CANVAS.bottom - 30,
    );
    await page.waitForTimeout(120);

    const before = await rect(board);
    await dragFrom(board, MIDDLE, { x: 50, y: 30 });
    const after = await rect(board);

    expect(after.x - before.x).toBeCloseTo(50, 0);
  });
});

/**
 * Two things selected and a third, not selected, between them: inside the one box that is
 * round the selection. Picked up there, the selection goes; clicked there, the third is
 * taken alone (`App.tsx@1118751f:9572-9590`, `:12191-12349`; `ci_grab_selected.rs`).
 */
test.describe("something else inside the box round a selection", () => {
  const places = { left: [500, 300], between: [660, 300], right: [820, 300] } as const;
  const MIDDLE_OF = { x: 660 + 50, y: 300 + 40 };

  async function twoOfThree(page: Page): Promise<Board> {
    const scene = Object.entries(places).map(([id, [x, y]]) => ({
      ...rectangleElement(id, x, y),
      width: 100,
      height: 80,
      backgroundColor: "#ffc9c9",
      fillStyle: "solid",
    }));
    const board = await openBoard(page, "box", { scene });
    await pickTool(page, "Select");
    await page.evaluate(() => window.__drawEngine!.select(["left", "right"]));
    return board;
  }

  const selected = (page: Page) =>
    page.evaluate(() => [...window.__drawEngine!.getSelection()].sort());

  /** Where each is, from where it was put. */
  async function moved(page: Page): Promise<Record<string, [number, number]>> {
    const now = await sceneElements(page);
    return Object.fromEntries(
      Object.entries(places).map(([id, [x, y]]) => {
        const el = now.find((one) => one.id === id)!;
        return [id, [Math.round(el.x - x), Math.round(el.y - y)]];
      }),
    );
  }

  test("is left where it is by a drag, which carries the selection", async ({ page }) => {
    const board = await twoOfThree(page);
    const canvas = board.canvas;
    const over = at(board, MIDDLE_OF.x, MIDDLE_OF.y);
    await page.mouse.move(over.x, over.y);
    await expect(canvas, "and the hand says so before the press").toHaveCSS("cursor", "move");

    await dragFrom(board, MIDDLE_OF, { x: 40, y: 60 });

    expect(await selected(page)).toEqual(["left", "right"]);
    const by = await moved(page);
    expect(by.between).toEqual([0, 0]);
    expect(by.left).toEqual(by.right);
    expect(by.left![1]).toBeGreaterThan(30);
  });

  test("is taken alone by a click", async ({ page }) => {
    const board = await twoOfThree(page);
    const on = at(board, MIDDLE_OF.x, MIDDLE_OF.y);
    await page.mouse.click(on.x, on.y);
    await expect.poll(() => selected(page)).toEqual(["between"]);
  });
});
