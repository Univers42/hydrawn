import { OPEN_CANVAS, openBoard, rectangleElement } from "./board.ts";
import { expect, test } from "./fixtures.ts";

/**
 * A camera that has moved is "in motion" for 140 ms (`MOTION_MS`), so that a wheel turning
 * does not pay for the exact picture at every step, and the exact picture is painted when
 * that time is up. Between the step and that picture nothing on the board has changed, so
 * no frame is built or painted (`engine/mod.rs` › `frame_due`): the loop turns, and a turn
 * with nothing new to show costs nothing.
 *
 * `rendering.frames` counts frames painted, and `rendering.dirty` is whether the loop still
 * turns (`needs_frame`).
 */

interface Rendering {
  frames: number;
  dirty: boolean;
}

/** Wheel steps in a gesture, and the gap between two: long enough for three or four frames. */
const STEPS = 6;
const GAP_MS = 60;

test("a wheel that turns paints a frame a step and the picture it settles on, and nothing between", async ({
  page,
}) => {
  const board = await openBoard(page, "tail1", { scene: [rectangleElement("box", 0, 0)] });
  const rendering = () =>
    page.evaluate(() => window.__drawEngine!.debugSnapshot().rendering as unknown as Rendering);
  const atRest = () => expect.poll(async () => (await rendering()).dirty).toBe(false);

  // The pointer is put where the wheel will turn first: a move is an event of its own.
  await page.mouse.move(board.box.x + OPEN_CANVAS.left + 200, board.box.y + OPEN_CANVAS.top + 200);
  await atRest();

  const gestures = [
    { name: "pan", step: () => page.mouse.wheel(14, 9), ctrl: false },
    { name: "zoom", step: () => page.mouse.wheel(0, -40), ctrl: true },
  ];
  for (const { name, step, ctrl } of gestures) {
    const before = (await rendering()).frames;
    if (ctrl) await page.keyboard.down("Control");
    for (let i = 0; i < STEPS; i += 1) {
      await step();
      // The pace of a wheel, not a wait for a result: the gap is what used to be filled.
      await page.waitForTimeout(GAP_MS);
    }
    if (ctrl) await page.keyboard.up("Control");
    await atRest();
    // A frame for each step, and the exact picture once the motion is over; one more is
    // allowed for a step the browser delivers as two events. When every turn of the loop
    // painted, the gaps and the 140 ms after the last step were filled: thirty or so.
    const painted = (await rendering()).frames - before;
    expect(painted, name).toBeGreaterThanOrEqual(STEPS);
    expect(painted, name).toBeLessThanOrEqual(STEPS + 2);
  }
});
