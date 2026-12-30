/**
 * Looking at one moment of a scene from the panel: the slider beside "Play this scene".
 *
 * The moment is the engine's to paint (`setPlayback`); this only says which, and waits
 * for the scene's pictures first. **Nothing of a scene is shown before it can be shown
 * whole** — `setPlayback` alone does not decode a picture, and until one is decoded the
 * engine has only a faint box for it — so a moment is asked for once a frame until the
 * engine says the scene is ready (`sceneReady`), and the last moment asked for is the one
 * that is shown.
 *
 * Injected and pure of the DOM, so every state is a unit test.
 */

export interface ScrubDeps {
  /** The engine's `sceneReady`: a poll that gets the scene's pictures under way. */
  ready: (frameId: string) => boolean;
  /**
   * The engine's `setPlayback`. A scrub runs no show: the scene's clock is the show's.
   * `again` for a moment that was up already and is only put back after a change of the
   * board: nobody asked for it, so nothing is said of it over again.
   */
  show: (frameId: string, tMs: number, showMs: number, again: boolean) => void;
  /** The engine's `clearPlayback`: the board as it is drawn. */
  clear: () => void;
  raf: (run: () => void) => number;
  caf: (handle: number) => void;
  /** The moment on screen changed, or the board went back to as it is drawn. */
  onChange: (at: Moment | null) => void;
}

/** A moment of a scene: `tMs` after it began. */
export interface Moment {
  frameId: string;
  tMs: number;
}

/** How long the engine says a scene lasts, in milliseconds; `null` for one that is gone. */
export type LengthOf = (frameId: string) => number | null;

/** The moment a slider at `value` means: inside the scene, and a whole millisecond. */
export function momentOf(value: number, lengthMs: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(Math.max(value, 0), Math.max(lengthMs, 0)));
}

/** Whether two moments are the same one. */
export const sameMoment = (one: Moment | null, other: Moment | null): boolean =>
  one?.frameId === other?.frameId && one?.tMs === other?.tMs;

/**
 * Whether what is selected is what was selected: a moment looked at is let go by another
 * selection, and an undo says which one it leaves even when it is the same.
 */
export function sameSelection(before: readonly string[], now: readonly string[]): boolean {
  return before.length === now.length && now.every((id) => before.includes(id));
}

export class SceneScrub {
  private at: Moment | null = null;
  private waiting: number | null = null;
  /** Whether anything of the scene has been put on the board: what `stop` has to undo. */
  private shown = false;
  /** Whether the moment asked for has been shown since a person asked for it. */
  private seen = false;

  constructor(private readonly deps: ScrubDeps) {}

  /** The moment being looked at, or `null` at rest. */
  get current(): Moment | null {
    return this.at;
  }

  /** Looks at scene `frameId`, `tMs` after it began. */
  to(frameId: string, tMs: number): void {
    this.ask({ frameId, tMs: Math.max(0, tMs) }, false);
  }

  private ask(at: Moment, seen: boolean): void {
    this.at = at;
    this.seen = seen;
    this.deps.onChange(at);
    this.put();
  }

  /**
   * Lets the board be **written to while a moment is up**, and puts the moment back: the
   * engine writes nothing while a scene is shown at a moment, so the moment steps aside for
   * `write` — the board as it is — and is asked for again, cut to what the scene now lasts
   * (`lengthOf`, `null` for a scene that is gone, whose moment is let go).
   *
   * Remembered before the write and not after: a write that selects its scene fires the
   * board's selection event, which lets go of what is being looked at.
   *
   * With nothing up it is only the write.
   */
  aside(write: () => void, lengthOf: LengthOf): void {
    const [held, seen] = [this.at, this.seen];
    this.stop();
    try {
      write();
    } finally {
      const lengthMs = held && lengthOf(held.frameId);
      if (held && lengthMs !== null) {
        this.ask({ frameId: held.frameId, tMs: momentOf(held.tMs, lengthMs) }, seen);
      }
    }
  }

  /**
   * The board was changed from elsewhere — an undo, somebody else's edit — with a moment
   * up: the same moment is asked for again, of the scene as it is now.
   */
  again(lengthOf: LengthOf): void {
    if (this.at === null) return;
    const { frameId, tMs } = this.at;
    const lengthMs = lengthOf(frameId);
    if (lengthMs === null) this.stop();
    else this.ask({ frameId, tMs: momentOf(tMs, lengthMs) }, this.seen);
  }

  private put(): void {
    if (this.at === null) return;
    if (!this.deps.ready(this.at.frameId)) {
      // Not whole yet: what is on the board stays, and the question is asked again.
      this.waiting ??= this.deps.raf(() => {
        this.waiting = null;
        this.put();
      });
      return;
    }
    this.shown = true;
    this.deps.show(this.at.frameId, this.at.tMs, this.at.tMs, this.seen);
    this.seen = true;
  }

  /** Lets the moment go: the board is painted as it is drawn. Nothing to do at rest. */
  stop(): void {
    if (this.at === null) return;
    if (this.waiting !== null) this.deps.caf(this.waiting);
    this.waiting = null;
    this.at = null;
    if (this.shown) this.deps.clear();
    this.shown = false;
    this.deps.onChange(null);
  }
}
