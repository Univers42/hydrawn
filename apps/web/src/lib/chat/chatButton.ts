/**
 * The top bar's Chat button: what a press does, when a word of a message is shown beside
 * it, and how its count is written. The components only draw these answers.
 */

/**
 * A press goes to the chat, and shuts the panel only for someone already writing in the
 * panel's chat. Merely unfolded is not enough: the section can be rolled out of sight, and
 * a button that shut the panel then would answer "show me the chat" by taking it away.
 */
export function chatPress(now: { shown: boolean; writing: boolean }): "go" | "close" {
  return now.shown && now.writing ? "close" : "go";
}

/** The chat's own boxes, in the panel and on the board: where its chord is its own. */
export const CHAT_BOX = "[data-chat-box]";

/**
 * Whose `Alt+C` is (`docs/reference/shortcuts.md` › "The chat: `Alt+C`"):
 *
 * - `press` — the chat's: as a press of its button;
 * - `nothing` — nobody's, and no character either;
 * - `text` — the text's it was typed in: on a Mac, Option+C is how "ç" is written.
 */
export function chatChord(now: {
  /** Something is typed where the key was pressed. */
  typing: boolean;
  /** And it is a box of the chat's own ({@link CHAT_BOX}). */
  inChat: boolean;
  /** In the middle of a character an input method is making. */
  composing: boolean;
  /** The key is being held. */
  repeat: boolean;
  /** A window lies over the board (`modalWatch.ts`), or the key was pressed in a dialog. */
  window: boolean;
  presenting: boolean;
}): "press" | "nothing" | "text" {
  if ((now.typing && !now.inChat) || now.composing) return "text";
  return now.window || now.presenting || now.repeat ? "nothing" : "press";
}

/** Whether a word of a message may come up now. The count is kept either way. */
export function showsPreview(now: {
  /** A show has an audience, and a message is not for it. */
  presenting: boolean;
  /** A film of the board is being made. */
  filming: boolean;
  zen: boolean;
  /** This tab is older than the site and out of reach. */
  stopped: boolean;
}): boolean {
  return !now.presenting && !now.filming && !now.zen && !now.stopped;
}

/** The count as its small place holds it; empty for none. */
export function unreadBadge(unread: number): string {
  if (unread <= 0) return "";
  return unread > 99 ? "99+" : String(unread);
}
