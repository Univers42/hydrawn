import { expect, test } from "../fixtures.ts";
import { sceneElements } from "../board.ts";
import { openLibrary, plusTile, tiles } from "../library.ts";
import { drawAndSave, drawingReady, openApp } from "./drawing.ts";

/**
 * The library in the public build (`docs/reference/library.md`): one for every drawing of
 * this browser, and in every tab of it. What is done with it is `e2e/library.spec.ts`'s.
 */

test("an item kept in one drawing is there after a reload, and in the next drawing", async ({
  page,
}) => {
  const { board } = await openApp(page);
  await drawAndSave(board);
  await openLibrary(page);
  await plusTile(page).click();
  await expect(tiles(page)).toHaveCount(1);

  await page.reload();
  await drawingReady(page);
  await openLibrary(page);
  await expect(tiles(page).first().locator("img")).toBeVisible();

  // Another drawing, which holds nothing.
  await page.goto("/boards/aaaaaaaaaaaaaaaaaaaaaaaaaa");
  await drawingReady(page);
  expect(await sceneElements(page)).toEqual([]);
  await openLibrary(page);
  await tiles(page).first().click();
  await expect.poll(async () => (await sceneElements(page)).length).toBe(1);
});

test("a tab looked at again has what another one kept", async ({ page, context }) => {
  const { board } = await openApp(page);
  await drawAndSave(board);
  await openLibrary(page);
  await expect(tiles(page)).toHaveCount(0);

  const other = await context.newPage();
  await openApp(other);
  await openLibrary(other);
  await other.evaluate(() => window.__drawEngine!.selectAll());
  await plusTile(other).click();
  await expect(tiles(other)).toHaveCount(1);
  await expect(tiles(page)).toHaveCount(0);

  // A headless browser leaves every tab visible, so the page is told what a browser tells it.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(tiles(page)).toHaveCount(1);

  // Two windows side by side are both visible all along: the focus is what tells one.
  await other.evaluate(() => window.__drawEngine!.selectAll());
  await plusTile(other).click();
  await expect(tiles(other)).toHaveCount(2);
  await expect(tiles(page)).toHaveCount(1);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(tiles(page)).toHaveCount(2);

  // Both keep their own: neither writes over what the other has.
  await page.evaluate(() => window.__drawEngine!.selectAll());
  await plusTile(page).click();
  await expect(tiles(page)).toHaveCount(3);
  await other.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(tiles(other)).toHaveCount(3);
});
