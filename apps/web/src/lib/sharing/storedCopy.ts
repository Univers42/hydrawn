import { applyOrder, blobsOf, reconcileElements, withoutBlobs } from "@drawnosaurus/contract";
import { MAX_PARTS, PART_BYTES } from "@drawnosaurus/store/limits";
import { ApiClientError } from "../api/client.ts";
import type { FailureKind } from "../autosave/autosaver.ts";
import { PictureLedger } from "../autosave/pictures.ts";
import type { ScenePatch, StampedElement } from "../autosave/sceneDiff.ts";
import { breathe } from "../breathe.ts";
import {
  deriveWriteToken,
  importRoomKey,
  openBytes,
  pictureStoreId,
  sealBytes,
  type RoomKey,
} from "../realtime/roomCrypto.ts";
import { compress, compressBlocks, decompress, gzipAsIs } from "./compress.ts";
import { placeNew, type Stacked } from "./placeNew.ts";

/**
 * A shared drawing's online copy: what someone opening the link finds after the sharer has
 * gone. The store (`packages/store/src/handlers.ts`, whose header is the protocol) keeps
 * sealed bytes and can open none of them; this end compresses, seals, merges and opens.
 *
 * - The scene is stored without its big bytes (`BLOB_FIELDS`, `packages/contract`): each
 *   image names its picture, and each narrated scene its voice's sound, by a keyed id
 *   (`pictureStoreId`), and each of those is stored once, write-once. To the store a sound
 *   is one more picture: sealed bytes under a name it cannot read.
 * - A sound is named with the take it is (`scene.voice.id`), and handed back only to a
 *   scene that still names that take: a voice can be recorded again or taken away, and
 *   the sound of the take before is then nobody's.
 * - A save merges what this page changed into the copy as the API merges a patch
 *   (`reconcileElements`, then `applyOrder`), but for a shape the copy lacks: that goes where
 *   this page has it (`placeNew.ts`). It writes the copy back on the rev it read; when another
 *   save landed first, it reads again and merges again, at most ATTEMPTS times.
 * - A read names the rev this page has (`if-none-match`), and a copy that has not moved is
 *   answered with no body: nothing is fetched, opened or parsed for a "the copy has it" this
 *   page already knew. A save of a copy larger than one part asks the same before it seals
 *   and sends megabytes the store would refuse; a smaller one is its own question.
 * - The drawing's first copy is written without a read: there is none to read, and the store
 *   refuses to create one over another. Refused, it is read and merged as any save is.
 * - While the page is leaving, a copy that fits a `keepalive` request as it is goes at once:
 *   not compressed, and sealed by `@noble`, whose bytes are Web Crypto's. The browser's own
 *   compressor and cipher answer from another thread, and a page that is reloaded can be
 *   gone by then.
 * - Any other save is made in blocks, the page free to draw between them (`rests`): a board of
 *   18,000 shapes held it for a third of a second, every twenty seconds of editing. What is
 *   written is what this save merged before the first of them; an edit made meanwhile is the next
 *   save's. Nobody waits for a page that is leaving or hidden, and a save it is in the middle of
 *   goes on without a rest.
 * - A failure is an `ApiClientError`, as the API client's are, so the page tells them
 *   apart the way it does for the Docker build (`classifyShared`).
 */

/** Rounds of a save beaten by another, and of a read whose parts moved under it. */
const ATTEMPTS = 5;

/** The most a request may carry while the page is closing (`fetch` with `keepalive`). */
const KEEPALIVE_BYTES = 64 * 1024;

/** How long a save works before the page may draw: a quarter of a frame. */
const WORK_MS = 4;

/**
 * How much of the scene's JSON is written, encoded and compressed at once, at least: a shape is
 * never cut. About a millisecond, so a save stops soon after WORK_MS.
 * ponytail: one shape of megabytes is one block; cut its bytes if a board ever has one.
 */
const BLOCK_CHARS = 64 * 1024;

/** A picture sealed as its data URL's header, a newline, then the bytes the URL encodes. */
const DECODED = 1;
/** A picture sealed as its data URL's text, for one that is not valid base64. */
const VERBATIM = 2;
const NEWLINE = 0x0a;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/** A scene's sound as the copy names it: the take it is, and the stored item that holds it. */
interface SoundRef {
  take: string;
  pid: string;
}

/** What the store holds, sealed: the scene without big bytes, and where each of those is. */
interface CopyDocument<T> {
  type: "hydrawn-copy";
  version: 1;
  elements: T[];
  /** Element id → picture id, for each live image whose picture is stored. */
  pictures: Record<string, string>;
  /**
   * Element id → its sound, for each live narrated scene whose sound is stored. Absent
   * from a copy with no voices, which is every copy written before a scene could have one.
   */
  sounds?: Record<string, SoundRef>;
}

/** Where each element's big bytes are stored, by element id. */
interface Refs {
  pictures: Map<string, string>;
  sounds: Map<string, SoundRef>;
}

const noRefs = (): Refs => ({ pictures: new Map(), sounds: new Map() });

interface Stored<T> {
  rev: number;
  elements: T[];
  refs: Refs;
  /** Whether it took more than one part: worth a question before it is sealed again. */
  large: boolean;
}

interface Pictured {
  id: string;
  isDeleted: boolean;
  scene?: { voice?: { id?: string } | null } | null;
}

/** The take a scene's voice names, or undefined for a scene with none. */
const takeOf = (element: object): string | undefined => (element as Pictured).scene?.voice?.id;

export interface StoredCopyOptions {
  slug: string;
  /** The drawing's 32-byte secret, from its link. */
  secret: Uint8Array;
  fetch?: (input: string, init?: RequestInit) => Promise<Response>;
  /** The clock a save is timed by, in milliseconds, and its rest when it has worked WORK_MS. */
  now?: () => number;
  breathe?: () => Promise<void>;
}

/** Part 1 of an item moved while it was read: read it again from part 0. */
const MOVED = Symbol("moved");

/** The item is the one the reader said it has: no body was read. */
const SAME = Symbol("same");

const pictured = (element: object): Pictured => element as Pictured;

const tooLarge = (): ApiClientError =>
  new ApiClientError(413, "drawing_too_large", "the drawing is larger than its online copy holds");

const unreadable = (): ApiClientError =>
  new ApiClientError(403, "unreadable", "the online copy does not open with this link's secret");

const badAnswer = (what: string): ApiClientError =>
  new ApiClientError(502, "bad_response", `the online copy answered with ${what}`);

async function failed(response: Response): Promise<ApiClientError> {
  const envelope = (await response.json().catch(() => null)) as {
    error?: { code?: string; message?: string };
  } | null;
  return new ApiClientError(
    response.status,
    envelope?.error?.code ?? "http_error",
    envelope?.error?.message ?? `the online copy answered ${response.status}`,
  );
}

function revOf(etag: string | null): number {
  const rev = /^"(0|[1-9]\d{0,14})"$/.exec(etag ?? "")?.[1];
  if (rev === undefined) throw badAnswer(`the ETag ${String(etag)}`);
  return Number(rev);
}

const isLarge = (sealed: Uint8Array): boolean => sealed.byteLength > PART_BYTES;

function partsOf(header: string | null): number {
  const total = Number(header ?? "1");
  if (!Number.isInteger(total) || total < 1 || total > MAX_PARTS) {
    throw badAnswer(`x-parts ${String(header)}`);
  }
  return total;
}

/** Whole parts, then the rest: how the store takes an item. Copies, each its own buffer. */
function split(bytes: Uint8Array): Uint8Array<ArrayBuffer>[] {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  for (let at = 0; at < bytes.byteLength; at += PART_BYTES) {
    parts.push(bytes.slice(at, at + PART_BYTES));
  }
  if (parts.length > MAX_PARTS) throw tooLarge();
  return parts;
}

function join(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.byteLength, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.byteLength;
  }
  return out;
}

function concat(...parts: (Uint8Array | number[])[]): Uint8Array {
  return join(parts.map((part) => (part instanceof Uint8Array ? part : Uint8Array.from(part))));
}

/** An id for one upload: 128 random bits in hex, inside the store's id rule. */
const uploadId = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");

function fromBase64(text: string): Uint8Array | null {
  let binary: string;
  try {
    binary = atob(text);
  } catch {
    return null;
  }
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  // In slices: an argument list of megabytes overflows the stack.
  for (let at = 0; at < bytes.byteLength; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

/**
 * A picture — or a sound: any `data:` URL — as it is sealed. Its bytes, not their base64:
 * a third smaller against the store's cap, which then holds two pictures of the app's
 * largest beside a scene.
 */
function pictureBytes(dataUrl: string): Uint8Array {
  const comma = dataUrl.indexOf(",");
  const head = comma > 0 ? dataUrl.slice(0, comma) : "";
  const decoded = head.endsWith(";base64") ? fromBase64(dataUrl.slice(comma + 1)) : null;
  return decoded === null
    ? concat([VERBATIM], textEncoder.encode(dataUrl))
    : concat([DECODED], textEncoder.encode(head), [NEWLINE], decoded);
}

function pictureUrl(bytes: Uint8Array): string | null {
  if (bytes[0] === VERBATIM) return textDecoder.decode(bytes.subarray(1));
  const newline = bytes.indexOf(NEWLINE);
  if (bytes[0] !== DECODED || newline < 0) return null;
  return `${textDecoder.decode(bytes.subarray(1, newline))},${toBase64(bytes.subarray(newline + 1))}`;
}

/**
 * Where each live element's big bytes are, from the first of `sources` that says. A
 * picture is its image's for good; a sound is its scene's only while the scene names the
 * take it is.
 */
function refsFor(elements: readonly StampedElement[], ...sources: Refs[]): Refs {
  const refs = noRefs();
  for (const element of elements) {
    if (element.isDeleted) continue;
    const { id } = element;
    const pid = sources
      .map((source) => source.pictures.get(id))
      .find((found) => found !== undefined);
    if (pid !== undefined) refs.pictures.set(id, pid);
    const take = takeOf(element);
    if (take === undefined) continue;
    const sound = sources
      .map((source) => source.sounds.get(id))
      .find((found) => found?.take === take);
    if (sound !== undefined) refs.sounds.set(id, sound);
  }
  return refs;
}

/** The sounds a copy names, each read as untrusted: an entry that is not one is none. */
function soundsOf(doc: CopyDocument<unknown>): Map<string, SoundRef> {
  const sounds = new Map<string, SoundRef>();
  if (!doc.sounds || typeof doc.sounds !== "object") return sounds;
  for (const [id, ref] of Object.entries(doc.sounds)) {
    if (ref && typeof ref.take === "string" && typeof ref.pid === "string") {
      sounds.set(id, { take: ref.take, pid: ref.pid });
    }
  }
  return sounds;
}

function isDocument(value: unknown): value is CopyDocument<unknown> {
  if (!value || typeof value !== "object") return false;
  const doc = value as Partial<CopyDocument<unknown>>;
  return (
    doc.type === "hydrawn-copy" &&
    doc.version === 1 &&
    Array.isArray(doc.elements) &&
    doc.elements.every(
      (element) =>
        element !== null &&
        typeof element === "object" &&
        typeof (element as { id?: unknown }).id === "string",
    ) &&
    doc.pictures !== null &&
    typeof doc.pictures === "object" &&
    Object.values(doc.pictures).every((pid) => typeof pid === "string")
  );
}

/** `JSON.stringify(doc)`, encoded and in blocks: the same bytes, one block after the other. */
function* blocksOf(doc: CopyDocument<unknown>): Generator<Uint8Array<ArrayBuffer>> {
  // All of it but the shapes, whose array is the first there is.
  const around = JSON.stringify({ ...doc, elements: [] });
  const open = around.indexOf("[") + 1;
  let block = around.slice(0, open);
  for (const [at, element] of doc.elements.entries()) {
    block += (at > 0 ? "," : "") + JSON.stringify(element);
    if (block.length < BLOCK_CHARS) continue;
    yield textEncoder.encode(block);
    block = "";
  }
  yield textEncoder.encode(block + around.slice(open));
}

/** What the page's autosaver makes of a failure: the same answers as the Docker build's. */
export function classifyShared(error: unknown): FailureKind {
  if (!(error instanceof ApiClientError)) return "retry";
  if (error.status === 413) return "too-large";
  // 403: another drawing's link, or none of this one; 400 and 422: a request it will refuse
  // again. Neither changes by trying again.
  if (error.status === 400 || error.status === 403 || error.status === 422) return "refused";
  return "retry";
}

export class StoredCopy<T extends StampedElement> {
  /** Set while the page is closing: a request of KEEPALIVE_BYTES or less may outlive it. */
  leaving = false;

  private readonly base: string;
  private readonly secret: Uint8Array;
  private readonly fetch: (input: string, init?: RequestInit) => Promise<Response>;
  private readonly now: () => number;
  private readonly breathe: () => Promise<void>;
  private sealing: Promise<RoomKey> | null = null;
  private token: Promise<string> | null = null;
  /** The copy as last read or written, without pictures; null when it must be read. */
  private current: Stored<T> | null = null;
  /** What the store holds as each element's big bytes, so a save leaves those off. */
  private readonly held = new PictureLedger();
  /** Where the big bytes of each element are stored, for all this page sent or read. */
  private readonly placed = noRefs();
  /** Stored id → its data URL, for every picture and sound the store is known to hold. */
  private readonly stored = new Map<string, string>();

  constructor({ slug, secret, fetch: send, ...timing }: StoredCopyOptions) {
    this.base = `/store/v1/drawings/${slug}`;
    this.secret = secret;
    this.fetch = send ?? ((input, init) => fetch(input, init));
    this.now = timing.now ?? (() => performance.now());
    this.breathe = timing.breathe ?? breathe;
  }

  /**
   * The copy, pictures and sounds in, tombstones kept; null when nothing is stored for the
   * drawing.
   */
  async read(): Promise<{ rev: number; elements: T[] } | null> {
    const found = await this.readScene();
    if (found === null) return null;
    const elements: T[] = [];
    // One at a time: each is up to megabytes, and most are already here.
    for (const element of found.elements) {
      let filled = element;
      const pid = found.refs.pictures.get(element.id);
      if (pid !== undefined) {
        this.placed.pictures.set(element.id, pid);
        const dataUrl = await this.picture(pid);
        if (dataUrl !== undefined) filled = { ...filled, dataUrl };
      }
      const voice = found.refs.sounds.get(element.id);
      // Only for the take the scene still names (`refsFor` writes no other, and a copy
      // written by anything else is not trusted to have kept to that).
      if (voice !== undefined && voice.take === takeOf(element)) {
        this.placed.sounds.set(element.id, voice);
        const sound = await this.picture(voice.pid);
        if (sound !== undefined) filled = { ...filled, sound };
      }
      elements.push(filled);
    }
    this.held.note(elements);
    return { rev: found.rev, elements };
  }

  /**
   * Merges `patch` — this page's own edits — into the copy, its new big bytes sent first.
   * `first` is the page making the copy: a page that only has not read it yet must not say so.
   * `stack` reads this page's, bottom first. It places what the copy lacks and moves nothing it
   * has (`placeNew.ts`), and is read at each merge: a picture can take long to send, and a peer
   * can draw and save meanwhile. A patch with an `order` says every place itself.
   */
  async save(
    patch: ScenePatch<T>,
    { first = false, stack = () => [] }: { first?: boolean; stack?: () => readonly Stacked[] } = {},
  ): Promise<void> {
    const incoming: T[] = [];
    const sent = noRefs();
    for (const element of this.held.strip(patch.elements)) {
      const { id, isDeleted } = pictured(element);
      for (const [field, bytes] of isDeleted ? [] : blobsOf(element)) {
        const pid = await this.sendPicture(bytes);
        if (field === "dataUrl") {
          this.placed.pictures.set(id, pid);
          sent.pictures.set(id, pid);
          continue;
        }
        const take = takeOf(element);
        // A sound on a scene that names no take is nobody's: stored, and never named.
        if (take === undefined) continue;
        this.placed.sounds.set(id, { take, pid });
        sent.sounds.set(id, { take, pid });
      }
      incoming.push(withoutBlobs(element));
    }

    // The rev a conflict named, for a copy that then reads as none: one a year unwritten,
    // which the store answers as a 404 until a write sweeps it.
    let named = 0;
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const known = this.current;
      let read = known;
      if (first && attempt === 0) read = null;
      // Nothing there any more, by what the store says: what this page knows of the copy is
      // all there is of it, so it is still what the patch is merged into.
      else if (known === null || (known.large && !this.leaving)) {
        read = (await this.readScene()) ?? known;
      }
      const rest = this.rests();
      const base = read ?? { rev: named, elements: [], refs: noRefs() };
      const merged = reconcileElements(base.elements, incoming).elements;
      const elements =
        patch.order === undefined
          ? placeNew(base.elements, merged, stack())
          : applyOrder(merged, patch.order);
      const refs = refsFor(elements, sent, this.placed, base.refs);
      const sealed = await this.seal(elements, refs, rest);
      const written = await this.writeScene(sealed, base.rev);
      if (written.landed) {
        this.current = { rev: written.rev, elements, refs, large: isLarge(sealed) };
        this.held.note(patch.elements);
        return;
      }
      this.current = null;
      named = written.rev;
    }
    throw new ApiClientError(503, "busy", "other saves kept landing first; this one waits");
  }

  private key(): Promise<RoomKey> {
    this.sealing ??= importRoomKey(this.secret);
    return this.sealing;
  }

  private async headers(more: Record<string, string> = {}): Promise<Record<string, string>> {
    this.token ??= deriveWriteToken(this.secret, this.leaving ? null : undefined);
    return {
      authorization: `Bearer ${await this.token}`,
      "content-type": "application/octet-stream",
      ...more,
    };
  }

  private async send(
    path: string,
    init: { method: string; headers?: Record<string, string>; body?: Uint8Array<ArrayBuffer> },
  ): Promise<Response> {
    const size = init.body?.byteLength ?? 0;
    try {
      return await this.fetch(`${this.base}${path}`, {
        ...init,
        keepalive: this.leaving && size <= KEEPALIVE_BYTES,
      });
    } catch {
      throw new ApiClientError(503, "store_unreachable", "the online copy could not be reached");
    }
  }

  /**
   * An item's bytes, every part: part 0 says how many there are. MOVED when a later part
   * is not part 0's write — gone, or another ETag — and null when nothing is stored. SAME
   * when it is still `known`, the ETag of what the caller has.
   */
  private async readItem(
    path: string,
    known?: string,
  ): Promise<{ bytes: Uint8Array; etag: string | null } | null | typeof MOVED | typeof SAME> {
    const ask = known === undefined ? {} : { headers: { "if-none-match": known } };
    const first = await this.send(path, { method: "GET", ...ask });
    if (first.status === 404) return null;
    if (first.status === 304 && known !== undefined) return SAME;
    if (!first.ok) throw await failed(first);
    const etag = first.headers.get("etag");
    if (known !== undefined && etag === known) {
      // Answered whole all the same: a proxy took the question off, or the store is older.
      await first.body?.cancel().catch(() => undefined);
      return SAME;
    }
    const total = partsOf(first.headers.get("x-parts"));
    const parts = [new Uint8Array(await first.arrayBuffer())];
    for (let n = 1; n < total; n++) {
      const next = await this.send(`${path}/parts/${n}`, { method: "GET" });
      if (next.status === 404 || (next.ok && next.headers.get("etag") !== etag)) return MOVED;
      if (!next.ok) throw await failed(next);
      parts.push(new Uint8Array(await next.arrayBuffer()));
    }
    return { bytes: join(parts), etag };
  }

  private async readScene(): Promise<Stored<T> | null> {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const known = this.current;
      const item = await this.readItem("", known ? `"${known.rev}"` : undefined);
      if (item === MOVED) continue;
      if (item === SAME) return known;
      if (item === null) {
        // Unless a save made one meanwhile.
        if (this.current === known) this.current = null;
        return null;
      }
      const rev = revOf(item.etag);
      const doc = await this.open(item.bytes);
      const found = {
        rev,
        elements: doc.elements,
        refs: { pictures: new Map(Object.entries(doc.pictures)), sounds: soundsOf(doc) },
        large: isLarge(item.bytes),
      };
      // A read slower than a save that followed it must not take the copy back.
      if (this.current === null || rev >= this.current.rev) this.current = found;
      return found;
    }
    throw new ApiClientError(503, "busy", "the online copy kept changing while it was read");
  }

  private async open(sealed: Uint8Array): Promise<CopyDocument<T>> {
    const opened = await openBytes(await this.key(), sealed);
    if (opened === null) throw unreadable();
    try {
      const doc: unknown = JSON.parse(textDecoder.decode(await decompress(opened)));
      if (isDocument(doc)) return doc as CopyDocument<T>;
    } catch {
      // Sealed under this secret yet not a copy: as unreadable as a wrong secret.
    }
    throw unreadable();
  }

  /**
   * A rest to be asked for between two pieces of work, which is one only when there have been
   * WORK_MS since the last. None while the page is leaving, and none in a hidden tab: there is
   * nothing to draw, and the tab can be stopped. Asked each time, since either can come between.
   */
  private rests(): () => Promise<void> {
    let since = this.now();
    return async () => {
      if (this.now() - since < WORK_MS || this.leaving || globalThis.document?.hidden) return;
      await this.breathe();
      since = this.now();
    };
  }

  private async seal(elements: T[], refs: Refs, rest: () => Promise<void>): Promise<Uint8Array> {
    const doc: CopyDocument<T> = {
      type: "hydrawn-copy",
      version: 1,
      elements,
      pictures: Object.fromEntries(refs.pictures),
      // Not written at all for a drawing with no voices: its copy is what it always was.
      ...(refs.sounds.size > 0 ? { sounds: Object.fromEntries(refs.sounds) } : {}),
    };
    if (!this.leaving) {
      const small = await compressBlocks(blocksOf(doc), rest);
      await rest();
      const sealed = await sealBytes(await this.key(), small);
      await rest();
      return sealed;
    }
    const plain = textEncoder.encode(JSON.stringify(doc));
    if (plain.byteLength < KEEPALIVE_BYTES) {
      // Nothing here waits for anything but promises already settled (the module's header).
      const sealed = await sealBytes(await importRoomKey(this.secret, null), gzipAsIs(plain));
      if (sealed.byteLength <= KEEPALIVE_BYTES) return sealed;
    }
    return sealBytes(await this.key(), await compress(plain));
  }

  /** Writes the scene on `rev`: landed with its new rev, or beaten by the rev that won. */
  private async writeScene(
    sealed: Uint8Array,
    rev: number,
  ): Promise<{ landed: boolean; rev: number }> {
    const parts = split(sealed);
    const ifMatch = { "if-match": String(rev) };
    let answer: Response | null = null;
    if (parts.length === 1) {
      answer = await this.send("", {
        method: "PUT",
        headers: await this.headers(ifMatch),
        body: parts[0],
      });
    } else {
      const staged = `/staged/${uploadId()}`;
      const count = { ...ifMatch, "x-parts": String(parts.length) };
      for (const [n, body] of parts.entries()) {
        const put = await this.send(`${staged}/parts/${n}`, {
          method: "PUT",
          headers: await this.headers(count),
          body,
        });
        if (!put.ok) {
          answer = put;
          break;
        }
      }
      answer ??= await this.send(staged, { method: "POST", headers: await this.headers(ifMatch) });
    }
    if (answer.ok) return { landed: true, rev: revOf(answer.headers.get("etag")) };
    const error = await failed(answer);
    if (error.status === 409 && error.code === "conflict") {
      return { landed: false, rev: revOf(answer.headers.get("etag")) };
    }
    throw error;
  }

  /**
   * Sends a picture — or a sound, which the store cannot tell from one — that the store
   * does not hold yet, under a fresh upload id; its id.
   */
  private async sendPicture(dataUrl: string): Promise<string> {
    const plain = pictureBytes(dataUrl);
    const pid = await pictureStoreId(this.secret, plain);
    if (this.stored.has(pid)) return pid;
    const parts = split(await sealBytes(await this.key(), plain));
    const path = parts.length === 1 ? `/pictures/${pid}` : `/pictures/${pid}/uploads/${uploadId()}`;
    const count: Record<string, string> =
      parts.length === 1 ? {} : { "x-parts": String(parts.length) };
    for (const [n, body] of parts.entries()) {
      const answer = await this.send(parts.length === 1 ? path : `${path}/parts/${n}`, {
        method: "PUT",
        headers: await this.headers(count),
        body,
      });
      if (answer.ok) continue;
      const error = await failed(answer);
      // Write-once: someone with the link sent this very picture first.
      if (error.status === 409 && error.code === "part_exists") break;
      throw error;
    }
    this.stored.set(pid, dataUrl);
    return pid;
  }

  /** A stored picture's data URL; undefined when the store has none under `pid`. */
  private async picture(pid: string): Promise<string | undefined> {
    const known = this.stored.get(pid);
    if (known !== undefined) return known;
    const item = await this.readItem(`/pictures/${pid}`);
    if (item === null || item === MOVED || item === SAME) return undefined;
    const opened = await openBytes(await this.key(), item.bytes);
    const dataUrl = opened === null ? null : pictureUrl(opened);
    if (dataUrl === null) throw unreadable();
    this.stored.set(pid, dataUrl);
    return dataUrl;
  }
}
