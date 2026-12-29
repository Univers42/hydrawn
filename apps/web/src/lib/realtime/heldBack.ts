/**
 * Big bytes no frame of the live link carries — a picture or a scene's voice longer than
 * `FRAME_BLOB_CHARS` (`liveBroadcast.ts`) — reach the room another way: the stored copy
 * takes them, and the room is told to read it.
 *
 * The order is the point. The copy is written **first**, and the room told only once it
 * has landed: told before, everyone reads a copy that does not have the bytes yet, and
 * nothing tells them again. A write that fails is tried again, further and further
 * apart, for as long as the page lives — the bytes are on this page and nowhere else
 * until it lands.
 *
 * One round at a time: bytes held back while a round is under way make one more round
 * after it, not one each.
 *
 * Pure and injected: the store, the room and the timers come from outside.
 */

/** How long to wait before each further try, in milliseconds; the last is kept to. */
export const HELD_BACK_RETRY_MS = [2_000, 5_000, 15_000, 30_000] as const;

export interface HeldBackDeps {
  /** Writes what this page has to the stored copy, now. Rejects when it did not land. */
  store: () => Promise<void>;
  /** Tells the room the stored copy has it (`RealtimeChannel.sendStored(EVERYONE)`). */
  announce: () => void;
  later: (ms: number, run: () => void) => unknown;
  cancel: (timer: unknown) => void;
}

export class HeldBackBytes {
  private running = false;
  private again = false;
  private failures = 0;
  private timer: unknown = null;
  private disposed = false;

  constructor(private readonly deps: HeldBackDeps) {}

  /** Bytes were held back from the room: have the copy take them, then tell the room. */
  note(): void {
    if (this.disposed) return;
    if (this.running) {
      this.again = true;
      return;
    }
    if (this.timer !== null) {
      // A try is already waiting its turn: this one is that one, now.
      this.deps.cancel(this.timer);
      this.timer = null;
    }
    void this.round();
  }

  private async round(): Promise<void> {
    this.running = true;
    this.again = false;
    let landed = false;
    try {
      await this.deps.store();
      landed = true;
    } catch {
      // Not stored: the room is told nothing, and it is tried again below.
    }
    this.running = false;
    if (this.disposed) return;
    if (landed) {
      this.failures = 0;
      this.deps.announce();
      if (this.again) void this.round();
      return;
    }
    const wait =
      HELD_BACK_RETRY_MS[Math.min(this.failures, HELD_BACK_RETRY_MS.length - 1)] ??
      HELD_BACK_RETRY_MS[0];
    this.failures += 1;
    this.timer = this.deps.later(wait, () => {
      this.timer = null;
      void this.round();
    });
  }

  /** The page is gone: nothing more is stored for the room, or told to it. */
  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) this.deps.cancel(this.timer);
    this.timer = null;
  }
}
