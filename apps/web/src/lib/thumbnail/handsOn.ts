/**
 * Whether the person's hands are on the board: they pressed, moved, scrolled or typed less
 * than half a second ago. The gallery's picture waits for them to be off it
 * (`Board.svelte`): between two frames of a stroke the browser still says the page is idle,
 * and a step taken there holds up the next point of the stroke. A change part-way also
 * begins the picture again from blank paper, so one made under a stroke comes to nothing.
 *
 * One time and no "is a button down": a release that is lost outside the window would leave
 * that true, and the board without a picture for good.
 *
 * Caveat: what moves without the person is not seen — the camera on its way somewhere, or
 * following a colleague, and a colleague's own edits — nor is a pointer held still for
 * longer than that. A step may fall there.
 */

/** How long after the last thing the person did their hands are off the board. */
export const HANDS_QUIET_MS = 500;

export function handsOn(now: () => number): { touched: () => void; on: () => boolean } {
  let last = Number.NEGATIVE_INFINITY;
  return {
    touched: () => {
      last = now();
    },
    on: () => now() - last < HANDS_QUIET_MS,
  };
}
