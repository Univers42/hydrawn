import type { Browser, Page, WebSocketRoute } from "@playwright/test";
import { expect } from "./fixtures.ts";
import { openBoard, type relay } from "./board.ts";

/** What the specs about the room's chat share: its places on the page, and a colleague. */

export const inspector = (page: Page) =>
  page.getByRole("complementary", { name: "Style inspector" });

/** The top bar's Chat button: "Chat", or "Chat, 2 unread messages". */
export const chatButton = (page: Page) =>
  page.locator(".draw-header").getByRole("button", { name: /^Chat(,|$)/ });

export const chatSection = (page: Page) => page.locator("#panel-section-chat");
/** The box she writes in, whichever conversation is showing. */
export const chatBox = (page: Page) => chatSection(page).locator("textarea");
export const chatLog = (page: Page) => chatSection(page).getByRole("log");
/** The few seconds' word of a message, by the button. */
export const chatPreview = (page: Page) => page.locator(".chat-preview button");

export async function openChat(page: Page): Promise<void> {
  await chatButton(page).click();
  await expect(chatBox(page)).toBeFocused();
}

export async function say(page: Page, text: string): Promise<void> {
  const box = chatBox(page);
  await box.fill(text);
  await box.press("Enter");
  await expect(box, "the box is cleared once it is sent").toHaveValue("");
}

/** Another person on the same board, in a browser of their own. */
export async function colleagueOf(
  page: Page,
  browser: Browser,
  live: ReturnType<typeof relay>,
  options: { name?: string; before?: (other: Page) => Promise<void> } = {},
) {
  const hash = new URL(page.url()).hash;
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const other = await context.newPage();
  const thrown: string[] = [];
  other.on("pageerror", (error) => thrown.push(error.message));
  await options.before?.(other);
  let link: WebSocketRoute | undefined;
  const join = (socket: WebSocketRoute) => {
    link = socket;
    live.join(socket);
  };
  await openBoard(other, "e2e", { live: join, hash, joinAs: options.name ?? "Bea" });
  return {
    page: other,
    close: async () => {
      expect(thrown, "the colleague's page threw").toEqual([]);
      await context.close();
      if (link) live.gone(link);
    },
  };
}

/** Everything this browser has stored for the page, as text: databases and both storages. */
export async function everythingStored(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: string[] = [
      JSON.stringify({ ...localStorage }),
      JSON.stringify({ ...sessionStorage }),
    ];
    for (const { name } of await indexedDB.databases()) {
      if (!name) continue;
      out.push(`database ${name}`);
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const store of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result as unknown[]);
          request.onerror = () => reject(request.error);
        });
        out.push(JSON.stringify(rows));
      }
      db.close();
    }
    for (const name of await caches.keys()) out.push(`cache ${name}`);
    return out.join("\n");
  });
}
