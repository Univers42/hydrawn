import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { camera, focusBoard, openBoard, sceneElements, waitForCameraLanded } from "./board.ts";
import {
  SAID,
  astray,
  back,
  board,
  frame,
  noteOf,
  picture,
  placeOf,
  pressMiddle,
  selection,
  together,
  turner,
  words,
} from "./sceneCards.ts";

/**
 * The back of a scene where it is hard (`docs/reference/flip.md`): two fingers, gone close
 * to, a scene in a scene, words with no room or no scene left, and every show having the
 * front. What a card is on an ordinary day is `sceneBack.spec.ts`.
 */

const alive = async (page: Page) =>
  (await sceneElements(page))
    .filter((element) => !element.isDeleted)
    .map((element) => element.id)
    .sort();

const notice = (page: Page) => page.locator(".image-notice");

const zoomTo = (page: Page, id: string, factor: number) =>
  page.evaluate(
    ([id, factor]) => {
      const engine = window.__drawEngine!;
      const box = engine.sceneBoxes().find((each) => each.id === id)!;
      engine.zoomAt(box.x + box.width * 0.6, box.y + box.height * 0.6, factor as number);
    },
    [id, factor] as const,
  );

/** How much of the field's first line is off the window, on its worst side. */
const firstLineOff = (page: Page, name: string) =>
  words(page, name).evaluate((field) => {
    const { left, top } = field.getBoundingClientRect();
    return Math.max(-left, -top, left + 40 - innerWidth, top + 20 - innerHeight);
  });

test.describe("two fingers", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("on a card are a zoom and no click, though the first of them hardly moves", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: board() });
    await page.evaluate(() => window.__drawEngine!.zoomToFitScene("one"));
    await waitForCameraLanded(page);
    await turner(page, "Intro").tap();
    await expect(words(page, "Intro")).toBeVisible();
    await expect(page.locator(".card[data-way]")).toHaveCount(0);
    const at = await placeOf(page, "one");
    const x = at.left + at.x + at.width / 2;
    const y = at.top + at.y + at.height / 2;
    const from = (await camera(page)).scale;
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", ...points: number[]) =>
      client.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: points.map((dx, id) => ({ x: x + dx, y, id })),
      });
    await touch("touchStart", -30);
    await touch("touchStart", -30, 30);
    for (let i = 1; i <= 8; i++) await touch("touchMove", -30 + (i % 2) * 2, 30 + i * 5);
    await touch("touchEnd");
    await expect.poll(async () => (await camera(page)).scale).toBeGreaterThan(from * 1.2);
    // Writing begins a moment after the lift: long enough for it to have begun.
    await page.waitForTimeout(300);
    await expect(words(page, "Intro")).not.toBeFocused();
    expect(await selection(page)).toEqual([]);
  });
});

test.describe("a scene in a scene", () => {
  const nested = () => [
    frame("outer", "Outer", 460, { width: 600, height: 380 }),
    frame("inner", "Inner", 560, { y: 340, width: 260, height: 160, frameId: "outer" }),
    { ...picture("inner", 600), id: "dot", y: 380, width: 80, height: 60 },
  ];

  test("is under the card of the one it is in, with what it holds: Delete takes none of it", async ({
    page,
  }) => {
    const opened = await openBoard(page, "e2e", { scene: nested() });
    await focusBoard(opened);
    await page.evaluate(() => window.__drawEngine!.select(["dot"]));
    await turner(page, "Outer").click();
    await expect(back(page, "Outer")).toBeVisible();
    expect(await selection(page)).toEqual([]);
    await page.keyboard.press("Delete");
    expect(await alive(page)).toEqual(["dot", "inner", "outer"]);
  });

  test("has no button on the back of the other, and its own card is under it too", async ({
    page,
  }) => {
    await openBoard(page, "e2e", { scene: nested() });
    await turner(page, "Inner").click();
    await expect(back(page, "Inner")).toBeVisible();
    await turner(page, "Outer").click();
    await expect(back(page, "Outer")).toBeVisible();
    await expect(turner(page, "Inner")).toHaveCount(0);
    await expect(back(page, "Inner")).toHaveCount(0);
    await turner(page, "Outer").click();
    await expect(back(page, "Inner"), "as she left it").toBeVisible();
  });
});

test.describe("her words are where she sees them", () => {
  for (const factor of [8, 30]) {
    test(`with the scene gone close to, ${factor} times its size`, async ({ page }) => {
      await openBoard(page, "e2e", { scene: board() });
      await turner(page, "Intro").click();
      await zoomTo(page, "one", factor);
      await expect.poll(() => astray(page, "one")).toBeLessThan(1);
      await expect.poll(() => firstLineOff(page, "Intro")).toBeLessThan(0);
      await page.mouse.click(700, 420);
      await expect(words(page, "Intro")).toBeFocused();
      await page.keyboard.type(" Really?");
      await expect.poll(() => firstLineOff(page, "Intro")).toBeLessThan(0);
      await expect(words(page, "Intro")).toHaveValue(`${SAID} Really?`);
      // Still where she was: nothing had to be gone to.
      expect((await camera(page)).scale).toBeCloseTo(factor, 5);
    });
  }

  test("with the card half off the window: a click brings it in", async ({ page }) => {
    await openBoard(page, "e2e", { scene: board() });
    await turner(page, "Intro").click();
    const at = await placeOf(page, "one");
    await page.evaluate((by) => window.__drawEngine!.panBy(by, 0), -at.x - 160);
    await expect.poll(async () => (await placeOf(page, "one")).x).toBeLessThan(-100);
    await expect.poll(() => astray(page, "one")).toBeLessThan(1);
    const now = await placeOf(page, "one");
    await page.mouse.click(now.left + now.x + 290, now.top + now.y + 80);
    await expect(words(page, "Intro")).toBeFocused();
    await expect.poll(() => firstLineOff(page, "Intro")).toBeLessThan(0);
  });
});

test.describe("words with no room", () => {
  test("a long sentence says that there is more of it, and a short one does not", async ({
    page,
  }) => {
    const [first, ...rest] = board();
    const note = "The sea is blue because of light. ".repeat(147);
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note } }, ...rest] });
    await turner(page, "Intro").click();
    await turner(page, "Beach").click();
    const more = (id: string) => page.locator(`[data-back="${id}"] textarea[data-more]`);
    await expect(more("one")).toHaveCount(1);
    await expect(more("two")).toHaveCount(0);
    expect(await more("one").evaluate((field) => getComputedStyle(field).maskImage)).toContain(
      "gradient",
    );
    // Writing on it she scrolls, and sees all of it.
    await pressMiddle(page, "one");
    expect(await words(page, "Intro").evaluate((f) => getComputedStyle(f).maskImage)).toBe("none");
  });

  test("words that are read from the right are set from the right, on a small card too", async ({
    page,
  }) => {
    const [first, ...rest] = board();
    const note = "لماذا البحر أزرق؟ (why?)";
    await openBoard(page, "e2e", { scene: [{ ...first!, scene: { note } }, ...rest] });
    await turner(page, "Intro").click();
    await expect(words(page, "Intro")).toHaveCSS("direction", "rtl");
    // As they are typed, too, where a question stood until then.
    await turner(page, "Beach").click();
    await words(page, "Beach").fill("لماذا");
    await expect(words(page, "Beach")).toHaveCSS("direction", "rtl");
    await page.evaluate(() => window.__drawEngine!.zoomAt(600, 300, 0.5));
    await expect(page.locator('[data-back="one"] .first')).toHaveCSS("direction", "rtl");
  });
});
