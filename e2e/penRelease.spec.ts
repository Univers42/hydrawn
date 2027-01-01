import { expect, test } from "./fixtures.ts";
import { draw, nextFrame, strokesOf, widthAt } from "./pen.ts";
import type { Board } from "./board.ts";

/**
 * A stroke ends where the pen was lifted (`docs/reference/drawing.md`). A hand that flicks
 * lifts the pen further on than the last move the page was told of, and the release says
 * where. `ci_freehand_release.rs` has the points and the pressures.
 */

type Place = readonly [x: number, y: number, pressure?: number];

/**
 * Presses at `from`, moves through `through`, and lifts at `lifted` with no move there: the
 * pointer that pressed, or `lifts`, another one. Each place may say how hard it was pressed.
 */
async function flick(
  board: Board,
  pointerType: "mouse" | "pen",
  from: Place,
  through: readonly Place[],
  lifted: Place,
  lifts = 1,
): Promise<void> {
  await board.canvas.evaluate(
    async (canvas, { pointerType, from, through, lifted, lifts, box }) => {
      const send = (type: string, [x, y, pressure = 0.5]: Place, buttons: number, pointerId = 1) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId,
            pointerType,
            isPrimary: true,
            bubbles: true,
            cancelable: true,
            button: type === "pointermove" ? -1 : 0,
            buttons,
            pressure: buttons ? pressure : 0,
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
      send("pointerup", lifted, 0, lifts);
    },
    { pointerType, from, through, lifted, lifts, box: board.box },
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

test("a pen lifted where it last moved ends as thin as it was lifted", async ({ page }) => {
  const board = await draw(page);
  await page
    .getByRole("group", { name: "Stroke width" })
    .getByRole("button", { name: "L", exact: true })
    .click();
  const places = Array.from({ length: 12 }, (_, i): Place => [500 + 20 * i, 300, 0.4 + 0.05 * i]);
  await flick(board, "pen", places[0]!, places.slice(1), places.at(-1)!);
  const [stroke] = await strokesOf(page);
  expect(stroke!.pressures).toHaveLength(13);
  expect(stroke!.pressures!.slice(-2)).toEqual([0.95, 0]);
  expect(stroke!.points, "one for each").toHaveLength(13);
  // Pressed harder all the way, the line is thickest just short of its end: and then it thins.
  const end = stroke!.x + stroke!.points!.at(-1)![0];
  const y = stroke!.y + stroke!.points!.at(-1)![1];
  expect(await widthAt(page, end - 8, y)).toBeGreaterThan((await widthAt(page, end - 1, y)) + 0.5);
});

test("another finger lifted elsewhere adds nothing to the stroke", async ({ page }) => {
  const board = await draw(page);
  const through: Place[] = [
    [520, 300],
    [540, 300],
    [560, 300],
  ];
  await flick(board, "pen", [500, 300], through, [900, 560], 9);
  const [stroke, ...others] = await strokesOf(page);
  expect(others).toHaveLength(0);
  expect(stroke!.points!.at(-1)![0] - stroke!.points![0]![0]).toBeCloseTo(60, 3);
  expect(stroke!.height).toBeLessThan(2);
});
