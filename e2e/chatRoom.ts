import type { Browser, Page, WebSocketRoute } from "@playwright/test";
import { FORMAT } from "../packages/contract/src/limits.ts";
import { expect, test } from "./fixtures.ts";
import { openBoard as openTheBoard, type relay } from "./board.ts";
import {
  bytesToBase64Url,
  importRoomKey,
  isSealedEnvelope,
  open,
  parseRoomKeyFromHash,
  seal,
} from "../apps/web/src/lib/realtime/roomCrypto.ts";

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

/**
 * How long a page takes to load is the machine's, and a test of two or three people loads as
 * many: on a busy one the loading alone was the test's thirty seconds, and it ended with a page
 * still blank. What `open` took is given back, so that the test has its thirty for what it is
 * about, and no more than that; an app that does not come is red after a minute of it.
 */
async function opening<T>(open: () => Promise<T>): Promise<T> {
  const info = test.info();
  const had = info.timeout;
  const began = Date.now();
  info.setTimeout(had + 60_000);
  const opened = await open();
  info.setTimeout(had + (Date.now() - began));
  return opened;
}

/** `board.ts` › `openBoard`, its time not counted as the test's. */
export const openBoard: typeof openTheBoard = (...args) => opening(() => openTheBoard(...args));

/** Reloads the page, and is done when the app is there and not when the document is. */
export const reopen = (page: Page): Promise<void> =>
  opening(async () => {
    await page.reload();
    await page.waitForFunction(() => window.__drawEngine !== undefined);
  });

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

/** She goes to another tab, or comes back: Playwright's pages are all in front, always. */
export async function goAway(page: Page, away: boolean): Promise<void> {
  await page.evaluate((hidden) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });
    document.dispatchEvent(new Event("visibilitychange"));
  }, away);
}

/** The system's notifications, stood in for: what was shown, and a press on the last of them. */
export async function fakeNotices(page: Page) {
  await page.addInitScript(() => {
    const shown: { title: string; body: string }[] = [];
    let last: { onclick: (() => void) | null } | null = null;
    let permission = "default";
    let asked = 0;
    class FakeNotification {
      static get permission() {
        return permission;
      }
      static requestPermission() {
        asked += 1;
        permission = "granted";
        return Promise.resolve(permission);
      }
      onclick: (() => void) | null = null;
      constructor(title: string, options: { body: string }) {
        shown.push({ title, body: options.body });
        // eslint-disable-next-line @typescript-eslint/no-this-alias -- pressed by the spec
        last = this;
      }
      close() {}
    }
    Object.assign(window, { Notification: FakeNotification });
    Object.assign(window, { __notices: () => ({ shown, asked }) });
    Object.assign(window, { __pressNotice: () => last?.onclick?.() });
  });
  type Fake = Window & {
    __notices: () => { shown: { title: string; body: string }[]; asked: number };
    __pressNotice: () => void;
  };
  return {
    read: () => page.evaluate(() => (window as unknown as Fake).__notices()),
    press: () => page.evaluate(() => (window as unknown as Fake).__pressNotice()),
  };
}

/** The chat's box on the board. */
export const pinnedChat = (page: Page) => page.locator('.embed-frame [data-panel="chat"]');

export async function pinChat(page: Page): Promise<void> {
  await inspector(page).getByRole("button", { name: "Pin the chat to the board" }).click();
  await expect(pinnedChat(page)).toHaveCount(1);
}

/**
 * Gives the pinned box a size on the board, `zoom` times as large on the screen, in the middle
 * of the view. By the document and not by its handles: the least size is one unit.
 */
export async function sizePinned(
  page: Page,
  { width, height, zoom = 1 }: { width: number; height: number; zoom?: number },
): Promise<void> {
  await page.evaluate(
    ([w, h, times]) => {
      const engine = window.__drawEngine!;
      const middle = { x: innerWidth / 2, y: innerHeight / 2 };
      const at = engine.screenToWorld(middle.x, middle.y);
      const scene = JSON.parse(engine.exportJson()) as { elements: Record<string, unknown>[] };
      const box = scene.elements.find((each) => each.type === "embed" && !each.isDeleted)!;
      Object.assign(box, { x: at.x - w! / 2, y: at.y - h! / 2, width: w, height: h });
      engine.loadScene(JSON.stringify(scene));
      const now = engine.screenToWorld(middle.x, middle.y);
      engine.panBy((now.x - at.x) * engine.camera.scale, (now.y - at.y) * engine.camera.scale);
      engine.zoomAt(middle.x, middle.y, times! / engine.camera.scale);
    },
    [width, height, zoom],
  );
  await expect
    .poll(async () => Math.round((await pinnedFrame(page).boundingBox())?.width ?? 0))
    .toBe(Math.round(width * zoom));
}

/** The box itself, which the engine places. */
export const pinnedFrame = (page: Page) =>
  page.locator(".embed-frame", { has: page.locator('[data-panel="chat"]') });

/** A public key as a page announces it. */
export async function newPublicKey(): Promise<string> {
  const curve = { name: "ECDH", namedCurve: "P-256" };
  const { publicKey } = await crypto.subtle.generateKey(curve, false, ["deriveBits"]);
  return bytesToBase64Url(new Uint8Array(await crypto.subtle.exportKey("raw", publicKey)));
}

interface RoomFrame {
  type: string;
  clientId: string;
  [field: string]: unknown;
}

/**
 * Somebody who holds the room's key and is no page of ours: hears every frame of the room,
 * and says whatever a spec has them say, in anybody's name.
 */
export async function memberOf(
  page: Page,
  live: ReturnType<typeof relay>,
  { id, name }: { id: string; name: string },
) {
  const key = await importRoomKey(parseRoomKeyFromHash(new URL(page.url()).hash)!);
  const publicKey = await newPublicKey();
  const heard: RoomFrame[] = [];
  let toRelay: (frame: string) => void = () => undefined;
  const hear = async (frame: string): Promise<void> => {
    const { event } = JSON.parse(frame) as { event?: { payload?: unknown } };
    if (!isSealedEnvelope(event?.payload)) return;
    const plain = await open(key, event.payload);
    if (plain) heard.push(JSON.parse(new TextDecoder().decode(plain)) as RoomFrame);
  };
  live.join({
    onMessage: (listen: (frame: string) => void) => (toRelay = listen),
    onClose: () => undefined,
    send: (frame: string) => void hear(frame),
  } as unknown as WebSocketRoute);
  const send = async (frame: Partial<RoomFrame>): Promise<void> => {
    const said = JSON.stringify({ format: FORMAT, clientId: id, ...frame });
    const payload = await seal(key, new TextEncoder().encode(said));
    toRelay(JSON.stringify({ type: "PUBLISH", topic: "b", event_type: frame.type, payload }));
  };
  /** Says that `as.id` is here, with a public key or, with null, with none. */
  const announce = (chatKey: string | null, as?: { id: string; name: string }) =>
    send({
      type: "presence",
      clientId: as?.id ?? id,
      name: as?.name ?? name,
      color: "#1971c2",
      claims: {},
      chat: { key: chatKey },
    });
  const say = (text: string, over: Record<string, unknown> = {}): Promise<void> =>
    send({
      type: "chat",
      message: {
        id: `${id} ${text}`,
        author: id,
        name,
        color: "#1971c2",
        text,
        at: Date.now(),
        ...over,
      },
    });
  await announce(publicKey);
  return { publicKey, heard, announce, say };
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
      // Opening a database that is not there makes it. One deleted since it was listed (the
      // app deletes what an earlier version kept) must not come back by being looked at, and
      // then be found: its making is given up, and nothing is said of it.
      const db = await new Promise<IDBDatabase | null>((resolve, reject) => {
        const request = indexedDB.open(name);
        let made = false;
        request.onupgradeneeded = (event) => {
          if (event.oldVersion !== 0) return;
          made = true;
          request.transaction?.abort();
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = (event) => {
          if (!made) return reject(new Error(`${name} would not open: ${request.error?.message}`));
          event.preventDefault();
          resolve(null);
        };
      });
      if (db === null) continue;
      out.push(`database ${name}`);
      for (const store of Array.from(db.objectStoreNames)) {
        const rows = await new Promise<unknown[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result as unknown[]);
          request.onerror = () =>
            reject(new Error(`${store} could not be read: ${request.error?.message}`));
        });
        out.push(JSON.stringify(rows));
      }
      db.close();
    }
    for (const name of await caches.keys()) out.push(`cache ${name}`);
    return out.join("\n");
  });
}
