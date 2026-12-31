/**
 * What Escape does, one step a press, in one list
 * (`docs/reference/shortcuts.md` › "What Escape does").
 *
 * The nearest thing goes first: what is open over the board, then what is being shown on
 * it, then what it was told — and only then does the key let go of what is chosen in the
 * library, leave the panel, turn a scene back to its drawing, and leave the selection and the
 * panel itself, in that order. It was decided in six places, and one press could be heard by
 * two of them.
 *
 * No oracle: Excalidraw has neither the panel's tabs nor anything that plays.
 */

/** Whose Escape it is. `overlay` and `selection` hear the key themselves. */
export type EscapeStep =
  "overlay" | "show" | "message" | "choice" | "home" | "card" | "selection" | "panel";

export interface EscapeState {
  /** A menu, a list, a picker or a dialog is open. */
  overlay: boolean;
  /** A voice is being recorded, a place is being picked, a scene is played or looked at. */
  show: boolean;
  /** The board has said something, and it is still up. */
  message: boolean;
  /** Items of the library are chosen, and the keys or the pointer are over the panel. */
  choice: boolean;
  /** The keys are not the board's: on a button of the panel, or on nothing. */
  home: boolean;
  /** A scene is turned over, and it is the one meant (`sceneBacks.ts` › `cardToTurnBack`). */
  card: boolean;
  /** Something is selected, a tool is in hand, or a stroke is under way. */
  selection: boolean;
  /** The panel shows the board's tab. */
  panel: boolean;
}

const ORDER: readonly EscapeStep[] = [
  "overlay",
  "show",
  "message",
  "choice",
  "home",
  "card",
  "selection",
  "panel",
];

/** The step this press is, or `null` with nothing left to leave. */
export function escapeStep(state: EscapeState): EscapeStep | null {
  return ORDER.find((step) => state[step]) ?? null;
}
