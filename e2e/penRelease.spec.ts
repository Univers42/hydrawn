import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { draw, nextFrame, strokesOf, widthAt } from "./pen.ts";
import type { Board } from "./board.ts";

/**
 * A stroke ends where the pen was lifted (`docs/reference/drawing.md`). A hand that flicks
 * lifts the pen further on than the last move the page was told of, and the release says
 * where. `ci_freehand_release.rs` has the points and the pressures.
 */

type Place = readonly [x: number, y: number, pressure?: number];

/** What one pointer does: `held` when the next thing comes in the same frame. */
type Step = {
  type: "pointerdown" | "pointermove" | "pointerup";
  pointerType: "mouse" | "pen" | "touch";
  id: number;
  at: Place;
  held?: boolean;
};

/** Sends the page what each pointer does, a frame let pass after every move. */
async function send(board: Board, steps: readonly Step[]): Promise<void> {
  await board.canvas.evaluate(
    async (canvas, { steps, box }) => {
      // Made here and not by the device, so there is nothing for the browser to capture.
      canvas.setPointerCapture = () => {};
      for (const { type, pointerType, id, at, held } of steps) {
        const [x, y, pressure = 0.5] = at;
        const up = type === "pointerup";
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: id,
            pointerType,
            isPrimary: true,
            bubbles: true,
            cancelable: true,
            button: type === "pointermove" ? -1 : 0,
            buttons: up ? 0 : 1,
            pressure: up ? 0 : pressure,
            clientX: box.x + x,
            clientY: box.y + y,
          }),
        );
        if (type === "pointermove" && !held) {
          await new Promise((done) => requestAnimationFrame(done));
        }
      }
    },
    { steps, box: board.box },
  );
  await nextFrame(board.page);
}

/**
 * Presses at `from`, moves through `through`, and lifts at `lifted` with no move there: the
 * pointer that pressed, or `lifts`, another one. Each place may say how hard it was pressed.
 */
const flick = (
  board: Board,
  pointerType: "mouse" | "pen",
  from: Place,
  through: readonly Place[],
  lifted: Place,
  lifts = 1,
): Promise<void> =>
  send(board, [
    { type: "pointerdown", pointerType, id: 1, at: from },
    ...through.map((at): Step => ({ type: "pointermove", pointerType, id: 1, at })),
    { type: "pointerup", pointerType, id: lifts, at: lifted },
  ]);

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

/** One stroke on the board, level, and `length` long. */
async function expectOneLevelStroke(page: Page, length: number): Promise<void> {
  const [stroke, ...others] = await strokesOf(page);
  expect(others, "and nothing else").toHaveLength(0);
  expect(stroke!.points!.at(-1)![0] - stroke!.points![0]![0]).toBeCloseTo(length, 3);
  expect(stroke!.height, "no piece to where the hand was").toBeLessThan(2);
}

const penAt = (type: Step["type"], x: number): Step => ({
  type,
  pointerType: "pen",
  id: 7,
  at: [x, 300, 0.7],
});
const handAt = (type: Step["type"], x: number, y: number, held = false): Step => ({
  type,
  pointerType: "touch",
  id: 9,
  at: [x, y, 1],
  held,
});

test("a hand that comes down while the pen draws leaves nothing on the board", async ({ page }) => {
  const board = await draw(page);
  await send(board, [
    penAt("pointerdown", 500),
    penAt("pointermove", 550),
    penAt("pointermove", 600),
    handAt("pointerdown", 800, 560),
    penAt("pointermove", 620),
    penAt("pointermove", 640),
    handAt("pointerup", 800, 560),
    penAt("pointerup", 640),
  ]);
  await expectOneLevelStroke(page, 100);
  // With both gone, the next stroke is a stroke.
  await flick(board, "pen", [500, 400], [[560, 400]], [560, 400]);
  expect(await strokesOf(page)).toHaveLength(2);
});

test("a hand that rested before the pen came, and moves as it lifts, leaves nothing either", async ({
  page,
}) => {
  const board = await draw(page);
  await send(board, [
    handAt("pointerdown", 800, 560),
    penAt("pointerdown", 500),
    penAt("pointermove", 550),
    penAt("pointermove", 600),
    handAt("pointermove", 802, 561, true),
    handAt("pointerup", 802, 561),
    penAt("pointerup", 600),
  ]);
  await expectOneLevelStroke(page, 100);
});
