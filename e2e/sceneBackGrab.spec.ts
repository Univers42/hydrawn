import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, sceneElements, type SceneElement } from "./board.ts";
import {
  back,
  board,
  frame,
  picture,
  placeOf,
  pressMiddle,
  selection,
  words,
} from "./sceneCards.ts";

/**
 * The edge of a turned scene is taken where the edge of its front is
 * (`docs/reference/flip.md` › "Its edge"): on the line, and as far in and out of it. Which
 * press that is the engine says (`turnedSceneAt`).
 */

const SIDES = {
  left: [-1, 0],
  right: [1, 0],
  top: [0, -1],
  bottom: [0, 1],
} as const;
type Side = keyof typeof SIDES;

/** From the line: outside it more than nothing, inside it less. */
const DISTANCES = [3, 0, -2, -6];

/** A scene with a drawing well inside it, so that its front's edge is under nothing. */
const lone = (): SceneElement[] => [
  frame("one", "Intro", 460),
  { ...picture("one", 560), y: 300, width: 80, height: 60 },
];

/** A point `out` pixels out of `side`, off its middle, where a selected scene has a handle. */
async function pointAt(page: Page, id: string, side: Side, out: number) {
  const { x, y, width, height, left, top } = await placeOf(page, id);
  const [dx, dy] = SIDES[side];
  return {
    x: left + x + (dx === 0 ? width * 0.7 : dx < 0 ? -out : width + out),
    y: top + y + (dy === 0 ? height * 0.7 : dy < 0 ? -out : height + out),
  };
}

/** Whether a drag of 50 by 30 that begins there takes the scene with it. */
async function carries(page: Page, side: Side, out: number): Promise<boolean> {
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  const from = await placeOf(page, "one");
  const at = await pointAt(page, "one", side, out);
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y + 30, { steps: 4 });
  await page.mouse.up();
  const to = await placeOf(page, "one");
  const moved = Math.abs(to.x - from.x - 50) < 1 && Math.abs(to.y - from.y - 30) < 1;
  if (moved) await page.evaluate(() => window.__drawEngine!.undo());
  return moved;
}

const turn = (page: Page, id: string) => page.locator(`[data-turn="${id}"]`).click();

for (const zoom of [0.5, 1, 3]) {
  test(`at ${zoom * 100}% its edge is taken where its front's is`, async ({ page }) => {
    await openBoard(page, "e2e", { scene: lone() });
    const { x, y, width, height } = await placeOf(page, "one");
    await page.evaluate(
      ([x, y, by]) => window.__drawEngine!.zoomAt(x!, y!, by!),
      [x + width / 2, y + height / 2, zoom],
    );
    // Three times its size it is taller than the window: two of its sides are in it.
    const sides: Side[] = zoom > 1 ? ["left", "right"] : ["left", "right", "top", "bottom"];
    const taken = async () => {
      const told: Record<string, boolean> = {};
      for (const side of sides)
        for (const out of DISTANCES) told[`${side} ${out}`] = await carries(page, side, out);
      return told;
    };
    const front = await taken();
    expect(Object.values(front), "every one of them, on the front").not.toContain(false);
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Alt+r");
    await expect(page.locator('[data-back="one"]')).toBeVisible();
    await expect(page.locator(".card[data-way]")).toHaveCount(0);
    expect(await taken()).toEqual(front);
  });
}

test("the scene is taken by it, and not a drawing that reaches the edge under the card", async ({
  page,
}) => {
  await openBoard(page, "e2e", { scene: board() });
  await turn(page, "one");
  await expect(back(page, "Intro")).toBeVisible();
  const drawing = async () =>
    (await sceneElements(page)).find((element) => element.id === "drawing-one")!;
  const before = await drawing();
  const at = await pointAt(page, "one", "left", -2);
  await page.mouse.move(at.x, at.y);
  await expect(page.locator(".canvas-host")).toHaveCSS("cursor", "move");
  await page.mouse.down();
  await page.mouse.move(at.x + 50, at.y + 30, { steps: 4 });
  await page.mouse.up();
  expect(await selection(page)).toEqual(["one"]);
  const after = await drawing();
  expect([after.x - before.x, after.y - before.y], "with its scene").toEqual([50, 30]);
});

test("a click on it selects the scene, and one further in writes", async ({ page }) => {
  await openBoard(page, "e2e", { scene: board() });
  await turn(page, "one");
  const edge = await pointAt(page, "one", "left", -4);
  await page.mouse.click(edge.x, edge.y);
  expect(await selection(page)).toEqual(["one"]);
  // Writing begins a moment after a click: long enough for it to have begun.
  await page.waitForTimeout(300);
  await expect(back(page, "Intro").locator("textarea:focus")).toHaveCount(0);
  const further = await pointAt(page, "one", "left", -30);
  await page.mouse.click(further.x, further.y - 80);
  await expect(words(page, "Intro")).toBeFocused();
});

test("a locked scene is not carried by it", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [{ ...lone()[0]!, locked: true }, lone()[1]!] });
  await turn(page, "one");
  await expect(back(page, "Intro")).toBeVisible();
  for (const out of DISTANCES) expect(await carries(page, "left", out)).toBe(false);
});

test("of two cards, the one on top has its edge where it lies over the other", async ({ page }) => {
  await openBoard(page, "e2e", {
    scene: [
      frame("under", "Under", 460, { width: 400, height: 300 }),
      frame("one", "Over", 640, { y: 300, width: 400, height: 300 }),
    ],
  });
  await page.evaluate(() => window.__drawEngine!.select(["under"]));
  await page.keyboard.press("Alt+r");
  await page.evaluate(() => window.__drawEngine!.select(["one"]));
  await page.keyboard.press("Alt+r");
  await expect(page.locator("[data-back]")).toHaveCount(2);
  const { x, y, left, top } = await placeOf(page, "one");
  // Three pixels out of its left side, and on the card under it.
  await page.evaluate(() => window.__drawEngine!.clearSelection());
  await page.mouse.move(left + x - 3, top + y + 80);
  await page.mouse.down();
  await page.mouse.move(left + x + 47, top + y + 110, { steps: 4 });
  await page.mouse.up();
  expect((await placeOf(page, "one")).x - x).toBeCloseTo(50, 0);
});

/**
 * Two shapes selected outside the scene, and its right edge in the box round them: one more
 * thing in that box (`grabSelected.spec.ts`; `ci_scene_edge_in_selection.rs`).
 */
test.describe("in the box round a selection", () => {
  const PLACES = {
    one: [460, 240],
    "drawing-one": [460, 240],
    above: [850, 180],
    below: [560, 520],
  };

  /** The scene turned, the two selected, and the mouse on the edge. */
  async function onTheEdge(page: Page) {
    const shape = (id: "above" | "below") => ({
      ...rectangleElement(id, ...(PLACES[id] as [number, number])),
      backgroundColor: "#ffc9c9",
    });
    await openBoard(page, "e2e", {
      scene: [frame("one", "Intro", 460), picture("one", 460), shape("above"), shape("below")],
    });
    await turn(page, "one");
    await expect(back(page, "Intro")).toBeVisible();
    await page.evaluate(() => window.__drawEngine!.select(["above", "below"]));
    const at = await pointAt(page, "one", "right", -2);
    await page.mouse.move(at.x, at.y);
    await expect(page.locator(".canvas-host")).toHaveCSS("cursor", "move");
    return at;
  }

  /** How far each is from where it was put. */
  async function moved(page: Page) {
    const now = await sceneElements(page);
    return Object.fromEntries(
      Object.entries(PLACES).map(([id, [x, y]]) => {
        const element = now.find((one) => one.id === id)!;
        return [id, [Math.round(element.x - x!), Math.round(element.y - y!)]];
      }),
    );
  }

  const STILL = { one: [0, 0], "drawing-one": [0, 0], above: [0, 0], below: [0, 0] };

  test("a drag on it carries the selection and leaves the scene", async ({ page }) => {
    const at = await onTheEdge(page);
    expect(await moved(page)).toEqual(STILL);
    await page.mouse.down();
    await page.mouse.move(at.x + 50, at.y + 30, { steps: 4 });
    await page.mouse.up();
    expect((await selection(page)).sort()).toEqual(["above", "below"]);
    expect(await moved(page)).toEqual({ ...STILL, above: [50, 30], below: [50, 30] });
  });

  test("a click on it takes the scene alone", async ({ page }) => {
    await onTheEdge(page);
    await page.mouse.down();
    expect((await selection(page)).sort(), "not at the press").toEqual(["above", "below"]);
    await page.mouse.up();
    await expect.poll(() => selection(page)).toEqual(["one"]);
    expect(await moved(page)).toEqual(STILL);
  });
});

test.describe("with a finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("the edge of a small one is taken, and its middle writes", async ({ page, browserName }) => {
    // CDP is how a finger is dragged, and only Chromium speaks it.
    test.skip(browserName !== "chromium", "a finger is dragged through Chromium's own protocol");
    await openBoard(page, "e2e", {
      scene: [frame("one", "Intro", 150, { y: 300, width: 60, height: 100 })],
    });
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await page.keyboard.press("Alt+r");
    await expect(page.locator('[data-back="one"]')).toBeVisible();
    await page.evaluate(() => window.__drawEngine!.clearSelection());
    const from = await placeOf(page, "one");
    const at = await pointAt(page, "one", "left", -4);
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: x === undefined ? [] : [{ x, y: y! }],
      });
    await touch("touchStart", at.x, at.y);
    for (let i = 1; i <= 5; i++) await touch("touchMove", at.x + i * 10, at.y + i * 6);
    await touch("touchEnd");
    await expect.poll(async () => (await placeOf(page, "one")).x - from.x).toBeCloseTo(50, 0);
    await page.evaluate(() => window.__drawEngine!.clearSelection());
    await pressMiddle(page, "one");
    await expect(words(page, "Intro")).toBeFocused();
  });
});
