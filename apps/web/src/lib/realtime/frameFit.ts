/**
 * What one frame of the live link carries, for everyone who sends one.
 *
 * The relay drops a publish over its limit and says nothing: the sender goes on believing the
 * room has it. So the limit is known here, once, and what may not fit is weighed before it is
 * sent — left out, or sent as far as it goes, by whoever knows what it is. The channel weighs
 * every message again as it is sealed (`RealtimeChannel.encodePayload`), and keeps back,
 * counted and said aloud, what somebody forgot.
 */

/**
 * The most bytes a publish's payload may be: `packages/relay/src/relay.ts` ›
 * `MAX_PAYLOAD_BYTES`, and the Rust relay's own. The Worker is deployed apart from the site,
 * so this is a fact about what is running, and not a number to raise here.
 */
export const RELAY_PAYLOAD_BYTES = 65_536;

/** A sealed payload without its ciphertext: `{"v":1,"iv":"…16…","ct":""}` (`roomCrypto.ts`). */
const ENVELOPE_BYTES = 39;
/** AES-GCM's tag, sealed with the message. */
const TAG_BYTES = 16;

/**
 * The most bytes of JSON one message may be. Sealed, they are written in base64, a third
 * longer: 49,106 of them are the relay's 65,536. A room with no key sends them as they are.
 */
export const frameBytes = (sealed: boolean): number =>
  sealed
    ? Math.floor(((RELAY_PAYLOAD_BYTES - ENVELOPE_BYTES) * 3) / 4) - TAG_BYTES
    : RELAY_PAYLOAD_BYTES;

const utf8 = new TextEncoder();

/** What `value` weighs on the wire before it is sealed: bytes, not characters. */
export const jsonBytes = (value: unknown): number => utf8.encode(JSON.stringify(value)).length;

/**
 * `items` from the first on, as many as fit `bytes` with the comma after each. It reads no
 * further than the one that does not fit, so a board is never weighed whole to send a frame of
 * it; one too large for all of `bytes` by itself is passed over, and does not end it.
 */
export function asFarAsFits<T>(
  items: Iterable<T>,
  bytes: number,
  weigh: (item: T) => number = jsonBytes,
): T[] {
  const taken: T[] = [];
  let left = bytes;
  for (const item of items) {
    const size = weigh(item) + 1;
    if (size > bytes) continue;
    if (size > left) break;
    left -= size;
    taken.push(item);
  }
  return taken;
}
