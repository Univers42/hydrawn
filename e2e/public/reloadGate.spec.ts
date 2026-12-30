import type { Browser, Page } from "@playwright/test";
import { expect, test } from "../fixtures.ts";
import { acceptInvite, OPEN_CANVAS, pickTool, relay, sceneElements, type Board } from "../board.ts";
import {
  aheadNotice,
  behindNotice,
  buildAt,
  comeBack,
  NEWER,
  siteServes,
  stoppedNotice,
} from "../formats.ts";
import { drawAndSave, drawingReady, openApp, saveLine } from "./drawing.ts";

/**
 * The public build, which has no server to refuse an old save: a drawing is this browser's
 * own, in one database every tab of it writes. So what keeps an older tab from undoing a
 * newer one's work here is the tab itself (`lib/reloadGate.ts`).
 */

/** The drawing as this browser's database holds it, by element. */
function stored(page: Page, slug: string): Promise<Record<string, Record<string, unknown>>> {
  return page.evaluate(async (wanted) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("drawnosaurus-drafts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const rows = await new Promise<{ id: string; element: Record<string, unknown> }[]>(
        (resolve, reject) => {
          const request = database
            .transaction("elements")
            .objectStore("elements")
            .index("slug")
            .getAll(wanted);
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        },
      );
      return Object.fromEntries(rows.map(({ id, element }) => [id, element]));
    } finally {
      database.close();
    }
  }, slug);
}

/** Moves the drawing's one rectangle by its top edge. */
async function moveIt(board: Board): Promise<void> {
  const { page, box } = board;
  const [rectangle] = await sceneElements(page);
  const at = await page.evaluate(({ x, y, width }) => {
    const { x: left, y: top, scale } = window.__drawEngine!.camera;
    return { x: (x + width / 2) * scale + left, y: y * scale + top };
  }, rectangle!);
  await page.mouse.move(box.x + at.x, box.y + at.y);
  await page.mouse.down();
  await page.mouse.move(box.x + at.x + 40, box.y + at.y + 60, { steps: 5 });
  await page.mouse.up();
}

test("two tabs of one browser: the older one writes nothing over the newer one's work", async ({
  page,
  context,
}) => {
  const { board, slug } = await openApp(page);
  await drawAndSave(board);

  // The site moves on, and the drawing is opened again beside the tab left open.
  const second = await context.newPage();
  await buildAt(second, NEWER);
  await second.goto(`/boards/${slug}`);
  const newer = await drawingReady(second);
  await moveIt(newer);
  await expect(saveLine(second)).toHaveText("Unsaved changes");
  await expect(saveLine(second)).toHaveText("Saved");
  await expect(behindNotice(second)).toHaveCount(0);
  const theirs = await stored(second, slug);

  // Back in the first tab: it asks, stops, and the drawing stays as the newer one left it.
  await siteServes(page, NEWER);
  await page.bringToFront();
  await comeBack(page);
  await expect(behindNotice(page)).toBeVisible();
  await moveIt(board);
  await page.waitForTimeout(1_500);
  expect(await stored(second, slug)).toEqual(theirs);
});

/** A shape, drawn clear of the bars, of `drawAndSave`'s rectangle and of a notice. */
async function draw(page: Page, tool: "Ellipse" | "Diamond", down: number): Promise<void> {
  await pickTool(page, tool);
  const box = (await page.locator("canvas").first().boundingBox())!;
  const at = { x: box.x + OPEN_CANVAS.left + 400, y: box.y + OPEN_CANVAS.top + down };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 100, at.y + 60, { steps: 5 });
  await page.mouse.up();
}

const types = async (page: Page): Promise<string[]> =>
  (await sceneElements(page)).map(({ type }) => type);

/** What a peer sends is there within a moment of this, or was not taken. */
const pastTheRoom = (page: Page): Promise<void> => page.waitForTimeout(1_500);

/** Her drawing, shared, and someone at its link on a newer build who has not joined yet. */
async function sharedWithANewerBuild(page: Page, browser: Browser) {
  const live = relay();
  await page.routeWebSocket(/\/ws$/, live.join);
  const { board, slug } = await openApp(page);
  await drawAndSave(board);
  await page.getByRole("button", { name: "Share & collaborate" }).click();
  await page.getByRole("button", { name: "Share live" }).click();
  const link = await page.getByLabel("Share link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.getByLabel("Shared copy")).toHaveText("Shared copy saved");

  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const theirs = await context.newPage();
  await theirs.routeWebSocket(/\/ws$/, live.join);
  await buildAt(theirs, NEWER);
  await theirs.goto(link);
  await drawingReady(theirs);
  return { slug, theirs, leave: () => context.close() };
}

test("a shared drawing: a newer build in the room stops this tab, when the site serves it", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const { slug, theirs, leave } = await sharedWithANewerBuild(page, browser);
  await siteServes(page, NEWER);
  // Until they join they are nobody in the room (`CollabInvite.svelte`).
  await expect(behindNotice(page)).toHaveCount(0);
  await acceptInvite(theirs, "Newcomer");

  await expect(behindNotice(page)).toBeVisible();
  expect(await types(theirs), "the drawing came with the link").toEqual(["rectangle"]);
  await expect(behindNotice(theirs)).toHaveCount(0);

  // They draw on: none of it is taken by a tab that drops what it does not know.
  await draw(theirs, "Ellipse", 250);
  await expect.poll(() => types(theirs)).toEqual(["rectangle", "ellipse"]);
  await pastTheRoom(page);
  expect(await types(page)).toEqual(["rectangle"]);
  expect(Object.values(await stored(page, slug)).map(({ type }) => type)).toEqual(["rectangle"]);
  await leave();
});

/**
 * Issue 78: the newer build in her room was one the site did not serve yet. Her tab was
 * stopped for as long as they were there, Reload brought the same tab back, and what she
 * drew was not kept.
 */
test("a shared drawing: a build the site does not serve yet does not stop this tab", async ({
  page,
  browser,
}) => {
  test.setTimeout(60_000);
  const { slug, theirs, leave } = await sharedWithANewerBuild(page, browser);
  const kept = async () => Object.values(await stored(page, slug)).map(({ type }) => type);
  await acceptInvite(theirs, "Newcomer");

  await expect(aheadNotice(page)).toBeVisible();
  await expect(aheadNotice(page)).toContainText("what you draw does not reach them live");
  await expect(stoppedNotice(page)).toHaveCount(0);

  await draw(theirs, "Ellipse", 250);
  await expect.poll(() => types(theirs)).toEqual(["rectangle", "ellipse"]);
  await pastTheRoom(page);
  expect(await types(page), "an element this tab would strip, and save").toEqual(["rectangle"]);

  // What she draws next is hers, and kept.
  await draw(page, "Diamond", 150);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");
  expect((await kept()).sort()).toEqual(["diamond", "rectangle"]);

  // They are still in the room when she comes back.
  await page.reload();
  await drawingReady(page);
  await expect(aheadNotice(page), "nobody told the new page").toBeVisible();
  await expect(stoppedNotice(page)).toHaveCount(0);
  expect((await types(page)).sort()).toEqual(["diamond", "rectangle"]);
  await draw(page, "Diamond", 330);
  await expect(saveLine(page)).toHaveText("Unsaved changes");
  await expect(saveLine(page)).toHaveText("Saved");
  expect((await kept()).sort()).toEqual(["diamond", "diamond", "rectangle"]);
  await leave();
});
