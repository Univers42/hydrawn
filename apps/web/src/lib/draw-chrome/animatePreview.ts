/**
 * What the Animate rows show on the drawing: a choice that is being tried, or one that was
 * just kept, played once where the thing stands (`docs/reference/playback.md` › "Seen
 * before it is kept").
 *
 * The **page owns the clock and nothing else**, as `scenePlayer.ts` does: what the thing
 * looks like at a moment is the engine's (`previewAnimation`), and so is how long it
 * lasts. This says what time it is, when it is over, what the line over the rows has to
 * say, and what Undo there undoes.
 *
 * What it does with each case:
 *
 * - pictures still being decoded, or the view on its way to the thing: it waits, and then
 *   plays, so nothing of it is missed;
 * - somebody who asked for less motion, or a board so heavy that the first picture is not
 *   there within {@link FIRST_PICTURE_MS}: one still moment, and "Show it" plays it;
 * - a choice only looked at writes nothing and moves nothing, the view neither: it is
 *   shown where the thing is, and leaving it puts the thing back. What is out of sight is
 *   brought once the choice is kept, or "Show it" pressed;
 * - a choice kept says so, with an Undo that stays until the board changes in any other
 *   way or something else is selected: it must never undo anything but that pick.
 *
 * Pure and injected, so every state is a unit test. No oracle: Excalidraw plays nothing.
 */
import type { AnimationDraft } from "@osionos/draw-engine/types";

/** How long the first picture may take. Past it, what follows would not be a movement. */
export const FIRST_PICTURE_MS = 100;
/**
 * How long the still moment of a pick that was kept stays up: as long as a motion plays.
 * Left there, a thing half-way in would be taken for what the drawing looks like now.
 */
export const STILL_MS = 4000;

/** Which line speaks of it: the one over how it enters, or over how it moves. */
export type PreviewGroup = "enter" | "move";

/** One choice of one row. */
export interface Choice {
  group: PreviewGroup;
  /** The row it is in, so that a row knows which of its own is being tried. */
  row: string;
  value: string | number;
  /** What it is called: its button's word. */
  name: string;
  /** What the engine is to show. */
  draft: AnimationDraft;
  /** It is what the thing does already. */
  same: boolean;
}

/** A choice being looked at, and what brought it: which key keeps it is said by that. */
export interface Trying {
  choice: Choice;
  by: "mouse" | "keys";
}

/** The last pick, for as long as the line offers to undo it. */
export interface Kept {
  choice: Choice;
  /** The board after it, by the engine's count; another count is another edit. */
  revision: number;
  /** Whether there is anything to undo: a pick of what it did already wrote nothing. */
  wrote: boolean;
}

export interface PreviewState {
  trying: Trying | null;
  kept: Kept | null;
  /** The board shows one still moment and not the movement: "Show it" is offered. */
  still: boolean;
}

export interface PreviewDeps {
  now: () => number;
  raf: (run: () => void) => number;
  caf: (handle: number) => void;
  after: (run: () => void, ms: number) => number;
  cancel: (timer: number) => void;
  /** The engine's `previewAnimation`: how long the whole lasts; no `tMs`, a still moment. */
  show: (draft: AnimationDraft, tMs?: number) => number;
  /** The engine's `previewAnimation(null)`. */
  clear: () => void;
  /** Whether every picture of what is shown is decoded. A poll that sets it going. */
  ready: () => boolean;
  /** Brings the thing into sight, and how long until it is: 0 when nothing moves. */
  bring: () => number;
  lessMotion: () => boolean;
  /** The engine's count of what the panel shows, for {@link Kept.revision}. */
  revision: () => number;
  onChange: (state: PreviewState) => void;
}

export const NO_PREVIEW: PreviewState = { trying: null, kept: null, still: false };

export class AnimatePreview {
  private state: PreviewState = NO_PREVIEW;
  private frame: number | null = null;
  private timer: number | null = null;
  /** Something of it is on the board, so there is something to clear. */
  private shown = false;

  constructor(private readonly deps: PreviewDeps) {}

  get current(): PreviewState {
    return this.state;
  }

  private set(patch: Partial<PreviewState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.state);
  }

  private halt(): void {
    if (this.frame !== null) this.deps.caf(this.frame);
    if (this.timer !== null) this.deps.cancel(this.timer);
    this.frame = null;
    this.timer = null;
  }

  private putBack(): void {
    this.halt();
    if (!this.shown) return;
    this.shown = false;
    this.deps.clear();
  }

  private each(run: () => void): void {
    this.frame = this.deps.raf(() => {
      this.frame = null;
      run();
    });
  }

  /**
   * Shows `draft`: played, or one moment of it — unless it was `asked` to play. `bring` is
   * for what somebody pressed for: a mouse at rest over the panel must not take away the
   * place she had zoomed in on.
   */
  private begin(draft: AnimationDraft, { asked = false, bring = true } = {}): void {
    this.halt();
    const inSight = this.deps.now() + (bring ? this.deps.bring() : 0);
    if (!asked && this.deps.lessMotion()) {
      this.holdStill(draft);
      return;
    }
    this.set({ still: false });
    // What was shown before gives way at once, and nothing of this is seen before the
    // view and the pictures are there.
    const wait = (): void => {
      if (this.deps.now() < inSight || !this.deps.ready()) this.each(wait);
      else this.play(draft, asked);
    };
    if (this.deps.now() < inSight || !this.deps.ready()) {
      if (this.shown) this.deps.clear();
      this.shown = false;
    }
    wait();
  }

  private play(draft: AnimationDraft, asked: boolean): void {
    const askedAt = this.deps.now();
    const length = this.deps.show(draft, 0);
    this.shown = true;
    if (length <= 0) {
      this.putBack();
      return;
    }
    // The page's frame that follows the first picture says how long that picture took:
    // the clock of the movement starts there, so a slow one skips nothing of it.
    this.each(() => {
      const startedAt = this.deps.now();
      if (!asked && startedAt - askedAt > FIRST_PICTURE_MS) {
        this.holdStill(draft);
        return;
      }
      const step = (): void => {
        const t = this.deps.now() - startedAt;
        if (t >= length || this.deps.show(draft, t) <= 0) {
          this.putBack();
          return;
        }
        this.each(step);
      };
      this.each(step);
    });
  }

  private holdStill(draft: AnimationDraft): void {
    const length = this.deps.show(draft);
    this.shown = true;
    if (length <= 0) {
      this.putBack();
      this.set({ still: false });
      return;
    }
    this.set({ still: true });
    if (this.state.trying) return;
    this.timer = this.deps.after(() => this.putBack(), STILL_MS);
  }

  /** A choice is looked at: shown, and written nowhere. */
  try(choice: Choice, by: Trying["by"]): void {
    this.set({ trying: { choice, by } });
    this.begin(choice.draft, { bring: false });
  }

  /** It is looked at no longer: the thing is as it is, and the line as it was. */
  leave(): void {
    if (this.state.trying === null) return;
    this.putBack();
    this.set({ trying: null, still: false });
  }

  /**
   * A choice is taken: `write` writes it, and what is then on the board plays once —
   * unless `quiet`, when the scene it is in is being played and shows it already.
   */
  keep(choice: Choice, write: () => void, quiet = false): void {
    this.putBack();
    const before = this.deps.revision();
    write();
    const revision = this.deps.revision();
    const kept = { choice, revision, wrote: revision !== before };
    this.set({ trying: null, still: false, kept });
    if (!quiet) this.begin(asItIs(choice.draft));
  }

  /** "Show it": what was a still moment, moving, whatever was asked for before. */
  showIt(): void {
    const { trying, kept } = this.state;
    if (trying) this.begin(trying.choice.draft, { asked: true });
    else if (kept) this.begin(asItIs(kept.choice.draft), { asked: true });
  }

  /** Something else is under way — a press on the board, a key, a scene played. */
  stop(): void {
    this.putBack();
    if (this.state.trying) this.set({ trying: null, still: false });
  }

  /** The panel was read back. Any edit but the pick itself takes its Undo away. */
  readBack(): void {
    if (this.state.kept && this.state.kept.revision !== this.deps.revision()) {
      this.set({ kept: null, still: false });
    }
  }

  /** Something else is selected: all of it is forgotten. */
  forget(): void {
    this.putBack();
    if (this.state !== NO_PREVIEW) {
      this.state = NO_PREVIEW;
      this.deps.onChange(this.state);
    }
  }
}

/** `draft` once it is written: the thing as it is, by the same half of it. */
export function asItIs(draft: AnimationDraft): AnimationDraft {
  return draft.enter ? { enter: {} } : { ...draft, move: {} };
}
