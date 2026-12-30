/**
 * Picking a colour off the board: which key starts it, what the colour becomes, and where
 * the swatch rides. Pure, so `EyeDropper.svelte` is thin glue and the rules are unit-tested.
 * What the colour under a point **is** is the engine's (`engine/sample.rs`).
 *
 * The oracle's (`components/EyeDropper.tsx@1118751f:59-260`, `components/App.tsx@1118751f:
 * 5959-5971`, `:3079-3110`): Shift+S picks the line, I and Shift+G the fill, Alt swaps the
 * two, Escape leaves. Two things are ours, 2026-12-29. The swatch **says** which of the two
 * it is filling, because with the pen in hand I picks the fill and a person expects the pen
 * to change. And under a finger it stands above it, where it can be seen; the colour is
 * taken when the finger lifts, as the oracle takes it when the button does.
 */
import type { StylePatch } from "@osionos/draw-engine/types";
import type { ColorKind } from "./colors.ts";

export interface EyeDropKey {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

/**
 * What a key pressed on the board picks a colour for, or `null` when it picks none
 * (`App.tsx@1118751f:5961-5965`). `I` alone, and not with Shift, as the oracle's test on the
 * small letter reads; with caps lock on it is the same key all the same.
 *
 * Divergence: Alt is refused. The oracle does not ask, and Alt+S is this app's snap.
 */
export function eyeDropKey(event: EyeDropKey): ColorKind | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (event.shiftKey) return key === "s" ? "stroke" : key === "g" ? "background" : null;
  return key === "i" ? "background" : null;
}

/** The colour being filled: the one asked for, or with Alt held the other
 *  (`App.tsx@1118751f:3085-3089`). */
export function eyeDropTarget(asked: ColorKind, alt: boolean): ColorKind {
  if (!alt) return asked;
  return asked === "stroke" ? "background" : "stroke";
}

export function eyeDropPatch(target: ColorKind, color: string): StylePatch {
  return target === "stroke" ? { strokeColor: color } : { backgroundColor: color };
}

/** How far the swatch keeps from the pointer (`EyeDropper.tsx@1118751f:143`, `gap: 7`). */
const BESIDE = 14;
/** And how far above a finger, which hides about that much under it. */
const ABOVE = 56;
const EDGE = 8;

export interface Box {
  width: number;
  height: number;
}

/**
 * Where the swatch goes: below and right of a pointer, on whichever side there is room
 * (`positionElementBesideCursor`), and above a finger, centred on it — beside it when it is
 * too near the top for that. Always wholly on the board.
 */
export function swatchPlace(
  at: { x: number; y: number },
  touch: boolean,
  swatch: Box,
  board: Box,
): { left: number; top: number } {
  const hold = (value: number, size: number, room: number): number =>
    Math.max(EDGE, Math.min(value, room - size - EDGE));
  if (touch) {
    const top = at.y - ABOVE - swatch.height;
    if (top >= EDGE) return { left: hold(at.x - swatch.width / 2, swatch.width, board.width), top };
    const right = at.x + ABOVE;
    const left = right + swatch.width + EDGE <= board.width ? right : at.x - ABOVE - swatch.width;
    return {
      left: hold(left, swatch.width, board.width),
      top: hold(at.y - swatch.height / 2, swatch.height, board.height),
    };
  }
  const right = at.x + BESIDE;
  const below = at.y + BESIDE;
  return {
    left: hold(
      right + swatch.width + EDGE <= board.width ? right : at.x - BESIDE - swatch.width,
      swatch.width,
      board.width,
    ),
    top: hold(
      below + swatch.height + EDGE <= board.height ? below : at.y - BESIDE - swatch.height,
      swatch.height,
      board.height,
    ),
  };
}
