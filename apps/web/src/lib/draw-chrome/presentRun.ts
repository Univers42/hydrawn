/**
 * What a presentation's action does to the show, and whose a key is while the phone
 * remote's card may be up. Pure answers; `DrawSurface.svelte` carries them out, for the
 * keys and for the phone alike, so the two cannot drift apart.
 */
import type { Blank, PresentAction, SlideStep } from "./presentation.ts";

export type PresentRun =
  | { do: "exit" }
  | { do: "blank"; to: Blank | null }
  | { do: "goto"; index: number }
  | { do: "step"; step: SlideStep };

/** The blank keys toggle; the first of any other key after a blank brings the slide back. */
export function presentRun(action: PresentAction | null, blank: Blank | null): PresentRun | null {
  if (action === null) return null;
  if (action === "exit") return { do: "exit" };
  if (action === "black" || action === "white") {
    return { do: "blank", to: blank === action ? null : action };
  }
  if (blank) return { do: "blank", to: null };
  return typeof action === "object"
    ? { do: "goto", index: action.goto }
    : { do: "step", step: action };
}

/** Where the focus is, as far as the remote goes: its card, the bar's phone button, or not. */
export type RemoteFocus = "box" | "cardButton" | "card" | "barButton" | "elsewhere";

export const REMOTE_CARD = "data-remote-card";
export const REMOTE_OPEN = "data-remote-open";

export function remoteFocus(target: Element | null): RemoteFocus {
  if (target?.closest?.(`[${REMOTE_CARD}]`)) {
    if (target.tagName === "INPUT") return "box";
    return target.tagName === "BUTTON" ? "cardButton" : "card";
  }
  return target?.closest?.(`[${REMOTE_OPEN}]`) ? "barButton" : "elsewhere";
}

/**
 * Whose a key is: the browser's, to type or to press the button with; the card's, to
 * close; nobody's; or the show's, as every key is with no card. A clicker's keys are the
 * show's wherever the focus is, so it goes on working with the card up.
 */
export function remoteKey(
  key: string,
  on: RemoteFocus,
): "type" | "press" | "close" | "nothing" | "show" {
  if (on === "elsewhere") return "show";
  const presses = key === "Enter" || key === " ";
  if (on === "barButton") return presses ? "press" : "show";
  if (key === "Escape") return "close";
  if (on === "cardButton" && presses) return "press";
  if (on === "box") {
    if (/^[0-9]$/.test(key) || key === "Backspace" || key === "Delete") return "type";
    if (presses) return "nothing";
  }
  return "show";
}
