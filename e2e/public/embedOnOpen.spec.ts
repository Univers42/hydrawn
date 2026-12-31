import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { acceptInvite, invitation, OPEN_CANVAS, relay } from "../board.ts";
import { drawingReady, openApp, saveLine, shareLive } from "./drawing.ts";

/**
 * A drawing that holds an embed shows its page as it opens, in the public build: from this
 * browser's own store, and from the online copy for whoever is sent the link. The Docker
 * build's half, and what was wrong, are in `../embedOnOpen.spec.ts`.
 */

const shown = (page: Page) => page.locator(".embed-frame iframe");

/** No spec reaches the network: the player is answered here. */
const stubPlayer = (page: Page) =>
  page.route(/^https:\/\/www\.youtube\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<p>player</p>" }),
  );

/** A video put on the drawing, and the drawing saved. */
async function embedAndSave(page: Page): Promise<void> {
  await page.evaluate(
    ({ x, y }) =>
      window.__drawEngine!.insertEmbed("https://www.youtube.com/watch?v=dQw4w9WgXcQ", x, y),
    {
      x: (OPEN_CANVAS.left + OPEN_CANVAS.right) / 2,
      y: (OPEN_CANVAS.top + OPEN_CANVAS.bottom) / 2,
    },
  );
  await expect(shown(page)).toHaveCount(1);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");
}

test("a drawing opened again shows the page of its embed, untouched", async ({ page }) => {
  await stubPlayer(page);
  await openApp(page);
  await embedAndSave(page);

  await page.reload();
  await drawingReady(page);

  await expect(shown(page), "the embed's page is not on screen").toHaveCount(1);
});

test("someone who opens the shared link sees the page of its embed", async ({ page, browser }) => {
  const live = relay({ payloadCap: 64 * 1024 });
  await page.routeWebSocket(/\/ws$/, live.join);
  await stubPlayer(page);
  await openApp(page);
  await embedAndSave(page);
  const link = await shareLive(page);

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  try {
    const guest = await context.newPage();
    await stubPlayer(guest);
    await guest.routeWebSocket(/\/ws$/, live.join);
    await guest.goto(link);
    await drawingReady(guest);
    // Behind the invitation first: joining the room may bring a patch, which places it.
    await expect(invitation(guest)).toBeVisible();
    await expect(shown(guest), "the embed's page is not on screen").toHaveCount(1);
    await acceptInvite(guest, "Newcomer");
    await expect(shown(guest)).toHaveCount(1);
  } finally {
    await context.close();
  }
});
