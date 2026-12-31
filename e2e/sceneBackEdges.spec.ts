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
