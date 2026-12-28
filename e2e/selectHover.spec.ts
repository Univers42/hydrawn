import { expect, test } from "./fixtures.ts";
import {
  OPEN_CANVAS,
  openBoard,
  pickTool,
  regionInk,
  sceneElements,
  selection,
  type Board,
} from "./board.ts";

/**
 * What the selection tool does with a pointer that has no button held: nothing.
 *
 * Reported as "we hover the content of the canvas and it destroys click and selects
 * everything we hover", and it was two things, both of which showed a hover as a
 * selection:
 *
 * - a frame — the selection's own — was drawn around whatever the pointer passed over.
 *   The oracle draws none: over an element it sets the move cursor
 *   (`App.tsx@1118751f:8302-8327`), and what it highlights "during the selection" is what
 *   a marquee has caught with the button down (`:11307-11353`);
 * - a press whose release never reached the canvas stayed open, so every hover after it
 *   was that press's drag. With this tool the drag is a marquee, which selects what it
 *   encloses as it goes — the board selected, for real, whatever the pointer passed.
 *
 * `ci_pointer.rs` holds the first as the engine sees it and `pointerInput.test.ts` the
 * second, signal by signal; this file is what a person sees of each.
 */

/** Canvas-relative. Two boxes, drawn with no fill: a hover is on the outline or it is not. */
const LEFT = { x: OPEN_CANVAS.left + 80, y: OPEN_CANVAS.top + 90, w: 140, h: 110 };
const RIGHT = { x: OPEN_CANVAS.left + 330, y: OPEN_CANVAS.top + 90, w: 140, h: 110 };

function at(board: Board, x: number, y: number): { x: number; y: number } {
  return { x: board.box.x + x, y: board.box.y + y };
}

async function drawBox(board: Board, box: typeof LEFT): Promise<void> {
  const { page } = board;
  await pickTool(page, "Rectangle");
  const from = at(board, box.x, box.y);
  const to = at(board, box.x + box.w, box.y + box.h);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
}

async function twoBoxesAndTheSelectTool(page: Parameters<typeof openBoard>[0]): Promise<Board> {
  const board = await openBoard(page);
  await drawBox(board, LEFT);
  await drawBox(board, RIGHT);
  await pickTool(page, "Select");
  const away = at(board, OPEN_CANVAS.right - 30, OPEN_CANVAS.bottom - 30);
  await page.mouse.click(away.x, away.y);
  await expect.poll(() => selection(page)).toHaveLength(0);
  return board;
}

/**
 * Where a frame around the left box runs along its top, and the box itself does not.
 *
 * Above the outline and inset from the corners, so the shape's own stroke cannot reach
 * it; tall enough that the frame's padding is the painter's business and not this
 * spec's. The pointer is nowhere near it either — it hovers the box's left edge.
 */
const FRAME_BAND = {
  left: LEFT.x + 20,
  top: LEFT.y - 16,
  right: LEFT.x + LEFT.w - 20,
  bottom: LEFT.y - 3,
};

test.describe("the selection tool, with no button held", () => {
  test("a hover draws nothing around the shape under it", async ({ page }) => {
    const board = await twoBoxesAndTheSelectTool(page);
    const bare = await regionInk(page, FRAME_BAND);

    // Onto the outline, which is where an unfilled shape is hit, and held there for the
    // frame a hover is coalesced into.
    const edge = at(board, LEFT.x, LEFT.y + LEFT.h / 2);
    await page.mouse.move(edge.x - 40, edge.y);
    await page.mouse.move(edge.x, edge.y, { steps: 6 });
    await page.waitForTimeout(150);

    expect(await selection(page), "a hover selects nothing").toHaveLength(0);
    expect(
      await regionInk(page, FRAME_BAND),
      "and draws no frame: nothing is held, so nothing may look held",
    ).toBeCloseTo(bare, 3);

    // The same band with the box held, so the measurement above is known to be able to
    // see a frame — or it would pass on a band the frame never crossed.
    await page.mouse.click(edge.x, edge.y);
    await expect.poll(() => selection(page)).toHaveLength(1);
    expect(await regionInk(page, FRAME_BAND)).toBeGreaterThan(bare + 0.01);
  });

  test("a marquee whose release was lost does not go on selecting under the hover", async ({
    page,
  }) => {
    const board = await twoBoxesAndTheSelectTool(page);
    const [left] = await sceneElements(page);

    // The one thing here the browser cannot be asked for: a release the canvas never
    // hears of. A pointer the platform cancels, a capture it takes, a button let go over
    // another window all end that way, and none of them can be produced through CDP —
    // so the real release is sent, and stopped on the way to the canvas. Once.
    await page.evaluate(() => {
      const lose = (event: Event): void => {
        event.stopImmediatePropagation();
        window.removeEventListener("pointerup", lose, true);
      };
      window.addEventListener("pointerup", lose, true);
    });
    const from = at(board, RIGHT.x + RIGHT.w + 60, RIGHT.y + RIGHT.h + 60);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 12, from.y - 12, { steps: 3 });
    await page.mouse.up();

    // No button held from here on. A band still following the pointer would by now run
    // from the press to past the far corner of both boxes, and hold them.
    const past = at(board, LEFT.x - 50, LEFT.y - 50);
    await page.mouse.move(past.x, past.y, { steps: 12 });
    await page.waitForTimeout(150);
    expect(await selection(page), "a hover is not a drag: nothing is caught").toHaveLength(0);

    // And a click is a click again — the shape under it, and only that one.
    const edge = at(board, LEFT.x, LEFT.y + LEFT.h / 2);
    await page.mouse.click(edge.x, edge.y);
    await expect.poll(() => selection(page)).toEqual([left!.id]);
    await page.mouse.move(past.x, past.y, { steps: 12 });
    await page.waitForTimeout(150);
    expect(await selection(page), "which a hover leaves alone").toEqual([left!.id]);
  });
});
