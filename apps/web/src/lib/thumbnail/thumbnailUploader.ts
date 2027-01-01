import { MAX_THUMBNAIL_BYTES } from "@drawnosaurus/contract";
import type { AutosaveStatus } from "../autosave/autosaver.ts";
import { BUSY_WAIT_MS } from "./idleThumbnail.ts";

/**
 * Keeps the board's gallery picture current: after an autosave lands, a few seconds
 * later, the engine renders a thumbnail and it is uploaded.
 *
 * **When** it is rendered is `idleThumbnail.ts`: in idle time, a step at a time, and never
 * while a show, a recording or an export runs, nor while the person's hands are on the
 * board (`handsOn.ts`). Nor is it *begun* then (`busy`). Only leaving the board, or the tab
 * being hidden, asks for it at once (`urgent`), in place of one that was begun and is not
 * whole yet; and then only if it can be made whole at once: a board whose pictures are not
 * all decoded keeps its old picture until the tab is back.
 *
 * Caveat: best effort, and stale in three known ways. A tab closed within 3s of the last
 * save leaves the previous picture (the `visibilitychange` flush covers a hide, not a
 * killed tab). Edits made inside the 10s spacing wait for it, so the picture can trail the
 * board by that long, and by as long as the person goes on without half a second's pause.
 * A board whose PNG is over `MAX_THUMBNAIL_BYTES` is skipped and keeps
 * its old picture, or none. A failed upload is not retried on a timer: the next save or
 * hide retries it. Only the client that saved uploads, so a board edited by peers only
 * shows the picture of whoever saved last.
 */

/** Quiet time after a save lands, so a burst of strokes costs one upload. */
const DEBOUNCE_MS = 3_000;
/** Floor between two uploads, so a long drawing session does not stream PNGs. */
const MIN_GAP_MS = 10_000;

export interface ThumbnailUploaderDeps {
  /**
   * The picture. Not `urgent`: whenever the page has had the idle time to make it.
   * `urgent`: now, in one go — or null when it cannot be made whole yet, and it is then
   * asked for again the ordinary way. A call takes the place of the one before it, whose
   * answer is no longer waited for.
   */
  render: (urgent: boolean) => Promise<Blob | null>;
  upload: (blob: Blob) => Promise<void>;
  now: () => number;
  /**
   * Whether now is no time to begin a picture, by the clock: a show runs, or the person's
   * hands are on the board. Not asked when the tab is hidden (`flushNow`).
   */
  busy?: () => boolean;
}

export class ThumbnailUploader {
  private readonly deps: ThumbnailUploaderDeps;
  private dirty = false;
  private inFlight = false;
  /** The one in flight is being made in idle time: it may wait for the hands without end. */
  private making = false;
  /** Which run is the one in flight: one that was replaced has nothing left to say. */
  private turn = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lastAttemptAt = Number.NEGATIVE_INFINITY;
  private disposed = false;

  constructor(deps: ThumbnailUploaderDeps) {
    this.deps = deps;
  }

  /** The scene changed: the stored picture is out of date. */
  noteChanged(): void {
    this.dirty = true;
  }

  /** Arms the debounce when a save lands; the other transitions mean nothing landed. */
  onStatus(previous: AutosaveStatus, next: AutosaveStatus): void {
    if (previous === "saving" && next === "idle") this.schedule();
  }

  /** A board with elements and no picture yet gets one without waiting for an edit. */
  backfill(): void {
    this.dirty = true;
    this.schedule();
  }

  /** For leaving the board, and `visibilitychange` to hidden: no debounce, no spacing. */
  async flushNow(): Promise<void> {
    this.cancelTimer();
    if (this.making) {
      // Begun and never delivered: the stored picture is out of date, edited since or not.
      this.making = false;
      this.inFlight = false;
      this.dirty = true;
    }
    await this.run(true);
  }

  dispose(): void {
    this.disposed = true;
    this.cancelTimer();
  }

  private schedule(): void {
    if (this.disposed) return;
    this.cancelTimer();
    this.arm(Math.max(DEBOUNCE_MS, this.lastAttemptAt + MIN_GAP_MS - this.deps.now()));
  }

  private arm(wait: number): void {
    this.timer = setTimeout(() => {
      this.timer = undefined;
      if (this.deps.busy?.()) this.arm(BUSY_WAIT_MS);
      else void this.run();
    }, wait);
  }

  private cancelTimer(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async run(urgent = false): Promise<void> {
    if (this.disposed || this.inFlight || !this.dirty) return;
    const turn = ++this.turn;
    this.inFlight = true;
    this.making = !urgent;
    // Cleared before the render so an edit during it marks the picture dirty again.
    this.dirty = false;
    this.lastAttemptAt = this.deps.now();
    let failed = false;
    try {
      const blob = await this.deps.render(urgent);
      if (turn !== this.turn) return;
      this.making = false;
      if (blob === null) {
        // Asked for at once and not there to be had: still out of date.
        if (urgent) this.dirty = true;
        return;
      }
      if (blob.size > MAX_THUMBNAIL_BYTES) return;
      await this.deps.upload(blob);
    } catch (cause) {
      if (turn !== this.turn) return;
      failed = true;
      this.dirty = true;
      console.debug("thumbnail upload failed; the next save retries", cause);
    } finally {
      if (turn === this.turn) {
        this.inFlight = false;
        this.making = false;
        // An edit that landed mid-flight; a failure waits for the next save instead.
        if (this.dirty && !failed) this.schedule();
      }
    }
  }
}
