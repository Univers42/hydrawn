/**
 * The screen kept on for the length of an export.
 *
 * An export steps the board through every picture of the video and needs the tab in front
 * (`docs/reference/playback.md` › "Known limits"): a long one on a laptop or a tablet left
 * alone dies when the screen sleeps. `navigator.wakeLock` holds the screen on; the browser
 * lets the lock go whenever the tab is hidden, so it is asked for again each time the tab
 * comes back.
 *
 * Caveat: it is a request. A browser without the API (Safari before 16.4, Firefox before
 * 126), a device saving its battery, or a page in a frame without the permission keeps no
 * lock, and the export goes on without one — nothing is said to the person.
 */

export interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export interface WakeLockLike {
  request: (type: "screen") => Promise<WakeLockSentinelLike>;
}

export interface ScreenDeps {
  /** `navigator.wakeLock`, where the browser has one. */
  wakeLock: WakeLockLike | undefined;
  /** Whether the tab is in front: a lock can only be had then. */
  visible: () => boolean;
  /** Calls `run` whenever the tab is shown or hidden; returns how to stop. */
  onVisibility: (run: () => void) => () => void;
}

/** Holds the screen on from now until the function it returns is called. */
export function holdScreenOn(deps: ScreenDeps): () => Promise<void> {
  let held: WakeLockSentinelLike | null = null;
  let asking = false;
  let over = false;
  const ask = async (): Promise<void> => {
    if (over || asking || held || !deps.wakeLock || !deps.visible()) return;
    asking = true;
    try {
      const lock = await deps.wakeLock.request("screen");
      // Let go while it was being asked for: it is not kept.
      if (over) await lock.release().catch(() => undefined);
      else held = lock;
    } catch {
      // Refused: a battery saver, no permission. The export goes on.
    } finally {
      asking = false;
    }
  };
  const stop = deps.onVisibility(() => {
    // Hidden: the browser has let the lock go by itself. Shown again: ask again.
    if (!deps.visible()) held = null;
    else void ask();
  });
  void ask();
  return async () => {
    over = true;
    stop();
    const lock = held;
    held = null;
    await lock?.release().catch(() => undefined);
  };
}

/** The page's own: `navigator.wakeLock` and the document's visibility. */
export function browserScreen(): ScreenDeps {
  return {
    wakeLock: (navigator as Navigator & { wakeLock?: WakeLockLike }).wakeLock,
    visible: () => document.visibilityState === "visible",
    onVisibility: (run) => {
      document.addEventListener("visibilitychange", run);
      return () => document.removeEventListener("visibilitychange", run);
    },
  };
}
