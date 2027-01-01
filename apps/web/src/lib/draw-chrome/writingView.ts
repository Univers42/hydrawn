import type { Camera } from "@osionos/draw-engine/types";

/**
 * Coming close to a card to write on it, and going back (`docs/reference/flip.md` ›
 * "Coming close to write"). How close is the engine's (`zoomToWriteOn`); this is which view
 * was hers, and whether the one there is now is still the one the writing took her to.
 */
export interface WritingView {
  /** The view she had. */
  hers: Camera;
  /** The one that came close. */
  close: Camera;
}

const same = (one: Camera, other: Camera): boolean =>
  Math.abs(one.scale / other.scale - 1) < 1e-6 &&
  Math.abs(one.x - other.x) < 0.01 &&
  Math.abs(one.y - other.y) < 0.01;

/**
 * The view came close, `from` one `to` another. From one card to the next it is still the view
 * before the first that she goes back to; from one she moved to herself, that one.
 */
export function cameClose(held: WritingView | null, from: Camera, to: Camera): WritingView {
  return { hers: held && same(held.close, from) ? held.hers : from, close: to };
}

/** Where to go when she is done: nowhere when she has moved the view since, or it never came. */
export function viewToGoBackTo(held: WritingView | null, now: Camera): Camera | null {
  return held && same(held.close, now) ? held.hers : null;
}
