import type { Page } from "@playwright/test";
import { openBoard } from "./board.ts";
import { expect, test } from "./fixtures.ts";

/**
 * What the tab says, from before the app has started. The page is an empty shell until its
 * scripts are there (`apps/web/src/app.html`), and a tab with no title shows an address.
 *
 * One `<title>` at every moment: the app writes in the shell's, and adds none of its own.
 */

const titles = (page: Page) => page.locator("title");

/** Keeps the app from starting until the function this gives back is called. */
async function heldBack(page: Page): Promise<() => void> {
  let start = () => {};
  const started = new Promise<void>((resolve) => (start = resolve));
  // The script the shell starts the app with, built or served by Vite.
  await page.route(/\/(start|client-entry|entry)[^/]*\.js(\?.*)?$/, async (route) => {
    await started;
    await route.fallback();
  });
  return start;
}

test("the tab has the app's name before the app has started, and the page's after", async ({
  page,
}) => {
  await page.route("**/v1/**", (route) => route.fulfill({ json: { boards: [] } }));
  const start = await heldBack(page);
  await page.goto("/nowhere/42", { waitUntil: "commit" });
  await expect(page).toHaveTitle("Hydrawn");
  await expect(titles(page)).toHaveCount(1);

  start();
  await expect(page).toHaveTitle("No such page · Hydrawn");
  await expect(titles(page)).toHaveCount(1);
});

test("the first page says whose boards they are", async ({ page }) => {
  await page.route("**/v1/**", (route) => route.fulfill({ json: { boards: [] } }));
  await page.goto("/");
  await expect(page).toHaveTitle("Your Boards · Hydrawn");
  await expect(titles(page)).toHaveCount(1);
});

test("an address that is no page says so", async ({ page }) => {
  await page.goto("/nowhere/42");
  await expect(page).toHaveTitle("No such page · Hydrawn");
  await expect(titles(page)).toHaveCount(1);
});

test("a board says its name", async ({ page }) => {
  await openBoard(page, "e2e");
  await expect(page).toHaveTitle("E2E · Hydrawn");
  await expect(titles(page)).toHaveCount(1);
});
