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

test("the list of boards does not keep the name of the board she came from", async ({ page }) => {
  await openBoard(page, "e2e");
  await page.route(/\/v1\/boards\?/, (route) =>
    route.fulfill({ json: { boards: [], nextCursor: null } }),
  );
  await expect(page).toHaveTitle("E2E · Hydrawn");
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "My drawings" }).click();
  await expect(page).toHaveURL(/\/gallery$/);
  await expect(page).toHaveTitle("Your Boards · Hydrawn");
  await expect(titles(page)).toHaveCount(1);
});

test("a board being made says so", async ({ page }) => {
  // The page an osionos frame opens. Anywhere else it goes on to the first page at once, so
  // what it was called on the way is listened for.
  await page.addInitScript(() => {
    const seen = ((window as unknown as { __titles: string[] }).__titles = []) as string[];
    new MutationObserver(() => {
      if (seen.at(-1) !== document.title) seen.push(document.title);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.route("**/v1/**", (route) => route.fulfill({ json: { boards: [] } }));
  await page.goto("/new");
  await expect(page).toHaveTitle("Your Boards · Hydrawn");
  const seen = await page.evaluate(() => (window as unknown as { __titles: string[] }).__titles);
  expect(seen).toContain("New board · Hydrawn");
});
