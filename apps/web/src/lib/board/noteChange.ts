import type { Change } from "./lastVoice.ts";

/** What a saver is told changed: `SceneDiffTracker`'s own two words, and `OnlineCopy`'s. */
export interface Notes {
  /** These ids, and nothing moved in the stack. */
  noteChanged(ids: Iterable<string>): void;
  /** Something only comparing everything finds. */
  noteEverything(): void;
}

/** The online copy's saver, which is also told what a peer did. */
export interface CopyNotes extends Notes {
  /** A peer changed these, or moved the stack (`null`), and writes it themselves. */
  noteTheirs(ids: Iterable<string> | null): void;
}

/** The ids `change` names, or `null` when the stack moved: only comparing everything finds that. */
function idsOf(change: Change | null): string[] | null {
  if (change === null || change.order) return null;
  return [...change.updated.map((element) => element.id), ...change.removed];
}

function tell(notes: Notes, ids: string[] | null): void {
  if (ids === null) notes.noteEverything();
  else notes.noteChanged(ids);
}

/**
 * Tells the board's savers of one change the engine reported: a delta, or `null` for a whole
 * scene. Both are told the same thing, from here, so neither can miss what the other saves.
 *
 * `own` is this browser's store, or the server's board: it keeps everybody's changes.
 * `online` is the shared drawing's online copy, which each person writes their own changes
 * to, so a peer's (`remote`) is left to them. Elements say by their stamps which is newer; a
 * place in the stack has none, so the copy's saver must hear that a peer moved it, or drew
 * something that may be there already: it would take a z-order command for nothing to write.
 */
export function noteChange(
  change: Change | null,
  origin: "local" | "remote",
  own: Notes,
  online: CopyNotes | null,
): void {
  const ids = idsOf(change);
  tell(own, ids);
  if (!online) return;
  if (origin === "local") tell(online, ids);
  else online.noteTheirs(ids);
}
