/**
 * The top bar's Chat button: what a press does, and how its
 * count is written. The components only draw these answers.
 */

/**
 * A press goes to the chat, and shuts the panel only for someone already writing in the
 * panel's chat. Merely unfolded is not enough: the section can be rolled out of sight, and
 * a button that shut the panel then would answer "show me the chat" by taking it away.
 */
export function chatPress(now: { shown: boolean; writing: boolean }): "go" | "close" {
  return now.shown && now.writing ? "close" : "go";
}

/** The count as its small place holds it; empty for none. */
export function unreadBadge(unread: number): string {
  if (unread <= 0) return "";
  return unread > 99 ? "99+" : String(unread);
}
