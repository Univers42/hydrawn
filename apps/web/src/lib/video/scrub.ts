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
  /** The engine's `setPlayback`. A scrub runs no show: the scene's clock is the show's. */
  show: (frameId: string, tMs: number, showMs: number) => void;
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

/** The moment a slider at `value` means: inside the scene, and a whole millisecond. */
export function momentOf(value: number, lengthMs: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(Math.max(value, 0), Math.max(lengthMs, 0)));
}

export class SceneScrub {
  private at: Moment | null = null;
  private waiting: number | null = null;
  /** Whether anything of the scene has been put on the board: what `stop` has to undo. */
  private shown = false;

  constructor(private readonly deps: ScrubDeps) {}

  /** The moment being looked at, or `null` at rest. */
  get current(): Moment | null {
    return this.at;
  }

  /** Looks at scene `frameId`, `tMs` after it began. */
  to(frameId: string, tMs: number): void {
    this.at = { frameId, tMs: Math.max(0, tMs) };
    this.deps.onChange(this.at);
    this.put();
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
    this.deps.show(this.at.frameId, this.at.tMs, this.at.tMs);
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
