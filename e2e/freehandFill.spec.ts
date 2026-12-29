import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  OPEN_CANVAS,
  openBoard,
  pickTool,
  regionInk,
  sceneElements,
  type Board,
} from "./board.ts";

/**
 * The colour inside a loop drawn with the pen reaches its line, and stops there.
 *
 * Reported from drawing by hand: a narrow black loop with a black Background — a lock of
 * hair — showed white streaks along it. The colour was rough's sketched curve, strayed a
 * unit or more either way, under a line one pixel wide: paper on one side of the line and
 * colour spilt past it on the other. A solid colour inside a freehand loop is no longer
 * sketched (`engine/crates/draw-engine/src/render/shape.rs` › `unit_drawable`).
 *
 * The engine's `ci_freehand_fill_covers.rs` measures the two shapes; this is the half that
 * looks at the canvas after a person's own gesture. Each stroke has its own seed, so
 * before the change a loop could come out clean by chance: eight are drawn, and both
 * faults are looked for on each.
 */

// Three device pixels to one of the page's: a loop 6 wide is 18 pixels of canvas, and a
// streak of paper one pixel wide is three.
test.use({ deviceScaleFactor: 3 });

const panel = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

type Place = { x: number; y: number };

const nextFrame = (page: Page) =>
  page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));

/** A person's pointer: press, one move a frame, release. Nothing is corrected. */
async function drawn(page: Page, places: readonly Place[]): Promise<void> {
  await page.mouse.move(places[0]!.x, places[0]!.y);
  await page.mouse.down();
  for (const place of places.slice(1)) {
    await page.mouse.move(place.x, place.y);
    await nextFrame(page);
  }
  await page.mouse.up();
}

/** The pen at its thinnest, its line and its Background both `colour`, typed as a hex code. */
async function pen(page: Page, colour: string): Promise<void> {
  await pickTool(page, "Draw");
  await panel(page)
    .getByRole("group", { name: "Stroke width" })
    .getByRole("button", { name: "S", exact: true })
    .click();
  for (const [row, dialog] of [
    ["Stroke", "Stroke colour picker"],
    ["Background", "Background colour picker"],
  ] as const) {
    await panel(page).getByRole("button", { name: row, exact: true }).click();
    const picker = page.getByRole("dialog", { name: dialog });
    await expect(picker).toBeVisible();
    const hex = picker.getByRole("textbox", { name: "Hex code" });
    await hex.fill(colour);
    await hex.press("Escape");
    await page.keyboard.press("Escape");
    await expect(picker).toBeHidden();
  }
  expect(await activeTool(page), "the pen is still in hand").toBe("freedraw");
}

const WIDE = 6;
const LONG = 60;

/**
 * A lock of hair, canvas pixels: down its left side from `left`, `top`, round the far end,
 * back up the right side and round the near end onto its start. A pointer event every two
 * and a half pixels.
 */
function lock(board: Board, left: number, top: number): Place[] {
  const half = WIDE / 2;
  const places: Place[] = [];
  for (let y = half; y <= LONG - half; y += 2.5) places.push({ x: left, y: top + y });
  for (let k = 1; k < 6; k += 1) {
    const a = (Math.PI * k) / 6;
    places.push({ x: left + half - half * Math.cos(a), y: top + LONG - half + half * Math.sin(a) });
  }
  for (let y = LONG - half; y >= half; y -= 2.5) places.push({ x: left + WIDE, y: top + y });
  for (let k = 1; k < 6; k += 1) {
    const a = (Math.PI * k) / 6;
    places.push({ x: left + half + half * Math.cos(a), y: top + half - half * Math.sin(a) });
  }
  places.push(places[0]!);
  return places.map((place) => ({ x: board.box.x + place.x, y: board.box.y + place.y }));
}

test("a narrow black loop drawn with the pen is black to its line, and paper past it", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const board = await openBoard(page);
  await pen(page, "000000");
  const top = OPEN_CANVAS.top + 130;
  const lefts = Array.from({ length: 8 }, (_, index) => OPEN_CANVAS.left + 60 + index * 40);
  for (const left of lefts) await drawn(page, lock(board, left, top));
  // Off the loops: the pen's own cursor is not ink.
  await page.mouse.move(
    board.box.x + OPEN_CANVAS.right - 20,
    board.box.y + OPEN_CANVAS.bottom - 20,
  );
  await nextFrame(page);

  const strokes = (await sceneElements(page)).filter((one) => one.type === "freedraw");
  expect(strokes).toHaveLength(lefts.length);
  for (const stroke of strokes) {
    expect(
      [stroke.strokeColor, stroke.backgroundColor, stroke.fillStyle, stroke.roughness],
      "a black loop, coloured black, at the pen's own Sloppiness",
    ).toEqual(["#000000", "#000000", "solid", 1]);
  }

  // The straight middle of each loop. Inside: from a pixel in from each line. Outside: a
  // strip a pixel and a half wide beside each line, a pixel clear of its middle.
  const [from, to] = [top + 10, top + LONG - 10];
  const paperInside: number[] = [];
  const inkOutside: number[] = [];
  for (const left of lefts) {
    const inside = await regionInk(page, {
      left: left + 1,
      right: left + 5,
      top: from,
      bottom: to,
    });
    const before = await regionInk(page, {
      left: left - 2.5,
      right: left - 1,
      top: from,
      bottom: to,
    });
    const after = await regionInk(page, {
      left: left + WIDE + 1,
      right: left + WIDE + 2.5,
      top: from,
      bottom: to,
    });
    paperInside.push(Math.round(1000 * (1 - inside)) / 10);
    inkOutside.push(Math.round(1000 * Math.max(before, after)) / 10);
  }
  // One assertion for both, so that a failure says all of what was on the canvas.
  expect(
    lefts.map((_, index) => paperInside[index]! < 1 && inkOutside[index]! < 1),
    `per cent of paper inside each loop's straight middle: ${paperInside.join(", ")}; ` +
      `per cent of colour in the strips beside its line: ${inkOutside.join(", ")}`,
  ).toEqual(lefts.map(() => true));
});
