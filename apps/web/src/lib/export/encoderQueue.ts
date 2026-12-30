/**
 * Giving pictures to an encoder no faster than it takes them — and noticing one that has
 * stopped taking them.
 *
 * An encoder works behind: handed a whole film at once it would hold every picture of it in
 * memory. So no more than a few are left waiting ({@link MOST_WAITING}) before the next is
 * drawn. **That rule can meet an encoder that wants more than a few before it gives any
 * back**, and then each waits for the other for ever: H.264 in WebKit on a Mac does, in the
 * mode a browser encodes in when it is told nothing. The film stood at its ninth picture, no
 * file came, and Escape did nothing. So the wait has an end, and whoever waits can leave.
 *
 * Pure and injected: the encoder's count, the clock and the rest come from outside.
 */

/** Pictures left waiting in an encoder before the next is given to it. */
export const MOST_WAITING = 4;

/** An encoder that has taken nothing for this long is not going to, on any machine. */
export const STALL_MS = 20_000;

export interface QueueDeps {
  /** The encoder's own `encodeQueueSize`. */
  waiting: () => number;
  /** Whether there is no more to wait for: it failed, or the film was cancelled. */
  over: () => boolean;
  now: () => number;
  /** Lets the page and the encoder do what else they have to. */
  rest: () => Promise<void>;
}

/**
 * Waits until the encoder has room for another picture: `most` or fewer waiting in it.
 * Whether it has: `false` when it took none for `stallMs`, and when there was no more to
 * wait for.
 */
export async function room(
  deps: QueueDeps,
  stallMs: number,
  most = MOST_WAITING,
): Promise<boolean> {
  let least = deps.waiting();
  let since = deps.now();
  while (deps.waiting() > most) {
    if (deps.over()) return false;
    await deps.rest();
    const waiting = deps.waiting();
    if (waiting < least) {
      least = waiting;
      since = deps.now();
    } else if (deps.now() - since > stallMs) {
      return false;
    }
  }
  return !deps.over();
}
