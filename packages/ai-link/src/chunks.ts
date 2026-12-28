/**
 * A message of any size as parts the relay will carry.
 *
 * The relay drops a publish whose payload is over 65,536 bytes
 * (`packages/relay/src/relay.ts`, `MAX_PAYLOAD_BYTES`), unanswered, and a picture of a
 * board is several times that. A part's bytes are written in base64url twice on the way —
 * once here, once when the part is sealed — which is why `PART_BYTES` is what it is:
 * 24,000 bytes are 32,000 characters here and about 42,800 once sealed, with room left for
 * the envelope around them.
 *
 * Parts need no message id to be put back in order: the session under them
 * (`session.ts`) delivers every frame once and in the order it was sent, or not at all.
 * `m` is there so a part of a message whose start was lost is seen for what it is.
 */
import { BASE64URL, concat, fromBase64Url, fromUtf8, toBase64Url, utf8 } from "./bytes.ts";

export const PART_BYTES = 24_000;

/** The largest message either end will cut up or put back together. */
export const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;

/** The longest `data` a part may carry: `PART_BYTES` in base64url. */
const MAX_PART_CHARS = Math.ceil((PART_BYTES * 4) / 3);

export class LinkChunkError extends Error {}

export interface Part {
  /** Which message this is a part of. */
  m: number;
  /** Its place in that message, from 0. */
  seq: number;
  last: boolean;
  /** base64url. */
  data: string;
}

export function toParts(m: number, message: unknown): Part[] {
  const bytes = utf8(JSON.stringify(message));
  if (bytes.length > MAX_MESSAGE_BYTES) {
    throw new LinkChunkError(`a message of ${bytes.length} bytes is over the link's limit`);
  }
  const parts: Part[] = [];
  for (let at = 0; at < bytes.length; at += PART_BYTES) {
    parts.push({
      m,
      seq: parts.length,
      last: at + PART_BYTES >= bytes.length,
      data: toBase64Url(bytes.subarray(at, at + PART_BYTES)),
    });
  }
  return parts;
}

const count = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0;

function readPart(value: unknown): Part {
  const part = value as Partial<Part> | null;
  if (
    !part ||
    typeof part !== "object" ||
    !count(part.m) ||
    !count(part.seq) ||
    typeof part.last !== "boolean" ||
    typeof part.data !== "string" ||
    part.data.length > MAX_PART_CHARS ||
    !BASE64URL.test(part.data)
  ) {
    throw new LinkChunkError("not a part of a message");
  }
  return part as Part;
}

/** Puts one end's parts back together. One per direction: it holds one message at a time. */
export class Assembler {
  private open: { m: number; next: number; chunks: Uint8Array[]; size: number } | null = null;

  /**
   * The message `part` completes, or `undefined` while there is more to come. Throws
   * `LinkChunkError` for a part that fits no message, and forgets the one it was building:
   * the next first part starts clean.
   */
  push(value: unknown): unknown {
    let part: Part;
    try {
      part = readPart(value);
    } catch (error) {
      this.open = null;
      throw error;
    }
    if (part.seq === 0) {
      this.open = { m: part.m, next: 0, chunks: [], size: 0 };
    }
    const open = this.open;
    if (!open || open.m !== part.m || open.next !== part.seq) {
      this.open = null;
      throw new LinkChunkError("a part arrived out of turn");
    }
    const bytes = fromBase64Url(part.data);
    if (!bytes) {
      this.open = null;
      throw new LinkChunkError("not a part of a message");
    }
    open.chunks.push(bytes);
    open.size += bytes.length;
    open.next += 1;
    if (open.size > MAX_MESSAGE_BYTES) {
      this.open = null;
      throw new LinkChunkError("a message grew past the link's limit");
    }
    if (!part.last) return undefined;
    this.open = null;
    try {
      return JSON.parse(fromUtf8(concat(...open.chunks))) as unknown;
    } catch {
      throw new LinkChunkError("a message did not read as JSON");
    }
  }
}
