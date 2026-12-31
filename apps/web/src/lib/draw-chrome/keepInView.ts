/** Clear of a focus ring, and of the panel's rounded edge. */
const CLEARANCE_PX = 12;

/** What `element` is scrolled in, if anything. */
export function scrollerOf(element: Element): Element | null {
  for (let at = element.parentElement; at; at = at.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(at).overflowY)) return at;
  }
  return null;
}

/**
 * Rolls what `foot` is scrolled in until `foot` shows, and nothing around that: on the
 * board, `scrollIntoView` would roll the board itself.
 */
export function rollDownTo(foot: Element): void {
  const scroller = scrollerOf(foot);
  if (!scroller) return;
  const under =
    foot.getBoundingClientRect().bottom + CLEARANCE_PX - scroller.getBoundingClientRect().bottom;
  if (under > 0) scroller.scrollTop += under;
}
