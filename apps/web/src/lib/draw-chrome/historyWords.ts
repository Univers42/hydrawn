/**
 * What the phone's undo and redo are called, in English and in French, side by side: at the
 * end of the strip (`DrawMobileActions.svelte`) and in the head of the board panel, which
 * covers it (`DrawInspector.svelte`).
 *
 * Components read `HISTORY_WORDS`, which is the English until there is a switch.
 */
import { wordsFor } from "./wordsFor.ts";

export interface HistoryWords {
  undo: string;
  redo: string;
  /** The strip, for a screen reader, when it has nothing but these two. */
  both: string;
}

export const HISTORY_WORDS_EN: HistoryWords = {
  undo: "Undo",
  redo: "Redo",
  both: "Undo and redo",
};

export const HISTORY_WORDS_FR: HistoryWords = {
  undo: "Annuler",
  redo: "Rétablir",
  both: "Annuler et rétablir",
};

export const HISTORY_WORDS: HistoryWords = wordsFor(HISTORY_WORDS_EN, HISTORY_WORDS_FR);
