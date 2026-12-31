import { expect, type Page } from "@playwright/test";
import { OPEN_CANVAS, pickTool, sceneElements, type Board } from "../board.ts";

/**
 * The public build in a browser: no API and no relay, its drawings in this page's
 * IndexedDB (`apps/web/src/lib/store/browser.ts`).
 *
 * Nothing here is stubbed, unlike `board.ts`'s `openBoard`: this build has no server to
 * stand in for, and `nothingLeaves.spec.ts` holds that it calls none. Each test gets a
 * browser context of its own, so its IndexedDB and localStorage start empty.
 */

/** A drawing's address as `/` mints it: 26 base32 characters, and no `#room=` key. */
export const DRAWING_URL = /\/boards\/([a-z2-7]{26})$/;

/** For what a page does before a spec begins: how long it takes is the machine's. */
const SETTLES = { timeout: 30_000 };

/**
 * Waits for the drawing's engine, as `openBoard` does, and returns where to aim. The engine
 * before anything is expected of the page: how long the app takes to load is the machine's.
 */
export async function drawingReady(page: Page): Promise<Board> {
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  const canvas = page.locator("canvas").first();
  await expect(canvas).toBeVisible(SETTLES);
  // The page is still opening its drawing when the engine appears; see `openBoard`.
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => done())));
  const box = await canvas.boundingBox();
  if (!box) throw new Error("the canvas has no box to aim at");
  return { page, canvas, box };
}

/** Opens the app at `/`, and the drawing it lands in. */
export async function openApp(page: Page): Promise<{ board: Board; slug: string }> {
  await page.goto("/");
  // `/` has no engine: its handle says the app has loaded and the drawing it goes to is open.
  await page.waitForFunction(() => window.__drawEngine !== undefined);
  await expect(page).toHaveURL(DRAWING_URL, SETTLES);
  const slug = DRAWING_URL.exec(page.url())?.[1] ?? "";
  return { board: await drawingReady(page), slug };
}

/** A rectangle, drawn inside `OPEN_CANVAS`. Returns before the autosave's debounce ends. */
export async function drawRectangle({ page, box }: Board): Promise<void> {
  await pickTool(page, "Rectangle");
  await page.mouse.move(box.x + OPEN_CANVAS.left + 60, box.y + OPEN_CANVAS.top + 60);
  await page.mouse.down();
  await page.mouse.move(box.x + OPEN_CANVAS.left + 300, box.y + OPEN_CANVAS.top + 220, {
    steps: 8,
  });
  await page.mouse.up();
}

export const saveLine = (page: Page) => page.getByLabel("Save status", { exact: true });

/**
 * A rectangle, saved. "Saved" is also what an untouched drawing reads, so the save line
 * has to read "Unsaved changes" first — the 800 ms debounce leaves ample time to see it.
 */
export async function drawAndSave(board: Board): Promise<void> {
  await drawRectangle(board);
  await expect(saveLine(board.page)).toHaveText("Unsaved changes");
  await expect(saveLine(board.page)).toHaveText("Saved");
}

/** A shape, drawn clear of the bars, of `drawAndSave`'s rectangle and of a notice. */
export async function draw(page: Page, tool: "Ellipse" | "Diamond", down: number): Promise<void> {
  await pickTool(page, tool);
  const box = (await page.locator("canvas").first().boundingBox())!;
  const at = { x: box.x + OPEN_CANVAS.left + 400, y: box.y + OPEN_CANVAS.top + down };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x + 100, at.y + 60, { steps: 5 });
  await page.mouse.up();
}

/** What is on the board, by kind. */
export const types = async (page: Page): Promise<string[]> =>
  (await sceneElements(page)).map(({ type }) => type);

/** Shares the drawing from its dialog, waits for its first online copy, and returns its link. */
export async function shareLive(page: Page): Promise<string> {
  await page.getByRole("button", { name: "Share & collaborate" }).click();
  await page.getByRole("button", { name: "Share live" }).click();
  const link = await page.getByLabel("Share link").inputValue();
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.getByLabel("Shared copy")).toHaveText("Shared copy saved", SETTLES);
  return link;
}

/** Opens "My drawings" from the board's main menu, and waits for the gallery. */
export async function openMyDrawings(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open main menu" }).click();
  await page.getByRole("menuitem", { name: "My drawings" }).click();
  await expect(page).toHaveURL(/\/gallery$/);
}

/** The gallery's card for `slug`. */
export const card = (page: Page, slug: string) => page.locator(`a[href="/boards/${slug}"]`);

/**
 * When the drawing's gallery picture was stored, or null while it has none — read from
 * the page's own database. Only once the page has opened that database: opened here first,
 * it would be made empty, at a version the app would then not upgrade.
 */
export function pictureStoredAt(page: Page, slug: string): Promise<string | null> {
  return page.evaluate(async (wanted) => {
    const name = "drawnosaurus-drafts";
    if (!(await indexedDB.databases()).some((database) => database.name === name)) {
      throw new Error(`${name} is not open yet`);
    }
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(name);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("the database did not answer"));
    });
    try {
      const row = await new Promise<{ thumbnailAt?: string } | undefined>((resolve, reject) => {
        const request = database.transaction("drawings").objectStore("drawings").get(wanted);
        request.onsuccess = () => resolve(request.result as { thumbnailAt?: string } | undefined);
        request.onerror = () => reject(request.error ?? new Error("the database did not answer"));
      });
      return row?.thumbnailAt ?? null;
    } finally {
      database.close();
    }
  }, slug);
}

declare global {
  interface Window {
    /** `fillableQuota`'s: every IndexedDB `put` refused as a full quota would be. */
    __quotaFull?: boolean;
  }
}

/**
 * A browser that can run out of room: from the call of what this returns, every `put` the
 * page makes is refused as one out of room refuses it. To be called before the page is opened.
 */
export async function fillableQuota(page: Page): Promise<() => Promise<void>> {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args) {
      if (window.__quotaFull) throw new DOMException("the quota is used up", "QuotaExceededError");
      return put.apply(this, args);
    };
  });
  return () =>
    page.evaluate(() => {
      window.__quotaFull = true;
    });
}

/** The drawing as this browser's database holds it, by element. */
export function stored(page: Page, slug: string): Promise<Record<string, Record<string, unknown>>> {
  return page.evaluate(async (wanted) => {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("drawnosaurus-drafts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("the database did not answer"));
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
          request.onerror = () => reject(request.error ?? new Error("the database did not answer"));
        },
      );
      return Object.fromEntries(rows.map(({ id, element }) => [id, element]));
    } finally {
      database.close();
    }
  }, slug);
}

/**
 * Waits until the open drawing is saved with the element `id` in it, however long ago the
 * save was: "Unsaved changes" is there for the 800 ms of the debounce, and is over before
 * anyone looks when what was done on the board took longer than that.
 */
export async function savedWith(page: Page, id: string): Promise<void> {
  const slug = DRAWING_URL.exec(page.url())?.[1] ?? "";
  await expect.poll(async () => Object.keys(await stored(page, slug))).toContain(id);
  await expect(saveLine(page)).toHaveText("Saved");
}
