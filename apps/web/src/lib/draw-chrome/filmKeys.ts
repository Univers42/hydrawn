/**
 * The keys for a film (`docs/reference/shortcuts.md` › "Keys for a film"): what M means
 * where it is pressed, which scene is meant, and which is the next one. Alt+P and the Page
 * keys are read with the app's other chords (`shortcuts.ts` › `appShortcut`).
 *
 * No oracle: Excalidraw animates and plays nothing.
 */

/** The two rows M goes to. */
export type AnimateRow = "appears" | "moves";

type Key = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/**
 * Which row M goes to — or `null` for a key that is not this one's.
 *
 * On the board it goes to how the selection appears; in that row, to how it moves; and in
 * that one, back. By the letter and not by the place: it is what the headings print, and
 * the French keyboard has its M elsewhere. In those two rows it is never the first letter
 * of a choice ("Monte"), which the arrows still reach.
 */
export function animateKey(
  event: Key,
  at: { onBoard: boolean; row: string | null },
): AnimateRow | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  if (event.key.toLowerCase() !== "m") return null;
  if (at.onBoard) return "appears";
  if (at.row === "enter") return "moves";
  return at.row?.startsWith("move-") ? "appears" : null;
}

/** The row of choices a key was pressed in, by its own name (`ChoiceRow.svelte`). */
export function choiceRowOf(target: Element | null): string | null {
  return target?.closest<HTMLElement>("[data-choices]")?.dataset.row ?? null;
}

export interface SceneFacts {
  /** The scene the camera is on its way to. */
  flyingTo: string | null;
  /** The scene the selection is, or is in. */
  selected: string | null;
  /** She has gone to a scene since that was selected. */
  left: boolean;
  /** The scene that fills the view: asked for only when it is what decides. */
  inView: () => string | null;
}

/**
 * The scene that is meant when none is named: to play, to go on from, to record. **One
 * answer for every key and command**, or Alt+Page Down and Alt+P speak of two scenes: the
 * one she works in, and once she has gone to another, that one — with what she had
 * selected in the first still selected.
 */
export function sceneMeant({ flyingTo, selected, left, inView }: SceneFacts): string | null {
  return flyingTo ?? (left ? null : selected) ?? inView();
}

/**
 * The scene `by` steps from the one at `from`, of `scenes` in the order they are played:
 * the first or the last from none of them, and none past an end.
 */
export function sceneStep(
  scenes: readonly string[],
  from: string | null,
  by: 1 | -1,
): string | null {
  const at = from === null ? -1 : scenes.indexOf(from);
  if (at < 0) return (by === 1 ? scenes[0] : scenes[scenes.length - 1]) ?? null;
  return scenes[at + by] ?? null;
}
