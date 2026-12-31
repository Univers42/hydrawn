import { base64UrlToBytes, bytesToBase64Url } from "../realtime/roomCrypto.ts";

/**
 * What seals a private message: a key two pages of a room share and nobody else has, not
 * the others in the room, who all hold the room's own (`docs/reference/chat.md` ›
 * "Privately").
 *
 * Each page makes a P-256 key pair when it goes live and announces the public half to the
 * room. ECDH gives two pages a secret; HKDF turns it into one AES-256-GCM key, bound to
 * both public keys, both ids and the room. WebCrypto and nothing else: a page without it
 * (plain http over a network) has no private messages, and the room's chat still works.
 *
 * What it does not do, said once: nobody vouches for a public key. A member of the room
 * could announce one in somebody else's name, which is what {@link pairCode} is compared
 * for. And a key lasts as long as its page: whoever takes it out of a running page reads
 * the whole of that page's conversations, not one message.
 */

/** One page's own keys, for as long as the page is open. The private one cannot be read out. */
export interface PageKeys {
  subtle: SubtleCrypto;
  privateKey: CryptoKey;
  /** The public half as it travels: an uncompressed point, base64url. */
  publicKey: string;
}

/** The room both pages are in: a key is good in one room only. */
export interface Room {
  slug: string;
  secret: Uint8Array;
}

/** A private message as the room carries it: whose it is, which one of hers, and the rest sealed. */
export interface PrivateBody {
  v: 1;
  to: string;
  /** Which message this is of the sender's, from 0: the nonce is made of it. */
  n: number;
  ct: string;
}

const LABEL = "hydrawn-chat-pair-v1";
const CODE_LABEL = "hydrawn-chat-code-v1";
const CURVE = { name: "ECDH", namedCurve: "P-256" } as const;
/** An uncompressed P-256 point: 4, then x and y. */
const POINT_BYTES = 65;
/** 2,000 characters, each at most 12 bytes as JSON, as base64 — and the relay's own limit. */
const MAX_SEALED = 40_000;
/** An id as pages make them (`getCollaboratorProfile`): nothing that a guest's could be. */
const ID = /^[\w-]{1,64}$/;

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const pageSubtle = (): SubtleCrypto | null =>
  (globalThis.crypto as Crypto | undefined)?.subtle ?? null;

/** New keys for this page; null where the browser has no WebCrypto to make them with. */
export async function makePageKeys(
  subtle: SubtleCrypto | null = pageSubtle(),
): Promise<PageKeys | null> {
  if (!subtle) return null;
  try {
    const pair = await subtle.generateKey(CURVE, false, ["deriveBits"]);
    const raw = await subtle.exportKey("raw", pair.publicKey);
    return {
      subtle,
      privateKey: pair.privateKey,
      publicKey: bytesToBase64Url(new Uint8Array(raw)),
    };
  } catch {
    return null;
  }
}

/**
 * A public key as a peer announced it, in its one spelling, or null when it is not one.
 * Whether the point is on the curve is WebCrypto's to say, when it is used.
 */
export function cleanPublicKey(raw: unknown): string | null {
  // Its length is known, and anything longer is not read at all.
  if (typeof raw !== "string" || raw.length !== Math.ceil((POINT_BYTES * 4) / 3)) return null;
  try {
    const bytes = base64UrlToBytes(raw);
    return bytes.byteLength === POINT_BYTES && bytes[0] === 4 ? bytesToBase64Url(bytes) : null;
  } catch {
    return null;
  }
}

/** A private message as it came off the wire, or null when it is not one. */
export function cleanPrivateBody(raw: unknown): PrivateBody | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { v, to, n, ct } = raw as Record<string, unknown>;
  if (v !== 1 || typeof to !== "string" || !ID.test(to)) return null;
  if (typeof n !== "number" || !Number.isSafeInteger(n) || n < 0) return null;
  if (typeof ct !== "string" || ct.length > MAX_SEALED || !/^[\w-]+$/.test(ct)) return null;
  return { v, to, n, ct };
}

/**
 * The nonce of message `n` of one side: 12 bytes, the first of them the side and the last
 * eight the count. Never random and never twice: the two sides differ in the first byte, a
 * side counts its own up, and {@link pairKeyWith} is asked once a peer, so a count never
 * starts again under the same key.
 */
function nonceOf(side: 0 | 1, n: number): Uint8Array<ArrayBuffer> {
  const nonce = new Uint8Array(12);
  nonce[0] = side;
  new DataView(nonce.buffer).setBigUint64(4, BigInt(n));
  return nonce;
}

/** The key two pages share, and this page's count of what it sealed with it. */
export class PairKey {
  private next = 0;
  /** Which of the other's messages have been opened: one said again by someone else is not. */
  private readonly opened = new Set<number>();

  constructor(
    private readonly subtle: SubtleCrypto,
    private readonly key: CryptoKey,
    private readonly me: string,
    private readonly peer: string,
    private readonly side: 0 | 1,
  ) {}

  private gcm(side: 0 | 1, n: number, from: string, to: string): AesGcmParams {
    const additionalData = encoder.encode(JSON.stringify([LABEL, from, to]));
    return { name: "AES-GCM", iv: nonceOf(side, n), additionalData };
  }

  async seal(text: string): Promise<PrivateBody> {
    // Taken before anything is awaited: two messages sealed at once are two counts.
    const n = this.next++;
    const how = this.gcm(this.side, n, this.me, this.peer);
    const sealed = await this.subtle.encrypt(how, this.key, encoder.encode(text));
    return { v: 1, to: this.peer, n, ct: bytesToBase64Url(new Uint8Array(sealed)) };
  }

  /** What the other sealed; null for anything else, and for what was opened already. */
  async open({ n, ct }: PrivateBody): Promise<string | null> {
    if (this.opened.has(n)) return null;
    const how = this.gcm(this.side === 0 ? 1 : 0, n, this.peer, this.me);
    let plain: ArrayBuffer;
    try {
      const sealed = new Uint8Array(base64UrlToBytes(ct));
      plain = await this.subtle.decrypt(how, this.key, sealed);
    } catch {
      return null;
    }
    // Asked again: the same one may have been opened while this one was.
    if (this.opened.has(n)) return null;
    this.opened.add(n);
    return decoder.decode(plain);
  }
}

/**
 * The key this page shares with `peer`. Null for what cannot be one: a point off the curve,
 * this page's own key handed back, an id that is not a page's.
 *
 * The ids are in it because a public key is public: someone announcing Bea's as her own
 * would otherwise be a second conversation under one key, counting from 0 again.
 *
 * To be asked **once** for each peer: see {@link nonceOf}.
 */
export async function pairKeyWith(
  me: { id: string; keys: PageKeys },
  peer: { id: string; publicKey: string },
  room: Room,
): Promise<PairKey | null> {
  const { subtle, privateKey, publicKey } = me.keys;
  if (publicKey === peer.publicKey || me.id === peer.id) return null;
  if (!ID.test(me.id) || !ID.test(peer.id)) return null;
  const side = publicKey < peer.publicKey ? 0 : 1;
  const both = [
    [me.id, publicKey],
    [peer.id, peer.publicKey],
  ];
  if (side === 1) both.reverse();
  try {
    const point = new Uint8Array(base64UrlToBytes(peer.publicKey));
    const theirs = await subtle.importKey("raw", point, CURVE, false, []);
    const shared = await subtle.deriveBits({ name: "ECDH", public: theirs }, privateKey, 256);
    const base = await subtle.importKey("raw", shared, "HKDF", false, ["deriveKey"]);
    const key = await subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: new Uint8Array(room.secret),
        info: encoder.encode(JSON.stringify([LABEL, room.slug, ...both])),
      },
      base,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    return new PairKey(subtle, key, me.id, peer.id, side);
  } catch {
    return null;
  }
}

/** Slow on purpose: about 50 ms once a conversation, and that for every guess of a forger. */
const CODE_ROUNDS = 200_000;
/**
 * In groups of four. Somebody between two people shows each a key of their own, and needs
 * two of them that give the same digits: they are found by trying the square root of all
 * the codes there are, not half of them. Sixteen digits would be 2^27 tries, which a few
 * graphics cards may do while a page is open; twenty-four are 2^40.
 */
const CODE_GROUPS = 6;

/**
 * What two people read out to each other to know that nobody is between them: twenty-four
 * digits of both public keys, the same on both sides.
 */
export async function pairCode(mine: PageKeys, theirs: string): Promise<string> {
  const { subtle, publicKey } = mine;
  // The lower key first, by code unit and never by locale: the two pages must agree on the
  // order whatever language each browser speaks.
  const both = publicKey < theirs ? `${publicKey} ${theirs}` : `${theirs} ${publicKey}`;
  const base = await subtle.importKey("raw", encoder.encode(both), "PBKDF2", false, ["deriveBits"]);
  const bits = await subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: encoder.encode(CODE_LABEL),
      iterations: CODE_ROUNDS,
    },
    base,
    CODE_GROUPS * 32,
  );
  const view = new DataView(bits);
  const four = (_: unknown, i: number): string =>
    String(view.getUint32(i * 4) % 10_000).padStart(4, "0");
  return Array.from({ length: CODE_GROUPS }, four).join(" ");
}
