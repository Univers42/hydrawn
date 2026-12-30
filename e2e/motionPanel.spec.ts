import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  clickElement,
  focusBoard,
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  type SceneElement,
  pickWay,
  way,
  wayChoice,
  wayRow,
} from "./board.ts";

/**
 * The Animate section's rows for what the engine added to playback
 * (`docs/reference/motion.md`): four more ways to arrive, and a motion a thing keeps once
 * it has. This is the panel only — that the rows are there, that each writes what it says
 * through the engine as one step, and that it reads back. What a motion looks like on the
 * canvas is `motion.spec.ts`'s, and the maths is `ci_motion.rs`'s.
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });

const FRAME = {
  ...rectangleElement("scene", 420, 200),
  type: "frame",
  width: 640,
  height: 320,
  name: "One",
} as SceneElement;

const box = (id: string, x: number, more: Partial<SceneElement> = {}): SceneElement =>
  ({
    ...rectangleElement(id, x, 300),
    width: 160,
    height: 120,
    backgroundColor: "#a5d8ff",
    frameId: "scene",
    ...more,
  }) as SceneElement;

const byId = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)!;

/** What is selected, in an order of its own: the engine's is a set's. */
const selected = async (page: Page) => (await selection(page)).sort();

/** What the document holds of an element's motion: the field itself, absent when unset. */
const motionOf = async (page: Page, id: string) => (await byId(page, id)).motion;

const hasMotionField = async (page: Page, id: string) => "motion" in (await byId(page, id));

/** How many lines a row's choices are laid on: the distinct tops of its buttons. */
async function linesOf(group: Locator): Promise<number> {
  const tops = await group
    .locator("button")
    .evaluateAll((buttons) =>
      buttons.map((button) => Math.round(button.getBoundingClientRect().y)),
    );
  return new Set(tops).size;
}

/** The labels that do not fit their button: a word cut off or spilling over its border. */
function overflowing(group: Locator): Promise<string[]> {
  return group
    .locator("button")
    .evaluateAll((buttons) =>
      buttons
        .filter((button) => button.scrollWidth > button.clientWidth)
        .map((button) => (button.textContent ?? "").trim()),
    );
}

test("the Moves rows set how an element moves, one step each, and Still takes it away", async ({
  page,
}) => {
  const board = await openBoard(page, "motion", { scene: [FRAME, box("a", 460)] });
  await clickElement(board, 1);

  const moves = wayRow(inspector(page), "How it moves");
  await expect(wayChoice(moves, "Still"), "what nothing set means").toHaveAttribute(
    "aria-checked",
    "true",
  );
  expect(await hasMotionField(page, "a"), "and nothing is stored for it").toBe(false);
  await expect(
    wayRow(inspector(page), "How fast it moves"),
    "a still thing has no pace",
  ).toHaveCount(0);
  await expect(wayRow(inspector(page), "How much it moves"), "nor an amount").toHaveCount(0);

  await wayChoice(moves, "Bob").click();
  await expect(wayChoice(moves, "Bob")).toHaveAttribute("aria-checked", "true");
  await expect(wayChoice(moves, "Still")).toHaveAttribute("aria-checked", "false");
  expect(await motionOf(page, "a"), "the defaults are not stored").toEqual([{ kind: "bob" }]);

  const pace = wayRow(inspector(page), "How fast it moves");
  const amount = wayRow(inspector(page), "How much it moves");
  await expect(wayChoice(pace, "Normal"), "the pace it has until one is set").toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(wayChoice(amount, "Normal")).toHaveAttribute("aria-checked", "true");

  await wayChoice(pace, "Fast").click();
  await expect(wayChoice(pace, "Fast")).toHaveAttribute("aria-checked", "true");
  expect(await motionOf(page, "a")).toEqual([{ kind: "bob", speed: "fast" }]);

  await wayChoice(amount, "Big").click();
  await expect(wayChoice(amount, "Big")).toHaveAttribute("aria-checked", "true");
  expect(await motionOf(page, "a")).toEqual([{ kind: "bob", speed: "fast", amount: "big" }]);
  await expect(
    inspector(page).getByRole("checkbox", { name: "The whole group moves as one" }),
    "one thing is no group",
  ).toHaveCount(0);

  await wayChoice(moves, "Still").click();
  await expect(wayChoice(moves, "Still")).toHaveAttribute("aria-checked", "true");
  expect(await hasMotionField(page, "a"), "Still is no motion: the field is gone").toBe(false);
  await expect(pace, "and its rows go with it").toHaveCount(0);

  // Each pick was one step: undone one at a time, in the order they were made.
  await focusBoard(board);
  const steps = [
    [{ kind: "bob", speed: "fast", amount: "big" }],
    [{ kind: "bob", speed: "fast" }],
    [{ kind: "bob" }],
    undefined,
  ];
  for (const step of steps) {
    await page.keyboard.press("Control+z");
    await expect.poll(() => motionOf(page, "a")).toEqual(step);
  }
});

test("Build is a way to enter, and twelve ways sit on four lines without the panel scrolling sideways", async ({
  page,
}) => {
  const board = await openBoard(page, "motion", { scene: [FRAME, box("a", 460)] });
  await clickElement(board, 1);

  const enter = wayRow(inspector(page), "How it enters");
  await expect(enter.getByRole("radio")).toHaveText([
    "Draw",
    "Fade",
    "Pop",
    "None",
    "Build",
    "Drop",
    "Slide",
    "Grow",
    "Scratch",
    "Cut in",
    "In pieces",
    "Uncover",
  ]);
  await wayChoice(enter, "Build").click();
  await expect(wayChoice(enter, "Build")).toHaveAttribute("aria-checked", "true");
  expect((await byId(page, "a")).enter).toEqual({ kind: "build" });

  // With every row the section has on show: a moving thing.
  const moves = wayRow(inspector(page), "How it moves");
  await wayChoice(moves, "Dance").click();
  expect(await linesOf(enter), "twelve entrances").toBe(4);
  expect(await linesOf(moves), "Still and twelve motions").toBe(4);
  expect(await overflowing(enter), "a word wider than its button").toEqual([]);
  expect(await overflowing(moves), "a word wider than its button").toEqual([]);
  const sideways = await inspector(page).evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  expect(sideways, "the panel scrolls sideways").toBeLessThanOrEqual(0);

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await byId(page, "a")).enter).toBeUndefined();
});

test("a row is reached and worked from the keyboard, and shows where the focus is", async ({
  page,
}) => {
  const board = await openBoard(page, "motion", { scene: [FRAME, box("a", 460)] });
  await clickElement(board, 1);

  // One stop a row, on the choice in force. From the row above, Tab comes in at Still.
  const moves = wayRow(inspector(page), "How it moves");
  const trail = inspector(page).getByRole("button", { name: "Place its joint" });
  await trail.focus();
  await page.keyboard.press("Tab");
  await expect(wayChoice(moves, "Still"), "the choice in force").toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(wayChoice(moves, "Sway"), "an arrow goes to the next choice").toBeFocused();
  const outline = await wayChoice(moves, "Sway").evaluate(
    (button) => getComputedStyle(button).outlineStyle,
  );
  expect(outline, "the focus is drawn").toBe("solid");
  await expect(wayChoice(moves, "Still"), "and it is not kept yet").toHaveAttribute(
    "aria-checked",
    "true",
  );

  await page.keyboard.press("Enter");
  await expect(wayChoice(moves, "Sway")).toHaveAttribute("aria-checked", "true");
  await expect(wayChoice(moves, "Sway"), "the focus stays where it was").toBeFocused();
  expect(await motionOf(page, "a")).toEqual([{ kind: "sway" }]);
  await page.keyboard.press("Tab");
  await expect(
    wayRow(inspector(page), "How fast it moves").getByRole("radio", { checked: true }),
  ).toBeFocused();
});

test("a whole group can move as one, and every member is told so", async ({ page }) => {
  const group = { groupIds: ["bird"] };
  const board = await openBoard(page, "motion", {
    scene: [FRAME, box("body", 460, group), box("wing", 680, group), box("rock", 900)],
  });
  await clickElement(board, 1);
  expect(await selected(page), "a click on a member holds the group").toEqual(["body", "wing"]);

  const asOne = inspector(page).getByRole("checkbox", { name: "The whole group moves as one" });
  await expect(asOne, "a still group has nothing to do as one").toHaveCount(0);

  await pickWay(inspector(page), "How it moves", "Bob");
  expect(await motionOf(page, "body")).toEqual([{ kind: "bob" }]);
  expect(await motionOf(page, "wing")).toEqual([{ kind: "bob" }]);
  await expect(asOne, "each by itself until it is said").not.toBeChecked();

  await asOne.check();
  await expect(asOne).toBeChecked();
  expect(await motionOf(page, "body")).toEqual([{ kind: "bob", together: true }]);
  expect(await motionOf(page, "wing")).toEqual([{ kind: "bob", together: true }]);
  expect(await hasMotionField(page, "rock"), "what is not in the group is not touched").toBe(false);

  await focusBoard(board);
  await page.keyboard.press("Control+z");
  await expect
    .poll(() => motionOf(page, "body"), "one step for all of it")
    .toEqual([{ kind: "bob" }]);
  expect(await motionOf(page, "wing")).toEqual([{ kind: "bob" }]);

  // Two things that move the same way and are no group: nothing to move as one.
  await clickElement(board, 3);
  await pickWay(inspector(page), "How it moves", "Bob");
  await clickElement(board, 1);
  await page.keyboard.down("Shift");
  await clickElement(board, 3);
  await page.keyboard.up("Shift");
  expect(await selected(page)).toEqual(["body", "rock", "wing"]);
  await expect(way(inspector(page), "How it moves", "Bob")).toHaveAttribute("aria-checked", "true");
  await expect(asOne, "a group and a loose thing are not one body").toHaveCount(0);
});

test("a selection that moves in more than one way presses nothing, and offers no pace", async ({
  page,
}) => {
  const board = await openBoard(page, "motion", {
    scene: [FRAME, box("a", 460, { motion: [{ kind: "spin" }] }), box("b", 680)],
  });
  await clickElement(board, 1);
  await page.keyboard.down("Shift");
  await clickElement(board, 2);
  await page.keyboard.up("Shift");
  expect(await selected(page)).toEqual(["a", "b"]);

  const moves = wayRow(inspector(page), "How it moves");
  await expect(
    moves.locator('[aria-checked="true"]'),
    "neither Still nor Spin is true",
  ).toHaveCount(0);
  await expect(wayRow(inspector(page), "How fast it moves")).toHaveCount(0);

  // Picking one says what all of it does now.
  await wayChoice(moves, "Pulse").click();
  expect(await motionOf(page, "a")).toEqual([{ kind: "pulse" }]);
  expect(await motionOf(page, "b")).toEqual([{ kind: "pulse" }]);
  await expect(wayRow(inspector(page), "How fast it moves")).toHaveCount(1);
});
