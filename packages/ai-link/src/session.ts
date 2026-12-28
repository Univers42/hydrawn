/**
 * The sealed session between a page and a bridge.
 *
 * The relay under it is trusted with delivery and nothing else, and not much with that:
 * it hands every frame back to its sender, anyone may subscribe to every topic, and anyone
 * may publish to one (`packages/relay/src/relay.ts`). So a frame is read only if it was
 * sealed by the other end, for this session, and is the very next one that end sent.
 *
 * - **Handshake.** The bridge asks (`hello`, with a nonce of its own), the page answers
 *   (`ready`, with that nonce and one of its own). Both are sealed under a key derived
 *   from the pairing's, so only its holders can ask or answer.
 * - **Session keys.** Two, one per direction, derived from the pairing's key and both
 *   nonces: a frame cannot be read as the other end's, and a session's frames are no
 *   good in the next one.
 * - **Counters.** A frame's number is its nonce. The receiver reads only the number it
 *   expects, and what does not open leaves that number where it was — a frame played
 *   again, held back, or made up costs nothing but itself.
 * - **Proof before trust.** The page keeps reading its live session until a frame arrives
 *   that opens under the new keys. A `hello` played again gets an answer and nothing else.
 */
import {
  type Bytes,
  BASE64URL,
  concat,
  fromBase64Url,
  fromUtf8,
  randomBytes,
  sameBytes,
  toBase64Url,
  utf8,
} from "./bytes.ts";
import type { Pairing } from "./code.ts";

/** A frame as it travels: a relay publish's payload. */
export interface Envelope {
  v: 1;
  k: "hello" | "ready" | "data";
  /** Who sealed it: the bridge or the page. */
  d: "b" | "p";
  /** A data frame's number. */
  n?: number;
  /** A handshake frame's nonce, base64url. */
  iv?: string;
  ct: string;
}

/** What a bridge says of itself. Its own word: shown to the person, never relied on. */
export interface Who {
  /** One per bridge process, so the page knows a bridge that comes back. */
  inst: string;
  client: string;
  proto: number;
}

export type PageHeard =
  | { kind: "hello"; reply: Envelope; info: Who }
  | { kind: "data"; bytes: Uint8Array; adopted: boolean }
  | null;

export type BridgeHeard = { kind: "ready" } | { kind: "data"; bytes: Uint8Array } | null;

const NONCE_BYTES = 16;
const IV_BYTES = 12;
/** The longest ciphertext read: a part at its largest, sealed, with room to spare. */
const MAX_CT_CHARS = 60_000;
const MAX_WHO_CHARS = 120;
/** The page answers one `hello` in this long, whoever sends them. */
export const READY_EVERY_MS = 1_000;

const INFO = {
  hello: "hydrawn-ai-v1 hello",
  b: "hydrawn-ai-v1 b2p",
  p: "hydrawn-ai-v1 p2b",
} as const;

async function derive(key: Bytes, salt: Bytes, info: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", key, "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt, info: utf8(info) },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** A data frame's nonce: its number, big-endian, in the low eight bytes. */
function counterIv(n: number): Bytes {
  const iv = new Uint8Array(IV_BYTES);
  new DataView(iv.buffer).setBigUint64(IV_BYTES - 8, BigInt(n));
  return iv;
}

async function encrypt(key: CryptoKey, iv: Bytes, aad: Bytes, plain: Uint8Array): Promise<string> {
  const sealed = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    plain as Bytes,
  );
  return toBase64Url(new Uint8Array(sealed));
}

/** Null for what was not sealed with this key, nonce and label. */
async function decrypt(key: CryptoKey, iv: Bytes, aad: Bytes, ct: string): Promise<Bytes | null> {
  const sealed = fromBase64Url(ct);
  if (!sealed) return null;
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad },
      key,
      sealed,
    );
    return new Uint8Array(plain);
  } catch {
    return null;
  }
}

function readEnvelope(frame: unknown): Envelope | null {
  const env = frame as Partial<Envelope> | null;
  if (!env || typeof env !== "object" || env.v !== 1) return null;
  if (env.d !== "b" && env.d !== "p") return null;
  if (typeof env.ct !== "string" || env.ct.length > MAX_CT_CHARS || !BASE64URL.test(env.ct)) {
    return null;
  }
  if (env.k === "data") {
    return typeof env.n === "number" && Number.isSafeInteger(env.n) && env.n >= 0
      ? (env as Envelope)
      : null;
  }
  if (env.k !== "hello" && env.k !== "ready") return null;
  return typeof env.iv === "string" && fromBase64Url(env.iv)?.length === IV_BYTES
    ? (env as Envelope)
    : null;
}

function readJson(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(fromUtf8(bytes));
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const short = (value: unknown): value is string =>
  typeof value === "string" && value.length <= MAX_WHO_CHARS;

/** One direction pair of a session, and where each has got to. */
interface Keys {
  send: CryptoKey;
  recv: CryptoKey;
  sendN: number;
  recvN: number;
}

/** What both ends share whichever they are: the pairing, and the handshake's own key. */
class Sealer {
  protected readonly pairing: Pairing;
  private helloKey: Promise<CryptoKey> | null = null;

  constructor(pairing: Pairing) {
    this.pairing = pairing;
  }

  protected aad(label: string): Bytes {
    return concat(this.pairing.id, utf8(label));
  }

  private handshakeKey(): Promise<CryptoKey> {
    this.helloKey ??= derive(this.pairing.key, new Uint8Array(0), INFO.hello);
    return this.helloKey;
  }

  protected async sealHandshake(
    k: "hello" | "ready",
    d: "b" | "p",
    body: unknown,
  ): Promise<Envelope> {
    const iv = randomBytes(IV_BYTES);
    const key = await this.handshakeKey();
    const ct = await encrypt(key, iv, this.aad(k), utf8(JSON.stringify(body)));
    return { v: 1, k, d, iv: toBase64Url(iv), ct };
  }

  protected async openHandshake(env: Envelope): Promise<Record<string, unknown> | null> {
    const iv = fromBase64Url(env.iv ?? "");
    if (!iv) return null;
    const plain = await decrypt(await this.handshakeKey(), iv, this.aad(env.k), env.ct);
    return plain ? readJson(plain) : null;
  }

  /** `mine` seals what this end sends; the other label opens what it is sent. */
  protected async sessionKeys(nb: Bytes, np: Bytes, mine: "b" | "p"): Promise<Keys> {
    const salt = concat(nb, np);
    const [b, p] = await Promise.all([
      derive(this.pairing.key, salt, INFO.b),
      derive(this.pairing.key, salt, INFO.p),
    ]);
    return mine === "b"
      ? { send: b, recv: p, sendN: 0, recvN: 0 }
      : { send: p, recv: b, sendN: 0, recvN: 0 };
  }
}

/** The bridge's end. */
export class BridgeSession extends Sealer {
  private nb: Bytes | null = null;
  private keys: Keys | null = null;

  /** Whether there is a session to seal with. */
  get established(): boolean {
    return this.keys !== null;
  }

  /** Asks for a session, and ends the one there was. */
  async hello(who: Who): Promise<Envelope> {
    this.nb = randomBytes(NONCE_BYTES);
    this.keys = null;
    return this.sealHandshake("hello", "b", { nb: toBase64Url(this.nb), ...who });
  }

  /** Ends the session without asking for another. */
  end(): void {
    this.nb = null;
    this.keys = null;
  }

  async receive(frame: unknown): Promise<BridgeHeard> {
    const env = readEnvelope(frame);
    // What this end sealed comes back from the relay like anything else.
    if (!env || env.d !== "p") return null;
    if (env.k === "ready") {
      // Only the answer to the question outstanding, and only once: a second `ready`
      // would start the counters again under the same keys.
      const asked = this.nb;
      if (!asked || this.keys) return null;
      const body = await this.openHandshake(env);
      const nb = typeof body?.nb === "string" ? fromBase64Url(body.nb) : null;
      const np = typeof body?.np === "string" ? fromBase64Url(body.np) : null;
      if (!nb || !np || np.length !== NONCE_BYTES || !sameBytes(nb, asked)) return null;
      const keys = await this.sessionKeys(asked, np, "b");
      // Asked again while this one was being read: the answer is to a dead question.
      if (this.nb !== asked || this.keys) return null;
      this.keys = keys;
      return { kind: "ready" };
    }
    if (env.k !== "data") return null;
    const keys = this.keys;
    if (!keys || env.n !== keys.recvN) return null;
    const bytes = await decrypt(keys.recv, counterIv(keys.recvN), this.aad("p"), env.ct);
    if (!bytes || this.keys !== keys || env.n !== keys.recvN) return null;
    keys.recvN += 1;
    return { kind: "data", bytes };
  }

  async seal(bytes: Uint8Array): Promise<Envelope> {
    const keys = this.keys;
    if (!keys) throw new Error("no session to seal with");
    // Taken before anything is awaited: two frames must never share a number.
    const n = keys.sendN;
    keys.sendN += 1;
    const ct = await encrypt(keys.send, counterIv(n), this.aad("b"), bytes);
    return { v: 1, k: "data", d: "b", n, ct };
  }
}

interface PageKeys extends Keys {
  info: Who;
}

/** The page's end. */
export class PageSession extends Sealer {
  private live: PageKeys | null = null;
  /** Asked for and answered, and not yet proved by a frame under its keys. */
  private pending: PageKeys | null = null;
  private lastReady = Number.NEGATIVE_INFINITY;

  /** Who is at the other end of the live session. */
  get peer(): Who | null {
    return this.live?.info ?? null;
  }

  /** `now` in milliseconds, from any clock that only goes forward. */
  async receive(frame: unknown, now: number): Promise<PageHeard> {
    const env = readEnvelope(frame);
    if (!env || env.d !== "b") return null;
    if (env.k === "hello") return this.answer(env, now);
    if (env.k !== "data") return null;

    const live = this.live;
    if (live && env.n === live.recvN) {
      const bytes = await decrypt(live.recv, counterIv(live.recvN), this.aad("b"), env.ct);
      if (bytes && this.live === live && env.n === live.recvN) {
        live.recvN += 1;
        return { kind: "data", bytes, adopted: false };
      }
    }
    const pending = this.pending;
    if (pending && env.n === pending.recvN) {
      const bytes = await decrypt(pending.recv, counterIv(pending.recvN), this.aad("b"), env.ct);
      if (bytes && this.pending === pending && env.n === pending.recvN) {
        pending.recvN += 1;
        this.live = pending;
        this.pending = null;
        return { kind: "data", bytes, adopted: true };
      }
    }
    return null;
  }

  private async answer(env: Envelope, now: number): Promise<PageHeard> {
    if (now - this.lastReady < READY_EVERY_MS) return null;
    const body = await this.openHandshake(env);
    const nb = typeof body?.nb === "string" ? fromBase64Url(body.nb) : null;
    if (!body || !nb || nb.length !== NONCE_BYTES) return null;
    const { inst, client, proto } = body;
    if (
      !short(inst) ||
      !short(client) ||
      typeof proto !== "number" ||
      !Number.isSafeInteger(proto)
    ) {
      return null;
    }
    // Again, now that the awaiting is done: two hellos read at once are still one answer.
    if (now - this.lastReady < READY_EVERY_MS) return null;
    this.lastReady = now;
    const np = randomBytes(NONCE_BYTES);
    const info: Who = { inst, client, proto };
    this.pending = { ...(await this.sessionKeys(nb, np, "p")), info };
    const reply = await this.sealHandshake("ready", "p", {
      nb: toBase64Url(nb),
      np: toBase64Url(np),
    });
    return { kind: "hello", reply, info };
  }

  /** Null while there is no live session: the page speaks only once the bridge has. */
  async seal(bytes: Uint8Array): Promise<Envelope | null> {
    const live = this.live;
    if (!live) return null;
    const n = live.sendN;
    live.sendN += 1;
    const ct = await encrypt(live.send, counterIv(n), this.aad("p"), bytes);
    return { v: 1, k: "data", d: "p", n, ct };
  }

  /** Ends the live session and whatever was waiting to replace it. */
  end(): void {
    this.live = null;
    this.pending = null;
  }
}
