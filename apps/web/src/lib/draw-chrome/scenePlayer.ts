/**
 * Playing a board as a video: scene after scene, each drawn in and held, then on to the
 * next (`docs/reference/playback.md`).
 *
 * The **host owns the clock and nothing else**, as it does for the presentation's flight
 * (`camera.ts` › `animateCamera`). What a scene looks like at a moment is the engine's —
 * `setPlayback(frame, t)` — and so is how long a scene takes (`scenePlan`). This only
 * says what time it is, and when to move on.
 *
 * Pure and injected: the clock, the frame callback and the camera come from outside, so
 * every state of the player is a unit test.
 *
 * No oracle: Excalidraw plays nothing.
 */

export interface PlayerScene {
  frameId: string;
  /** How long its children take to come in, in milliseconds. */
  drawMs: number;
  /** How long the finished scene then stays. */
  holdMs: number;
  /** How it gives way to the next scene. */
  transition: "fly" | "cut" | "fade";
}

export interface PlayerState {
  status: "idle" | "playing" | "paused" | "ended";
  /** The scene on screen, or being flown to. */
  index: number;
}

export interface PlayerDeps {
  now: () => number;
  raf: (run: () => void) => number;
  caf: (handle: number) => void;
  /**
   * Moves the camera to scene `index` — at once when `cut` — and calls `landed` when it
   * is there.
   */
  goTo: (index: number, cut: boolean, landed: () => void) => void;
  /** The engine's `setPlayback`. */
  show: (frameId: string, tMs: number) => void;
  /** The engine's `clearPlayback`: the board is painted as it is. */
  clear: () => void;
  onChange: (state: PlayerState) => void;
}

/**
 * The slides that are scenes, in the order they are presented, each with what the engine
 * says it takes. A slide that is not a frame — the one slide of a board with no frames —
 * is nothing to play.
 */
export function scenesToPlay(
  slides: ReadonlyArray<{ frameId: string | null }>,
  plan: readonly PlayerScene[],
): PlayerScene[] {
  return slides.flatMap((slide) => {
    const scene = plan.find((each) => each.frameId === slide.frameId);
    return scene ? [scene] : [];
  });
}

export class ScenePlayer {
  private state: PlayerState = { status: "idle", index: 0 };
  private scenes: PlayerScene[] = [];
  /** How far into the scene on screen: what the engine is shown. */
  private elapsed = 0;
  /** When the clock was last read, while it is running. */
  private readAt = 0;
  private frame: number | null = null;
  /** Whether the camera has arrived: the clock does not run during a flight. */
  private landed = false;
  /** Goes up with every move and every stop, so a late landing is recognised and dropped. */
  private journey = 0;

  constructor(private readonly deps: PlayerDeps) {}

  get current(): PlayerState {
    return this.state;
  }

  private set(state: PlayerState): void {
    this.state = state;
    this.deps.onChange(state);
  }

  private cancelFrame(): void {
    if (this.frame !== null) this.deps.caf(this.frame);
    this.frame = null;
  }

  /** Plays `scenes` from `from`. With nothing to play, it stays idle. */
  play(scenes: readonly PlayerScene[], from = 0): void {
    this.cancelFrame();
    this.journey += 1;
    this.scenes = [...scenes];
    if (this.scenes.length === 0) {
      this.set({ status: "idle", index: 0 });
      return;
    }
    const index = Math.min(Math.max(from, 0), this.scenes.length - 1);
    this.set({ status: "playing", index });
    // The first scene is flown to from wherever the board was left.
    this.enter(index, false);
  }

  /** Empties scene `index`, sends the camera there, and starts its clock on arrival. */
  private enter(index: number, cut: boolean): void {
    const scene = this.scenes[index]!;
    const journey = ++this.journey;
    this.elapsed = 0;
    this.landed = false;
    // Before the camera moves: the scene it arrives at has nothing drawn in it yet.
    this.deps.show(scene.frameId, 0);
    this.deps.goTo(index, cut, () => {
      if (journey !== this.journey) return;
      this.landed = true;
      if (this.state.status === "playing") this.run();
    });
  }

  private run(): void {
    this.readAt = this.deps.now();
    this.frame = this.deps.raf(() => this.step());
  }

  private step(): void {
    this.frame = null;
    if (this.state.status !== "playing") return;
    const now = this.deps.now();
    this.elapsed += now - this.readAt;
    this.readAt = now;
    const index = this.state.index;
    const scene = this.scenes[index]!;
    if (this.elapsed < scene.drawMs + scene.holdMs) {
      this.deps.show(scene.frameId, this.elapsed);
      this.frame = this.deps.raf(() => this.step());
      return;
    }
    if (index === this.scenes.length - 1) {
      // The end: the last scene stays, drawn as it is.
      this.journey += 1;
      this.deps.clear();
      this.set({ status: "ended", index });
      return;
    }
    this.set({ status: "playing", index: index + 1 });
    // A fade is a cut for now: nothing here blends two scenes.
    this.enter(index + 1, scene.transition !== "fly");
  }

  pause(): void {
    if (this.state.status !== "playing") return;
    this.cancelFrame();
    this.set({ ...this.state, status: "paused" });
  }

  resume(): void {
    if (this.state.status !== "paused") return;
    this.set({ ...this.state, status: "playing" });
    if (this.landed) this.run();
  }

  toggle(): void {
    if (this.state.status === "playing") this.pause();
    else this.resume();
  }

  /** Ends the show wherever it is. The board is painted as it is. */
  stop(): void {
    if (this.state.status === "idle") return;
    this.cancelFrame();
    this.journey += 1;
    this.deps.clear();
    this.set({ status: "idle", index: this.state.index });
  }
}
