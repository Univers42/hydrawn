import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  camera,
  clickElement,
  focusBoard,
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  waitForCameraLanded,
  type Board,
  type SceneElement,
  type SelectHandle,
  pickWay,
  way,
  wayChoice,
  wayRow,
} from "./board.ts";
import { inFrench, nothingIsCutOff } from "./smallRig.ts";

/**
 * The Animate section's rows for a rig, and picking a place on the board for them
 * (`docs/reference/rig.md` › "The panel").
 *
 * This is what a person does with the panel and the mouse: that each row is there, writes
 * what it says through the engine as one step and reads it back; that a click the panel
 * asked for is the panel's and nobody else's; that the pose looked at is on the board.
 * What a rig looks like when it is played is `rig.spec.ts`'s, the maths `ci_rig.rs`'s, and
 * whose click it is, rule by rule, `canvasPick.test.ts`'s.
 */

type Box = { x: number; y: number; width: number; height: number };

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const rows = (page: Page, name: string) => inspector(page).getByRole("group", { name });
const pick = (group: Locator, name: string) => group.getByRole("button", { name, exact: true });
const button = (page: Page, name: string) =>
  inspector(page).getByRole("button", { name, exact: true });
const act = (page: Page, number: number) => rows(page, `Gesture ${number}`);
/** The bar over the board while the next click is the panel's. */
const hint = (page: Page) => page.locator(".pick-hint");

const SCENE = { x: 420, y: 170, width: 700, height: 460 };

const FRAME = {
  ...rectangleElement("scene", SCENE.x, SCENE.y),
  type: "frame",
  width: SCENE.width,
  height: SCENE.height,
  name: "One",
} as SceneElement;

/** A blue box in the scene, there from its first moment. */
const box = (id: string, at: Box, more: Partial<SceneElement> = {}): SceneElement =>
  ({
    ...rectangleElement(id, at.x, at.y),
    ...at,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: "scene",
    enter: { kind: "none" },
    ...more,
  }) as SceneElement;

const BODY = box("body", { x: 520, y: 300, width: 140, height: 180 });
/** An arm drawn as a box, its left end over the body. */
const ARM = { x: 640, y: 340, width: 200, height: 24 };
const arm = (more: Partial<SceneElement> = {}) =>
  box("arm", ARM, { backgroundColor: "#ffec99", ...more });
/** The same arm with its shoulder on the body. */
const pinnedArm = (more: Partial<SceneElement> = {}) =>
  arm({ joint: { x: 10, y: 12, to: "body" }, ...more });

/** A freehand stroke from (`x`, `y`) through `points`. */
const stroke = (id: string, x: number, y: number, points: [number, number][]): SceneElement =>
  ({
    ...rectangleElement(id, x, y),
    type: "freedraw",
    width: Math.max(...points.map(([px]) => px)),
    height: Math.max(...points.map(([, py]) => py)),
    strokeWidth: 4,
    points,
    frameId: "scene",
    enter: { kind: "none" },
  }) as SceneElement;

/** A straight line of two points: its far end is the one place a pointing can mean. */
const line = (id: string, x: number, y: number, length: number, more: Partial<SceneElement>) =>
  ({
    ...rectangleElement(id, x, y),
    type: "line",
    width: length,
    height: 0,
    points: [
      [0, 0],
      [length, 0],
    ],
    frameId: "scene",
    enter: { kind: "none" },
    ...more,
  }) as SceneElement;

const byId = async (page: Page, id: string) =>
  (await sceneElements(page)).find((element) => element.id === id)!;

const select = (page: Page, ids: string[]) =>
  page.evaluate((chosen) => (window.__drawEngine as unknown as SelectHandle).select(chosen), ids);

/** Where a place on the board is on the page, wherever the camera is. */
async function onPage(board: Board, x: number, y: number): Promise<{ x: number; y: number }> {
  const view = await camera(board.page);
  return { x: board.box.x + x * view.scale + view.x, y: board.box.y + y * view.scale + view.y };
}

async function clickBoard(board: Board, x: number, y: number, more = {}): Promise<void> {
  const at = await onPage(board, x, y);
  await board.page.mouse.click(at.x, at.y, more);
}

/** The cursor the chrome asks for over the board. */
const cursor = (page: Page) =>
  page.locator(".draw-chrome").evaluate((chrome) => (chrome as HTMLElement).style.cursor);

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** The pixels of a region of the canvas, one number each. */
async function picture(page: Page, region: Box): Promise<number[]> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    return Array.from(new Uint32Array(image.data.buffer));
  }, region);
}

const differing = (one: number[], other: number[]) =>
  one.reduce((count, pixel, index) => count + (pixel === other[index] ? 0 : 1), 0);

/** Types into a number field and commits it, as Enter does. */
async function type(field: Locator, value: string): Promise<void> {
  await field.fill(value);
  await field.press("Enter");
}

/** The whole document, as it would be saved. */
const exported = (page: Page) => page.evaluate(() => window.__drawEngine!.exportJson());

async function undo(board: Board): Promise<void> {
  await focusBoard(board);
  await board.page.keyboard.press("Control+z");
}

test("a joint is placed by a click that does nothing else, and its row says and sets the rest", async ({
  page,
}) => {
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, arm()] });
  await clickElement(board, 2);
  expect(await selection(page)).toEqual(["arm"]);

  const place = button(page, "Choose it");
  await expect(place).toHaveAttribute("aria-pressed", "false");
  await expect(hint(page), "nothing is asked of the board yet").toHaveCount(0);

  await place.click();
  await expect(place, "the button that is waiting is pressed").toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(hint(page)).toHaveText("Click where it turns — Esc to cancel");
  await expect(hint(page)).toHaveAttribute("role", "status");
  const over = await onPage(board, 700, 352);
  await page.mouse.move(over.x, over.y);
  await painted(page);
  expect(await cursor(page), "over the arm, where a move cursor would be").toBe("crosshair");

  // Pressed on the arm, dragged along it, let go over the body: a drag for any tool. The
  // joint goes where it was let go, and the arm goes nowhere.
  await page.mouse.down();
  const shoulder = await onPage(board, 650, 352);
  await page.mouse.move(shoulder.x, shoulder.y, { steps: 4 });
  await page.mouse.up();
  await expect
    .poll(async () => (await byId(page, "arm")).joint)
    .toEqual({
      x: 10,
      y: 12,
      to: "body",
    });
  const moved = await byId(page, "arm");
  expect([moved.x, moved.y], "the click did not drag it").toEqual([ARM.x, ARM.y]);
  expect(await selection(page), "nor select the body under it").toEqual(["arm"]);
  expect((await sceneElements(page)).length, "nor draw anything").toBe(3);
  await expect(hint(page), "one click, and it is over").toHaveCount(0);
  expect(await cursor(page)).not.toBe("crosshair");

  const joint = rows(page, "Where it turns");
  await expect(joint).toContainText(
    "It turns about its own point, attached to the rectangle under it.",
  );
  await expect(pick(joint, "Move it")).toBeVisible();

  // Trails behind: only for what is pinned, in the engine's milliseconds.
  const trails = rows(page, "How far it trails behind");
  await expect(pick(trails, "Not at all")).toHaveAttribute("aria-pressed", "true");
  await pick(trails, "A little").click();
  await expect(pick(trails, "A little")).toHaveAttribute("aria-pressed", "true");
  expect((await byId(page, "arm")).joint).toEqual({ x: 10, y: 12, to: "body", loose: 120 });
  await pick(trails, "A lot").click();
  expect((await byId(page, "arm")).joint?.loose).toBe(260);

  await pick(joint, "Detach").click();
  expect((await byId(page, "arm")).joint, "the joint stays, pinned to nothing").toEqual({
    x: 10,
    y: 12,
  });
  await expect(joint).toContainText("It turns about its own point.");
  await expect(trails, "nothing to trail behind").toHaveCount(0);
  await expect(pick(joint, "Detach")).toHaveCount(0);

  // Attach it to…: the next click says to what, and the joint stays where it is.
  await pick(joint, "Attach it to…").click();
  await expect(hint(page)).toHaveText("Click what to attach it to — Esc to cancel");
  await clickBoard(board, 1000, 560);
  await expect(
    page.getByText("There is nothing there to attach it to."),
    "on bare paper",
  ).toBeVisible();
  await expect(hint(page)).toHaveCount(0);
  expect((await byId(page, "arm")).joint).toEqual({ x: 10, y: 12 });
  await pick(joint, "Attach it to…").click();
  await clickBoard(board, 560, 440);
  await expect
    .poll(async () => (await byId(page, "arm")).joint)
    .toEqual({
      x: 10,
      y: 12,
      to: "body",
    });
  expect(await selection(page)).toEqual(["arm"]);

  await button(page, "Remove where it turns").click();
  expect("joint" in (await byId(page, "arm")), "no joint is no field").toBe(false);
  await expect(button(page, "Choose it")).toBeVisible();

  // Each was one step.
  const steps = [
    { x: 10, y: 12, to: "body" },
    { x: 10, y: 12 },
    { x: 10, y: 12, to: "body", loose: 260 },
    { x: 10, y: 12, to: "body", loose: 120 },
    { x: 10, y: 12, to: "body" },
    undefined,
  ];
  for (const step of steps) {
    await undo(board);
    await expect.poll(async () => (await byId(page, "arm")).joint).toEqual(step);
  }
});

test("picking is left by Escape, the button again, a right-click or another selection, with nothing done", async ({
  page,
}) => {
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, arm()] });
  await clickElement(board, 2);
  const place = button(page, "Choose it");
  const untouched = async (why: string) => {
    await expect(hint(page), why).toHaveCount(0);
    await expect(place, why).toHaveAttribute("aria-pressed", "false");
    expect("joint" in (await byId(page, "arm")), `${why}: no joint`).toBe(false);
  };

  // Escape, with the keys on the board as a mouse press on the button leaves them: the
  // engine's own Escape would drop the selection, and the row with it.
  await place.click();
  await expect(hint(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await untouched("Escape");
  expect(await selection(page), "Escape left the picking, not the selection").toEqual(["arm"]);

  // From the keyboard: the button holds the focus, starts it, and gets the focus back.
  await place.focus();
  await page.keyboard.press("Enter");
  await expect(hint(page)).toBeVisible();
  // A press of the wheel on the board is the board's own — it pans — and takes the keys
  // there, as any press on it does. The picking is still on.
  //
  // A pan, and not a click: on Linux a middle *click* pastes the primary selection, which
  // is whatever text an earlier spec left selected — a text lands on the board, it is
  // selected, and a picking ends when the selection changes. (Run with the rest of the
  // suite this step failed, and passed alone.) A pan that moves drops that paste
  // (`engine/src/host/pointerInput.ts`), as it does for a person.
  const over = await onPage(board, 900, 560);
  await page.mouse.move(over.x, over.y);
  await page.mouse.down({ button: "middle" });
  await page.mouse.move(over.x + 8, over.y + 6, { steps: 2 });
  await page.mouse.up({ button: "middle" });
  expect((await sceneElements(page)).length, "the pan pasted nothing").toBe(3);
  await expect(place, "the keys went to the board").not.toBeFocused();
  await expect(hint(page), "a press that is not the primary button picks nothing").toBeVisible();
  await page.keyboard.press("Escape");
  await untouched("Escape from the button");
  await expect(place, "the focus is back on the button that started it").toBeFocused();
  expect(await selection(page)).toEqual(["arm"]);

  // The button again.
  await place.click();
  await expect(hint(page)).toBeVisible();
  await place.click();
  await untouched("a second press");

  // A right-click: over, no menu, and what it was on is not selected.
  await place.click();
  await clickBoard(board, 560, 440, { button: "right" });
  await untouched("a right-click");
  await expect(page.getByRole("menu"), "no menu opened").toHaveCount(0);
  expect(await selection(page), "the body under it was not selected").toEqual(["arm"]);
  // And the next right-click is the board's own again.
  await clickBoard(board, 560, 440, { button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");

  // Another selection.
  await select(page, ["arm"]);
  await place.click();
  await expect(hint(page)).toBeVisible();
  await select(page, ["body"]);
  await expect(hint(page), "another selection").toHaveCount(0);
  await clickBoard(board, 740, 340);
  expect(await selection(page), "the click after is an ordinary click: it selects").toEqual([
    "arm",
  ]);
  const all = await sceneElements(page);
  expect(
    all.filter((element) => "joint" in element),
    "and no joint was ever placed",
  ).toEqual([]);
});

test("a click on a stroke cuts it there and the picking goes on down it, joint after joint", async ({
  page,
}) => {
  // Drawn from the body outwards, 240 long.
  const points = Array.from(
    { length: 31 },
    (_, index) => [index * 8, Math.round(Math.sin(index / 6) * 10)] as [number, number],
  );
  const board = await openBoard(page, "rig-panel", {
    scene: [FRAME, BODY, stroke("arm", 655, 340, points)],
  });
  await select(page, ["arm"]);
  const strokes = async () =>
    (await sceneElements(page)).filter((element) => element.type === "freedraw");

  await button(page, "Choose it").click();
  // The elbow: a third of the way along, on the line.
  await clickBoard(board, 735, 350);
  await expect.poll(async () => (await strokes()).length, "cut in two").toBe(2);
  await expect(hint(page), "and still picking, for the far piece").toHaveText(
    "Cut there. Click the next place it turns — Esc to finish",
  );
  const [root, far] = await strokes();
  expect(root!.id).toBe("arm");
  expect(far!.joint?.to, "the far piece is pinned to the near one").toBe("arm");
  expect(root!.joint?.to, "and the near one to the body its end is on").toBe("body");
  expect(await selection(page), "the far piece is what is selected now").toEqual([far!.id]);
  // The row is the far piece's, whose joint is placed: what the board waits for now is
  // the next one along it.
  await expect(button(page, "Add another along it…")).toHaveAttribute("aria-pressed", "true");
  await expect(button(page, "Move it")).toHaveAttribute("aria-pressed", "false");

  // The wrist, by two quick clicks on the same place — a double-click. The first cuts;
  // the second is on the new piece's own end, cuts nothing, and ends the picking. The
  // board would answer a double-click by starting a text there.
  const wrist = await onPage(board, 815, 338);
  await page.mouse.dblclick(wrist.x, wrist.y);
  await expect.poll(async () => (await strokes()).length, "cut again").toBe(3);
  await expect(hint(page), "a click that cuts nothing is the last").toHaveCount(0);
  const [, forearm, hand] = await strokes();
  expect(forearm!.id).toBe(far!.id);
  expect(hand!.joint?.to, "the hand on the forearm").toBe(forearm!.id);
  expect(forearm!.joint?.to, "the forearm still on the arm").toBe("arm");
  expect(await selection(page)).toEqual([hand!.id]);
  await painted(page);
  await expect(
    page.getByRole("textbox", { name: "Text editor" }),
    "the double-click opened no text",
  ).toHaveCount(0);
  expect((await sceneElements(page)).map((element) => element.type)).toEqual([
    "frame",
    "rectangle",
    "freedraw",
    "freedraw",
    "freedraw",
  ]);

  // Two steps to draw it back, one a cut: the click that cut nothing changed nothing.
  await undo(board);
  await expect.poll(async () => (await strokes()).length).toBe(2);
  await undo(board);
  await expect.poll(async () => (await strokes()).length).toBe(1);
});

test("a joint on a stroke's end goes on along it, and a click that misses the line moves nothing", async ({
  page,
}) => {
  const points = Array.from(
    { length: 31 },
    (_, index) => [index * 8, Math.round(Math.sin(index / 6) * 10)] as [number, number],
  );
  const board = await openBoard(page, "rig-panel", {
    scene: [FRAME, BODY, stroke("arm", 655, 340, points)],
  });
  const strokes = async () =>
    (await sceneElements(page)).filter((element) => element.type === "freedraw");
  const along = button(page, "Add another along it…");
  const cutHint = "Another along its line cuts it there";

  // A box is never cut: nothing speaks of one.
  await select(page, ["body"]);
  await expect(inspector(page)).toContainText("Click where it turns: a shoulder, a hip, a hinge.");
  await expect(inspector(page)).not.toContainText("cut");

  // A stroke is, and the line under the row says so before there is a joint.
  await select(page, ["arm"]);
  await expect(inspector(page)).toContainText(
    "Click where it turns: a shoulder, a hip, a hinge. Click on its line to cut it there.",
  );
  await expect(along, "nothing to go along from yet").toHaveCount(0);

  // The shoulder first, as a person does: eight pixels off the end of the stroke.
  await button(page, "Choose it").click();
  await clickBoard(board, 661, 345);
  await expect
    .poll(async () => (await byId(page, "arm")).joint)
    .toEqual({ x: 0, y: 0, to: "body" });
  await expect(hint(page), "on its end: the picking goes on, for the joints along it").toHaveText(
    "It turns at that end. Click the next place it turns — Esc to finish",
  );
  await expect(along).toHaveAttribute("aria-pressed", "true");
  await expect(inspector(page)).toContainText(cutHint);
  expect((await strokes()).length, "nothing is cut by a joint on an end").toBe(1);

  // The elbow, on the line.
  await clickBoard(board, 735, 350);
  await expect.poll(async () => (await strokes()).length, "cut at the elbow").toBe(2);
  await expect(hint(page)).toHaveText("Cut there. Click the next place it turns — Esc to finish");
  const cut = await strokes();
  const far = cut[1]!;
  expect(far.joint?.to).toBe("arm");

  // Done, by a click on the paper — or on the body, which a joint would be pinned to.
  // It is the last, and it moves nothing: the elbow is where it was cut.
  await clickBoard(board, 560, 440);
  await expect(hint(page)).toHaveCount(0);
  expect(await strokes(), "the click that ended it changed nothing").toEqual(cut);
  expect(await selection(page), "nor selected what it was on").toEqual([far.id]);
  await expect(page.getByText(/cannot|nothing was cut/), "and is no mistake").toHaveCount(0);

  // Later, the wrist: the far piece has its joint, and the button is how.
  await expect(along).toHaveAttribute("aria-pressed", "false");
  await along.click();
  await expect(hint(page)).toHaveText("Click on its line, where it turns next — Esc to cancel");
  await expect(along).toHaveAttribute("aria-pressed", "true");
  // Off the line: said, and nothing done. "Move it" would have put the elbow there.
  await clickBoard(board, 1000, 560);
  await expect(
    page.getByText("That is not on its line, away from both ends: nothing was cut."),
  ).toBeVisible();
  await expect(hint(page)).toHaveCount(0);
  expect(await strokes()).toEqual(cut);
  // On it: cut, and on along the hand.
  await along.click();
  await clickBoard(board, 815, 338);
  await expect.poll(async () => (await strokes()).length, "cut at the wrist").toBe(3);
  const [, forearm, hand] = await strokes();
  // Where a joint is on the board: a piece cut again has a box of its own to count from.
  const onBoard = (piece: SceneElement) => [piece.x + piece.joint!.x, piece.y + piece.joint!.y];
  expect(onBoard(forearm!), "the elbow has not moved").toEqual(onBoard(far));
  expect(forearm!.joint?.to).toBe("arm");
  expect(hand!.joint?.to).toBe(far.id);
  await expect(hint(page)).toHaveText("Cut there. Click the next place it turns — Esc to finish");
  // The button that is waiting lets go of it.
  await along.click();
  await expect(hint(page)).toHaveCount(0);

  // Three steps: the shoulder and two cuts. No miss was one.
  await undo(board);
  await expect.poll(async () => (await strokes()).length).toBe(2);
  await undo(board);
  await expect.poll(async () => (await strokes()).length).toBe(1);
  expect((await byId(page, "arm")).joint, "the shoulder is still there").toEqual({
    x: 0,
    y: 0,
    to: "body",
  });
  await undo(board);
  await expect.poll(async () => "joint" in (await byId(page, "arm"))).toBe(false);
});

test("an act's rows write each field as one step and read it back", async ({ page }) => {
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, pinnedArm()] });
  await select(page, ["arm"]);
  const actsOf = async () => (await byId(page, "arm")).acts;

  await expect(act(page, 1)).toHaveCount(0);
  await button(page, "+ Add a gesture").click();
  expect(await actsOf(), "an act with nothing set").toEqual([{ at: 0 }]);
  const first = act(page, 1);
  const head = first.getByRole("button", { name: /^After/ });
  await expect(head, "the new act is the one open").toHaveAttribute("aria-expanded", "true");
  await expect(head).toHaveText("After 0 s: as it was drawn");

  await type(first.getByLabel("After, in seconds"), "1.2");
  expect(await actsOf()).toEqual([{ at: 1200 }]);
  await type(first.getByLabel("Over, in seconds"), "0.8");
  expect(await actsOf()).toEqual([{ at: 1200, over: 800 }]);
  await type(first.getByLabel("Turn, in degrees"), "40");
  expect(await actsOf()).toEqual([{ at: 1200, over: 800, turn: 40 }]);
  await expect(head).toHaveText("After 1.2 s: turns 40°");

  // The slider, from the keyboard: a notch is a degree.
  const slider = first.getByRole("slider", { name: "Turn" });
  await expect(slider).toHaveValue("40");
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await actsOf())?.[0]?.turn).toBe(41);
  await expect(first.getByLabel("Turn, in degrees"), "the number follows").toHaveValue("41");

  await type(first.getByLabel("Move across"), "10");
  await type(first.getByLabel("Move down"), "-5");
  await type(first.getByLabel("Size, in per cent"), "150");
  await pick(first.getByRole("group", { name: "Whether it is seen" }), "Hidden").click();
  await first.getByRole("checkbox", { name: "With a bounce" }).check();
  const whole = {
    at: 1200,
    over: 800,
    turn: 41,
    dx: 10,
    dy: -5,
    scale: 1.5,
    seen: false,
    ease: "bounce",
  };
  expect(await actsOf()).toEqual([whole]);
  await expect(head).toHaveText("After 1.2 s: turns 41°, moves, 150% size, hides");

  // Read back through undo: the panel follows the document.
  await undo(board);
  await expect.poll(async () => (await actsOf())?.[0]?.ease).toBeUndefined();
  await select(page, ["arm"]);
  await expect(first.getByRole("checkbox", { name: "With a bounce" })).not.toBeChecked();
  await first.getByRole("checkbox", { name: "With a bounce" }).check();
  expect(await actsOf()).toEqual([whole]);

  // What is not a number writes nothing and the field says again what is held; what is
  // out of range is held to it.
  const after = first.getByLabel("After, in seconds");
  await type(after, "");
  await expect(after).toHaveValue("1.2");
  expect(await actsOf()).toEqual([whole]);
  const turn = first.getByLabel("Turn, in degrees");
  await type(turn, "5000");
  await expect(turn).toHaveValue("1440");
  await expect(slider, "the thumb at its end").toHaveValue("180");
  await type(turn, "9000");
  await expect(turn, "held again, where it already was").toHaveValue("1440");
  expect((await actsOf())?.[0]?.turn).toBe(1440);

  // Again and again.
  const again = inspector(page).getByRole("checkbox", { name: "Again and again, every" });
  const every = inspector(page).getByLabel("How often it starts over, in seconds");
  await expect(again).not.toBeChecked();
  await expect(every).toBeDisabled();
  await again.check();
  expect((await byId(page, "arm")).actsEvery, "a breath after the act is done").toBe(2600);
  await expect(every).toHaveValue("2.6");
  await type(every, "4");
  expect((await byId(page, "arm")).actsEvery).toBe(4000);
  await again.uncheck();
  expect("actsEvery" in (await byId(page, "arm"))).toBe(false);

  await button(page, "Remove gesture 1").click();
  expect("acts" in (await byId(page, "arm")), "no act is no field").toBe(false);
  await expect(act(page, 1)).toHaveCount(0);
});

test("the pose looked at goes with the rows: the panel hidden from under the pointer, the board is the drawing again", async ({
  page,
}) => {
  await openBoard(page, "rig-panel", {
    scene: [FRAME, BODY, pinnedArm({ acts: [{ at: 0, turn: -90 }] })],
  });
  await select(page, ["arm"]);
  const above = { x: 630, y: 180, width: 60, height: 140 };
  const rest = await picture(page, above);
  const first = act(page, 1);
  await first.getByRole("button", { name: /^After/ }).hover();
  await expect(first).toHaveClass(/shown/);
  expect(differing(rest, await picture(page, above)), "the pose").toBeGreaterThan(1500);

  // Zen mode takes the panel away where it stands. The pointer has not left the rows and
  // no focus has: nothing tells them the looking is over but their going.
  await page.keyboard.press("Alt+z");
  await expect(inspector(page)).toHaveCount(0);
  expect(await selection(page), "still selected").toEqual(["arm"]);
  expect(differing(rest, await picture(page, above)), "at rest again").toBe(0);
});

test("the act looked at is shown on the board, a slider dragged shows what it would be, and neither writes", async ({
  page,
}) => {
  const board = await openBoard(page, "rig-panel", {
    scene: [FRAME, BODY, pinnedArm({ acts: [{ at: 0, turn: -90 }] })],
  });
  await select(page, ["arm"]);
  // Above the shoulder: paper at rest, the arm when it has risen a quarter turn.
  const above = { x: 630, y: 180, width: 60, height: 140 };
  const rest = await picture(page, above);
  // Up and to the right of it: where the arm is a third of the way up.
  const beside = { x: 740, y: 240, width: 60, height: 60 };
  const atRest = await picture(page, beside);
  const first = act(page, 1);
  const head = first.getByRole("button", { name: /^After/ });
  await expect(first, "nothing is shown until it is looked at").not.toHaveClass(/shown/);
  const drawn = await exported(page);

  await head.hover();
  await expect(first).toHaveClass(/shown/);
  const risen = await picture(page, above);
  expect(differing(rest, risen), "the pose: the arm stands up").toBeGreaterThan(1500);
  expect(await exported(page), "and nothing was written: the document is as it was").toBe(drawn);

  // A value tried on the slider: shown, and written nowhere until it is let go.
  const slider = first.getByRole("slider", { name: "Turn" });
  const drag = (value: string, event: string) =>
    slider.evaluate(
      (input, [to, kind]) => {
        (input as HTMLInputElement).value = to!;
        input.dispatchEvent(new Event(kind!, { bubbles: true }));
      },
      [value, event],
    );
  await drag("-20", "input");
  const tried = await picture(page, above);
  expect(differing(risen, tried), "the arm is where the thumb has it").toBeGreaterThan(1500);
  expect((await byId(page, "arm")).acts, "not written while it is dragged").toEqual([
    { at: 0, turn: -90 },
  ]);
  await drag("-30", "input");
  const letGo = await picture(page, beside);
  await drag("-30", "change");
  expect((await byId(page, "arm")).acts, "written once, on letting go").toEqual([
    { at: 0, turn: -30 },
  ]);
  // Writing ends a pose in the engine: it is shown again, as the act now is.
  await expect(first).toHaveClass(/shown/);
  expect(differing(atRest, letGo), "a third of the way up").toBeGreaterThan(300);
  expect(differing(letGo, await picture(page, beside)), "still shown, where it was let go").toBe(0);

  // The pointer back on the board: the picture is as it was drawn.
  const away = await onPage(board, 1000, 580);
  await page.mouse.move(away.x, away.y);
  await expect(first).not.toHaveClass(/shown/);
  expect(differing(rest, await picture(page, above)), "at rest again").toBe(0);
  expect(differing(atRest, await picture(page, beside)), "at rest again, there too").toBe(0);

  // One step for the whole drag.
  await undo(board);
  await expect.poll(async () => (await byId(page, "arm")).acts).toEqual([{ at: 0, turn: -90 }]);
});

test("an act moved in time is followed to its new place, and the keys are the board's again", async ({
  page,
}) => {
  await openBoard(page, "rig-panel", {
    scene: [
      FRAME,
      BODY,
      pinnedArm({
        acts: [
          { at: 0, turn: 10 },
          { at: 1000, turn: 20 },
        ],
      }),
    ],
  });
  await select(page, ["arm"]);
  const open = (number: number) => act(page, number).getByRole("button", { name: /^After/ });
  await expect(open(1), "the first is open, and only the first").toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await expect(open(2)).toHaveAttribute("aria-expanded", "false");
  await expect(act(page, 2).getByLabel("After, in seconds"), "one open at a time").toHaveCount(0);

  await type(act(page, 1).getByLabel("After, in seconds"), "2");
  expect((await byId(page, "arm")).acts, "in the order they happen").toEqual([
    { at: 1000, turn: 20 },
    { at: 2000, turn: 10 },
  ]);
  await expect(open(2), "the act's rows went with it").toHaveAttribute("aria-expanded", "true");
  await expect(open(2)).toHaveText("After 2 s: turns 10°");
  await expect(open(1)).toHaveAttribute("aria-expanded", "false");
  const after = act(page, 2).getByLabel("After, in seconds");
  await expect(after).toHaveValue("2");
  // Re-pinned 2026-12-30: Enter in a field gives the keys to the board, as the oracle's
  // number fields do (`Stats/DragInput.tsx@1118751f:372-380`), and no longer leaves them
  // with the act's.
  await expect(after, "Enter left the field").not.toBeFocused();
  await expect(page.getByRole("application"), "for the board").toBeFocused();
  await after.focus();
  await expect(act(page, 2), "and the pose on the board is that act's").toHaveClass(/shown/);
  await expect(act(page, 1)).not.toHaveClass(/shown/);

  // Left by Tab: the field after it went with the rows that closed, and the focus is
  // kept with the act all the same, not dropped on the page.
  await after.fill("0.5");
  await page.keyboard.press("Tab");
  expect((await byId(page, "arm")).acts?.map((each) => each.at)).toEqual([500, 1000]);
  await expect(open(1)).toHaveAttribute("aria-expanded", "true");
  await expect(act(page, 1).getByLabel("After, in seconds"), "Tab did not lose it").toBeFocused();
  await type(act(page, 1).getByLabel("After, in seconds"), "2");
  await expect(open(2)).toHaveAttribute("aria-expanded", "true");

  // A header folds and unfolds; another's opens in its place.
  await open(1).click();
  await expect(open(1)).toHaveAttribute("aria-expanded", "true");
  await expect(open(2)).toHaveAttribute("aria-expanded", "false");
  await open(1).click();
  await expect(open(1), "pressed again, it folds").toHaveAttribute("aria-expanded", "false");
});

test("Point it at… turns an act to a click, and Reach for… bends both parts of a limb to one", async ({
  page,
}) => {
  // A shoulder on the body at (700, 400), an elbow at (800, 400), a hand at (900, 400).
  const board = await openBoard(page, "rig-panel", {
    scene: [
      FRAME,
      box("body", { x: 560, y: 340, width: 140, height: 120 }),
      line("upper", 700, 400, 100, { joint: { x: 0, y: 0, to: "body" } }),
      line("fore", 800, 400, 100, { joint: { x: 0, y: 0, to: "upper" } }),
    ],
  });
  const turnOf = async (id: string) => (await byId(page, id)).acts?.[0]?.turn ?? 0;

  await select(page, ["fore"]);
  // Over the elbow: paper as it is drawn, the forearm once it points up.
  const over = { x: 790, y: 310, width: 20, height: 70 };
  const flat = await picture(page, over);
  await button(page, "+ Add a gesture").click();
  const point = pick(act(page, 1), "Point it at…");
  await point.click();
  await expect(point).toHaveAttribute("aria-pressed", "true");
  await expect(hint(page)).toHaveText("Click where it points — Esc to cancel");
  await expect(act(page, 1), "its pose is held for the pointing").toHaveClass(/shown/);
  // Straight above the elbow: a quarter turn against the clock.
  await clickBoard(board, 800, 300);
  await expect.poll(() => turnOf("fore")).toBeCloseTo(-90, 0);
  await expect(hint(page)).toHaveCount(0);
  expect(await selection(page), "the click selected nothing").toEqual(["fore"]);
  await expect(act(page, 1)).toHaveClass(/shown/);
  expect(
    differing(flat, await picture(page, over)),
    "and it is shown where it now points: up, over the elbow",
  ).toBeGreaterThan(100);
  await expect(act(page, 1).getByLabel("Turn, in degrees")).toHaveValue("-90");

  // Reach: offered because what it is pinned to has a joint of its own.
  const reach = pick(act(page, 1), "Reach for…");
  await reach.click();
  await expect(hint(page)).toHaveText("Click what it reaches for — Esc to cancel");
  const target = { x: 780, y: 320 };
  await clickBoard(board, target.x, target.y);
  await expect.poll(() => turnOf("upper"), "the upper arm was given an act too").not.toBe(0);
  const [upper, fore] = [await turnOf("upper"), await turnOf("fore")];
  // Where the hand is with those two turns: the forearm about the elbow, then both about
  // the shoulder. Clockwise is positive, and down is.
  const turned = (p: [number, number], about: [number, number], degrees: number) => {
    const [dx, dy] = [p[0] - about[0], p[1] - about[1]];
    const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
    return [about[0] + dx * cos - dy * sin, about[1] + dx * sin + dy * cos] as [number, number];
  };
  const hand = turned(turned([900, 400], [800, 400], fore), [700, 400], upper);
  expect(
    Math.hypot(hand[0] - target.x, hand[1] - target.y),
    "the hand is on the click",
  ).toBeLessThan(1.5);
  expect((await byId(page, "upper")).acts?.[0]?.at, "at the same moment").toBe(0);

  // The upper arm is pinned to a body with no joint: it can be pointed, and not reached.
  await select(page, ["upper"]);
  await expect(pick(act(page, 1), "Point it at…")).toBeVisible();
  await expect(pick(act(page, 1), "Reach for…")).toHaveCount(0);

  // The reach was one step, for both parts.
  await undo(board);
  await expect.poll(() => turnOf("fore")).toBeCloseTo(-90, 0);
  expect("acts" in (await byId(page, "upper"))).toBe(false);
});

test("a line's swing says whether it bends and a box's is not asked, and any motion can wait until the thing is going somewhere", async ({
  page,
}) => {
  // Two strokes of four points — a swing can bend them along their length — and a box,
  // which nothing bends. Whether there is a row to show is the engine's answer.
  const tail = (id: string, x: number, more: Partial<SceneElement>) => ({
    ...stroke(id, x, 480, [
      [0, 0],
      [14, 30],
      [4, 60],
      [18, 90],
    ]),
    ...more,
  });
  const board = await openBoard(page, "rig-panel", {
    scene: [
      FRAME,
      BODY,
      tail("tail", 700, { motion: [{ kind: "swing" }] }),
      tail("scarf", 800, { motion: [{ kind: "swing" }] }),
      arm({ motion: [{ kind: "swing" }] }),
    ],
  });
  const motionOf = async (id: string) => (await byId(page, id)).motion;
  const pressed = (group: Locator) => group.locator('[aria-pressed="true"]');
  const bends = rows(page, "How it bends");
  const going = (group: string) =>
    rows(page, group).getByRole("checkbox", { name: "Only while it is going somewhere" });

  // A stroke: it bends along its length until it is told not to.
  await select(page, ["tail"]);
  await expect(pressed(bends)).toHaveText("Along its length");
  await expect(bends.getByRole("button")).toHaveText(["Along its length", "Not at all"]);
  await pick(bends, "Not at all").click();
  expect(await motionOf("tail")).toEqual([{ kind: "swing", stiff: true }]);
  await expect(pressed(bends)).toHaveText("Not at all");
  // One step, and the row follows it back.
  await undo(board);
  await expect.poll(() => motionOf("tail")).toEqual([{ kind: "swing" }]);
  await select(page, ["tail"]);
  await expect(pressed(bends)).toHaveText("Along its length");

  // It is one thing of the motion: another row leaves it, and it leaves the others.
  await pick(bends, "Not at all").click();
  await pickWay(inspector(page), "pace", "fast");
  expect(await motionOf("tail")).toEqual([{ kind: "swing", speed: "fast", stiff: true }]);
  // A bob bends nothing, so there is nothing to ask; a swing again, and it is as it was.
  await pickWay(inspector(page), "moves", "bob");
  await expect(bends, "a bob has no line to bend").toHaveCount(0);
  await pickWay(inspector(page), "moves", "swing");
  await expect(pressed(bends)).toHaveText("Not at all");
  await pick(bends, "Along its length").click();
  expect(await motionOf("tail"), "bending is not stored").toEqual([
    { kind: "swing", speed: "fast" },
  ]);

  // Only while it is going somewhere: a box on every motion, the second's its own.
  await expect(going("What it keeps doing")).not.toBeChecked();
  await going("What it keeps doing").check();
  expect(await motionOf("tail")).toEqual([{ kind: "swing", speed: "fast", going: true }]);
  await button(page, "+ It also…").click();
  await wayChoice(wayRow(inspector(page), "alsoMoves"), "flap").click();
  await expect(going("What it also keeps doing"), "the second motion's own").not.toBeChecked();
  await expect(pressed(rows(page, "How it also bends"))).toHaveText("Along its length");
  await pick(rows(page, "How it also bends"), "Not at all").click();
  await going("What it also keeps doing").check();
  expect(await motionOf("tail"), "each row writes its own motion").toEqual([
    { kind: "swing", speed: "fast", going: true },
    { kind: "flap", stiff: true, going: true },
  ]);
  await expect(pressed(bends), "and the first is as it was").toHaveText("Along its length");
  await going("What it keeps doing").uncheck();
  expect((await motionOf("tail"))?.[0], "moving all the time is not stored").toEqual({
    kind: "swing",
    speed: "fast",
  });

  // No word of the new rows is cut off, and the panel does not scroll sideways.
  const cut = await inspector(page)
    .locator(".animate button")
    .evaluateAll((buttons) =>
      buttons
        .filter((each) => each.scrollWidth > each.clientWidth)
        .map((each) => each.textContent?.trim()),
    );
  expect(cut, "a word wider than its button").toEqual([]);
  const sideways = await inspector(page).evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  expect(sideways, "the panel scrolls sideways").toBeLessThanOrEqual(0);

  // A box: the same swing, and no line to bend. The box has the other row all the same.
  await select(page, ["arm"]);
  await expect(wayRow(inspector(page), "moves").getByRole("radio", { checked: true })).toHaveText(
    "Swings",
  );
  await expect(bends, "nothing bends a box").toHaveCount(0);
  await going("What it keeps doing").check();
  expect(await motionOf("arm")).toEqual([{ kind: "swing", going: true }]);
  // And a box beside a stroke does not make the stroke's answer mixed: it is not asked.
  await select(page, ["scarf", "arm"]);
  await expect(pressed(bends)).toHaveText("Along its length");

  // Two strokes that differ: one row, nothing pressed in it, and a pick says what both
  // do. The box is neither ticked nor clear, and a tick says it for both.
  await select(page, ["scarf"]);
  await pick(bends, "Not at all").click();
  await select(page, ["tail", "scarf"]);
  await expect(inspector(page).getByText("These do not all move alike.")).toBeVisible();
  await expect(bends.getByRole("button")).toHaveText(["Along its length", "Not at all"]);
  await expect(pressed(bends), "neither is true of both").toHaveCount(0);
  await pick(bends, "Along its length").click();
  expect(await motionOf("scarf"), "the stiff one bends again").toEqual([{ kind: "swing" }]);
  expect((await motionOf("tail"))?.[1], "and what the row does not show is kept").toEqual({
    kind: "flap",
    stiff: true,
    going: true,
  });
  await select(page, ["scarf", "arm"]);
  const both = going("What it keeps doing");
  await expect(both).toHaveJSProperty("indeterminate", true);
  await both.check();
  expect(await motionOf("scarf")).toEqual([{ kind: "swing", going: true }]);
  expect(await motionOf("arm")).toEqual([{ kind: "swing", going: true }]);
  await expect(both).toBeChecked();
  await expect(both).toHaveJSProperty("indeterminate", false);

  // A preset hides nothing: Step is stiff, and on a line the row under it says so.
  await select(page, ["scarf"]);
  await pick(rows(page, "Ready-made"), "Steps").click();
  await expect(pressed(bends)).toHaveText("Not at all");
  await expect(going("What it keeps doing")).not.toBeChecked();
});

test("Move it to… takes what an act moves to a click, shows it there, and is left as the other picks are", async ({
  page,
}) => {
  // A body whose middle is at (590, 390), and an arm pinned to it.
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, pinnedArm()] });
  await select(page, ["body"]);
  const actsOf = async () => (await byId(page, "body")).acts;
  /** How far act `index` takes it, across and down, to the thousandth. */
  const goes = async (index: number) => {
    const each = (await actsOf())?.[index];
    return [each?.dx, each?.dy].map((far) =>
      far === undefined ? null : Math.round(far * 1000) / 1000,
    );
  };
  await button(page, "+ Add a gesture").click();
  const first = act(page, 1);
  const move = pick(first, "Move it to…");
  await expect(pick(first, "Point it at…"), "beside the pointing").toBeVisible();
  const untouched = async (why: string) => {
    await expect(hint(page), why).toHaveCount(0);
    await expect(move, why).toHaveAttribute("aria-pressed", "false");
    expect(await actsOf(), `${why}: it goes nowhere`).toEqual([{ at: 0 }]);
    expect(await selection(page), why).toEqual(["body"]);
  };

  // Asked for: the button is pressed, the bar says what the click is for.
  await move.click();
  await expect(move).toHaveAttribute("aria-pressed", "true");
  await expect(hint(page)).toHaveText("Click where it goes — Esc to cancel");
  expect(await cursor(page)).toBe("crosshair");
  await expect(first, "its pose is held for the click").toHaveClass(/shown/);

  // Left with nothing done: Escape, the button again, a right-click, another selection.
  await page.keyboard.press("Escape");
  await untouched("Escape");
  await move.click();
  await expect(hint(page)).toBeVisible();
  await move.click();
  await untouched("a second press");
  await move.click();
  await clickBoard(board, 900, 480, { button: "right" });
  await untouched("a right-click");
  await expect(page.getByRole("menu"), "no menu opened").toHaveCount(0);
  await move.click();
  await expect(hint(page)).toBeVisible();
  await select(page, ["arm"]);
  await expect(hint(page), "another selection").toHaveCount(0);
  expect((await byId(page, "body")).acts, "another selection: it goes nowhere").toEqual([
    { at: 0 },
  ]);
  await select(page, ["body"]);
  // "Point it at…" pressed while this waits takes the click over: one picking at a time.
  await move.click();
  await pick(first, "Point it at…").click();
  await expect(move).toHaveAttribute("aria-pressed", "false");
  await expect(hint(page)).toHaveText("Click where it points — Esc to cancel");
  await page.keyboard.press("Escape");
  await untouched("the pointing, left");

  // The click. Where the body was drawn is paper once it has gone; where it goes is paper
  // until it has.
  const from = { x: 560, y: 340, width: 60, height: 100 };
  const to = { x: 870, y: 430, width: 60, height: 100 };
  const [drawnFrom, drawnTo] = [await picture(page, from), await picture(page, to)];
  await move.click();
  await clickBoard(board, 900, 480);
  await expect.poll(() => goes(0), "its middle is on the click").toEqual([310, 90]);
  expect((await actsOf())?.length, "the act that was there, and no other").toBe(1);
  await expect(hint(page)).toHaveCount(0);
  await expect(move).toHaveAttribute("aria-pressed", "false");
  expect(await selection(page), "the click selected nothing").toEqual(["body"]);
  expect((await sceneElements(page)).length, "and drew nothing").toBe(3);
  // The rows say it, where it can be typed too.
  await expect(first.getByLabel("Move across")).toHaveValue("310");
  await expect(first.getByLabel("Move down")).toHaveValue("90");
  await expect(first.getByRole("button", { name: /^After/ })).toHaveText("After 0 s: moves");
  // And the board shows it where it went, though the pointer is on the board: the pose
  // is held after the click as it is after a pointing.
  await expect(first).toHaveClass(/shown/);
  expect(differing(drawnTo, await picture(page, to)), "it is shown where it goes").toBeGreaterThan(
    4000,
  );
  expect(
    differing(drawnFrom, await picture(page, from)),
    "and not where it was drawn",
  ).toBeGreaterThan(4000);

  // A second act goes somewhere else: the click is that act's, and the first is left.
  await button(page, "+ Add a gesture").click();
  const second = act(page, 2);
  await type(second.getByLabel("After, in seconds"), "1");
  await pick(second, "Move it to…").click();
  await expect(pick(second, "Move it to…")).toHaveAttribute("aria-pressed", "true");
  await clickBoard(board, 600, 500);
  await expect.poll(() => goes(1), "the second act's own click").toEqual([10, 110]);
  expect(await goes(0), "and the first goes where it went").toEqual([310, 90]);
  await expect(second, "the act that was moved is the one shown").toHaveClass(/shown/);

  // One step for the click.
  await undo(board);
  await expect.poll(() => goes(1), "the second act goes nowhere again").toEqual([null, null]);
  expect(await goes(0)).toEqual([310, 90]);

  // The next press on the board is back to drawing: the picture is as it is drawn.
  await clickBoard(board, 1000, 580);
  expect(differing(drawnFrom, await picture(page, from)), "at rest again").toBe(0);

  // A click on a zoomed board lands between whole units. The act has all of it; the rows
  // show it to the hundredth, as a turn is shown, and not to the fifteenth place.
  await select(page, ["body"]);
  await page.evaluate(() => window.__drawEngine!.zoomAt(700, 400, 1.37));
  await waitForCameraLanded(page);
  const head = first.getByRole("button", { name: /^After/ });
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  await move.click();
  await page.mouse.click(board.box.x + 801, board.box.y + 507);
  await expect.poll(async () => (await goes(0))[0], "moved again").not.toBe(310);
  await expect(first.getByLabel("Move across")).not.toHaveValue("310");
  const far = (await actsOf())![0]!;
  expect(Number.isInteger(far.dx! * 100), "the click is between hundredths").toBe(false);
  const [across, down] = [
    await first.getByLabel("Move across").inputValue(),
    await first.getByLabel("Move down").inputValue(),
  ];
  expect(`${across} ${down}`, "no more than two places are shown").toMatch(
    /^-?\d+(\.\d{1,2})? -?\d+(\.\d{1,2})?$/,
  );
  expect(Math.abs(Number(across) - far.dx!), "and it is the act's own").toBeLessThan(0.006);
  expect(Math.abs(Number(down) - far.dy!)).toBeLessThan(0.006);
});

test("a preset is one step that fills the rows, and hides nothing in them", async ({ page }) => {
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, pinnedArm()] });
  await select(page, ["arm"]);
  const presets = rows(page, "Ready-made");
  await expect(presets.getByRole("button")).toHaveText([
    "Waves hello",
    "Nods",
    "Steps",
    "Steps, other leg",
    "Walks",
    "Walks, other leg",
    "Sways",
    "Breathes",
    "Wags",
    "Talks",
    "Blinks",
    "Appears later",
    "Stays still",
  ]);

  // A leg and its other leg are side by side: no line of the row ends between them.
  const line = async (name: string) => (await pick(presets, name).boundingBox())!.y;
  expect(await line("Steps, other leg"), "beside Steps").toBe(await line("Steps"));
  expect(await line("Walks, other leg"), "beside Walks").toBe(await line("Walks"));
  expect(await line("Walks"), "and the two pairs on a line each").toBeGreaterThan(
    await line("Steps"),
  );

  await pick(presets, "Waves hello").click();
  const waving = await byId(page, "arm");
  expect(waving.motion).toEqual([{ kind: "swing", speed: "fast", amount: "small" }]);
  expect(waving.acts).toEqual([{ at: 0, turn: -70 }]);
  // The rows say it, each where a person would change it.
  await expect(way(inspector(page), "moves", "swing")).toHaveAttribute("aria-checked", "true");
  await expect(way(inspector(page), "pace", "fast")).toHaveAttribute("aria-checked", "true");
  await expect(wayChoice(wayRow(inspector(page), "amount"), "small")).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(act(page, 1).getByRole("button", { name: /^After/ })).toHaveText(
    "After 0 s: turns −70°",
  );
  await expect(act(page, 1).getByLabel("Turn, in degrees")).toHaveValue("-70");

  // A way of moving says how it keeps moving and nothing of what it does once: the arm
  // that was raised is still raised. (It used to drop, with nothing said.)
  await pick(presets, "Steps, other leg").click();
  expect((await byId(page, "arm")).motion).toEqual([{ kind: "swing", offset: 0.5, stiff: true }]);
  expect((await byId(page, "arm")).acts, "a way of moving leaves what it does once").toEqual([
    { at: 0, turn: -70 },
  ]);
  await expect(inspector(page).getByRole("checkbox", { name: "On the other beat" })).toBeChecked();
  await expect(act(page, 1).getByRole("button", { name: /^After/ })).toHaveText(
    "After 0 s: turns −70°",
  );

  // And something done once leaves how it keeps moving.
  await pick(presets, "Nods").click();
  const nodding = await byId(page, "arm");
  expect(nodding.acts).toEqual([
    { at: 0, over: 300, turn: 12 },
    { at: 500, over: 300 },
  ]);
  expect(nodding.actsEvery).toBe(2400);
  expect(nodding.motion, "a nod leaves the swing").toEqual([
    { kind: "swing", offset: 0.5, stiff: true },
  ]);
  await expect(
    inspector(page).getByRole("checkbox", { name: "Again and again, every" }),
  ).toBeChecked();
  await expect(inspector(page).getByLabel("How often it starts over, in seconds")).toHaveValue(
    "2.4",
  );

  // A wag is a swing and a lag, and still one step.
  await pick(presets, "Wags").click();
  const wagging = await byId(page, "arm");
  expect(wagging.joint?.loose).toBe(120);
  expect(wagging.motion).toEqual([{ kind: "swing", speed: "fast", amount: "small" }]);
  expect(wagging.acts, "and it still nods").toEqual(nodding.acts);
  expect(wagging.actsEvery).toBe(2400);
  await expect(pick(rows(page, "How far it trails behind"), "A little")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await undo(board);
  await expect
    .poll(async () => (await byId(page, "arm")).motion, "back to the step")
    .toEqual([{ kind: "swing", offset: 0.5, stiff: true }]);
  expect((await byId(page, "arm")).joint?.loose, "the lag went in the same step").toBeUndefined();

  // A walk is a step that waits until the thing is going somewhere, and the box under
  // the rows says so. It is a way of moving: what the arm does once is left.
  await select(page, ["arm"]);
  await pick(rows(page, "Ready-made"), "Walks, other leg").click();
  const walking = await byId(page, "arm");
  expect(walking.motion).toEqual([{ kind: "swing", offset: 0.5, stiff: true, going: true }]);
  expect(walking.acts, "and it still nods").toEqual(nodding.acts);
  const boxes = rows(page, "What it keeps doing");
  await expect(
    boxes.getByRole("checkbox", { name: "Only while it is going somewhere" }),
  ).toBeChecked();
  await expect(boxes.getByRole("checkbox", { name: "On the other beat" })).toBeChecked();
  await pick(rows(page, "Ready-made"), "Walks").click();
  expect((await byId(page, "arm")).motion).toEqual([{ kind: "swing", stiff: true, going: true }]);
  await expect(boxes.getByRole("checkbox", { name: "On the other beat" })).not.toBeChecked();

  await select(page, ["arm"]);
  await pick(rows(page, "Ready-made"), "Stays still").click();
  const still = await byId(page, "arm");
  expect(["motion", "acts", "actsEvery"].filter((field) => field in still)).toEqual([]);
  expect(still.joint, "its joint is not a preset's to take").toEqual({ x: 10, y: 12, to: "body" });
});

test("a thing can move in three ways, each with its own rows, and one row never undoes another", async ({
  page,
}) => {
  await openBoard(page, "rig-panel", { scene: [FRAME, BODY, arm()] });
  await select(page, ["arm"]);
  const motionOf = async () => (await byId(page, "arm")).motion;
  const also = button(page, "+ It also…");

  await expect(also, "what is still has nothing to add to").toHaveCount(0);
  await pickWay(inspector(page), "moves", "bob");
  await expect(inspector(page).getByText("How it moves", { exact: true })).toBeVisible();

  await also.click();
  expect(await motionOf(), "nothing is written until a way is picked").toEqual([{ kind: "bob" }]);
  const second = wayRow(inspector(page), "alsoMoves");
  await expect(second.locator('[aria-checked="true"]')).toHaveCount(0);
  await expect(wayChoice(second, "still"), "standing still is the first row's to say").toHaveCount(
    0,
  );
  await wayChoice(second, "swing").click();
  expect(await motionOf()).toEqual([{ kind: "bob" }, { kind: "swing" }]);
  await expect(inspector(page).getByText("How it moves", { exact: true })).toBeVisible();
  await expect(inspector(page).getByText("How it also moves", { exact: true })).toBeVisible();

  await also.click();
  await wayChoice(wayRow(inspector(page), "thirdMoves"), "blink").click();
  expect(await motionOf()).toEqual([{ kind: "bob" }, { kind: "swing" }, { kind: "blink" }]);
  await expect(also, "three is the most").toHaveCount(0);
  await expect(wayRow(inspector(page), "thirdAmount"), "a blink has one size").toHaveCount(0);
  await expect(wayRow(inspector(page), "thirdPace")).toHaveCount(1);

  // The first motion's pace, set with two more under it: they are still there.
  await pickWay(inspector(page), "pace", "fast");
  expect(await motionOf(), "the other two were not wiped").toEqual([
    { kind: "bob", speed: "fast" },
    { kind: "swing" },
    { kind: "blink" },
  ]);
  await pickWay(inspector(page), "moves", "sway");
  expect((await motionOf())?.map((motion) => motion.kind)).toEqual(["sway", "swing", "blink"]);

  // On the other beat: the second motion's own.
  const group = rows(page, "What it also keeps doing");
  const beat = group.getByRole("checkbox", { name: "On the other beat" });
  await beat.check();
  expect((await motionOf())?.[1]).toEqual({ kind: "swing", offset: 0.5 });
  await wayChoice(wayRow(inspector(page), "alsoAmount"), "big").click();
  expect((await motionOf())?.[1]).toEqual({ kind: "swing", amount: "big", offset: 0.5 });
  await beat.uncheck();
  expect((await motionOf())?.[1], "the first beat is not stored").toEqual({
    kind: "swing",
    amount: "big",
  });

  await button(page, "Remove: How it also moves").click();
  expect(await motionOf()).toEqual([{ kind: "sway", speed: "fast" }, { kind: "blink" }]);
  await expect(wayRow(inspector(page), "alsoMoves").locator('[aria-checked="true"]')).toHaveText(
    "Blinks",
  );

  // Still is no motion at all: every one of them goes.
  await pickWay(inspector(page), "moves", "still");
  expect("motion" in (await byId(page, "arm"))).toBe(false);
  await expect(wayRow(inspector(page), "alsoMoves")).toHaveCount(0);
});

test("a selection whose things differ says so, and offers only what is true of all of it", async ({
  page,
}) => {
  await openBoard(page, "rig-panel", {
    scene: [
      FRAME,
      BODY,
      pinnedArm({
        motion: [{ kind: "swing" }, { kind: "bob" }],
        acts: [{ at: 0, turn: 30 }],
        actsEvery: 3000,
      }),
    ],
  });
  await select(page, ["arm", "body"]);

  await expect(rows(page, "Where it turns")).toContainText(
    "These do not all turn about one point.",
  );
  await expect(rows(page, "How far it trails behind")).toHaveCount(0);
  const moves = wayRow(inspector(page), "moves");
  await expect(
    moves.locator('[aria-checked="true"]'),
    "neither Stays still nor Swings",
  ).toHaveCount(0);
  await expect(wayRow(inspector(page), "alsoMoves"), "no second row to show").toHaveCount(0);
  await expect(button(page, "+ It also…")).toHaveCount(0);
  await expect(inspector(page).getByText("These do not all move alike.")).toBeVisible();

  const acts = rows(page, "At a moment");
  await expect(acts).toContainText("These do not all do the same.");
  await expect(act(page, 1), "no one list to show").toHaveCount(0);
  await expect(
    inspector(page).getByRole("checkbox", { name: "Again and again, every" }),
  ).toHaveCount(0);

  // Add, and remove all: the two things that mean the same for every one of them.
  await pick(acts, "+ Add a gesture").click();
  expect((await byId(page, "body")).acts).toEqual([{ at: 0 }]);
  expect((await byId(page, "arm")).acts?.length, "each got one of its own").toBe(2);
  await button(page, "Remove all the gestures").click();
  expect("acts" in (await byId(page, "arm"))).toBe(false);
  expect("acts" in (await byId(page, "body"))).toBe(false);
  await expect(acts, "now they are alike").not.toContainText("These do not all do the same.");

  // A pick in the one row says what all of it does.
  await wayChoice(moves, "pulse").click();
  expect((await byId(page, "arm")).motion).toEqual([{ kind: "pulse" }]);
  expect((await byId(page, "body")).motion).toEqual([{ kind: "pulse" }]);
});

test("at eight acts Add is disabled and says why, and the list still fits the panel", async ({
  page,
}) => {
  const eight = Array.from({ length: 8 }, (_, index) => ({ at: index * 1000, turn: index + 1 }));
  await openBoard(page, "rig-panel", { scene: [FRAME, BODY, pinnedArm({ acts: eight })] });
  await select(page, ["arm"]);

  const add = button(page, "+ Add a gesture");
  await expect(inspector(page).getByRole("group", { name: /^Gesture \d$/ })).toHaveCount(8);
  await expect(add).toBeDisabled();
  const why = inspector(page).getByText(
    "Eight gestures is the most a thing has. Remove one to add another.",
  );
  await expect(why).toBeVisible();
  expect(await add.getAttribute("aria-describedby"), "the reason is the button's own").toBe(
    await why.getAttribute("id"),
  );
  await expect(
    inspector(page).getByRole("button", { name: /^After/, expanded: true }),
    "one open at a time",
  ).toHaveCount(1);
  const sideways = await inspector(page).evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  expect(sideways, "the panel scrolls sideways").toBeLessThanOrEqual(0);

  await button(page, "Remove gesture 1").click();
  expect((await byId(page, "arm")).acts?.length).toBe(7);
  await expect(add).toBeEnabled();
  await expect(why).toHaveCount(0);
  await add.click();
  expect((await byId(page, "arm")).acts?.length).toBe(8);
  await expect(add).toBeDisabled();
});

test("every row is reached by Tab with its focus drawn, no word is cut off, and nothing moves for reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, "rig-panel", {
    scene: [
      FRAME,
      BODY,
      pinnedArm({
        motion: [{ kind: "swing" }, { kind: "bob" }],
        acts: [{ at: 0, turn: 30 }],
        joint: { x: 10, y: 12, to: "body", loose: 120 },
      }),
    ],
  });
  await select(page, ["arm"]);

  // Tab from "Play this scene", at the top of the section, to its last row: every control
  // on the way, in order, each with a ring round it.
  await button(page, "Play this scene").focus();
  const reached: string[] = [];
  for (let step = 0; step < 120; step += 1) {
    const here = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const style = getComputedStyle(el);
      const said =
        el.getAttribute("aria-label") ?? el.closest("label")?.textContent ?? el.textContent;
      return {
        name: (said ?? "").trim().replace(/\s+/g, " "),
        ring: style.outlineStyle === "solid" && parseFloat(style.outlineWidth) >= 2,
        inside: el.closest("#panel-section-animate") !== null,
      };
    });
    if (!here.inside) break;
    // The first was focused by the script, which draws no ring; every one after, by Tab.
    if (step > 0) expect(here.ring, `the focus is drawn on "${here.name}"`).toBe(true);
    reached.push(here.name);
    await page.keyboard.press("Tab");
  }
  for (const name of [
    "▶ Play this scene",
    "A moment of the scene",
    "Waves hello",
    "Stays still",
    "Already there",
    "Move it",
    "Remove where it turns",
    "Attach it to…",
    "Detach",
    "A little",
    "Swings",
    "On the other beat",
    "Only while it is going somewhere",
    "Remove: How it also moves",
    "+ It also…",
    "After 0 s: turns 30°",
    "After, in seconds",
    "Over, in seconds",
    "Turn, in degrees",
    "Turn",
    "Move across",
    "Move down",
    "Size, in per cent",
    "Hidden",
    "With a bounce",
    "Point it at…",
    "Move it to…",
    "Remove gesture 1",
    "+ Add a gesture",
    "Again and again, every",
  ]) {
    expect(reached, `Tab reaches "${name}"`).toContain(name);
  }
  for (const name of ["Scribbled in", "Uncovered", "Pulses"]) {
    expect(reached, `"${name}" is reached by an arrow: a row is one stop`).not.toContain(name);
  }
  expect(reached.slice(0, 2), "the section begins with Play and its slider").toEqual([
    "▶ Play this scene",
    "A moment of the scene",
  ]);
  expect(reached.at(-1), "and ends on its last row").toBe("Again and again, every");

  // A header is worked from the keyboard, and what it opens is the next stop.
  const head = act(page, 1).getByRole("button", { name: /^After/ });
  await head.focus();
  await page.keyboard.press("Enter");
  await expect(head).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(head).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(act(page, 1).getByLabel("After, in seconds")).toBeFocused();
  await expect(act(page, 1), "the act the focus is in is the one shown").toHaveClass(/shown/);

  // No word wider than its button, and the panel does not scroll sideways.
  await nothingIsCutOff(inspector(page), "panel");

  // Reduced motion: the section's own controls ease nothing.
  const eased = await inspector(page)
    .locator("#panel-section-animate button, #panel-section-animate input")
    .evaluateAll((controls) =>
      controls
        .filter((each) =>
          getComputedStyle(each)
            .transitionDuration.split(",")
            .some((d) => parseFloat(d) > 0),
        )
        .map((each) => each.getAttribute("aria-label") ?? each.textContent?.trim()),
    );
  expect(eased, "controls that still ease").toEqual([]);
});

test("no word of it is cut off in French either, on a thing and on its scene", async ({ page }) => {
  await inFrench(page);
  await openBoard(page, "rig-panel", {
    scene: [
      { ...FRAME, scene: { step: 2 } },
      BODY,
      pinnedArm({
        enter: { kind: "wipe" },
        leave: { kind: "cut", stay: 1200 },
        motion: [{ kind: "swing", going: true }, { kind: "flap" }, { kind: "bob" }],
        acts: [{ at: 0, turn: 30 }],
        actsEvery: 3000,
        joint: { x: 10, y: 12, to: "body", loose: 120 },
      }),
    ],
  });
  await select(page, ["arm"]);
  for (const word of ["Apparition", "Se dévoile", "Bat des ailes", "L'attacher à…"]) {
    await expect(inspector(page).getByText(word, { exact: true }).first()).toBeVisible();
  }
  await nothingIsCutOff(inspector(page), "panel");
  await select(page, [FRAME.id]);
  await expect(inspector(page).getByText("La caméra glisse", { exact: true })).toBeVisible();
  await expect(inspector(page).getByText("Tout dès le début", { exact: true })).toBeVisible();
  await nothingIsCutOff(inspector(page), "panel");
});

test("a thing in no scene is told so, and one in a scene is played where it is, from the panel", async ({
  page,
}) => {
  const outside = {
    ...box("stray", { x: 500, y: 660, width: 80, height: 40 }),
    frameId: null,
  } as SceneElement;
  const bobbing = arm({ motion: [{ kind: "bob", amount: "big", speed: "fast" }] });
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, bobbing, outside] });
  const play = button(page, "Play this scene");
  const stop = button(page, "Stop");

  await select(page, ["stray"]);
  await expect(inspector(page).getByRole("note")).toHaveText(
    "Only things in a scene are animated. Put a frame around it.",
  );
  await expect(play, "nothing to play it with").toHaveCount(0);
  await expect(wayRow(inspector(page), "moves"), "its rows are there all the same").toBeVisible();
  // And an act of it is shown on the board while it is looked at and while a value is
  // tried, as for anything: it is the playing that needs a scene, not the looking.
  // The box and what it sweeps when it turns about its middle, (540, 680).
  const beside = { x: 490, y: 632, width: 100, height: 96 };
  const lying = await picture(page, beside);
  await button(page, "+ Add a gesture").click();
  const turn = act(page, 1).getByLabel("Turn, in degrees");
  await turn.fill("-90");
  await expect(act(page, 1)).toHaveClass(/shown/);
  expect(
    differing(lying, await picture(page, beside)),
    "a turn typed is tried on the board, in no scene",
  ).toBeGreaterThan(300);
  await turn.press("Enter");
  expect((await byId(page, "stray")).acts).toEqual([{ at: 0, turn: -90 }]);
  await act(page, 1)
    .getByRole("button", { name: /^After/ })
    .hover();
  expect(
    differing(lying, await picture(page, beside)),
    "and the act looked at is shown",
  ).toBeGreaterThan(300);
  await button(page, "Remove gesture 1").click();
  await page.mouse.move(700, 120);
  expect(differing(lying, await picture(page, beside)), "the act gone, as it was drawn").toBe(0);

  await select(page, ["arm", "stray"]);
  await expect(inspector(page).getByRole("note")).toHaveText(
    "These are not all in one scene: each plays with its own.",
  );
  await expect(play).toHaveCount(0);

  await select(page, ["arm"]);
  await expect(inspector(page).getByRole("note")).toHaveCount(0);
  const where = { x: ARM.x + 150, y: ARM.y - 20, width: 40, height: 64 };
  const rest = await picture(page, where);
  const before = await camera(page);

  await play.click();
  await expect(stop, "the button stops it while it plays").toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => differing(rest, await picture(page, where)), "the arm bobs")
    .toBeGreaterThan(40);
  expect(await camera(page), "where it is: the camera did not move").toEqual(before);
  await expect(inspector(page), "and the panel did not leave").toBeVisible();
  // It plays to the end of the scene and is the drawing again, selection and all.
  await expect(play).toBeVisible({ timeout: 8000 });
  expect(differing(rest, await picture(page, where)), "as it was drawn").toBe(0);
  expect(await selection(page)).toEqual(["arm"]);

  // A row pressed while it plays is written, though the engine writes nothing to a scene
  // being played: the show goes first — unless the row is how the thing keeps moving,
  // which the next test has.
  await play.click();
  await expect(stop).toBeVisible();
  await pickWay(inspector(page), "enter", "fade");
  await expect(play, "a row that is no motion's ends the show").toBeVisible({
    timeout: 1000,
  });
  expect((await byId(page, "arm")).enter?.kind).toBe("fade");
  await pickWay(inspector(page), "enter", "none");

  // Escape ends it, and keeps what was selected.
  await play.click();
  await expect(stop).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(play).toBeVisible();
  expect(await selection(page), "Escape stopped the show, not the selection").toEqual(["arm"]);
  await play.click();
  await expect(stop).toBeVisible();
  await stop.click();
  await expect(play, "and so does the button").toBeVisible();

  await focusBoard(board);
  await expect(play, "the arm is no longer selected").toHaveCount(0);
});

test("a motion's row pressed while its scene plays is written and seen in the show, which plays on and holds the scene again", async ({
  page,
}) => {
  // A leg drawn as a stroke of four points, which a swing bends along its length, in a
  // scene that stays three seconds once it is drawn.
  //
  // The waits below are worked out from the clock, not typed: on GitHub's runner the looks
  // at the canvas between two picks took over half a second, and a typed 1.4 s after a
  // pick in a two-second hold ran past the end of the show (run 52523531614).
  const HOLD = 3000;
  const held = { ...FRAME, scene: { hold: HOLD } } as SceneElement;
  const leg = {
    ...stroke("leg", 700, 300, [
      [0, 0],
      [10, 50],
      [4, 100],
      [12, 150],
    ]),
    motion: [{ kind: "swing", amount: "big" }],
  } as SceneElement;
  await openBoard(page, "rig-panel", { scene: [held, BODY, leg] });
  const play = button(page, "Play this scene");
  const stop = button(page, "Stop");
  const bends = rows(page, "How it bends");
  // The leg and all it sweeps.
  const where = { x: 620, y: 290, width: 180, height: 180 };
  const moving = async () => {
    const one = await picture(page, where);
    await page.waitForTimeout(120);
    return differing(one, await picture(page, where));
  };
  await select(page, ["leg"]);
  await play.click();
  // The show's clock started at the click; this is read a moment after, so the show ends
  // by itself no later than `played + HOLD`.
  const played = Date.now();
  await expect(stop).toBeVisible();
  await expect.poll(moving, "it swings").toBeGreaterThan(20);

  // Part-way through the hold: "Not at all".
  await page.waitForTimeout(Math.max(0, played + 1400 - Date.now()));
  expect(Date.now() - played, "the pick is made while the scene is still held").toBeLessThan(
    HOLD - 500,
  );
  const picked = Date.now();
  await pick(bends, "Not at all").click();
  expect((await byId(page, "leg")).motion, "written, in the middle of the show").toEqual([
    { kind: "swing", amount: "big", stiff: true },
  ]);
  await expect(stop, "and the show plays on").toBeVisible();
  expect(await moving(), "the leg still swings, now as one piece").toBeGreaterThan(20);
  await expect(bends.locator('[aria-pressed="true"]')).toHaveText("Not at all");
  // The scene is held again from the pick: 0.4 s after the show would have ended by
  // itself it is still up, and the other answer can be looked at. That moment is at most
  // 2 s after the pick, a second inside the new hold.
  await page.waitForTimeout(Math.max(0, played + HOLD + 400 - Date.now()));
  expect(Date.now() - picked, "looked at well inside the hold the pick began").toBeLessThan(
    HOLD - 500,
  );
  await expect(stop, "held again: there is time to look").toBeVisible({ timeout: 300 });
  await pick(bends, "Along its length").click();
  expect((await byId(page, "leg")).motion).toEqual([{ kind: "swing", amount: "big" }]);
  await expect(stop).toBeVisible();
  // Its speed and its kind are a motion's rows too.
  await pickWay(inspector(page), "pace", "fast");
  await expect(stop).toBeVisible();
  await pickWay(inspector(page), "moves", "sway");
  await expect(stop).toBeVisible();
  expect((await byId(page, "leg")).motion).toEqual([
    { kind: "sway", speed: "fast", amount: "big" },
  ]);
  // Left alone it ends by itself, a hold after the last pick, and the board is the
  // drawing again.
  await expect(play, "it ends when the scene has had its hold").toBeVisible({
    timeout: HOLD + 2000,
  });
  expect(await moving(), "nothing moves at rest").toBe(0);
  // One step each: the picks are undone one by one.
  expect(await selection(page)).toEqual(["leg"]);
});

test("a leg told to walk that nothing takes anywhere says so, and so does a leg's preset on several things", async ({
  page,
}) => {
  // A body and a leg pinned to it at the hip. The body has no act: it goes nowhere.
  const leg = {
    ...stroke("leg", 580, 470, [
      [0, 0],
      [6, 40],
      [2, 80],
      [8, 120],
    ]),
    joint: { x: 0, y: 0, to: "body" },
  } as SceneElement;
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, leg] });
  const nowhere = inspector(page).getByText(/^It moves only while something takes it somewhere\./);
  const several = inspector(page).getByText(/^Each of these now swings by itself/);
  const going = rows(page, "What it keeps doing").getByRole("checkbox", {
    name: "Only while it is going somewhere",
  });

  await select(page, ["leg"]);
  await expect(nowhere, "nothing waits to go yet").toHaveCount(0);
  await button(page, "Walks").click();
  await expect(going).toBeChecked();
  await expect(nowhere, "Walks on a leg whose body has no act").toBeVisible();
  await expect(nowhere).toHaveText(
    "It moves only while something takes it somewhere. To send it: + Add a gesture, then Move it to…",
  );
  await expect(nowhere).toHaveAttribute("role", "note");
  await expect(several, "one leg: the preset is where it belongs").toHaveCount(0);
  // It is said of the box: unticked, the leg always swings and nothing needs saying.
  await going.uncheck();
  await expect(nowhere).toHaveCount(0);
  await going.check();
  await expect(nowhere).toBeVisible();

  // The body is sent somewhere: the leg goes with it, and nothing is said any more.
  await select(page, ["body"]);
  await expect(nowhere, "the body does not wait to go").toHaveCount(0);
  await button(page, "+ Add a gesture").click();
  await pick(act(page, 1), "Move it to…").click();
  await clickBoard(board, 900, 400);
  await expect.poll(async () => (await byId(page, "body")).acts?.[0]?.dx).toBe(310);
  await select(page, ["leg"]);
  await expect(going).toBeChecked();
  await expect(nowhere, "it is pinned to a body that goes").toHaveCount(0);
  // Unpinned, it is left behind again: said.
  await button(page, "Detach").click();
  await expect(nowhere, "pinned to nothing").toBeVisible();

  // Walk on the body and the leg together: each swings by itself, and the panel says the
  // preset is a leg's.
  await select(page, ["body", "leg"]);
  await expect(several).toHaveCount(0);
  await button(page, "Walks").click();
  await expect(several).toBeVisible();
  await expect(several).toHaveText(
    "Each of these now swings by itself. Steps and Walks are for one leg: select one leg alone, then the other for “other leg”.",
  );
  await expect(several).toHaveAttribute("role", "note");
  // Sway is nobody's leg.
  await pick(rows(page, "Ready-made"), "Sways").click();
  await expect(several).toHaveCount(0);
});

test("a thing moved to a click is not dragged from where its pose shows it, and one moved off its scene says so", async ({
  page,
}) => {
  // The arm, unpinned: 200 by 24, its middle at (740, 352).
  const board = await openBoard(page, "rig-panel", { scene: [FRAME, BODY, arm()] });
  await focusBoard(board);
  await select(page, ["arm"]);
  await button(page, "+ Add a gesture").click();
  const first = act(page, 1);
  const move = pick(first, "Move it to…");
  const off = page.getByText("It goes outside its scene there, where it is not seen.");
  const placed = async () => {
    const { x, y, acts } = await byId(page, "arm");
    return { x, y, dx: acts?.[0]?.dx ?? null, dy: acts?.[0]?.dy ?? null };
  };

  // Inside its scene: nothing to say.
  await move.click();
  await clickBoard(board, 940, 552);
  await expect.poll(placed).toEqual({ x: ARM.x, y: ARM.y, dx: 200, dy: 200 });
  await expect(first).toHaveClass(/shown/);
  await expect(off).toHaveCount(0);

  // Where it is shown it is not a thing to carry off: the cursor does not say so, and a
  // drag from there moves nothing — the press lets the pose go, and it is back where it
  // was drawn, 200 pixels from the pointer.
  const shown = await onPage(board, 940, 552);
  await page.mouse.move(shown.x, shown.y);
  expect(await cursor(page), "over it where it is shown").not.toBe("move");
  await page.mouse.down();
  await page.mouse.move(shown.x + 30, shown.y + 20, { steps: 3 });
  expect(await placed(), "mid-drag: where it rests").toEqual({
    x: ARM.x,
    y: ARM.y,
    dx: 200,
    dy: 200,
  });
  await page.mouse.move(shown.x + 60, shown.y + 40, { steps: 3 });
  await page.mouse.up();
  expect(await placed(), "it was not moved, and its act is as it was").toEqual({
    x: ARM.x,
    y: ARM.y,
    dx: 200,
    dy: 200,
  });
  expect(await selection(page), "still selected").toEqual(["arm"]);
  await expect(first, "the press let the pose go").not.toHaveClass(/shown/);
  // Where it is, it is picked up as ever.
  const rests = await onPage(board, ARM.x + 100, ARM.y + 12);
  await page.mouse.move(rests.x, rests.y);
  expect(await cursor(page), "over it where it is").toBe("move");
  await page.mouse.down();
  await page.mouse.move(rests.x + 30, rests.y + 20, { steps: 3 });
  await page.mouse.up();
  expect(await placed()).toEqual({ x: ARM.x + 30, y: ARM.y + 20, dx: 200, dy: 200 });
  await undo(board);
  await expect.poll(placed).toEqual({ x: ARM.x, y: ARM.y, dx: 200, dy: 200 });

  // Below its scene, which ends at 630: it is written — a thing may leave its scene —
  // and the board says why its frame is drawn round nothing.
  await select(page, ["arm"]);
  const head = first.getByRole("button", { name: /^After/ });
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  await move.click();
  await clickBoard(board, 760, 670);
  await expect.poll(placed).toEqual({ x: ARM.x, y: ARM.y, dx: 20, dy: 318 });
  await expect(off, "said, once it is seen to be nowhere").toBeVisible();
  await expect(first).toHaveClass(/shown/);
});

test("a scene played from the panel is let go, while it plays, by another selection and by a press on the board", async ({
  page,
}) => {
  // The scene holds for twenty seconds: nothing here waits that long, so a show that is
  // over within a second was let go, and did not end by itself.
  const long = { ...FRAME, scene: { hold: 20_000 } } as SceneElement;
  const bobbing = arm({ motion: [{ kind: "bob", amount: "big", speed: "fast" }] });
  const board = await openBoard(page, "rig-panel", { scene: [long, BODY, bobbing] });
  const play = button(page, "Play this scene");
  const stop = button(page, "Stop");
  const where = { x: ARM.x + 150, y: ARM.y - 20, width: 40, height: 64 };
  // That place with nothing selected: no frame and no handles over it.
  const bare = await picture(page, where);
  const whole = await exported(page);
  const AT_ONCE = { timeout: 1500 };
  const begin = async () => {
    await select(page, ["arm"]);
    await play.click();
    await expect(stop).toBeVisible();
    await expect
      .poll(async () => differing(bare, await picture(page, where)), "it is playing")
      .toBeGreaterThan(40);
  };
  /** The picture is the drawing, and still is a quarter of a second on. */
  const stopped = async (why: string) => {
    await expect.poll(async () => differing(bare, await picture(page, where)), why).toBe(0);
    await page.waitForTimeout(250);
    expect(differing(bare, await picture(page, where)), `${why}, and stays so`).toBe(0);
  };

  // Another selection.
  await begin();
  await select(page, ["body"]);
  await expect(stop, "another selection let the show go").toHaveCount(0, AT_ONCE);
  await expect(play, "and the body's own scene can be played").toBeVisible();
  await stopped("the arm is as it was drawn");

  // A press on bare paper: the press is a click on paper and nothing more — nothing
  // drawn, nothing moved, nothing left selected.
  await begin();
  await clickBoard(board, SCENE.x + SCENE.width - 40, SCENE.y + 40);
  await expect(stop, "a press on the board let the show go").toHaveCount(0, AT_ONCE);
  expect(await selection(page), "a click on paper selects nothing").toEqual([]);
  await expect(play, "nothing is selected: no section, no button").toHaveCount(0);
  await stopped("the board is the drawing");
  expect(await exported(page), "and nothing was drawn or moved by it").toBe(whole);

  // A press on the very thing that is selected changes no selection, and lets the show
  // go all the same: the board is for drawing again.
  await begin();
  await clickBoard(board, BODY.x + 20, BODY.y + 150);
  await expect(stop, "a press on the body let the show go").toHaveCount(0, AT_ONCE);
  await begin();
  await clickBoard(board, ARM.x + 150, ARM.y + 12);
  await expect(stop, "a press on the selected arm let the show go").toHaveCount(0, AT_ONCE);
  expect(await selection(page), "and it is still selected").toEqual(["arm"]);
  await expect(play).toBeVisible();
  expect(await exported(page), "nothing was moved by that press either").toBe(whole);
});
