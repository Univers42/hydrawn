import type { Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { card, drawAndSave, openApp, openMyDrawings } from "./drawing.ts";

/**
 * Recording in the public build, which has no server: a take is made and kept in this
 * browser, nothing is sent anywhere to make it, and deleting the drawing deletes its takes
 * (`docs/reference/recording.md`).
 */

const inspector = (page: Page) => page.getByRole("complementary", { name: "Style inspector" });
const takes = (page: Page) => inspector(page).getByRole("list", { name: "Recordings" });

/** How many recordings this browser holds for `slug`, read from the page's own database. */
function keptFor(page: Page, slug: string): Promise<number> {
  return page.evaluate(
    (drawing) =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("hydrawn-recordings");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const count = open.result
            .transaction("recordings")
            .objectStore("recordings")
            .index("slug")
            .count(drawing);
          count.onsuccess = () => {
            open.result.close();
            resolve(count.result);
          };
          count.onerror = () => reject(count.error);
        };
      }),
    slug,
  );
}

test("a take is recorded and kept without a request leaving, and goes with its drawing", async ({
  page,
}) => {
  const { board, slug } = await openApp(page);
  await drawAndSave(board);

  // From here on: nothing may be sent, and no socket opened, to record a board.
  const sent: string[] = [];
  page.on("request", (request) => {
    if (/^(data|blob):/.test(request.url())) return;
    if (request.method() !== "GET") sent.push(`${request.method()} ${request.url()}`);
  });
  page.on("websocket", (socket) => sent.push(`WS ${socket.url()}`));

  await page.getByRole("button", { name: "Board panel", exact: true }).click();
  await inspector(page).getByRole("button", { name: "Record the board" }).click();
  await page.waitForTimeout(1200);
  await inspector(page)
    .getByRole("button", { name: /^Stop · / })
    .click();
  await expect(takes(page).getByRole("listitem")).toHaveCount(1);
  expect(await keptFor(page, slug)).toBe(1);
  expect(sent, "what recording sent").toEqual([]);

  page.on("dialog", (dialog) => void dialog.accept());
  await openMyDrawings(page);
  await card(page, slug).getByTitle("Delete board").click();
  await expect(card(page, slug)).toHaveCount(0);
  await expect.poll(() => keptFor(page, slug)).toBe(0);
});
