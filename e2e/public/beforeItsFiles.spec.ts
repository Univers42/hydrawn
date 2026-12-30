import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { drawingReady } from "./drawing.ts";

/**
 * A page that is there before its files are: for a few seconds after a release the site
 * answers a script it does not have yet with the page itself, and the window stayed white
 * until somebody reloaded it (`apps/web/src/app.html`).
 */

/** Answers the app's own start with a page, `times` times, as the site does. */
async function notYet(page: Page, times: number): Promise<() => number> {
  let asked = 0;
  await page.route(
    /\/(start|client-entry|entry)[^/]*\.js(\?.*)?$|\/entry\/start\.[^/]*$/,
    (route) => {
      asked += 1;
      if (asked > times) return route.fallback();
      return route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" });
    },
  );
  return () => asked;
}

test("a page that is there before its files says so, looks again by itself, and opens", async ({
  page,
}) => {
  const asked = await notYet(page, 2);
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText("A new version is arriving. One moment…");
  // Two looks: a second and a half, then three.
  await expect(page.locator("canvas").first()).toBeVisible({ timeout: 20_000 });
  await drawingReady(page);
  expect(asked(), "it was asked for until it was there").toBeGreaterThan(2);
  await expect(page.getByText("A new version is arriving")).toHaveCount(0);
});

test("one whose files never come stops looking, and says what to do", async ({ page }) => {
  await notYet(page, Number.POSITIVE_INFINITY);
  await page.addInitScript(() => sessionStorage.setItem("hydrawn-start-again", "6"));
  let loads = 0;
  page.on("load", () => (loads += 1));
  await page.goto("/");
  await expect(page.getByRole("status")).toHaveText(
    "The app could not open. Reload the page in a minute.",
  );
  await page.waitForTimeout(3000);
  expect(loads).toBe(1);
});
