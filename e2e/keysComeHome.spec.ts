import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  activeTool,
  clickElement,
  openBoard,
  rectangleElement,
  sceneElements,
  selection,
  type SceneElement,
} from "./board.ts";
import { FILE_MICROPHONE, fakeMicrophone, fakeMicrophoneArgs } from "./voice.ts";

/**
 * The keys come home (`docs/reference/shortcuts.md` › "The keys come home"): a mouse that
 * presses something beside the board borrows the keys, and the board has them again when
 * it is done. One test a row of that table. Somebody working by keyboard keeps her place:
 * what the keyboard opened or pressed is where the focus stays.
 */

if (FILE_MICROPHONE) test.use({ launchOptions: { args: fakeMicrophoneArgs() } });

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const boardTab = (page: Page) => page.getByRole("dialog", { name: "Board" });
const canvas = (page: Page) => page.getByRole("application");
const step = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "The steps of a video" })
    .getByRole("button", { name, exact: true });

const frame = (id: string, x: number, name: string, note = ""): SceneElement =>
  ({
    ...rectangleElement(id, x, 0),
    type: "frame",
    width: 640,
    height: 360,
    name,
    scene: { note, target: 2000 },
  }) as SceneElement;

const TWO = [frame("one", 0, "Opening", "Once there was a map."), frame("two", 800, "Middle")];

const box = (more: Partial<SceneElement> = {}): SceneElement =>
  ({ ...rectangleElement("box", 500, 300), width: 160, height: 120, ...more }) as SceneElement;

/** Presses and lets go in the middle of `target`, with nothing assumed of the focus. */
async function press(page: Page, target: Locator): Promise<void> {
  const at = (await target.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
}

test("R works before any click: the page opens with the keys on the board", async ({ page }) => {
  await openBoard(page, "keys");
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("r");
  expect(await activeTool(page)).toBe("rectangle");
});

test("Ctrl+Z after dragging Opacity takes the opacity back", async ({ page }) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  await clickElement(board, 0);
  const slider = inspector(page).getByRole("slider", { name: "Opacity" });
  // The panel is longer than an 800px window: she rolls it to the slider, as the mouse would.
  await slider.scrollIntoViewIfNeeded();
  const at = (await slider.boundingBox())!;
  await page.mouse.move(at.x + at.width - 8, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 4 });
  await page.mouse.up();
  const opacity = async () => (await sceneElements(page))[0]!.opacity;
  await expect.poll(opacity).not.toBe(100);
  await expect(canvas(page), "the slider was let go").toBeFocused();
  await page.keyboard.press("Control+z");
  await expect.poll(opacity).toBe(100);
});

test("Ctrl+Z and Ctrl+Shift+Z work with the focus on a slider, on nothing, and in the header — and not in a text", async ({
  page,
}) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  await clickElement(board, 0);
  const opacity = async () => (await sceneElements(page))[0]!.opacity;
  const slider = inspector(page).getByRole("slider", { name: "Opacity" });
  const places: Record<string, () => Promise<void>> = {
    "a slider": () => slider.focus(),
    nothing: () => page.evaluate(() => (document.activeElement as HTMLElement).blur()),
    "the header": () => page.getByRole("button", { name: "Open main menu" }).focus(),
  };
  for (const [where, goThere] of Object.entries(places)) {
    await page.evaluate(() => window.__drawEngine!.applyStyle({ opacity: 40 }));
    await expect.poll(opacity).toBe(40);
    await goThere();
    await page.keyboard.press("Control+z");
    await expect.poll(opacity, `undone from ${where}`).toBe(100);
    await goThere();
    await page.keyboard.press("Control+Shift+z");
    await expect.poll(opacity, `redone from ${where}`).toBe(40);
    await page.evaluate(() => window.__drawEngine!.applyStyle({ opacity: 100 }));
  }

  await page.evaluate(() => window.__drawEngine!.applyStyle({ opacity: 40 }));
  await page.getByRole("button", { name: "Board panel" }).click();
  await boardTab(page).getByPlaceholder("Write a message").count();
  await page.getByTitle("Click to rename").click();
  await page.keyboard.type("x");
  await page.keyboard.press("Control+z");
  expect(await opacity(), "the title's own undo, and not the board's").toBe(40);
});

test("P after pressing Scene 2 takes the pencil", async ({ page }) => {
  await openBoard(page, "keys", { scene: TWO });
  await page.getByRole("button", { name: "Board panel" }).click();
  await expect(boardTab(page)).toBeVisible();
  await expect(canvas(page), "the panel, opened with the mouse, takes no key").toBeFocused();
  await press(page, page.getByRole("button", { name: "Scene 2: Middle" }));
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("p");
  expect(await activeTool(page)).toBe("freedraw");
});

test("the header's menu and a dialog, shut with the mouse, leave the keys on the board", async ({
  page,
}) => {
  await openBoard(page, "keys");
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Export image/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(canvas(page)).toBeFocused();
  await page.getByRole("button", { name: "Keyboard shortcuts" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("o");
  expect(await activeTool(page)).toBe("ellipse");
});

test("a dialog opened from the keyboard gives the focus back to what opened it", async ({
  page,
}) => {
  await openBoard(page, "keys");
  const help = page.getByRole("button", { name: "Keyboard shortcuts" });
  // Pressed with the mouse first: what that borrowed is not remembered.
  await help.click();
  await page.keyboard.press("Escape");
  await help.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeFocused();
});

test("a choice pressed with the focus in the panel leaves it there", async ({ page }) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  await clickElement(board, 0);
  const slider = inspector(page).getByRole("slider", { name: "Opacity" });
  await slider.focus();
  await inspector(page).getByRole("radio", { name: "Fades in" }).click();
  await expect(slider).toBeFocused();
});

test("Escape on a button or a choice of the panel goes to the board, the selection kept, and the next lets it go", async ({
  page,
}) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  await clickElement(board, 0);
  const places = [
    inspector(page).getByRole("slider", { name: "Opacity" }),
    inspector(page).getByRole("button", { name: "Bring to front" }),
    inspector(page).getByRole("radio", { checked: true }).first(),
  ];
  for (const place of places) {
    await place.focus();
    await page.keyboard.press("Escape");
    await expect(canvas(page)).toBeFocused();
    expect(await selection(page), "still selected").toEqual(["box"]);
  }
  await page.keyboard.press("Escape");
  expect(await selection(page)).toEqual([]);
});

test("Escape goes one step at a time: the scene row to the board, the selection, then the panel", async ({
  page,
}) => {
  await openBoard(page, "keys", { scene: TWO });
  await page.evaluate(() => window.__drawEngine!.select(["one"]));
  await page.getByRole("button", { name: "Board panel" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Scene 1: Opening" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(canvas(page)).toBeFocused();
  await expect(boardTab(page)).toBeVisible();
  expect(await selection(page)).toEqual(["one"]);
  await page.keyboard.press("Escape");
  expect(await selection(page)).toEqual([]);
  await expect(boardTab(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(boardTab(page)).toBeHidden();
  await expect(canvas(page)).toBeFocused();
});

test("typing on after Enter goes on in the same sentence, which is kept", async ({ page }) => {
  await openBoard(page, "keys", { scene: TWO });
  await page.getByRole("button", { name: "Board panel" }).click();
  await step(page, "Script").click();
  const sentence = page.getByRole("textbox", { name: "What is said in scene 2" });
  await sentence.click();
  await page.keyboard.type("Then a river");
  await page.keyboard.press("Enter");
  const note = async (id: string) =>
    (await sceneElements(page)).find((each) => each.id === id)!.scene?.note;
  await expect.poll(() => note("two")).toBe("Then a river");
  await expect(sentence).toBeFocused();
  await page.keyboard.type(" came");
  await page.keyboard.press("Enter");
  await expect.poll(() => note("two")).toBe("Then a river came");

  // Escape: what was kept is back, and the keys are the board's. The panel stays.
  await page.keyboard.type(" and went");
  await page.keyboard.press("Escape");
  await expect(sentence).toHaveValue("Then a river came");
  await expect(canvas(page)).toBeFocused();
  await expect(boardTab(page)).toBeVisible();
  await page.waitForTimeout(100);
  expect(await note("two")).toBe("Then a river came");
});

test("recorded from the keyboard, the focus goes with the take: Stop and keep, then Listen", async ({
  page,
}) => {
  test.skip(process.env.E2E_BROWSER === "webkit", "the image's WebKit has no MediaRecorder");
  if (!FILE_MICROPHONE) await fakeMicrophone(page);
  await openBoard(page, "keys", { scene: TWO });
  await page.getByRole("button", { name: "Board panel" }).click();
  await step(page, "Voice").click();
  const row = boardTab(page).getByRole("group", { name: "Voice of scene 1", exact: true });
  const prompter = page.getByRole("status", { name: /^Recording/ });
  const listen = row.getByRole("button", { name: "Listen" });
  const again = row.getByRole("button", { name: "Record again" });

  await row.getByRole("button", { name: "Record", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(row.getByRole("button", { name: "Stop and keep" })).toBeFocused({ timeout: 15_000 });
  await expect(prompter.getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Space");
  await expect(listen, "kept: on Listen, in the same row").toBeFocused({ timeout: 15_000 });

  // Escape stops and keeps too; only Cancel throws a take away.
  const voice = () =>
    page.evaluate(() =>
      JSON.stringify(
        (window.__drawEngine as unknown as { sceneVoices(): unknown[] }).sceneVoices(),
      ),
    );
  const first = await voice();
  await again.focus();
  await page.keyboard.press("Enter");
  await expect(prompter.getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  await page.keyboard.press("Escape");
  await expect(listen).toBeFocused({ timeout: 15_000 });
  await expect(boardTab(page), "and nothing else was shut").toBeVisible();
  const second = await voice();
  expect(second, "another take").not.toBe(first);

  await again.focus();
  await page.keyboard.press("Enter");
  await expect(prompter.getByText("Recording 0:01")).toBeVisible({ timeout: 15_000 });
  await row.getByRole("button", { name: "Cancel" }).focus();
  await page.keyboard.press("Enter");
  await expect(prompter).toBeHidden({ timeout: 15_000 });
  expect(await voice(), "thrown away").toBe(second);
  await expect(again).toBeFocused();
});

test("an act added or taken away from the keyboard keeps the focus in its list", async ({
  page,
}) => {
  const board = await openBoard(page, "keys", { scene: [frame("one", 380, "Opening"), box()] });
  await page.evaluate(() => window.__drawEngine!.select(["box"]));
  expect(board).toBeTruthy();
  const add = inspector(page).getByRole("button", { name: "+ Add a gesture" });
  await add.focus();
  await page.keyboard.press("Enter");
  const act = (index: number) => inspector(page).locator(`[data-act="${index}"]`);
  await expect(act(0).locator('[data-field="at"]')).toBeFocused();
  await add.focus();
  await page.keyboard.press("Enter");
  await expect(act(1).locator('[data-field="at"]')).toBeFocused();

  // The first one gone, the next is where it was; the last one gone, "+ Add a gesture".
  await act(0).getByRole("button").first().focus();
  await page.keyboard.press("Enter");
  await act(0)
    .getByRole("button", { name: /^Remove/ })
    .focus();
  await page.keyboard.press("Enter");
  await expect(act(1)).toHaveCount(0);
  await expect(act(0).getByRole("button").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await act(0)
    .getByRole("button", { name: /^Remove/ })
    .focus();
  await page.keyboard.press("Enter");
  await expect(add).toBeFocused();

  // With the mouse the keys were never lent.
  await canvas(page).focus();
  await add.click();
  await expect(canvas(page)).toBeFocused();
});

// The browser may run what a release put off only once the next press is down, on a page
// that is busy drawing: the slider then lost the focus, and wrote its value, mid-drag.
test("the end of one press never takes the keys from the next", async ({ page }) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  await clickElement(board, 0);
  const slider = inspector(page).getByRole("slider", { name: "Opacity" });
  await slider.scrollIntoViewIfNeeded();
  await slider.evaluate((node: HTMLElement) => {
    const on = (type: string) =>
      node.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true }));
    window.dispatchEvent(new PointerEvent("pointerup"));
    on("pointerdown");
    node.focus();
  });
  await page.evaluate(() => new Promise((done) => setTimeout(done, 100)));
  await expect(slider, "still being dragged").toBeFocused();
});

test("a tool picked in More with Enter leaves the keys on the board", async ({ page }) => {
  await openBoard(page, "keys");
  const more = page.getByRole("button", { name: "More tools" });
  await more.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "More tools" })).toBeHidden();
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("v");
  expect(await activeTool(page)).toBe("select");

  // Opened with the mouse, the menu took no key: Escape shuts it all the same, and only it.
  await more.click();
  await expect(page.getByRole("menu", { name: "More tools" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "More tools" })).toBeHidden();
  await expect(canvas(page)).toBeFocused();
});

test("Present left, the keys are the board's", async ({ page }) => {
  await openBoard(page, "keys", { scene: TWO });
  await page.getByRole("button", { name: "Board panel" }).click();
  await boardTab(page).getByRole("button", { name: "Present", exact: true }).click();
  await expect(page.getByRole("group", { name: "Presentation controls" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("group", { name: "Presentation controls" })).toBeHidden();
  await expect(canvas(page)).toBeFocused();
  await page.keyboard.press("p");
  expect(await activeTool(page)).toBe("freedraw");
});

test("Escape shuts a message before it lets the selection go", async ({ page }) => {
  await openBoard(page, "keys", { scene: [box()] });
  await page.evaluate(() => window.__drawEngine!.select(["box"]));
  await page.keyboard.press("Control+Alt+c");
  const message = page.getByText("Copied styles.");
  await expect(message).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(message).toBeHidden();
  expect(await selection(page)).toEqual(["box"]);
  await page.keyboard.press("Escape");
  expect(await selection(page)).toEqual([]);
});

test("a button pressed with no pointer, by a voice or a screen reader, keeps the focus it was given", async ({
  page,
}) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  // The mouse was on the board before: that press is over, and speaks for no later one.
  await clickElement(board, 0);
  const style = inspector(page).getByRole("button", { name: "Style", exact: true });
  await style.evaluate((button: HTMLElement) => {
    button.focus();
    button.click();
  });
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => setTimeout(done, 100))),
  );
  await expect(style).toBeFocused();
  await style.press("Enter");

  // And a press of the mouse, whose keys were the board's, still brings them home.
  await canvas(page).focus();
  await press(page, inspector(page).getByRole("slider", { name: "Opacity" }));
  await expect(canvas(page)).toBeFocused();
});

test("an arrow after a click on a choice goes on in its row, and moves no drawing", async ({
  page,
}) => {
  const board = await openBoard(page, "keys", { scene: [box()] });
  await clickElement(board, 0);
  const x = async () => (await sceneElements(page))[0]!.x;
  const radio = (name: string) => inspector(page).getByRole("radio", { name, exact: true });
  await radio("Fades in").click();
  await expect(canvas(page), "the keys are the board's: a letter is a tool's").toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(radio("Drawn")).toBeFocused();
  await expect(inspector(page).getByText("Trying Drawn. Enter keeps it.")).toBeVisible();
  expect(await x(), "the drawing is where it was").toBe(500);

  // Back on the board, by a press on it, the arrows are the drawing's again.
  await clickElement(board, 0);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(x).toBe(499);
});
