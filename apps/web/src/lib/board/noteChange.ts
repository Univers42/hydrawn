import type { Change } from "./lastVoice.ts";

/** What a saver is told changed: `SceneDiffTracker`'s own words, and `OnlineCopy`'s. */
export interface Notes {
  /** These ids, and nothing moved in the stack. */
  noteChanged(ids: Iterable<string>): void;
  /** Something only comparing everything finds; `moved` when it may have moved the stack. */
  noteEverything(moved?: boolean): void;
  /** A peer changed these, or moved the stack (`null`), and writes it themselves. */
  noteTheirs(ids: Iterable<string> | null): void;
}

/** The ids `change` names, or `null` when the stack moved: only comparing everything finds that. */
function idsOf(change: Change | null): string[] | null {
  if (change === null || change.order) return null;
  return [...change.updated.map((element) => element.id), ...change.removed];
}

function tell(notes: Notes, ids: string[] | null, moved: boolean): void {
  if (ids === null) notes.noteEverything(moved);
  else notes.noteChanged(ids);
}

/**
 * Tells the board's savers of one change the engine reported: a delta, or `null` for a whole
 * scene. Both are told from here, so neither can miss what the other saves.
 *
 * `own` is this browser's store, or the server's board: it keeps everybody's changes.
 * `online` is the shared drawing's online copy, which each person writes their own changes
 * to, so a peer's (`remote`) is left to them. Elements say by their stamps which is newer; a
 * place in the stack has none, so both must hear that a peer moved it, or drew something, whose
 * page may have written it already: they would take a z-order command for nothing to write.
 *
 * `moved` is about a whole scene, which does not say it itself: whether it moved what was there
 * (`SceneMirror.replace`). An undo of a colour did not, and is no reason to write her stack over
 * one she may have missed. A peer's never is: the move is theirs.
 */
export function noteChange(
  change: Change | null,
  origin: "local" | "remote",
  own: Notes,
  online: Notes | null,
  moved = true,
): void {
  const ids = idsOf(change);
  const hers = origin === "local" && (change !== null || moved);
  tell(own, ids, hers);
  if (origin === "local") {
    if (online) tell(online, ids, hers);
    return;
  }
  // Not what they took away: it needs no place, and a stored copy read again lists every shape
  // ever deleted.
  const drawn = ids && change ? change.updated.map((element) => element.id) : null;
  own.noteTheirs(drawn);
  online?.noteTheirs(drawn);
}
