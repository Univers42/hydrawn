import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  focusBoard,
  openBoard,
  pickTool,
  rectangleElement,
  regionInk,
  sceneElements,
  selection,
  type SceneElement,
  type SelectHandle,
} from "./board.ts";
import { SCENE, SCENE_ID, sceneFrame } from "./traceCard.ts";

/**
 * A scene that comes in the order she draws it (`docs/reference/pieces.md`): Enter between
 * two pieces, Shift+Enter where the film should pause, colour whenever she lays it — on a
 * laptop, a tablet and a phone.
 *
 * What a piece is on the clock is `ci_pieces.rs`. Here is what a person does and what she is
 * told: every press draws nothing, so every press has to say something.
 */

type Handle = SelectHandle & {
  selectionStyle(): { pieces: { count: number } };
};

const panel = (page: Page): Locator => page.getByRole("complementary", { name: "Style inspector" });
const notice = (page: Page): Locator => page.locator(".image-notice");
const howMany = (page: Page): Promise<number> =>
  page.evaluate(() => (window.__drawEngine as unknown as Handle).selectionStyle().pieces.count);

async function select(page: Page, ids: string[]): Promise<void> {
  await page.evaluate((ids) => (window.__drawEngine as unknown as SelectHandle).select(ids), ids);
}

/** What was drawn, the first of it first: with its key as it is stored. */
type Drawn = SceneElement & { enter?: { at?: number; wait?: number }; acts?: unknown };
const drawn = async (page: Page): Promise<Drawn[]> =>
  ((await sceneElements(page)) as Drawn[]).filter((el) => el.type !== "frame" && !el.isDeleted);

/** Which piece each is in: the whole part of its key, 1 for what has none. */
const inPieces = async (page: Page): Promise<number[]> =>
  (await drawn(page)).map((el) => Math.floor(el.enter?.at ?? 1));

/** A short stroke in the `nth` place of the scene, eight to a row. */
async function stroke(page: Page, box: { x: number; y: number }, nth: number): Promise<void> {
  const x = box.x + SCENE.x + 30 + (nth % 8) * 74;
  const y = box.y + SCENE.y + 40 + Math.floor(nth / 8) * 90;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 25, y + 45, { steps: 4 });
  await page.mouse.move(x + 50, y + 5, { steps: 4 });
  await page.mouse.up();
}

/** Whether the `nth` place has any ink in it as the board is painted now. */
async function painted(page: Page, nth: number): Promise<boolean> {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const [left, top] = [SCENE.x + 26 + (nth % 8) * 74, SCENE.y + 34 + Math.floor(nth / 8) * 90];
  return (await regionInk(page, { left, top, right: left + 60, bottom: top + 60 })) > 0.01;
}

const at = (page: Page, ms: number): Promise<void> =>
  page.evaluate(({ id, ms }) => window.__drawEngine!.setPlayback(id, ms), { id: SCENE_ID, ms });

test("three strokes, Enter, two, Shift+Enter, one: three pieces, the third waiting, and each press said", async ({
  page,
}) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  for (const nth of [0, 1, 2]) await stroke(page, box, nth);
  const before = await page.evaluate(() => window.__drawEngine!.exportJson());

  await page.keyboard.press("Enter");
  await expect(notice(page)).toContainText(
    "Everything drawn so far is piece 1, and comes in together.",
  );
  // Nothing on the board, and nothing written.
  expect(await page.evaluate(() => window.__drawEngine!.exportJson())).toBe(before);
  expect(await activeTool(page)).toBe("freedraw");
  await expect(panel(page).getByText("Piece 2 of this scene.")).toBeVisible();

  // Offered once, there: the rhythm that makes a piece come at each step.
  // Reached with the keys here, tapped on the tablet and the phone below.
  await notice(page).getByRole("button", { name: "Play this scene in steps" }).focus();
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveText(/plays one piece at each step/);
  const frame = (await sceneElements(page)).find((el) => el.id === SCENE_ID)!;
  // About a quarter of a second a step: eight pictures of thirty.
  expect(frame.scene).toMatchObject({ step: 8, enter: "cut" });
  await expect(page.getByRole("application")).toBeFocused();

  // The keys are still the board's after a press of the notice.
  for (const nth of [3, 4]) await stroke(page, box, nth);
  await page.keyboard.press("Shift+Enter");
  await expect(notice(page)).toHaveText("Piece 3, after a pause");
  await stroke(page, box, 5);

  expect(await inPieces(page)).toEqual([1, 1, 1, 2, 2, 3]);
  const all = await drawn(page);
  // What shares a piece has one key, and only the last waits. No act, no group.
  expect(all[3]!.enter!.at).toBe(all[4]!.enter!.at);
  expect(all.map((el) => el.enter?.wait)).toEqual([...Array(5).fill(undefined), 1000]);
  expect(all.flatMap((el) => [...(el.groupIds ?? []), ...((el.acts as unknown[]) ?? [])])).toEqual(
    [],
  );

  // And so it plays: the second piece at the second step, the third a second after it.
  await at(page, 40);
  expect([await painted(page, 0), await painted(page, 3), await painted(page, 5)]).toEqual([
    true,
    false,
    false,
  ]);
  await at(page, 600);
  expect([await painted(page, 2), await painted(page, 4), await painted(page, 5)]).toEqual([
    true,
    true,
    false,
  ]);
  expect(await painted(page, 3)).toBe(true);
  await at(page, 1700);
  expect(await painted(page, 5)).toBe(true);
  await page.evaluate(() => window.__drawEngine!.clearPlayback());
});

test("a pause typed with a comma is the pause she typed", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  await stroke(page, box, 0);
  await page.keyboard.press("Shift+Enter");
  await stroke(page, box, 1);
  const typed = panel(page).getByLabel("Pause before this piece, in seconds");
  await typed.click();
  await typed.press("ControlOrMeta+a");
  await typed.pressSequentially("2,5");
  await typed.press("Enter");
  await expect.poll(async () => (await drawn(page))[1]!.enter!.wait).toBe(2500);
});

test("the tool picked on the bar leaves the keys with the board: Enter is the next piece", async ({
  page,
}) => {
  await openBoard(page, "pieces", { scene: [sceneFrame()] });
  // The first thing done on a board just opened, where nothing has the keys yet.
  await pickTool(page, "Draw");
  await expect(page.getByRole("application")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(notice(page)).toContainText("Piece 1");
});

test("undo takes a press back before it takes her line, and says so", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  await stroke(page, box, 0);
  await page.keyboard.press("Enter");
  await expect(panel(page).getByText("Piece 2 of this scene.")).toBeVisible();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(notice(page)).toContainText("taken back");
  await expect(notice(page).getByRole("button")).toHaveCount(0);
  await expect(panel(page).getByText("Piece 1 of this scene.")).toBeVisible();
  expect(await drawn(page)).toHaveLength(1);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(panel(page).getByText("Piece 2 of this scene.")).toBeVisible();
  await stroke(page, box, 1);
  expect(await inPieces(page)).toEqual([1, 2]);
});

test("a scene she had animated is told to keep its order, and does", async ({ page }) => {
  const shape = (id: string, nth: number, kind: string): SceneElement =>
    ({
      ...rectangleElement(id, SCENE.x + 30 + nth * 74, SCENE.y + 40),
      width: 50,
      height: 45,
      frameId: SCENE_ID,
      enter: { kind },
    }) as unknown as SceneElement;
  const { box } = await openBoard(page, "pieces", {
    scene: [shape("a", 0, "pop"), shape("b", 1, "fade"), sceneFrame()],
  });
  await pickTool(page, "Draw");
  await page.keyboard.press("Enter");
  await expect(notice(page)).toContainText("keeps its order");
  await expect(notice(page).getByRole("button")).toHaveCount(0);
  await expect(panel(page).getByText("Piece 3 of this scene.")).toBeVisible();
  await stroke(page, box, 3);
  expect(await inPieces(page)).toEqual([1, 2, 3]);
  expect((await drawn(page)).map((el) => (el.enter as { kind?: string }).kind)).toEqual([
    "pop",
    "fade",
    undefined,
  ]);
});

test("the offer to play in steps is in the panel once its notice has gone", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  await stroke(page, box, 0);
  const steps = panel(page).getByRole("button", { name: "Play this scene in steps" });
  await expect(steps).toHaveCount(0);
  await page.keyboard.press("Enter");
  await stroke(page, box, 1);
  await steps.click();
  await expect(steps).toHaveCount(0);
  const frame = (await sceneElements(page)).find((el) => el.id === SCENE_ID)!;
  expect(frame.scene).toMatchObject({ enter: "cut" });
  await expect(page.getByRole("application")).toBeFocused();
});

test("a line drawn outside the scene she is cutting is said to be in no piece", async ({
  page,
}) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  await stroke(page, box, 0);
  await page.keyboard.press("Enter");
  await stroke(page, box, 1);
  await page.mouse.move(box.x + SCENE.x + 100, box.y + SCENE.y + SCENE.height + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + SCENE.x + 180, box.y + SCENE.y + SCENE.height + 60, { steps: 5 });
  await page.mouse.up();
  await expect(notice(page)).toContainText("outside the scene");
  await expect(panel(page).getByText(/outside the scene/)).toBeVisible();
  await expect(panel(page).getByText("What you draw joins it.")).toHaveCount(0);
  await stroke(page, box, 2);
  await expect(panel(page).getByText("What you draw joins it.", { exact: false })).toBeVisible();
});

test("a presentation begins with no word of a piece on it", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  await stroke(page, box, 0);
  await page.keyboard.press("Enter");
  await expect(notice(page)).toBeVisible();
  await page.keyboard.press("ControlOrMeta+Alt+p");
  await expect(panel(page)).toHaveCount(0);
  await expect(notice(page)).toHaveCount(0, { timeout: 1_000 });
});

test("the buttons do what the keys do, and the pause is typed or dragged", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Draw");
  await stroke(page, box, 0);
  await panel(page).getByRole("button", { name: "Next piece", exact: true }).click();
  await stroke(page, box, 1);
  const typed = panel(page).getByRole("spinbutton", {
    name: "Pause before this piece, in seconds",
  });
  await expect(typed).toHaveCount(0);

  await panel(page).getByRole("button", { name: "Next, after a pause" }).click();
  await expect(panel(page).getByText("Pause before it — 1 s")).toBeVisible();
  // Before the piece has anything in it, and Enter gives the keys back to the board.
  await typed.fill("2.5");
  await typed.press("Enter");
  await expect(panel(page).getByText("Pause before it — 2.5 s")).toBeVisible();
  await stroke(page, box, 2);
  expect((await drawn(page)).map((el) => el.enter?.wait)).toEqual([undefined, undefined, 2500]);

  // Dragged, once it is there: one step, however far it was dragged.
  const slider = panel(page).getByRole("slider", { name: "Pause before this piece" });
  const track = (await slider.boundingBox())!;
  await page.mouse.move(track.x + track.width / 2, track.y + track.height / 2);
  await page.mouse.down();
  await page.mouse.move(track.x + track.width * 0.3, track.y + track.height / 2, { steps: 4 });
  await page.mouse.move(track.x + 1, track.y + track.height / 2, { steps: 4 });
  await page.mouse.move(track.x + track.width * 0.2, track.y + track.height / 2, { steps: 4 });
  expect((await drawn(page))[2]!.enter!.wait, "nothing written while it is dragged").toBe(2500);
  // What is written is what the slider was let go at, whatever the width of the panel.
  const letGoAt = Number(await slider.inputValue());
  expect(letGoAt).toBeGreaterThan(0);
  expect(letGoAt).toBeLessThan(1.5);
  await page.mouse.up();
  await expect
    .poll(async () => (await drawn(page))[2]!.enter!.wait)
    .toBe(Math.round(letGoAt * 1000));
  await page.getByRole("application").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await drawn(page))[2]!.enter!.wait).toBe(2500);

  // Another day, an earlier piece: selected, it says which it is and what it waits.
  const second = (await drawn(page))[1]!;
  await pickTool(page, "Select");
  await select(page, [second.id]);
  await expect(panel(page).getByText("Piece 2 of this scene.")).toBeVisible();
  await typed.fill("0.4");
  await typed.press("Enter");
  await expect.poll(async () => (await drawn(page))[1]!.enter!.wait).toBe(400);

  // Escape puts back what was there, and the keys are the board's again.
  await typed.fill("9");
  await typed.press("Escape");
  await expect(typed).toHaveValue("0.4");
  await expect(page.getByRole("application")).toBeFocused();
  expect((await drawn(page))[1]!.enter!.wait).toBe(400);
});

test("colour laid under a line she drew two pieces ago comes with that line", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  const loop = async (x: number): Promise<void> => {
    const [cx, cy] = [box.x + SCENE.x + x, box.y + SCENE.y + 180];
    await page.mouse.move(cx + 60, cy);
    await page.mouse.down();
    for (let i = 1; i <= 24; i += 1) {
      const turn = (i / 24) * Math.PI * 2;
      await page.mouse.move(cx + 60 * Math.cos(turn), cy + 60 * Math.sin(turn));
      // A frame each: WebKit keeps the last move of a frame, and the last of a loop is its first.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)));
    }
    await page.mouse.up();
  };
  await pickTool(page, "Draw");
  await loop(100);
  await page.keyboard.press("Enter");
  await loop(300);
  await page.keyboard.press("Enter");
  await loop(500);
  expect(await inPieces(page)).toEqual([1, 2, 3]);

  await page.keyboard.press("b");
  await expect.poll(() => activeTool(page)).toBe("bucketfill");
  await page.mouse.click(box.x + SCENE.x + 300, box.y + SCENE.y + 180);
  await expect.poll(async () => (await drawn(page)).length).toBe(4);
  // Under its line, and in its piece.
  expect(await inPieces(page)).toEqual([1, 2, 2, 3]);
  await page.mouse.click(box.x + SCENE.x + 100, box.y + SCENE.y + 180);
  await expect.poll(() => inPieces(page)).toEqual([1, 1, 2, 2, 3]);
});

test("Enter after a shape is its label's, and begins no piece", async ({ page }) => {
  const { box } = await openBoard(page, "pieces", { scene: [sceneFrame()] });
  await pickTool(page, "Rectangle");
  await page.mouse.move(box.x + SCENE.x + 100, box.y + SCENE.y + 100);
  await page.mouse.down();
  await page.mouse.move(box.x + SCENE.x + 300, box.y + SCENE.y + 200, { steps: 5 });
  await page.mouse.up();
  expect(await selection(page)).toHaveLength(1);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Text editor" })).toBeFocused();
  await expect(notice(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  expect(await howMany(page)).toBe(1);
});

test("with no scene she is told to draw in one, and with Select in hand Enter is nobody's", async ({
  page,
}) => {
  const board = await openBoard(page, "pieces", { scene: [] });
  await focusBoard(board);
  await page.keyboard.press("Enter");
  await expect(notice(page)).toHaveCount(0);
  await pickTool(page, "Draw");
  await expect(panel(page).getByRole("button", { name: "Next piece", exact: true })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(notice(page)).toContainText("Draw in a scene first");
  await expect(notice(page), "and how there comes to be one").toContainText("Frame tool");
});

test("opened again another day, the pieces are there, and are forgotten in one step", async ({
  page: before,
  context,
}) => {
  const { box } = await openBoard(before, "pieces", { scene: [sceneFrame()] });
  await pickTool(before, "Draw");
  await stroke(before, box, 0);
  await before.keyboard.press("Enter");
  await stroke(before, box, 1);
  await before.keyboard.press("Shift+Enter");
  await stroke(before, box, 2);
  const saved = await sceneElements(before);

  // In a tab of its own: the first one is still saving, and WebKit calls a save cut short a throw.
  const page = await context.newPage();
  const again = await openBoard(page, "pieces", { scene: saved });
  await pickTool(page, "Draw");
  await expect(panel(page).getByText("Piece 3 of this scene.")).toBeVisible();
  await stroke(page, again.box, 3);
  expect(await inPieces(page), "what she draws joins the last").toEqual([1, 2, 3, 3]);

  await pickTool(page, "Select");
  await select(page, [SCENE_ID]);
  const forget = panel(page).getByRole("button", { name: "Forget the pieces of this scene" });
  await forget.click();
  await expect
    .poll(async () => (await drawn(page)).map((el) => el.enter))
    .toEqual(Array(4).fill(undefined));
  await expect(forget).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => inPieces(page)).toEqual([1, 2, 3, 3]);
});

// ── A tablet and a phone ────────────────────────────────────────────────────────────

for (const [form, size, mobile] of [
  ["a tablet", { width: 820, height: 1180 }, false],
  ["a phone", { width: 390, height: 844 }, true],
] as const) {
  test.describe(form, () => {
    // No `isMobile` in Firefox (`playwright.config.ts`).
    test.skip(process.env.E2E_BROWSER === "firefox" && mobile, "no phone in this Firefox");
    test.use({
      viewport: size,
      hasTouch: true,
      ...(mobile && process.env.E2E_BROWSER !== "firefox" ? { isMobile: true } : {}),
    });

    test("the next piece is one tap away, with a pause another, and its pause in a sheet", async ({
      page,
    }) => {
      const small = { ...sceneFrame(), x: 20, y: 300, width: 340, height: 191 } as SceneElement;
      const { box } = await openBoard(page, "touch", { scene: [small] });
      const line = async (nth: number): Promise<void> => {
        const [x, y] = [box.x + small.x + 30 + nth * 90, box.y + small.y + 60];
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + 50, y + 50, { steps: 5 });
        await page.mouse.up();
      };
      await page.evaluate(() =>
        (window.__drawEngine as unknown as { setTool(tool: string): void }).setTool("freedraw"),
      );
      const chrome = mobile
        ? page.getByRole("toolbar", { name: "Shape actions" })
        : page.getByRole("complementary", { name: "Style panel" });
      const next = chrome.getByRole("button", { name: "Next piece", exact: true });
      const paused = chrome.getByRole("button", { name: "Next, after a pause" });
      await line(0);
      // The pause has its place from the first line, so that nothing moves under a finger.
      const pause = chrome.getByRole("button", { name: "Pause before this piece" });
      await expect(pause).toBeDisabled();
      const was = (await paused.boundingBox())!;
      for (const button of [next, paused, pause]) {
        const place = (await button.boundingBox())!;
        expect(place.x, "on the screen, not scrolled off it").toBeGreaterThanOrEqual(0);
        expect(place.x + place.width).toBeLessThanOrEqual(size.width);
      }
      await next.tap();
      const steps = notice(page).getByRole("button", { name: "Play this scene in steps" });
      await expect(steps).toBeVisible();
      expect((await steps.boundingBox())!.height).toBeGreaterThanOrEqual(40);
      await steps.tap();
      await line(1);
      await paused.tap();
      await expect(notice(page)).toHaveText("Piece 3, after a pause");
      await line(2);
      expect(await inPieces(page)).toEqual([1, 2, 3]);
      expect(await paused.boundingBox()).toEqual(was);

      await pause.tap();
      const sheet = page.getByRole("dialog", { name: "Pause before this piece" });
      await sheet.getByRole("spinbutton").fill("0.5");
      await sheet.getByRole("spinbutton").press("Enter");
      await expect.poll(async () => (await drawn(page))[2]!.enter!.wait).toBe(500);
      await expect(sheet.getByText("Pause before it — 0.5 s")).toBeVisible();
    });
  });
}
