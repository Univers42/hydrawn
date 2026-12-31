import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  focusBoard,
  openBoard,
  patchedElements,
  sceneElements,
  wheelAt,
  type SceneElement,
} from "./board.ts";

/**
 * A scene is a card: its drawing on the front, what is said over it on the back
 * (`docs/reference/flip.md`). Turned by the button beside its name, where it stands; its
 * words are the Script section's, written on either; which cards are turned is this page's
 * for this visit, and no part of the drawing.
 *
 * Where a card is comes from the engine (`sceneBoxes`), and that is what a card is measured
 * against here. `/v1/**` is stubbed (`openBoard`).
 */

const STYLE = {
  angle: 0,
  strokeColor: "#1e1e1e",
  backgroundColor: "transparent",
  fillStyle: "solid",
  strokeWidth: 2,
  strokeStyle: "solid",
  roughness: 0,
  opacity: 100,
  roundness: null,
  seed: 1,
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
};

const SAID = "A little girl asks why the sea is blue.";

const frame = (id: string, name: string, x: number, more: Partial<SceneElement> = {}) =>
  ({
    ...STYLE,
    id,
    type: "frame",
    name,
    x,
    y: 240,
    width: 320,
    height: 200,
    ...more,
  }) as SceneElement;

/** Its drawing: a red sheet as big as the scene, so that a press on it is a press on a drawing. */
const picture = (id: string, x: number) =>
  ({
    ...STYLE,
    id: `drawing-${id}`,
    type: "rectangle",
    x,
    y: 240,
    width: 320,
    height: 200,
    backgroundColor: "#ff0000",
    frameId: id,
  }) as SceneElement;

/** Two scenes side by side: the first says something, the second nothing yet. */
const board = (): SceneElement[] => [
  frame("one", "Intro", 460, { scene: { note: SAID, target: 3600 } }),
  picture("one", 460),
  frame("two", "Beach", 820),
  picture("two", 820),
];

const turner = (page: Page, name: string): Locator =>
  page.getByRole("button", { name: `Turn “${name}” over` });
const back = (page: Page, name: string): Locator =>
  page.getByRole("group", { name: `The back of ${name}` });
const words = (page: Page, name: string): Locator => back(page, name).getByRole("textbox");

/** Where the engine paints scene `id`, and where the canvas is in the page. */
function placeOf(page: Page, id: string) {
  return page.evaluate((id) => {
    const place = window.__drawEngine!.sceneBoxes().find((each) => each.id === id)!;
    const { left, top } = document.querySelector("canvas")!.getBoundingClientRect();
    return { ...place, left, top };
  }, id);
}

/** How far the back of `id` is from where the engine paints its frame: its worst side. */
function astray(page: Page, id: string): Promise<number> {
  return page.evaluate((id) => {
    const place = window.__drawEngine!.sceneBoxes().find((each) => each.id === id)!;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const card = document.querySelector(`[data-back="${id}"]`)?.getBoundingClientRect();
    if (!card) return Infinity;
    return Math.max(
      Math.abs(card.left - canvas.left - place.x),
      Math.abs(card.top - canvas.top - place.y),
      Math.abs(card.width - place.width),
      Math.abs(card.height - place.height),
    );
  }, id);
}

const selection = (page: Page) => page.evaluate(() => window.__drawEngine!.getSelection());

test.describe("one card", () => {
  test("the button by a scene's name turns it over, and back", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    const button = turner(page, "Intro");
    await expect(button).toHaveAttribute("aria-pressed", "false");
    // By the name: under the top of the frame's label, and not past the frame.
    const place = await placeOf(page, "one");
    const at = (await button.boundingBox())!;
    expect(at.y + at.height).toBeLessThanOrEqual(place.top + place.y + 1);
    expect(at.x).toBeGreaterThanOrEqual(place.left + place.x + place.nameWidth);

    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(words(page, "Intro")).toHaveValue(SAID);
    const card = back(page, "Intro");
    await expect(card).toContainText("1");
    await expect(card).toContainText("Intro");
    await expect(card).toContainText(/\d\.\d s/);
    await expect(card).toContainText("No voice yet");
    await expect(back(page, "Beach")).toHaveCount(0);

    await button.click();
    await expect(card).toHaveCount(0);
    await expect(button).toHaveAttribute("aria-pressed", "false");
  });

  test("Escape turns it back before it does anything else to the board", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await focusBoard(opened);
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(back(page, "Intro")).toHaveCount(0);
  });

  test("Alt+R turns the selected scene, and the palette has it too", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await page.evaluate(() => window.__drawEngine!.select(["two"]));
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["two"]));
    await page.keyboard.press("Alt+r");
    await expect(back(page, "Beach")).toBeVisible();
    await page.keyboard.press("Alt+r");
    await expect(back(page, "Beach")).toHaveCount(0);

    await page.keyboard.press("ControlOrMeta+/");
    await page.keyboard.type("turn this scene");
    await page.keyboard.press("Enter");
    await expect(back(page, "Beach")).toBeVisible();
  });

  test("what is said is text, whatever is written in it", async ({ page }) => {
    const nasty = '<img src=x onerror="window.__ran = true"><b>bold</b>';
    const [first, ...rest] = board();
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note: nasty } }, ...rest] });
    await turner(page, "Intro").click();
    await expect(words(page, "Intro")).toHaveValue(nasty);
    await expect(back(page, "Intro").locator("img, b")).toHaveCount(0);
    expect(await page.evaluate(() => (window as { __ran?: boolean }).__ran)).toBeUndefined();
  });
});

test.describe("hers alone", () => {
  test("turning writes nothing, and a show has the front", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    const before = JSON.stringify(await sceneElements(page));
    await turner(page, "Intro").click();
    await expect(back(page, "Intro")).toBeVisible();
    expect(JSON.stringify(await sceneElements(page))).toBe(before);
    await page.keyboard.press("ControlOrMeta+Alt+p");
    await expect(page.getByRole("button", { name: "Exit presentation" })).toBeVisible();
    await expect(back(page, "Intro")).toHaveCount(0);
    await expect(turner(page, "Intro")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(back(page, "Intro")).toBeVisible();
    // Longer than an autosave waits.
    await page.waitForTimeout(1500);
    expect(await patchedElements(page)).toEqual([]);
  });
});

test.describe("it stays on its frame", () => {
  test("through a pan, a zoom, and in the middle of a drag", async ({ page }) => {
    const opened = await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    await expect(words(page, "Intro")).toBeVisible();
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await wheelAt(opened, { x: 700, y: 560 }, { x: 40, y: 30 });
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 1.2));
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);

    // By its edge, just outside the paper: the scene is taken, not a drawing under the card.
    const from = await placeOf(page, "one");
    const edge = { x: from.left + from.x - 2, y: from.top + from.y + from.height / 2 };
    await page.mouse.move(edge.x, edge.y);
    await page.mouse.down();
    await page.mouse.move(edge.x + 60, edge.y + 40, { steps: 5 });
    await expect.poll(async () => (await placeOf(page, "one")).x - from.x).toBeGreaterThan(40);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await page.mouse.up();
    expect(await selection(page)).toEqual(["one"]);

    // By its corner, once it is selected.
    const now = await placeOf(page, "one");
    const corner = { x: now.left + now.x + now.width, y: now.top + now.y + now.height };
    await page.mouse.move(corner.x + 8, corner.y + 8);
    await page.mouse.down();
    await page.mouse.move(corner.x + 48, corner.y + 38, { steps: 5 });
    await expect
      .poll(async () => (await placeOf(page, "one")).width - now.width)
      .toBeGreaterThan(20);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    await page.mouse.up();
  });
});
