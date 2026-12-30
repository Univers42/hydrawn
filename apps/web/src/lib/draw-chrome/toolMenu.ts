/**
 * The menu on a tool's button: what opens it, what a key does while it is up, and where
 * the keys go when it shuts.
 *
 * Pure: `ToolMenu.svelte` draws it, listens, and asks here. A menu has **rows**, one under
 * the other (the tool's kinds), and may have a **line** under them, side by side (its
 * sizes). Every item has one number, the rows first.
 *
 * The oracle has such menus on a phone and a tablet (`ToolPopover.tsx@1118751f`), opened by
 * the press that takes the tool. On a laptop it has none, and its eraser has no kinds: a
 * menu there, on the first press, is this project's own (2026-12-30, asked for by the owner).
 */

import type { IconName } from "./icons.ts";

/**
 * Whether the press that takes the tool also opens its menu. `false`: only a press on the
 * tool already in hand does. The one place this is decided.
 */
export const OPENS_ON_FIRST_PRESS = true;

/** What opened a menu: the keys go back where they were for each (`keysAfter`). */
export type OpenedBy = "pointer" | "keys";

/**
 * What was done to the button: a press of the pointer, Enter or Space on it, the down
 * arrow on it, or a hold (and a right-click, which is the same wish).
 */
export type ButtonAct = "press" | "enter" | "down" | "hold";

/** Whether the menu is open after `act`, and by what. `inHand`: the tool was in hand before. */
export function afterButton(
  open: OpenedBy | null,
  act: ButtonAct,
  inHand: boolean,
  onFirstPress: boolean = OPENS_ON_FIRST_PRESS,
): OpenedBy | null {
  if (act === "hold") return open ?? "pointer";
  if (act === "down") return "keys";
  if (open !== null || !(inHand || onFirstPress)) return null;
  return act === "enter" ? "keys" : "pointer";
}

/** What a bar needs to draw such a button, whatever the tool. */
export interface KindsButton {
  /** The kind in hand, as the button wears it. */
  icon: IconName;
  /** The kind in hand in words: the button's description, never its name. */
  about: string | undefined;
  open: boolean;
  onAct: (act: ButtonAct) => void;
}

/** Where a key was pressed, as far as the menu cares. */
export type KeyPlace =
  /** On one of its items. */
  | "menu"
  /** On the button it hangs from. */
  | "button"
  /** In a field: every key there is typing. */
  | "field"
  /** In another menu or a dialog, whose keys are its own. */
  | "overlay"
  /** Anywhere else: the board, or nowhere at all. */
  | "board";

export interface MenuKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  repeat: boolean;
}

export interface MenuFacts {
  place: KeyPlace;
  /** The words of the rows, in order, then those of the line. */
  rows: readonly string[];
  line: readonly string[];
  /** The item that has the focus, -1 when none has. */
  at: number;
  /** The row in force, and the one of the line: numbers of items, -1 for none. */
  rowOn: number;
  lineOn: number;
}

export type MenuAct =
  | { do: "focus"; item: number }
  /** `shut`: Enter chooses and shuts, Space chooses and stays. */
  | { do: "choose"; item: number; shut: boolean }
  /** Shut, and the key is spent: Escape and Tab. */
  | { do: "shut" }
  /** Shut, and the key goes on: it is work on the board. */
  | { do: "pass" }
  /** The menu's key, with nothing to do. */
  | { do: "nothing" };

/** Keys that say nothing alone: the Shift of Shift+E must not shut the menu it changes. */
const SILENT = new Set(["Shift", "Control", "Alt", "Meta", "AltGraph", "CapsLock", "Dead", "Fn"]);

const MOVES = new Set(["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight", "Home", "End"]);

function moveTo(key: string, facts: MenuFacts): number {
  const { rows, line, at } = facts;
  const last = rows.length + line.length - 1;
  if (key === "Home") return 0;
  if (key === "End") return last;
  const onLine = at >= rows.length;
  if (key === "ArrowLeft" || key === "ArrowRight") {
    if (!onLine) return at;
    return Math.min(Math.max(at + (key === "ArrowRight" ? 1 : -1), rows.length), last);
  }
  // Up and down go round the rows, with the whole line as one stop, on the size in force.
  const stop = facts.lineOn >= rows.length ? facts.lineOn : rows.length;
  if (key === "ArrowDown") {
    if (onLine) return 0;
    return at + 1 < rows.length ? at + 1 : line.length > 0 ? stop : 0;
  }
  if (onLine) return rows.length - 1;
  return at > 0 ? at - 1 : line.length > 0 ? stop : rows.length - 1;
}

/** The next item, going round from `at`, whose word begins with `letter`; -1 for none. */
function byLetter(letter: string, words: readonly string[], at: number): number {
  const wanted = letter.toLowerCase();
  for (let step = 1; step <= words.length; step += 1) {
    const item = (at + step) % words.length;
    if (words[item]?.toLowerCase().startsWith(wanted)) return item;
  }
  return -1;
}

/** What `event` does to an open menu; `null` is not its key, and the menu stays as it is. */
export function menuKey(event: MenuKey, facts: MenuFacts): MenuAct | null {
  const { key } = event;
  const { place } = facts;
  if (place === "overlay") return null;
  if (key === "Escape") return { do: "shut" };
  if (place === "field" || SILENT.has(key)) return null;
  if (event.ctrlKey || event.metaKey || event.altKey) return { do: "pass" };
  if (key === "Tab") return { do: "shut" };
  if (MOVES.has(key)) {
    // Opened by a pointer, the focus is still where it was: the first arrow steps in.
    if (place !== "menu") return { do: "focus", item: Math.max(facts.rowOn, 0) };
    return { do: "focus", item: moveTo(key, facts) };
  }
  const press = key === "Enter" || key === " ";
  // On the button, Enter and Space are the button's own press.
  if (place === "button") return press ? null : { do: "pass" };
  if (place === "board") return { do: "pass" };
  if (press) {
    // Held down, the Enter that opened the menu would choose in it.
    if (event.repeat) return { do: "nothing" };
    return { do: "choose", item: facts.at, shut: key === "Enter" };
  }
  if (key.length !== 1) return null;
  const item = byLetter(key, [...facts.rows, ...facts.line], facts.at);
  return item < 0 ? { do: "nothing" } : { do: "focus", item };
}

/**
 * Shift+E on the board changes the kind with the menu up, which shows it: the one letter of
 * the board that does not shut the menu.
 */
export function keepsMenu(event: { key: string; shiftKey: boolean }, letter: string): boolean {
  return event.shiftKey && event.key.toLowerCase() === letter;
}

/**
 * Where the keys go as the menu shuts: `"button"` for a menu opened by a key and left with
 * nothing chosen, else the board, so that the next key is a board key.
 */
export function keysAfter(openedBy: OpenedBy, chose: boolean): "button" | "board" {
  return openedBy === "keys" && !chose ? "button" : "board";
}
