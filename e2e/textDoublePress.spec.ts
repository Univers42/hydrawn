import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, sceneElements, type SceneElement } from "./board.ts";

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
