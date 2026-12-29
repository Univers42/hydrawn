/**
 * Playing a board as a video: scene after scene, each drawn in and held, then on to the
 * next (`docs/reference/playback.md`).
 *
 * The **host owns the clocks and nothing else**, as it does for the presentation's flight
 * (`camera.ts` › `animateCamera`). What a scene looks like at a moment is the engine's —
 * `setPlayback(frame, t, show)` — and so is how long a scene takes (`scenePlan`). This
 * only says what time it is, and when to move on.
 *
 * There are two clocks, read from the one loop:
 *
 * - the **scene's**, which starts when the camera lands on a scene and says what of it has
 *   been drawn and who has arrived;
 * - the **show's**, which starts at Play and never starts again: through every scene and
 *   every flight between them. It is what every looping motion runs from, so a cloud that
 *   drifts in the first scene is still drifting, from where it was, in the last.
 *
 * Pause stops both. During a flight the scene's stands at 0 — a long flight eats none of
 * the drawing — and the show's goes on, so what moves keeps moving under the camera.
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
  /**
   * The engine's `setPlayback`: scene `frameId`, `tMs` after it began, `showMs` after Play
   * was pressed. All three have to reach the engine — a function that takes two still
   * fits this type, and every motion then starts again in every scene.
   */
  show: (frameId: string, tMs: number, showMs: number) => void;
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
  /** How long the show has been playing: since Play, flights included, pauses not. */
  private showMs = 0;
  /** When the clocks were last read, while they are running. */
  private readAt = 0;
  /** The one loop. Never armed twice: `arm` is the only place that asks for a frame. */
  private frame: number | null = null;
  /** Whether the camera has arrived: the scene's clock does not run during a flight. */
  private landed = false;
  /** Goes up with every move and every stop, so a late landing is recognised and dropped. */
  private journey = 0;
  /** The landing being waited for, so a flight that was cut short can still be landed. */
  private landing: (() => void) | null = null;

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

  /** Asks for the next frame, unless one is already asked for. */
  private arm(): void {
    if (this.frame !== null) return;
    this.frame = this.deps.raf(() => this.step());
  }

  /** How long since the clocks were last read; they are read now. */
  private passed(): number {
    const now = this.deps.now();
    const passed = now - this.readAt;
    this.readAt = now;
    return passed;
  }

  /** Plays `scenes` from `from`. With nothing to play, it stays idle. */
  play(scenes: readonly PlayerScene[], from = 0): void {
    this.cancelFrame();
    this.journey += 1;
    this.landing = null;
    this.scenes = [...scenes];
    if (this.scenes.length === 0) {
      this.set({ status: "idle", index: 0 });
      return;
    }
    const index = Math.min(Math.max(from, 0), this.scenes.length - 1);
    // The show begins here, and nowhere else: not when a scene is entered.
    this.showMs = 0;
    this.readAt = this.deps.now();
    this.set({ status: "playing", index });
    // The first scene is flown to from wherever the board was left.
    this.enter(index, false);
  }

  /**
   * Empties scene `index`, sends the camera there, and starts the scene's clock on
   * arrival. The show's clock is left alone, and the loop runs through the flight.
   */
  private enter(index: number, cut: boolean): void {
    const scene = this.scenes[index]!;
    const journey = ++this.journey;
    this.elapsed = 0;
    this.landed = false;
    // Before the camera moves: the scene it arrives at has nothing drawn in it yet.
    this.deps.show(scene.frameId, 0, this.showMs);
    const landing = (): void => {
      if (journey !== this.journey || this.landed) return;
      this.landing = null;
      this.landed = true;
      if (this.state.status !== "playing") return;
      // The flight's own frame runs before this player's: what passed since the last one
      // is the show's, and the scene's clock starts from this moment.
      this.showMs += this.passed();
      this.arm();
    };
    this.landing = landing;
    this.deps.goTo(index, cut, landing);
    // A cut, reduced motion or a scene with no place lands inside `goTo`: by now the loop
    // may be armed already, and `arm` asks for nothing then.
    if (this.state.status === "playing") this.arm();
  }

  /**
   * The camera is at the scene, however it got there. A flight that is cut short — the
   * window is resized and the camera put straight on the slide — never says it landed;
   * whoever cut it short says so here. Nothing to do when nothing is being flown to.
   */
  arrive(): void {
    this.landing?.();
  }

  private step(): void {
    this.frame = null;
    if (this.state.status !== "playing") return;
    const passed = this.passed();
    this.showMs += passed;
    const index = this.state.index;
    const scene = this.scenes[index]!;
    if (!this.landed) {
      // On the way: nothing of this scene yet, and everything told before it still moving.
      this.deps.show(scene.frameId, 0, this.showMs);
      this.arm();
      return;
    }
    this.elapsed += passed;
    const whole = scene.drawMs + scene.holdMs;
    if (this.elapsed < whole) {
      this.deps.show(scene.frameId, this.elapsed, this.showMs);
      this.arm();
      return;
    }
    if (index === this.scenes.length - 1) {
      // The end: the last moment stays — an arm that rose is still up, a cloud is where it
      // had got to — and nothing ticks. It is the moment the hold ran out, whenever this
      // frame came. `clear` is for `stop`.
      this.journey += 1;
      this.landing = null;
      this.deps.show(scene.frameId, whole, this.showMs - (this.elapsed - whole));
      this.set({ status: "ended", index });
      return;
    }
    this.set({ status: "playing", index: index + 1 });
    // A fade is a cut for now: nothing here blends two scenes.
    this.enter(index + 1, scene.transition !== "fly");
  }

  /**
   * Stops both clocks where they are. A camera already on its way finishes its flight —
   * the flight is not the player's — and the scene it lands on waits, empty.
   */
  pause(): void {
    if (this.state.status !== "playing") return;
    this.cancelFrame();
    this.set({ ...this.state, status: "paused" });
  }

  resume(): void {
    if (this.state.status !== "paused") return;
    this.set({ ...this.state, status: "playing" });
    // Flying or landed: the loop shows both. The time paused is nobody's.
    this.readAt = this.deps.now();
    this.arm();
  }

  toggle(): void {
    if (this.state.status === "playing") this.pause();
    else this.resume();
  }

  /**
   * Lets the board be **written to in the middle of a show**, and goes on playing: the
   * engine writes nothing while a scene is played, so the show steps aside for `write`
   * — the board as it is — and is put back at the moment it was at. Neither clock is
   * touched by the stepping aside, no state changes, and the loop that was running runs
   * on.
   *
   * What a Moves row of the panel writes while its scene is played from there
   * (`DrawSurface.svelte` › `runOnEngine`): "Not at all" for "Along its length" is seen
   * the moment it is picked, where it used to end the show — and comparing the two meant
   * pressing Play and waiting through the drawing-in, each time.
   *
   * **A scene that was being held is held again from the start of its hold**: what was
   * changed is given as long to be looked at as the scene stays, however late in the
   * hold the pick came — so one pick after another keeps it up. What happens once in
   * the scene happens again with it. A pick made while it is still being drawn takes
   * nothing back. The show's clock runs on either way, so what loops does not jump.
   *
   * With nothing playing it is only the write.
   */
  aside(write: () => void): void {
    if (this.state.status === "idle") {
      write();
      return;
    }
    const scene = this.scenes[this.state.index]!;
    this.deps.clear();
    try {
      write();
    } finally {
      if (this.landed) this.elapsed = Math.min(this.elapsed, scene.drawMs);
      this.deps.show(scene.frameId, this.landed ? this.elapsed : 0, this.showMs);
      if (this.state.status === "ended") {
        // Its last moment was up and nothing ticked: it is played again from its hold.
        this.readAt = this.deps.now();
        this.set({ ...this.state, status: "playing" });
        this.arm();
      }
    }
  }

  /**
   * Leaves the show wherever it is — playing, paused, or ended with its last moment still
   * up. The board is painted as it is.
   */
  stop(): void {
    if (this.state.status === "idle") return;
    this.cancelFrame();
    this.journey += 1;
    this.landing = null;
    this.deps.clear();
    this.set({ status: "idle", index: this.state.index });
  }
}
