import type { Change } from "./lastVoice.ts";

/** What a saver is told changed: `SceneDiffTracker`'s own two words, and `OnlineCopy`'s. */
export interface Notes {
  /** These ids, and nothing moved in the stack. */
  noteChanged(ids: Iterable<string>): void;
  /** Something only comparing everything finds. */
  noteEverything(): void;
}

function tell(notes: Notes, change: Change | null): void {
  // The stack moved: only comparing everything finds the order to save.
  if (change === null || change.order) notes.noteEverything();
  else notes.noteChanged([...change.updated.map((element) => element.id), ...change.removed]);
}

/**
 * Tells the board's savers of one change the engine reported: a delta, or `null` for a whole
 * scene. Both are told the same thing, from here, so neither can miss what the other saves.
 *
 * `own` is this browser's store, or the server's board: it keeps everybody's changes.
 * `online` is the shared drawing's online copy, which each person writes their own changes
 * to, so a peer's (`remote`) is left to them.
 */
export function noteChange(
  change: Change | null,
  origin: "local" | "remote",
  own: Notes,
  online: Notes | null,
): void {
  tell(own, change);
  if (online && origin === "local") tell(online, change);
}
