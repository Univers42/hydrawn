import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import {
  openBoard,
  rectangleElement,
  sceneElements,
  waitForCameraStable,
  type SceneElement,
} from "./board.ts";
import { back, board as cards, frame, placeOf, turner, words as said } from "./sceneCards.ts"; // prettier-ignore

/**
 * A double press on a text whose own second press has opened its editor already, as a press on
 * the one selected text does. The browser says "double click" after that, in whole pixels where
 * a press has fractions: read again, it can be of the thing beside. The board then opened a
 * second editor in the middle of the first, which wrote its word into the second thing and left
 * neither open. The oracle hears no double click while a text is written
 * (`App.tsx@1118751f:7190-7196`).
 */

const editor = (page: Page) => page.locator("textarea[aria-label='Text editor']");

const words = async (page: Page): Promise<string[]> =>
  (await sceneElements(page)).flatMap((each) => (each.type === "text" ? [each.text ?? ""] : []));

test("a double click heard while a text is written opens nothing else, and writes nothing", async ({
  page,
}) => {
  const word = {
    ...rectangleElement("t1", 600, 300),
    type: "text",
    text: "Went well",
    originalText: "Went well",
    width: 90,
    height: 25,
    fontSize: 20,
    fontFamily: 1,
  } as SceneElement;
  const board = await openBoard(page, "e2e", { scene: [word, rectangleElement("r1", 600, 400)] });
  const on = { x: board.box.x + 640, y: board.box.y + 312 };
  await page.mouse.click(on.x, on.y);
  await page.mouse.click(on.x, on.y);
  await expect(editor(page)).toHaveValue("Went well");
  await board.canvas.dispatchEvent("dblclick", {
    clientX: board.box.x + 640,
    clientY: board.box.y + 440,
    bubbles: true,
  });
  await expect(editor(page)).toHaveValue("Went well");
  await editor(page).evaluate((text: HTMLTextAreaElement) => text.setSelectionRange(99, 99));
  await page.keyboard.type(", twice");
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveCount(0);
  await expect.poll(() => words(page)).toEqual(["Went well, twice"]);
});

test("nor does one heard while the words of a card are written, which are the page's own field", async ({
  page,
}) => {
  const board = await openBoard(page, "e2e", { scene: cards() });
  await turner(page, "Beach").click();
  await said(page, "Beach").waitFor();
  const { x, y, width, height } = await placeOf(page, "two");
  await page.mouse.dblclick(board.box.x + x + width / 2, board.box.y + y + height / 2);
  await expect(said(page, "Beach")).toBeFocused();
  // Of a shape on the front of the scene beside, then of the empty board.
  for (const [left, top] of [
    [620, 340],
    [700, 600],
  ] as const) {
    await board.canvas.dispatchEvent("dblclick", {
      clientX: board.box.x + left,
      clientY: board.box.y + top,
      bubbles: true,
    });
    await expect(editor(page)).toHaveCount(0);
    await expect(said(page, "Beach")).toBeFocused();
  }
  await page.keyboard.type("A wide beach");
  await expect(said(page, "Beach")).toHaveValue("A wide beach");
  expect(await sceneElements(page)).toHaveLength(4);
});

for (const delay of [40, 110, 220]) {
  test(`a small card pressed twice, ${delay} ms apart, is written on, and nothing else opens`, async ({
    page,
  }) => {
    const board = await openBoard(page, "e2e", {
      scene: [frame("one", "Intro", 300, { y: 560, width: 80, height: 120 })],
    });
    await page.evaluate(() => window.__drawEngine!.select(["one"]));
    await board.canvas.focus();
    await page.keyboard.press("Alt+r");
    await expect(back(page, "Intro")).toBeVisible();
    await expect(page.locator(".card[data-way]")).toHaveCount(0);
    const { x, y, width, height } = await placeOf(page, "one");
    await page.mouse.move(board.box.x + x + width / 2, board.box.y + y + height / 2);
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(delay);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await waitForCameraStable(page);
    await expect(editor(page)).toHaveCount(0);
    await expect(said(page, "Intro")).toBeFocused();
    expect(await sceneElements(page)).toHaveLength(1);
  });
}
