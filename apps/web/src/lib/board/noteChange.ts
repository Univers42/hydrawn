import type { Change } from "./lastVoice.ts";

/** What a saver is told changed: `SceneDiffTracker`'s own words, and `OnlineCopy`'s. */
export interface Notes {
  /** These ids, and nothing moved in the stack. */
  noteChanged(ids: Iterable<string>): void;
  /** Something only comparing everything finds; `moved` when it may have moved the stack. */
  noteEverything(moved: boolean): void;
  /** A peer changed these, or moved the stack (`null`), and took `taken` away: theirs to write. */
  noteTheirs(ids: Iterable<string> | null, taken: Iterable<string>): void;
}

/**
 * A whole scene taken in, as `SceneMirror.replace` answers: it says neither itself. `moved` is
 * whether it moved what was there: an undo of a colour did not, and is no reason to write her
 * stack over one she may have missed.
 */
export interface WholeScene {
  moved: boolean;
  /** The ids that are gone. */
  removed: readonly string[];
}

const isWhole = (change: Change | WholeScene): change is WholeScene => "moved" in change;

/** The ids `change` names, or `null` when the stack moved: only comparing everything finds that. */
function idsOf(change: Change | WholeScene): string[] | null {
  if (isWhole(change) || change.order) return null;
  return [...change.updated.map((element) => element.id), ...change.removed];
}

function tell(notes: Notes, ids: string[] | null, moved: boolean): void {
  if (ids === null) notes.noteEverything(moved);
  else notes.noteChanged(ids);
}

/**
 * Tells the board's savers of one change the engine reported: a delta, or a whole scene. Both
 * are told from here, so neither can miss what the other saves.
 *
 * `own` is this browser's store, or the server's board: it keeps everybody's changes.
 * `online` is the shared drawing's online copy, which each person writes their own changes
 * to, so a peer's (`remote`) is left to them. Elements say by their stamps which is newer; a
 * place in the stack has none, so both must hear that a peer moved it, or drew something, whose
 * page may have written it already: they would take a z-order command for nothing to write. And
 * a peer's move is no reason for her to write a stack: it is theirs.
 */
export function noteChange(
  change: Change | WholeScene,
  origin: "local" | "remote",
  own: Notes,
  online: Notes | null,
): void {
  const ids = idsOf(change);
  const hers = origin === "local" && (!isWhole(change) || change.moved);
  tell(own, ids, hers);
  if (origin === "local") {
    if (online) tell(online, ids, hers);
    return;
  }
  // What they took away is told apart: it needs no place, and a stored copy read again lists
  // every shape ever deleted.
  const drawn =
    isWhole(change) || change.order ? null : change.updated.map((element) => element.id);
  own.noteTheirs(drawn, change.removed);
  online?.noteTheirs(drawn, change.removed);
}
