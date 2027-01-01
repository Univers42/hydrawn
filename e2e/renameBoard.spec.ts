import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { activeTool, openBoard, rectangleElement, sceneElements } from "./board.ts";
import { shownThrough } from "./readThrough.ts";

/**
 * Renaming a board from its header, in the build with a server: what is sent, and where the
 * keys are meanwhile (`docs/reference/shortcuts.md` › Focus). What a name may be, and the
 * browser's own store, are `public/rename.spec.ts` and `renameTitle.test.ts`.
 */

const title = (page: Page) => page.getByTitle("Click to rename");
const field = (page: Page) => page.getByRole("textbox", { name: "Edit board title" });
const canvas = (page: Page) => page.getByRole("application");

const BOX = { ...rectangleElement("box", 500, 300), backgroundColor: "#ffc9c9" };

/** A board with one shape on it, selected, and every rename it sends. */
async function named(page: Page, status = 200, scene = [BOX]): Promise<unknown[]> {
  const sent: unknown[] = [];
  await openBoard(page, "named1", { scene });
  await page.route("**/v1/boards/named1", async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    sent.push(route.request().postDataJSON());
    await route.fulfill({ status, contentType: "application/json", body: "{}" });
  });
  await page.evaluate(() => window.__drawEngine!.select(["box"]));
  return sent;
}

test("the title alone is sent, once, and the header and the tab say it", async ({ page }) => {
  const sent = await named(page);
  await title(page).click();
  await field(page).fill("Blue boats");
  await field(page).press("Enter");
  await expect(title(page)).toHaveText("Blue boats");
  await expect(page).toHaveTitle("Blue boats · Hydrawn");
  await expect.poll(() => sent).toEqual([{ title: "Blue boats" }]);
});

test("a server that refuses it gets the old name back in the header, and she is told", async ({
  page,
}) => {
  await named(page, 500);
  await title(page).click();
  await field(page).fill("Blue boats");
  await field(page).press("Enter");
  await expect(page.getByText("The new name could not be saved.")).toBeVisible();
  await expect(title(page)).toHaveText("E2E");
});

test("the board's keys do nothing to it while a name is typed", async ({ page }) => {
  await named(page);
  await title(page).click();
  await expect(field(page)).toBeFocused();
  for (const key of ["r", "p", "Delete", "Backspace", "Alt+c", "ArrowLeft", "Control+d"]) {
    await page.keyboard.press(key);
  }
  await page.keyboard.press("Escape");
  const [box, ...others] = await sceneElements(page);
  expect(others).toHaveLength(0);
  expect([box!.x, box!.y]).toEqual([500, 300]);
  expect(await activeTool(page)).toBe("select");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(
    await page.evaluate(() => window.__drawEngine!.getSelection()),
    "Escape left the field, and nothing else",
  ).toEqual(["box"]);
  await expect(title(page)).toHaveText("E2E");
});

test("the keys go back to the board she came from", async ({ page }) => {
  await named(page);
  for (const key of ["Enter", "Escape"]) {
    await canvas(page).focus();
    await title(page).click();
    await field(page).fill(`Blue ${key}`);
    await field(page).press(key);
    await expect(canvas(page), key).toBeFocused();
  }
  await page.keyboard.press("r");
  expect(await activeTool(page)).toBe("rectangle");
});

test("reached by Tab, the title keeps her place", async ({ page }) => {
  const sent = await named(page);
  await page.getByRole("button", { name: "Open main menu" }).focus();
  await page.keyboard.press("Tab");
  await expect(title(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(field(page)).toBeFocused();
  // All of it is chosen: what she types takes its place.
  await page.keyboard.type("Blue boats");
  await page.keyboard.press("Enter");
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveText("Blue boats");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Red");
  await page.keyboard.press("Escape");
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toHaveText("Blue boats");
  expect(sent).toHaveLength(1);
});

test("a press elsewhere keeps what was typed", async ({ page }) => {
  const sent = await named(page);
  await title(page).click();
  await field(page).fill("Blue boats");
  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await expect(title(page)).toHaveText("Blue boats");
  await expect.poll(() => sent).toEqual([{ title: "Blue boats" }]);
});

test("a reload while a name is being typed sends it", async ({ page }) => {
  // Nothing on it: a board with a shape is sending its picture too, and WebKit reports the
  // reload that cuts that off as an error of the page.
  const sent = await named(page, 200, []);
  await title(page).click();
  await field(page).fill("Blue boats");
  await page.reload();
  await expect.poll(() => sent).toEqual([{ title: "Blue boats" }]);
});

/**
 * The name is over the board, in the row of the buttons, and a drawing goes on under it: its
 * words on the lines of a drawing were a riddle. What holds it covers what is under it, as the
 * save status beside it does and as the menus do (`emptyBoard.spec.ts`).
 */
/**
 * The board in its opposite colours. Not taken away: a phone's Chromium then draws the edges of
 * the letters over it another way, and that is nothing of the board.
 */
const INVERTED = "canvas { filter: invert(1) }";
for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1440, 900],
] as const) {
  test.describe(`on ${width} by ${height}, nothing of a drawing is read through its name`, () => {
    const hand = width < 1000;
    test.use({ viewport: { width, height }, hasTouch: hand, isMobile: hand });

    for (const theme of ["light", "dark"] as const) {
      test(`at rest or while it is typed, ${theme}`, async ({ page }) => {
        await page.addInitScript((mode) => localStorage.setItem("drawnosaurus:theme", mode), theme);
        const stripes = Array.from({ length: 80 }, (_, at) => ({
          ...rectangleElement(`stripe-${at}`, at * 20 - 40, -200),
          width: 10,
          height: 700,
          backgroundColor: at % 2 ? "#e03131" : "#1971c2",
          fillStyle: "solid",
        }));
        await openBoard(page, "e2e", { scene: stripes });
        // That there is something to read: the row itself lets it through between its parts.
        expect(await shownThrough(page, page.locator(".draw-header"), INVERTED)).toBeGreaterThan(999); // prettier-ignore
        expect.soft(await shownThrough(page, title(page), INVERTED, 4), "at rest").toBe(0);
        await title(page).click();
        await expect(field(page)).toBeFocused();
        // The caret comes and goes, and it is not of the board.
        await field(page).evaluate((input) => (input.style.caretColor = "transparent"));
        expect(await shownThrough(page, field(page), INVERTED, 4), "being typed").toBe(0);
      });
    }
  });
}
