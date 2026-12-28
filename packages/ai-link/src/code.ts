/**
 * The pairing: what a board's owner hands their AI so the two can find each other on the
 * relay and read each other there, and nobody else can.
 *
 * Three things in one word — the relay to meet on, the channel to meet in, and the key the
 * two seal with. The channel is not a secret (anyone on the relay can list topics); the
 * key is. It is the pairing's own: not the drawing's share secret, which also opens the
 * online copy for writing (`apps/web/src/lib/realtime/roomCrypto.ts`, `deriveWriteToken`).
 */
import {
  type Bytes,
  concat,
  fromBase64Url,
  fromUtf8,
  randomBytes,
  toBase64Url,
  toHex,
  utf8,
} from "./bytes.ts";

export interface Pairing {
  /** The relay's websocket, `ws://` or `wss://`. */
  relay: string;
  /** Names the channel. 16 bytes. */
  id: Bytes;
  /** Seals it. 32 bytes. */
  key: Bytes;
}

/** The `1` is the code's layout; a layout that changes takes another prefix. */
export const CODE_PREFIX = "hydrawn1-";

const ID_BYTES = 16;
const KEY_BYTES = 32;
/** A relay URL longer than this is not one of ours. */
const MAX_RELAY_LENGTH = 200;

export class LinkCodeError extends Error {}

function checkedRelay(relay: string): string {
  let url: URL;
  try {
    url = new URL(relay);
  } catch {
    throw new LinkCodeError("the relay is not a URL");
  }
  if (url.protocol !== "ws:" && url.protocol !== "wss:") {
    throw new LinkCodeError("the relay is not a websocket URL");
  }
  if (relay.length > MAX_RELAY_LENGTH) throw new LinkCodeError("the relay's URL is too long");
  return relay;
}

export function newPairing(relay: string): Pairing {
  return { relay: checkedRelay(relay), id: randomBytes(ID_BYTES), key: randomBytes(KEY_BYTES) };
}

export function formatCode(pairing: Pairing): string {
  return CODE_PREFIX + toBase64Url(concat(pairing.id, pairing.key, utf8(pairing.relay)));
}

/** Throws `LinkCodeError`, whose message is fit to show the person who pasted the code. */
export function parseCode(code: string): Pairing {
  const text = code.trim();
  if (!text.startsWith(CODE_PREFIX)) {
    throw new LinkCodeError(`a pairing code starts with "${CODE_PREFIX}"`);
  }
  const bytes = fromBase64Url(text.slice(CODE_PREFIX.length));
  if (!bytes || bytes.length <= ID_BYTES + KEY_BYTES) {
    throw new LinkCodeError("the pairing code is cut short or mistyped");
  }
  let relay: string;
  try {
    relay = fromUtf8(bytes.subarray(ID_BYTES + KEY_BYTES));
  } catch {
    throw new LinkCodeError("the pairing code is mistyped");
  }
  return {
    relay: checkedRelay(relay),
    id: bytes.slice(0, ID_BYTES),
    key: bytes.slice(ID_BYTES, ID_BYTES + KEY_BYTES),
  };
}

const channel = (pairing: Pairing): string => `ai/${toHex(pairing.id)}`;

/** Where both ends publish. Off `boards/`, so no drawing's subscribers are sent it. */
export function linkTopic(pairing: Pairing): string {
  return `${channel(pairing)}/rpc`;
}

/** What both ends subscribe to. */
export function linkPattern(pairing: Pairing): string {
  return `${channel(pairing)}/*`;
}
