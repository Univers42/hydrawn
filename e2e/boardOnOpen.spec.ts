import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { boardServer, invitation, openBoard, rectangleElement, relay } from "./board.ts";

/**
 * What the page says of a board that has just opened, with nobody touching it.
 *
 * The engine is handed to the page before the board is in it, and a scene the page hands in
 * is not reported back: what the page read as the engine arrived was read of an empty board
 * and stood until the first pan or edit. `embedOnOpen.spec.ts` holds the same for embeds.
 */

/** A shape far to the right of any window: the board opens on nothing. */
const FAR = rectangleElement("far", 9000, 300);

const back = (page: Page) => page.getByRole("button", { name: "Scroll back to content" });

test("a board opened away from what is on it offers the way back, untouched", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [FAR] });
  await expect(back(page), "nothing on screen, and no way back to it").toBeVisible();

  await back(page).click();
  await expect(back(page)).toHaveCount(0);
});

test("and so does one that is reloaded", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [FAR] });
  await page.reload();
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await expect(back(page), "nothing on screen, and no way back to it").toBeVisible();
});

test("and so does the shared link, to whoever opens it", async ({ page, browser }) => {
  const live = relay();
  const server = boardServer();
  server.merge([FAR]);
  await openBoard(page, "e2e", { live: live.join, server });
  await expect.poll(() => new URL(page.url()).hash).toMatch(/^#room=/);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    const hash = new URL(page.url()).hash;
    await openBoard(guest, "e2e", { live: live.join, server, hash, joinAs: false });
    // Behind the invitation: joining the room may bring a patch, or a camera with it.
    await expect(invitation(guest)).toBeVisible();
    await expect(
      guest.locator('button[aria-label="Scroll back to content"]'),
      "nothing on screen, and no way back to it",
    ).toHaveCount(1);
  } finally {
    await context.close();
  }
});

test("a board opened on what is on it offers no way back", async ({ page }) => {
  await openBoard(page, "e2e", { scene: [rectangleElement("near", 600, 300)] });
  await expect(back(page)).toHaveCount(0);
});
