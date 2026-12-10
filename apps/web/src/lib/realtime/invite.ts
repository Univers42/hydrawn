/**
 * Whether the person opening a drawing was invited to it, so that they are greeted and
 * asked who they are before they join (`CollabInvite.svelte`).
 *
 * "Arrived with a room key in the address" is not the answer by itself: the Docker build
 * writes the key into every board's address once it is open, so the person who owns the
 * board has one too the moment they reload. What tells the two apart is whether this tab
 * has been on the board before — opened it without a key, or already said who they are.
 * That is kept for the tab, in `sessionStorage`: a reload does not ask again, and a link
 * opened tomorrow, or in another tab, does.
 *
 * What it gets wrong, on purpose: someone who pastes their own share link into a new tab
 * is greeted like a guest. They are one, as far as the room can tell, and the greeting is
 * one click.
 */

type Store = Pick<Storage, "getItem" | "setItem">;

const JOINED_PREFIX = "hydrawn:joined:";

/** Whether an address carries a room key: `#room=…`, alone or among other parameters. */
export function hasRoomKey(hash: string): boolean {
  return /[#&]room=[^&]+/.test(hash);
}

/** Whether this tab has been on `slug` before. A store that cannot be read says no. */
export function hasJoined(store: Store | null, slug: string): boolean {
  if (!store) return false;
  try {
    return store.getItem(JOINED_PREFIX + slug) === "1";
  } catch {
    return false;
  }
}

/** This tab is on `slug` from now on: it is not greeted again. */
export function rememberJoined(store: Store | null, slug: string): void {
  if (!store) return;
  try {
    store.setItem(JOINED_PREFIX + slug, "1");
  } catch {
    // Private mode, or full: they are greeted again on a reload.
  }
}

/**
 * Whether to greet whoever is opening `slug` at an address whose fragment is `hash`, as it
 * was when the page loaded — before anything rewrote it.
 */
export function isInvited(store: Store | null, slug: string, hash: string): boolean {
  return slug !== "" && hasRoomKey(hash) && !hasJoined(store, slug);
}

/** This tab's `sessionStorage`, or null where there is none or it may not be read. */
export function tabStore(): Store | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}
