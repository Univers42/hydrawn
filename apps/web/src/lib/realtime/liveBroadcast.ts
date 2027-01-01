/**
 * Turns engine scene events into live-collaboration patches.
 *
 * Mirrors the autosave {@link SceneDiffTracker}: the engine drops tombstones from
 * exported JSON and reports soft-deletes as `removed` ids on deltas, so the wire
 * needs synthesised tombstones and an explicit `order` when z-order drifted.
 */
import {
  BLOB_FIELDS,
  blobKept,
  blobsOf,
  isNewer,
  withoutBlobs,
  type BlobBearer,
} from "@drawnosaurus/contract";
import { fillPictures, PictureLedger } from "../autosave/pictures.ts";
import { SceneDiffTracker, type ScenePatch, type StampedElement } from "../autosave/sceneDiff.ts";
import { SceneMirror, type MirrorDelta } from "../autosave/sceneMirror.ts";
import { asFarAsFits, jsonBytes } from "./frameFit.ts";

/**
 * Each element a client has, by id, with its stamp: `[version, versionNonce]`, and for a
 * live element that should carry big bytes — an image its picture, a narrated scene its
 * sound — a third entry, 1 when it has them and 0 when it has not.
 *
 * Sent by whoever joins, so everyone already there can send what they lack — and back,
 * so they can do the same. See {@link LiveSceneBroadcaster.missing}.
 */
export type Inventory = Record<string, readonly number[]>;

/**
 * The most elements a list of what a client has is made of. Some 1,400 of the ids the engine
 * mints fill a sealed frame (`frameFit.ts`), and about this many of ids of three characters at
 * their first version: a longer list is over it in practice, and making it only to learn
 * that costs a large board tens of milliseconds at every join. Below, the channel weighs it.
 */
export const MAX_INVENTORY = 4_000;

/**
 * The longest big bytes that ride a frame, in characters of their `data:` URL.
 *
 * The relay drops a publish whose payload is over 65,536 bytes, unanswered
 * (`frameFit.ts` › `RELAY_PAYLOAD_BYTES`), and sealing writes a frame's bytes in base64, a
 * third larger. Measured before this rule: a picture of 58,582 characters made a frame of
 * 78,738, which never arrived — and its sender went on believing the room had it, so the
 * next edit of the image reached everyone as an image with no picture, for good.
 *
 * So bytes over this are **held back**: the element goes without them, they go to the
 * stored copy — the server, or the shared drawing's online copy — and the room is told to
 * read it ({@link LiveSceneBroadcaster.takeHeldBack}). At the 32 kbit/s a voice is
 * recorded at, this is the first five and a half seconds of one.
 */
export const FRAME_BLOB_CHARS = 30_000;

/**
 * The most one patch frame carries, in bytes of its elements as JSON: sealed, 44,000
 * bytes are about 58,900, which leaves the envelope and a short order room under the
 * relay's 65,536. A patch over it goes as several ({@link roomFrames}).
 */
export const ROOM_PATCH_BYTES = 44_000;

const bearer = (element: object): BlobBearer => element as BlobBearer;

/**
 * The line plan `theirs` has and `ours`, the same picture, lacks: the engine's `lacks_plan`
 * (`engine/clipboard.rs`). It is no big bytes and rides every edit, but it is read off the
 * picture and not a person's edit, so an older copy's is as good as a newer one's.
 */
function planLacking(ours: object, theirs: object): string | undefined {
  const plan = (theirs as { drawPlan?: string }).drawPlan;
  const [mine, from] = [bearer(ours).dataUrl, bearer(theirs).dataUrl];
  if (bearer(ours).type !== "image" || (ours as { drawPlan?: string }).drawPlan) return undefined;
  return mine && from && mine !== from ? undefined : plan;
}

/** Whether a live element is one that carries big bytes, and whether they are here. */
function bigBytes(element: object): { expected: boolean; here: boolean } {
  const { type, isDeleted, dataUrl, sound, scene } = bearer(element);
  if (isDeleted) return { expected: false, here: false };
  const image = type === "image";
  const narrated = scene?.voice?.id !== undefined;
  return {
    expected: image || narrated,
    here: (!image || dataUrl !== undefined) && (!narrated || sound !== undefined),
  };
}

/** `element` without the big bytes too long for a frame, and whether any were. */
function fitFrame<T extends object>(element: T): { sent: T; held: boolean } {
  let sent = element;
  for (const [field, bytes] of blobsOf(element)) {
    if (bytes.length <= FRAME_BLOB_CHARS) continue;
    if (sent === element) sent = { ...element };
    delete (sent as BlobBearer)[field];
  }
  return { sent, held: sent !== element };
}

/**
 * `patch` as the frames the relay will carry: its elements in order, as few frames as
 * fit {@link ROOM_PATCH_BYTES} each, and its `order` on the last, when everything it
 * names has gone. A patch that fits is one frame, as it is.
 *
 * The order names every shape of the board, whatever moved. When `carries` says the last
 * frame has no room for it, it follows alone, so that it is never what an element is lost
 * with; on a board of some thousands it fits no frame, and the channel keeps it back.
 *
 * An element over that by itself — a freehand stroke of thousands of points — is alone in
 * its frame, so that it is all the channel keeps back when no frame carries it: the stored
 * copy brings it (`RealtimeChannel.onOwedToCopy`).
 */
export function roomFrames<T extends StampedElement>(
  patch: ScenePatch<T>,
  carries: (part: ScenePatch<T>) => boolean = () => true,
): ScenePatch<T>[] {
  const batches: T[][] = [];
  let batch: T[] = [];
  let size = 0;
  for (const element of patch.elements) {
    const bytes = jsonBytes(element);
    if (batch.length > 0 && size + bytes > ROOM_PATCH_BYTES) {
      batches.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(element);
    size += bytes;
  }
  if (batch.length > 0 || batches.length === 0) batches.push(batch);
  const frames: ScenePatch<T>[] = batches.map((elements) => ({ elements }));
  if (!patch.order) return frames;
  const last = { elements: batches.at(-1)!, order: patch.order };
  if (last.elements.length === 0 || carries(last)) frames[frames.length - 1] = last;
  else frames.push({ elements: [], order: patch.order });
  return frames;
}

export interface SceneDeltaEvent {
  type: "osidraw-delta";
  updated: StampedElement[];
  removed: string[];
  /** Every live id, bottom first, when the stack moved as well (`SceneMirror.apply`). */
  order?: string[];
}

function isDelta(value: unknown): value is SceneDeltaEvent {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as { type?: unknown }).type === "osidraw-delta"
  );
}

const secureNonce = (): number => (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) & 0x7fffffff;

export class LiveSceneBroadcaster<T extends StampedElement = StampedElement> {
  private readonly tracker = new SceneDiffTracker<T>({ room: true });
  /**
   * What peers are sent a diff of. Changed in place and told to the tracker by id, so a
   * send compares what changed and not the board — see `sceneMirror.ts`.
   */
  private readonly live = new SceneMirror<T>();
  /**
   * The big bytes the room already has, left off what is sent to it — see
   * `autosave/pictures.ts`. Everyone in it loaded the board, or was sent it on joining.
   */
  private readonly pictures = new PictureLedger();
  /**
   * The big bytes held back from the room because no frame carries them: the stored copy
   * was asked to take them and the room told to read it. Left off every later edit too,
   * so moving a large photo is not one more fetch for everyone.
   */
  private readonly byStore = new PictureLedger();
  /** Whether bytes were held back since {@link takeHeldBack} was last asked. */
  private heldBack = false;

  /** Seed from the board load so the first stroke is a diff, not a full dump. */
  reset(elements: readonly T[]): void {
    this.live.replace(elements);
    this.tracker.reset(elements);
    this.pictures.reset(elements);
    this.byStore.reset([]);
    this.heldBack = false;
  }

  /**
   * Fold an engine scene event into the mirror and return the patch peers need,
   * or null when nothing changed for collaboration purposes.
   */
  ingest(json: string, now = Date.now(), nonce: () => number = secureNonce): ScenePatch<T> | null {
    if (!this.observe(json)) return null;
    return this.takePatch(now, nonce);
  }

  /**
   * Fold an engine scene event into the mirror, without deciding that peers have it.
   *
   * Separate from {@link takePatch} for the time the socket is down. `ingest` marked each
   * change as shared the moment it was diffed, while the send that followed was dropped
   * for want of a connection — so everything drawn offline was never sent at all. Now a
   * change is only taken when it can go, and what piles up offline goes out as one
   * patch on reconnect. Returns false for a payload that is not a scene event.
   */
  observe(json: string): boolean {
    let parsed: unknown;
    try {
      parsed = JSON.parse(json);
    } catch {
      return false;
    }
    if (isDelta(parsed)) {
      this.live.apply(parsed as unknown as MirrorDelta<T>);
      this.tracker.noteChanged(parsed.updated.map((element) => element.id));
      this.tracker.noteChanged(parsed.removed);
      // The stack moved as well: only comparing everything finds the order to send.
      if (parsed.order) this.tracker.noteEverything();
      return true;
    }
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      Array.isArray((parsed as { elements?: unknown }).elements)
    ) {
      this.live.replace((parsed as { elements: T[] }).elements);
      this.tracker.noteEverything();
      return true;
    }
    return false;
  }

  /**
   * What peers do not have yet, marked as theirs. Null when they have everything.
   *
   * Without the big bytes they already have: moving a photo sent the photo to everyone,
   * every time. And without those too long for a frame ({@link FRAME_BLOB_CHARS}), which
   * go by the stored copy — {@link takeHeldBack} then says so.
   */
  takePatch(now = Date.now(), nonce: () => number = secureNonce): ScenePatch<T> | null {
    const patch = this.tracker.diff(this.live.elements, now, nonce, this.live.lookup);
    if (!patch) return null;
    this.tracker.acknowledge(patch);
    const elements = this.forRoom(patch.elements);
    return patch.order ? { elements, order: patch.order } : { elements };
  }

  /**
   * `elements` as the room is sent them: without the big bytes it has, without those the
   * stored copy was already asked to carry, and without those no frame carries — which
   * are noted as held back. The room is counted as having exactly what went.
   */
  private forRoom(elements: readonly T[]): T[] {
    const fresh = this.byStore.strip(this.pictures.strip(elements));
    const sent = fresh.map((element) => {
      const fitted = fitFrame(element);
      if (fitted.held) this.heldBack = true;
      return fitted.sent;
    });
    this.pictures.note(sent);
    // The store is asked to carry what was held back just now, bytes and all. Everything
    // else is noted without bytes, which only ever makes it forget: a retake, or a voice
    // taken away, ends what it carried for the take before (`PictureLedger.note`).
    this.byStore.note(
      fresh.map((element, at) => (sent[at] === element ? withoutBlobs(element) : element)),
    );
    return sent;
  }

  /**
   * Whether big bytes were held back from the room since this was last asked: too long
   * for a frame, so whoever sends has the stored copy take them and tells the room to
   * read it (`realtime/heldBack.ts`). Asking forgets.
   */
  takeHeldBack(): boolean {
    const held = this.heldBack;
    this.heldBack = false;
    return held;
  }

  /**
   * A peer's elements, each that came without its big bytes given the ones here: its
   * sender left them off because the room had them.
   */
  withPictures(elements: readonly T[]): T[] {
    return fillPictures(elements, this.live.lookup);
  }

  /**
   * What this client takes of `elements`, a peer's patch or a board read whole from the
   * stored copy: a copy it has not got, or one newer than its own — and, of one that is
   * older or the same, only the big bytes its own lacks (`blobKept`) and its picture's
   * line plan ({@link planLacking}), on its own copy. The merge rule and
   * the bytes rule the engine applies (`reconcile.ts`, `engine/clipboard.rs` ›
   * `brings_what_came`), so the page is handed what the engine keeps and nothing else.
   *
   * The stored copy is what was saved, and may be behind this screen by the second it
   * takes an edit to be saved. Handed to the page whole, a copy older than an edit made
   * here put that edit's element back as it was in the page's own record of the scene —
   * and the save then had nothing to send for it. A peer's patch is late the same way: a
   * plan its page read off a picture, sent as that picture was moved here.
   */
  taken(elements: readonly T[]): T[] {
    const out: T[] = [];
    for (const theirs of elements) {
      const ours = this.live.lookup(theirs.id);
      if (!ours || isNewer(theirs, ours)) {
        out.push(theirs);
        continue;
      }
      let filled: T | null = null;
      for (const field of BLOB_FIELDS) {
        const bytes = blobKept(field, bearer(filled ?? ours), bearer(theirs));
        if (bytes !== undefined) filled = { ...(filled ?? ours), [field]: bytes };
      }
      const drawPlan = planLacking(ours, theirs);
      if (drawPlan !== undefined) filled = { ...(filled ?? ours), drawPlan };
      if (filled) out.push(filled);
    }
    return out;
  }

  /**
   * What this client has — see {@link Inventory} — or null when it is too much for a frame
   * ({@link MAX_INVENTORY}). Call after sending what is pending.
   */
  inventory(): Inventory | null {
    if (this.tracker.knownCount > MAX_INVENTORY) return null;
    const have: Record<string, number[]> = {};
    for (const element of this.tracker.knownElements()) {
      const stamp = [element.version, element.versionNonce];
      const bytes = bigBytes(element);
      if (bytes.expected) stamp.push(bytes.here ? 1 : 0);
      have[element.id] = stamp;
    }
    return have;
  }

  /**
   * What a peer with `have` lacks: whatever they have not got, or have an older copy
   * of, or have without its big bytes — with those bytes when a frame carries them
   * ({@link FRAME_BLOB_CHARS}), and otherwise without, held back for the stored copy to
   * bring ({@link takeHeldBack}). Deletions only of what they have. Call after sending
   * what is pending, so it is all known here.
   *
   * `bytes`: no more of it than that, when it goes in one frame.
   */
  missing(have: Inventory, bytes?: number): T[] {
    const lacking = this.lacking(have);
    return bytes === undefined ? [...lacking] : asFarAsFits(lacking, bytes);
  }

  private *lacking(have: Inventory): Generator<T> {
    for (const element of this.tracker.knownElements()) {
      const theirs = have[element.id];
      if (!theirs) {
        if (!element.isDeleted) yield this.fitted(element);
        continue;
      }
      const [version = 0, nonce = 0, bytes] = theirs;
      const newer =
        element.version > version || (element.version === version && element.versionNonce > nonce);
      const ours = bigBytes(element);
      const bytesOnly = bytes === 0 && ours.expected && ours.here;
      if (!newer && !bytesOnly) continue;
      const sent = this.fitted(element);
      // Nothing newer and no bytes a frame can bring: nothing worth a frame.
      if (!newer && BLOB_FIELDS.every((field) => !(field in sent))) continue;
      yield sent;
    }
  }

  /** `element` as a frame carries it; bytes it cannot carry are noted as held back. */
  private fitted(element: T): T {
    const { sent, held } = fitFrame(element);
    if (held) this.heldBack = true;
    return sent;
  }

  /**
   * Apply a peer's patch to the local mirror without producing an outbound patch —
   * otherwise we would echo their edit straight back.
   */
  adoptRemote(patch: ScenePatch<T>): void {
    this.pictures.note(patch.elements);
    if (patch.order) {
      const byId = new Map(this.live.elements.map((element) => [element.id, element]));
      for (const element of patch.elements) byId.set(element.id, element);
      const ordered: T[] = [];
      for (const id of patch.order) {
        const element = byId.get(id);
        if (element) {
          ordered.push(element);
          byId.delete(id);
        }
      }
      for (const element of byId.values()) ordered.push(element);
      this.live.replace(ordered);
    } else {
      this.live.apply({ updated: patch.elements, removed: [] });
    }
    this.tracker.acknowledge(patch);
  }

  get snapshot(): readonly T[] {
    return this.live.elements;
  }
}

/** Host-facing delta so the page `live` array and autosaver see peer deletes. */
export function remotePatchToSceneEvent<T extends StampedElement>(patch: ScenePatch<T>): string {
  if (patch.order && patch.order.length > 0) {
    const byId = new Map(patch.elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
    // Prefer the ordered live elements; fall back to patch contents for unknowns.
    const elements = patch.order
      .map((id) => byId.get(id))
      .filter((element): element is T => element !== undefined);
    for (const element of byId.values()) {
      if (!elements.includes(element)) elements.push(element);
    }
    return JSON.stringify({ type: "osidraw", version: 1, elements });
  }

  return JSON.stringify({
    type: "osidraw-delta",
    updated: patch.elements.filter((element) => !element.isDeleted),
    removed: patch.elements.filter((element) => element.isDeleted).map((element) => element.id),
  });
}
