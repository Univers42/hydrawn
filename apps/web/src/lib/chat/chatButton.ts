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
