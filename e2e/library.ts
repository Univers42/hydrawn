import { expect, type Locator, type Page } from "@playwright/test";
import { rectangleElement, type SceneElement } from "./board.ts";

/** The library's section, and something worth keeping in it, for the specs of both builds. */

/** The board tab: beside the drawing on a desktop, a dialog where it is the only tab. */
export const libraryBody = (page: Page): Locator => page.locator("#panel-section-library");

export const tiles = (page: Page): Locator =>
  libraryBody(page).getByRole("button", { name: /^(Insert library|Library) item \d+ of \d+/ });

export const plusTile = (page: Page): Locator =>
  libraryBody(page).getByRole("button", { name: "Add the selection to the library" });

export const said = (page: Page, text: string): Locator =>
  page.getByRole("status").filter({ hasText: text });

/** Opens the board tab, and the Library section in it when it is folded. */
export async function openLibrary(page: Page): Promise<void> {
  if ((await libraryBody(page).count()) === 0) {
    await page.getByRole("button", { name: /^Board panel/ }).click();
  }
  await expect(libraryBody(page)).toBeVisible();
  await expect(libraryBody(page).getByRole("list")).toHaveAttribute("aria-busy", "false");
}

/** A figure of two pieces in one group: a red body, and a blue arm that is in no part of it. */
export const puppet = (x = 560, y = 260): SceneElement[] => [
  {
    ...rectangleElement("body", x, y),
    height: 160,
    backgroundColor: "#ffc9c9",
    strokeColor: "#e03131",
    groupIds: ["puppet"],
  } as SceneElement,
  {
    ...rectangleElement("arm", x + 140, y + 20),
    width: 90,
    height: 24,
    backgroundColor: "#a5d8ff",
    strokeColor: "#1971c2",
    groupIds: ["puppet"],
  } as SceneElement,
];

export const select = (page: Page, ids: string[]): Promise<void> =>
  page.evaluate((wanted) => window.__drawEngine!.select(wanted), ids);

/** Rows written in the library's store by hand, the last the newest. It has to be there. */
export const keepRows = (page: Page, items: readonly string[]): Promise<void> =>
  page.evaluate(
    (texts) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("hydrawn-library");
        request.onerror = () => reject(new Error("no library"));
        request.onsuccess = () => {
          const tx = request.result.transaction("items", "readwrite");
          for (const [at, text] of texts.entries()) {
            tx.objectStore("items").put({
              slug: "library",
              id: `by-hand-${at}`,
              created: Date.now() + 1000 + at,
              status: "unpublished",
              item: new Blob([text]),
              picture: null,
            });
          }
          tx.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    items,
  );

/**
 * As many tiles as `count`, for a spec about the room they take: rows with nothing in them,
 * each a tile that says so. Without a Blob, which Playwright's WebKit never finishes storing.
 */
export const fillLibrary = (page: Page, count: number): Promise<void> =>
  page.evaluate(
    (many) =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("hydrawn-library");
        request.onerror = () => reject(new Error("no library"));
        request.onsuccess = () => {
          const tx = request.result.transaction("items", "readwrite");
          for (let at = 0; at < many; at += 1) {
            const row = { slug: "library", id: `empty-${at}`, created: at + 1 };
            tx.objectStore("items").put({ ...row, item: null, picture: null });
          }
          tx.onabort = () => reject(new Error("not kept"));
          tx.oncomplete = () => {
            request.result.close();
            resolve();
          };
        };
      }),
    count,
  );

/** The checkbox on the tile at `at`, counted from one. */
export const checkbox = (page: Page, at: number): Locator =>
  libraryBody(page).getByRole("checkbox", { name: new RegExp(`^Choose library item ${at} of `) });
