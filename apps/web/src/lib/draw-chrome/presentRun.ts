/**
 * What a presentation's action does to the show, and whose a key is while the phone
 * remote's card may be up. Pure answers; `DrawSurface.svelte` carries them out, for the
 * keys and for the phone alike, so the two cannot drift apart.
 */
import { digitByPlace } from "@osionos/draw-engine/host/keys";
import type { Blank, PresentAction, SlideStep } from "./presentation.ts";

export type PresentRun =
  | { do: "exit" }
  | { do: "blank"; to: Blank | null }
  | { do: "pause" }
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
  if (action === "pause") return { do: "pause" };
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
 * The remote's card, as far as a key goes: `number` while its box takes one, and for the moment
 * after the right one; `other` for a card that only has buttons; null for none.
 */
export type RemoteCardUp = "number" | "other" | null;

/**
 * Whose a key is: the browser's, to `type` in the box or to `press` the button with; the
 * `box`'s, from wherever the focus is; the card's, to close; nobody's; or the show's, as every
 * key is with no card. A clicker's keys are the show's wherever the focus is, so it goes on
 * working with the card up. Escape closes the card first, wherever the focus is.
 */
export function remoteKey(
  key: string,
  on: RemoteFocus,
  card: RemoteCardUp,
): "type" | "box" | "press" | "close" | "nothing" | "show" {
  const presses = key === "Enter" || key === " ";
  if (presses && (on === "barButton" || on === "cardButton")) return "press";
  if (card === null) return "show";
  if (key === "Escape") return "close";
  if (card === "other") return "show";
  if (/^[0-9]$/.test(key) || key === "Backspace" || key === "Delete") {
    return on === "box" ? "type" : "box";
  }
  // Enter after the number, out of habit: in the box, and on the card once it was right.
  return presses && on !== "elsewhere" ? "nothing" : "show";
}

/**
 * The key as the remote's box reads it: a digit by its place too, since the row above the
 * letters types `& é " ' (` on a French keyboard, and the phone's number is typed with it.
 */
export function keyForRemote(
  event: Pick<KeyboardEvent, "key" | "code" | "shiftKey" | "altKey">,
): string {
  return digitByPlace(event) ?? event.key;
}

/**
 * Where Tab goes while the card is up, among `count` stops of which the card's begin at `card`
 * and the bar's are before them. From anywhere else it goes into the card.
 */
export function nextStop(count: number, card: number, at: number, back: boolean): number {
  if (at < 0) return back ? count - 1 : card;
  return (at + (back ? count - 1 : 1)) % count;
}
