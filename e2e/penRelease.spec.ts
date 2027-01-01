import { expect, test } from "./fixtures.ts";
import { draw, nextFrame, strokesOf } from "./pen.ts";
import type { Board } from "./board.ts";

/**
 * A stroke ends where the pen was lifted (`docs/reference/drawing.md`). A hand that flicks
 * lifts the pen further on than the last move the page was told of, and the release says
 * where. `ci_freehand_release.rs` has the points and the pressures.
 */

/** Presses at `from`, moves through `through`, and lifts at `lifted` with no move there. */
async function flick(
  board: Board,
  pointerType: "mouse" | "pen",
  from: readonly [number, number],
  through: readonly (readonly [number, number])[],
  lifted: readonly [number, number],
): Promise<void> {
  await board.canvas.evaluate(
    async (canvas, { pointerType, from, through, lifted, box }) => {
      const send = (type: string, [x, y]: readonly [number, number], buttons: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 1,
            pointerType,
            isPrimary: true,
            bubbles: true,
            cancelable: true,
            button: type === "pointermove" ? -1 : 0,
            buttons,
            pressure: buttons ? 0.5 : 0,
            clientX: box.x + x,
            clientY: box.y + y,
          }),
        );
      // Made here and not by the device, so there is nothing for the browser to capture.
      canvas.setPointerCapture = () => {};
      send("pointerdown", from, 1);
      for (const place of through) {
        send("pointermove", place, 1);
        await new Promise((done) => requestAnimationFrame(done));
      }
      send("pointerup", lifted, 0);
    },
    { pointerType, from, through, lifted, box: board.box },
  );
  await nextFrame(board.page);
}

for (const pointerType of ["mouse", "pen"] as const) {
  test(`a stroke of the ${pointerType} reaches where it was let go`, async ({ page }) => {
    const board = await draw(page);
    await flick(
      board,
      pointerType,
      [500, 300],
      [
        [520, 300],
        [540, 300],
        [560, 300],
      ],
      [640, 340],
    );
    const [stroke, ...others] = await strokesOf(page);
    expect(others).toHaveLength(0);
    const first = stroke!.points![0]!;
    const last = stroke!.points!.at(-1)!;
    expect(last[0] - first[0]).toBeCloseTo(140, 3);
    expect(last[1] - first[1]).toBeCloseTo(40, 3);
    expect(stroke!.pressures, "and nobody pressed harder or softer").toBeUndefined();
  });
}
