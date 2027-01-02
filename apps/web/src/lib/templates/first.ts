import type { Look } from "./find.ts";
import type { Template } from "./index.ts";

/**
 * The template the window opens on, when she pressed one in the library and not "Templates…"
 * (`docs/reference/library.md` › "The templates in it").
 *
 * Said by the button and heard by the window that opens next, as `whole.ts` is: the two are
 * far apart in the tree, and what stands between them only knows that the window is open.
 * Heard once, so the menu's own door opens on the cards again.
 */
let first: string | null = null;

export function lookFirstAt(id: string): void {
  first = id;
}

/**
 * For a window that opens now: the one to show large, or null for the cards. One that is not
 * among `templates` is none, and is not kept for a later window either.
 */
export function firstLook(templates: readonly Pick<Template, "id">[]): Look | null {
  const id = first;
  first = null;
  return id !== null && templates.some((each) => each.id === id) ? { id, step: 0 } : null;
}

/** A window shuts: one named while it was open, which no window heard, is not the next one's. */
export function forgetFirst(): void {
  first = null;
}
