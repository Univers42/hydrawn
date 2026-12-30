/**
 * The code on the big screen, and the key each phone that scans it shares with that screen
 * and with nobody else.
 *
 * The code holds the big screen's one-time **public** key: whoever photographs it off a
 * projector can ask to be the remote, and read nothing (`docs/reference/remote.md` › "What
 * a photograph of the code is worth"). Each phone makes a pair of keys of its own, and the
 * two ends work the same secret out of one private key each.
 */
import {
  concat,
  fromBase64Url,
  toBase64Url,
  utf8,
  type Bytes,
  type Pairing,
} from "@hydrawn/ai-link/transport";

const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
/** An uncompressed point starts with this byte, always: it is left out of what is written. */
const UNCOMPRESSED = 4;
const POINT_BYTES = 64;
/** `POINT_BYTES` in base64url. */
export const POINT_CHARS = 86;
const ID_BYTES = 16;
const PAIR_INFO = "hydrawn-remote-v1 pair";

/** One end's keys. The private one cannot be read out of the browser, only used. */
export interface Keys {
  privateKey: CryptoKey;
  /** As it is written in the code and in a phone's hello. */
  point: string;
}

export async function newKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey(CURVE, false, ["deriveBits"]);
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return { privateKey: pair.privateKey, point: toBase64Url(raw.subarray(1)) };
}

/** Null for what is not 64 bytes written this way; whether it is on the curve, `pairKey` finds. */
function rawPoint(point: string): Bytes | null {
  if (point.length !== POINT_CHARS) return null;
  const bytes = fromBase64Url(point);
  if (bytes?.length !== POINT_BYTES) return null;
  // Two spellings of one key would be two phones: only the one `toBase64Url` writes is read.
  return toBase64Url(bytes) === point ? concat(Uint8Array.of(UNCOMPRESSED), bytes) : null;
}

/** The link the QR code holds. It names no relay: the phone's page has its own build's. */
export function codeLink(origin: string, point: string): string {
  return `${origin}/remote#k=${point}`;
}

/** The big screen's key out of the page's `#…`, or null for no code or a cut one. */
export function readCode(hash: string): string | null {
  const point = /^#k=([A-Za-z0-9_-]+)$/.exec(hash)?.[1];
  return point !== undefined && rawPoint(point) ? point : null;
}

/** The channel a code is answered on: worked out of the key, so the code holds nothing else. */
export async function channelId(screen: string): Promise<Bytes> {
  const raw = rawPoint(screen);
  if (!raw) throw new Error("not a key");
  return new Uint8Array(await crypto.subtle.digest("SHA-256", raw)).slice(0, ID_BYTES);
}

/**
 * The key between one phone and the big screen, the same worked out from either end. Both
 * public keys go into it, so it is that phone's and that code's. Throws for a key that is
 * no point of the curve.
 */
export async function pairKey(
  mine: CryptoKey,
  theirs: string,
  ends: { screen: string; phone: string },
): Promise<Bytes> {
  const [raw, screen, phone] = [rawPoint(theirs), rawPoint(ends.screen), rawPoint(ends.phone)];
  if (!raw || !screen || !phone) throw new Error("not a key");
  const publicKey = await crypto.subtle.importKey("raw", raw, CURVE, false, []);
  const secret = await crypto.subtle.deriveBits({ name: "ECDH", public: publicKey }, mine, 256);
  const base = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
  const info = concat(utf8(PAIR_INFO), screen, phone);
  const salt = new Uint8Array(0);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, base, 256),
  );
}

/** A channel with its key: what a session is made from. */
export const pairing = (relay: string, id: Bytes, key: Bytes): Pairing => ({ relay, id, key });
