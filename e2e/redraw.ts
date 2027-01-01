import type { Board } from "./board.ts";

/**
 * What is on the canvas against the same board painted whole, exactly: `pixels`, then
 * `forceFullRedraw`, then `pixels` again. Shared by the specs of the kept picture.
 */

/** The canvas as a data URL — an exact readout of every pixel. */
export function pixels(board: Board): Promise<string> {
  return board.page.evaluate(() => {
    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("no canvas");
    return canvas.toDataURL();
  });
}

/**
 * Makes the next frame a full redraw without changing the picture.
 *
 * Toggling the grid twice lands back where it started, and each toggle changes the layer
 * key — so the frame that follows is drawn from scratch with exactly the content the
 * scrolled one should have had.
 */
export async function forceFullRedraw(board: Board): Promise<void> {
  await board.page.evaluate(async () => {
    const engine = window.__drawEngine!;
    const was = engine.getGrid().enabled;
    engine.setGrid({ enabled: !was });
    await new Promise((done) => requestAnimationFrame(done));
    engine.setGrid({ enabled: was });
    await new Promise((done) => requestAnimationFrame(done));
  });
  await board.page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/** The 140ms motion tail in `MOTION_MS`, plus room for the frame that follows it. */
const PAST_THE_MOTION_TAIL = 400;

/** Waits until the camera has stopped and the frame after it has been painted. */
export async function settle(board: Board): Promise<void> {
  await board.page.waitForTimeout(PAST_THE_MOTION_TAIL);
  await board.page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}
