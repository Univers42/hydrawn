/**
 * The gallery's small picture, made when the page has nothing else to do.
 *
 * Painting the whole board in one call stops the page for as long as it takes: measured on
 * a board of 490 vector pictures (65 MB), 2.1 s with no frame at all, three seconds after
 * it opened — every picture decoded at once, for a picture nobody had asked for. So the
 * engine makes it a step at a time (`thumbnailStep`: a few pictures decoded, then a few
 * elements painted), and this decides **when** a step is taken: in idle time, for as long
 * as the browser says it has, and never while a show, a recording or an export runs, nor
 * while the person's hands are on the board (`handsOn.ts`).
 *
 * Pure and injected, like the uploader it feeds: the engine's step, the idle callback and
 * the wait are handed in, so every path is a unit test.
 *
 * Caveat: idle time is the browser's word for it. In a tab that is hidden it comes about
 * once a second (`IDLE_TIMEOUT_MS`), so a picture begun as the tab is hidden is finished
 * slowly; and where `requestIdleCallback` does not exist (Safari) a step is taken every
 * `FALLBACK_WAIT_MS` for `FALLBACK_STEP_MS`, whether the page is idle or not.
 */

/** The most one step paints for, however much idle time the browser offers. */
export const MAX_STEP_MS = 12;
/** A step is given at least this, so a picture is finished even on a page never idle. */
export const MIN_STEP_MS = 2;
/** How long to wait before looking again while it is no time for a picture (`busy`). */
export const BUSY_WAIT_MS = 500;
/** The longest the browser may put a step off: a hidden tab is never idle. */
export const IDLE_TIMEOUT_MS = 1_000;
/** Without `requestIdleCallback`: how often a step is taken, and for how long. */
export const FALLBACK_WAIT_MS = 50;
export const FALLBACK_STEP_MS = 6;

export interface IdleThumbnailDeps {
  /** The engine's `thumbnailStep`: null until the picture is whole, then its PNG. */
  step: (budgetMs: number) => Promise<Blob | null> | null;
  /** Whether a show, a recording or an export runs, or the person's hands are on the board:
   *  nothing is made while one does. */
  busy: () => boolean;
  /** Runs `work` when the page is idle, with how many milliseconds it may take. */
  idle: (work: (budgetMs: number) => void) => void;
  /** Runs `work` after `ms`. */
  later: (ms: number, work: () => void) => void;
  /** Whether nobody wants the picture any more: it resolves null and stops. */
  abandoned: () => boolean;
}

/** The picture, once every step of it has been taken. Null when it was abandoned. */
export function idleThumbnail(deps: IdleThumbnailDeps): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    const next = (): void => {
      if (deps.abandoned()) {
        resolve(null);
        return;
      }
      if (deps.busy()) {
        deps.later(BUSY_WAIT_MS, next);
        return;
      }
      deps.idle((budgetMs) => {
        // A show can have begun between the asking and the idle moment.
        if (deps.abandoned() || deps.busy()) {
          next();
          return;
        }
        try {
          const made = deps.step(Math.min(MAX_STEP_MS, Math.max(MIN_STEP_MS, budgetMs)));
          if (made === null) next();
          else resolve(made);
        } catch (cause) {
          reject(cause instanceof Error ? cause : new Error(String(cause)));
        }
      });
    };
    next();
  });
}

interface IdleWindow {
  requestIdleCallback?: (
    run: (deadline: { timeRemaining: () => number }) => void,
    options?: { timeout: number },
  ) => number;
  setTimeout: (run: () => void, ms: number) => unknown;
}

/** The browser's idle time, or a short step every so often where it has no word for it. */
export function browserIdle(host: IdleWindow): IdleThumbnailDeps["idle"] {
  return (work) => {
    if (host.requestIdleCallback) {
      host.requestIdleCallback((deadline) => work(deadline.timeRemaining()), {
        timeout: IDLE_TIMEOUT_MS,
      });
      return;
    }
    host.setTimeout(() => work(FALLBACK_STEP_MS), FALLBACK_WAIT_MS);
  };
}
