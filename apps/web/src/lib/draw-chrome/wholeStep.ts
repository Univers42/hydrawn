/**
 * A step of a presentation made by hand — an arrow, a slide's number, the bar — on a board
 * of pictures: no picture is ever a faint box on the way or on arrival.
 *
 * A picture takes the browser a moment to decode, and the board paints a faint box where
 * one is on its way, which is right while drawing and wrong in front of people. Play never
 * shows one (`scenePlayer.ts`); a step by hand did, for every picture of the slide it
 * landed on and of those the camera passed over, for as long as it had not been seen yet.
 *
 * - **Once every picture on the board is decoded, a step flies at once**, as it always did.
 *   That is what the presentation gets ready while a slide is being looked at, a few
 *   pictures a frame (`engine.picturesReady`), and at once on a board with none.
 * - **Until then a step cuts.** The slide on screen stays until the next can be shown whole
 *   (`engine.sceneReady`) — a fraction of a second — and is then simply there: a flight
 *   would pass over slides nobody has got ready. A step pressed meanwhile takes its place.
 *
 * Pure and injected: the engine's two polls and the frame callback come from outside.
 *
 * Caveat: a step waits as long as its slide's pictures take. A picture that cannot be
 * decoded is an answer too (the browser says it is done), so it does not wait for ever.
 */

export interface WholeStepDeps {
  /** The engine's `sceneReady`: every picture seen with this slide is decoded. A poll. */
  slideReady: (frameId: string) => boolean;
  /** The engine's `picturesReady`: every picture on the board is. A poll. */
  allReady: () => boolean;
  /** Lets the pictures got ready go: the presentation is over. */
  release: () => void;
  raf: (run: () => void) => number;
  caf: (handle: number) => void;
}

interface Step {
  frameId: string;
  go: (fly: boolean) => void;
}

export class WholeStep {
  private frame: number | null = null;
  private waiting: Step | null = null;

  constructor(private readonly deps: WholeStepDeps) {}

  /**
   * Goes to the slide `frameId` as soon as it can be shown whole: `go` is called then, and
   * told whether the camera may fly there. A slide that is no frame goes at once.
   */
  to(frameId: string | null, go: (fly: boolean) => void): void {
    this.waiting = null;
    // Asked at every step: someone in the room may have brought a picture in since.
    if (this.deps.allReady() || frameId === null) {
      go(true);
      return;
    }
    if (this.deps.slideReady(frameId)) {
      go(false);
    } else {
      this.waiting = { frameId, go };
    }
    this.arm();
  }

  /**
   * The slide being waited for is not wanted any more: something else moves the camera, or
   * asks the engine for other pictures, which are then kept in place of these.
   */
  cancel(): void {
    this.waiting = null;
    if (this.frame !== null) this.deps.caf(this.frame);
    this.frame = null;
  }

  /** The presentation is over. */
  stop(): void {
    this.cancel();
    this.deps.release();
  }

  private arm(): void {
    this.frame ??= this.deps.raf(() => {
      this.frame = null;
      this.poll();
    });
  }

  private poll(): void {
    const { waiting } = this;
    if (waiting) {
      // The slide first: nothing else of the board is begun while she waits for it.
      if (this.deps.slideReady(waiting.frameId)) {
        this.waiting = null;
        waiting.go(false);
      }
      this.arm();
      return;
    }
    if (!this.deps.allReady()) this.arm();
  }
}
