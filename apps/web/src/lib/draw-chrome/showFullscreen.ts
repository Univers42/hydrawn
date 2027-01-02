/**
 * The fullscreen a show is given.
 *
 * Presenting asks the browser for fullscreen and, once it has it, takes the end of that
 * fullscreen for the end of the show: in fullscreen the browser keeps `Esc` for itself
 * (`docs/reference/presentation.md` › "Leaving"). Neither way is instant. Going in and
 * coming out each take most of a second on a Mac, and the browser answers only when it is
 * done — so a show can begin while the last one's fullscreen is still on its way out, and
 * a show can be over before its own has come. Both are settled here:
 *
 * - a fullscreen still leaving is waited for before the next show asks. Asked at once, the
 *   browser says yes — the page is still in it — and the show would take for its own a
 *   fullscreen that is about to go, and end when it went;
 * - a fullscreen that comes for a show already over is given back.
 *
 * Caveat: the wait can cost the show its fullscreen. A browser grants one only on a fresh
 * press, and by the end of the wait the press that began the show may be a second old.
 * Refused, the show goes on in the window, as it does whenever fullscreen is refused.
 */

export interface FullscreenDeps {
  /** Whether the page is in fullscreen now. */
  full: () => boolean;
  /** Asks for it. Settles when the browser has answered; rejects when it refuses. */
  request: () => Promise<void>;
  /** Leaves it. Settles when the page is out. */
  exit: () => Promise<void>;
}

export interface ShowFullscreen {
  /**
   * Asks for fullscreen for a show that has just begun. `still` says whether that show is
   * still the one on, each time something was waited for.
   */
  enter: (still: () => boolean) => Promise<void>;
  /** The show is over: leaves fullscreen, if the page is in it. */
  leave: () => Promise<void>;
  /** Whether the show had a fullscreen and the page is out of it: that ends the show. */
  lost: () => boolean;
}

export function showFullscreen(deps: FullscreenDeps): ShowFullscreen {
  /** The show on has a fullscreen that is its own. */
  let ours = false;
  /** A leave the browser has not finished. */
  let leaving: Promise<void> | null = null;
  /** Counts the shows that asked: only the last one's answer is acted on. */
  let asked = 0;

  const leave = async (): Promise<void> => {
    ours = false;
    if (!deps.full()) return;
    // Already out, or refused: nothing left to do either way.
    const gone = deps.exit().catch(() => undefined);
    leaving = gone;
    await gone;
    if (leaving === gone) leaving = null;
  };

  const enter = async (still: () => boolean): Promise<void> => {
    asked += 1;
    const mine = asked;
    // A show may end, and its leave begin, while this one waits for the leave before it.
    while (leaving !== null) await leaving;
    if (!still()) return;
    try {
      await deps.request();
    } catch {
      // Refused, or unavailable in this browser — presenting still works without it.
      return;
    }
    // A later show has asked since: the screen is its business now.
    if (mine !== asked) return;
    if (still()) ours = deps.full();
    else await leave();
  };

  return { enter, leave, lost: () => ours && !deps.full() };
}

/** The page's own fullscreen, around the element `host` names when it is asked for. */
export function browserFullscreen(host: () => HTMLElement): FullscreenDeps {
  return {
    full: () => document.fullscreenElement !== null,
    // A phone's Safari has no fullscreen for a page: there is nothing to ask.
    request: async () => {
      await host().requestFullscreen?.();
    },
    exit: () => document.exitFullscreen(),
  };
}
