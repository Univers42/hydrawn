import { slugDb, type SlugDb } from "../idb/slugDb.ts";
import type { ChatMessage } from "./chat.ts";

/**
 * Where a drawing's chat is kept: this browser's IndexedDB, in a database of its own
 * (`idb/slugDb.ts` says why). There is no server copy — the history a person has is what
 * their browser heard, plus what the others in the room sent them when they joined.
 */

type ChatRow = ChatMessage & { slug: string };

export interface ChatStore {
  /** Every message kept for one drawing, in no promised order. */
  list(slug: string): Promise<ChatMessage[]>;
  add(slug: string, messages: readonly ChatMessage[]): Promise<void>;
  remove(slug: string, ids: readonly string[]): Promise<void>;
  /** A drawing's whole chat — what deleting the drawing takes with it. */
  removeAll(slug: string): Promise<void>;
}

export function idbChatStore(idb: IDBFactory | undefined): ChatStore {
  const db: SlugDb<ChatRow> = slugDb(idb, { name: "hydrawn-chat", store: "messages" });
  return {
    list: async (slug) => (await db.all(slug)).map(({ slug: _drawing, ...message }) => message),
    add: (slug, messages) => db.put(messages.map((message) => ({ ...message, slug }))),
    remove: async (slug, ids) => {
      for (const id of ids) await db.remove(slug, id);
    },
    removeAll: (slug) => db.removeAll(slug),
  };
}

export const AUTHOR_KEY = "drawnosaurus:chatAuthor";

/**
 * The id this browser signs its messages with, made once and kept. It is not who she is:
 * a random string, shown to no one, there only so her own messages are still hers after a
 * reload — the live link's client id is new on every page (`realtimeClient.ts`).
 *
 * A browser that will not keep it gets one for the page, and loses nothing but that.
 */
export function chatAuthor(
  storage: Pick<Storage, "getItem" | "setItem"> | null | undefined,
  mint: () => string,
): string {
  try {
    const kept = storage?.getItem(AUTHOR_KEY);
    if (kept) return kept;
    const made = mint();
    storage?.setItem(AUTHOR_KEY, made);
    return made;
  } catch {
    return mint();
  }
}
