import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import {
  card,
  drawAndSave,
  drawingReady,
  fillableQuota,
  openApp,
  openMyDrawings,
  saveLine,
} from "./drawing.ts";
import { watch } from "./ownFiles.ts";

/**
 * A drawing's name, changed where it is read: in the header
 * (`docs/reference/architecture.md` › "A rename is not an edit of the drawing"). Nobody in
 * this build could: every drawing stayed "Drawing" and its day.
 */

const title = (page: Page) => page.getByTitle("Click to rename");
const field = (page: Page) => page.getByRole("textbox", { name: "Edit board title" });

test("a drawing is renamed in the header, the tab, the list and after a reload, and nothing is sent", async ({
  page,
  baseURL,
}) => {
  const { left, sockets } = watch(page, baseURL);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await title(page).click();
  await expect(field(page)).toBeFocused();
  await field(page).fill("  Blue boats ");
  await field(page).press("Enter");

  await expect(title(page)).toHaveText("Blue boats");
  await expect(page).toHaveTitle("Blue boats · Hydrawn");
  await expect(saveLine(page), "no edit of the drawing").toHaveText("Saved");
  await openMyDrawings(page);
  await expect(card(page, slug).locator(".title")).toHaveText("Blue boats");
  await card(page, slug).click();
  await drawingReady(page);
  await expect(title(page)).toHaveText("Blue boats");

  // And a save after it is a save: the drawing keeps both.
  await page.evaluate(() => window.__drawEngine!.insertDefaultShape("ellipse", 700, 560));
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");
  await page.reload();
  await drawingReady(page);
  await expect(title(page)).toHaveText("Blue boats");
  await expect(page).toHaveTitle("Blue boats · Hydrawn");
  await openMyDrawings(page);
  await expect(card(page, slug)).toContainText("2 elements");

  expect.soft(left, "what the page asked for that is not one of the app's files").toEqual([]);
  expect.soft(sockets, "the websockets the page opened").toEqual([]);
});

test("a drawing never saved can be named, and is then in the list", async ({ page }) => {
  const { board, slug } = await openApp(page);
  await title(page).click();
  await field(page).fill("Empty for now");
  await field(page).press("Enter");
  await openMyDrawings(page);
  await expect(card(page, slug).locator(".title")).toHaveText("Empty for now");
  await expect(card(page, slug)).toContainText("0 elements");

  await page.goBack();
  await drawAndSave({ ...board, ...(await drawingReady(page)) });
  await expect(title(page)).toHaveText("Empty for now");
});

test("a reload while a name is being typed keeps it", async ({ page }) => {
  await openApp(page);
  await title(page).click();
  await field(page).fill("Blue boats");
  await page.reload();
  await drawingReady(page);
  await expect(title(page)).toHaveText("Blue boats");
});

test("the browser's Back while a name is being typed: the list has it at once", async ({
  page,
}) => {
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await openMyDrawings(page);
  await card(page, slug).click();
  await drawingReady(page);
  await title(page).click();
  await field(page).fill("Blue boats");
  await page.goBack();
  await expect(page).toHaveURL(/\/gallery$/);
  await expect(card(page, slug).locator(".title")).toHaveText("Blue boats");
});

test("Escape and spaces alone leave the name as it was", async ({ page }) => {
  await openApp(page);
  const was = await title(page).innerText();
  await title(page).click();
  await field(page).fill("Something else");
  await field(page).press("Escape");
  await expect(title(page)).toHaveText(was);
  await title(page).click();
  await field(page).fill("    ");
  await field(page).press("Enter");
  await expect(title(page)).toHaveText(was);
  await expect(page).toHaveTitle(`${was} · Hydrawn`);
});

test("a name is two hundred signs at most, and the field shows where it stops", async ({
  page,
}) => {
  await openApp(page);
  await title(page).click();
  await page.keyboard.insertText("m".repeat(230));
  await expect(field(page)).toHaveValue("m".repeat(200));
  await field(page).press("Enter");
  await expect(title(page)).toHaveText("m".repeat(200));
});

test("a browser out of room says the name was not kept, and shows the old one", async ({
  page,
}) => {
  const fillQuota = await fillableQuota(page);
  await openApp(page);
  const was = await title(page).innerText();
  await fillQuota();
  await title(page).click();
  await field(page).fill("Blue boats");
  await field(page).press("Enter");
  await expect(page.getByText("The new name could not be saved.")).toBeVisible();
  await expect(title(page)).toHaveText(was);
});
