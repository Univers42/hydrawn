/**
 * What the line over the Animate choices says and offers (`PreviewLine.svelte`): one
 * reading of the preview's state, so that every state of it is a unit test.
 */
import type { PreviewGroup, PreviewState } from "./animatePreview.ts";
import { PREVIEW_WORDS, type PreviewWords } from "./previewWords.ts";

export interface LineFacts {
  /** Nothing is pressed in the first row under it: what is selected does not agree. */
  mixed: boolean;
  lessMotion: boolean;
  /** There is no pointer to point with. */
  finger: boolean;
}

export interface Line {
  says: string;
  /** "Show it": what is on the board is a still moment. */
  showIt: boolean;
  /** Undo of the last pick, which stays whatever is tried after it. */
  undo: boolean;
}

export function lineOf(
  group: PreviewGroup,
  state: PreviewState,
  facts: LineFacts,
  words: PreviewWords = PREVIEW_WORDS,
): Line {
  const trying = state.trying?.choice.group === group ? state.trying : null;
  const kept = state.kept?.choice.group === group ? state.kept : null;
  const undo = kept?.wrote ?? false;
  if (trying) {
    const { name, same } = trying.choice;
    if (same) return { says: words.already(name), showIt: state.still, undo };
    const says = trying.by === "keys" ? words.tryingKeys(name) : words.tryingMouse(name);
    return { says, showIt: state.still, undo };
  }
  if (kept) {
    const { name } = kept.choice;
    // What is still on the board may be the other line's, being tried.
    const showIt = state.still && state.trying === null;
    return { says: kept.wrote ? words.kept(name) : words.already(name), showIt, undo };
  }
  const { rest } = words;
  const says = facts.mixed
    ? rest.mixed
    : facts.lessMotion
      ? rest.lessMotion
      : facts.finger
        ? rest.finger
        : rest.mouse;
  return { says, showIt: false, undo: false };
}
