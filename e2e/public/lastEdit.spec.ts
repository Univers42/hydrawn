import { expect, test } from "../fixtures.ts";
import { relay } from "../board.ts";
import { draw, drawAndSave, drawingReady, openApp, saveLine, shareLive, types } from "./drawing.ts";

/**
 * A shared drawing's online copy is written at most once every twenty seconds
 * (`draw-chrome/onlineCopy.ts`), so an edit is usually still waiting when the page goes:
 * what is left is written on the way out, in the moment a page has after `pagehide`.
 *
 * WebKit refuses to load a `blob:` in that moment, and the copy was compressed out of one:
 * the write was never sent, and the page after the reload read "Shared copy saved".
 *
 * Nor can the write wait for the browser's compressor and cipher, which answer from another
 * thread. A reload is sometimes over before they do, and then nothing was sent: on GitHub's
 * machines 34 times in 150 (run 52826456683, 2026-12-30). So the cipher here always answers
 * too late, and what reached the copy did not wait for it.
 *
 * That the page did not throw is `fixtures.ts`'s to hold.
 */
test("a shared drawing reloaded before its copy is written: the last edit is in the copy", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  await page.addInitScript(() => {
    const { encrypt } = SubtleCrypto.prototype;
    SubtleCrypto.prototype.encrypt = async function (...args) {
      await new Promise((done) => setTimeout(done, 500));
      return encrypt.apply(this, args);
    };
  });
  await page.routeWebSocket(/\/ws$/, relay().join);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  const link = await shareLive(page);

  await draw(page, "Diamond", 150);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");
  await expect(page.getByLabel("Shared copy")).toHaveText("Shared copy: unsaved changes");

  const writes: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "PUT" && pathname.startsWith("/store/v1/")) writes.push(pathname);
  });
  await page.reload();
  await drawingReady(page);
  expect(writes, "what was sent as the page went").toEqual([`/store/v1/drawings/${slug}`]);

  // Someone at the link, in a room with nobody in it: what they see is the copy.
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await theirs.routeWebSocket(/\/ws$/, relay().join);
  await theirs.goto(link);
  await drawingReady(theirs);
  expect((await types(theirs)).sort()).toEqual(["diamond", "rectangle"]);
  await context.close();
});

/** The same edit, when what takes the page away is the Reload of a part that did not load. */
test("and so it is when the Reload of a part that is gone takes the page away", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  await page.routeWebSocket(/\/ws$/, relay().join);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  const link = await shareLive(page);
  // Slower than the four seconds that Reload gives the page's files: the tab has stopped, so
  // nothing sends the edit again as the page goes, and the Reload has to wait for this one.
  await page.evaluate(() => {
    const { encrypt } = SubtleCrypto.prototype;
    SubtleCrypto.prototype.encrypt = async function (...args) {
      await new Promise((done) => setTimeout(done, 6_000));
      return encrypt.apply(this, args);
    };
  });
  await page.route(/\/ai\/aiHost\.ts(\?.*)?$/, (route) =>
    route.fulfill({ status: 200, contentType: "text/html", body: "<!doctype html>" }),
  );
  await draw(page, "Diamond", 150);
  await expect(page.getByLabel("Shared copy", { exact: true })).toHaveText(
    "Shared copy: unsaved changes",
  );
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: /^Connect your AI/ }).click();

  const writes: string[] = [];
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (request.method() === "PUT" && pathname.startsWith("/store/v1/")) writes.push(pathname);
  });
  const dialog = page.getByRole("dialog", { name: "Connect your AI" });
  await Promise.all([
    page.waitForEvent("load"),
    dialog.getByRole("button", { name: "Reload" }).click(),
  ]);
  await drawingReady(page);
  expect(writes[0], "what was sent as the page went").toBe(`/store/v1/drawings/${slug}`);

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await theirs.routeWebSocket(/\/ws$/, relay().join);
  await theirs.goto(link);
  await drawingReady(theirs);
  expect((await types(theirs)).sort()).toEqual(["diamond", "rectangle"]);
  await context.close();
});
