/**
 * Nothing of a chat is written to this browser's storage: a conversation is the page's, and
 * goes with it (`docs/reference/chat.md` › "Nothing is kept"). An earlier version did keep
 * it, in a database of its own; this deletes that, and has the one id a tab does keep.
 */

/** The database an earlier version kept every drawing's chat in. Deleted, and never opened. */
const KEPT_DATABASE = "hydrawn-chat";

export const AUTHOR_KEY = "drawnosaurus:chatAuthor";

/**
 * Deletes what an earlier version left: its database, and the author's id it kept for good.
 * Quiet whatever happens: a browser that refuses has nothing she could do about it, and it
 * is tried again when the next board opens. A tab still running that version lets go of the
 * database when asked (`idb/slugDb.ts` › `onversionchange`).
 */
export async function forgetKeptChats(
  idb: IDBFactory | undefined,
  local: Pick<Storage, "removeItem"> | null,
): Promise<void> {
  try {
    local?.removeItem(AUTHOR_KEY);
  } catch {
    // Storage is blocked: nothing was kept there either.
  }
  try {
    if (!idb) return;
    await new Promise<void>((done) => {
      const request = idb.deleteDatabase(KEPT_DATABASE);
      request.onsuccess = request.onerror = request.onblocked = () => done();
    });
  } catch {
    // No database here.
  }
}

/**
 * The id this tab signs its messages to the room with. It is not who she is: a random
 * string, shown to no one, there only so that her own messages are still on her side when
 * the others tell them back to her after a reload — the live link's client id is new on
 * every page (`realtimeClient.ts`).
 *
 * In `sessionStorage`, which goes with the tab: it is no message, and nothing of the chat
 * can be read from it. A browser that will not keep it gets one for the page.
 */
export function chatAuthor(
  tab: Pick<Storage, "getItem" | "setItem"> | null | undefined,
  mint: () => string,
): string {
  try {
    const kept = tab?.getItem(AUTHOR_KEY);
    if (kept) return kept;
    const made = mint();
    tab?.setItem(AUTHOR_KEY, made);
    return made;
  } catch {
    return mint();
  }
}
