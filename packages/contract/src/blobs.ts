/**
 * Big bytes: the top-level text fields of an element that hold megabytes where every
 * other field holds a few characters.
 *
 * - `dataUrl`: an image's picture.
 * - `sound`: a frame's voice as a scene — the bytes of the take its `scene.voice` names.
 *
 * They ride on the element, so a file, an undo, a copy and a paste carry them with no
 * plumbing of their own. What they must **not** do is ride every edit of the element:
 * moving a photo is not the photo, and renaming a narrated scene is not its narration.
 * So everything that sends or stores an element treats these fields alike, from this one
 * list:
 *
 * - **sent once**: a side known to have the bytes is sent the element without them
 *   (`apps/web/src/lib/autosave/pictures.ts` › `PictureLedger`);
 * - **stored once**: the server and the shared drawing's online copy keep each under a
 *   key of its own, beside the scene and not inside it (`apps/api/src/boards/pictures.ts`,
 *   `apps/web/src/lib/sharing/storedCopy.ts`);
 * - **kept**: a copy that arrives without the bytes keeps the ones here — {@link blobKept},
 *   the one rule for it, which the engine has too (`engine/…/engine/clipboard.rs` ›
 *   `inherit_picture`, `engine/voice.rs` › `inherit_sound`);
 * - **never in a frame they do not fit**: the live link carries at most 65,536 bytes a
 *   frame, so bytes over that go by the stored copy and the room is told to read it
 *   (`apps/web/src/lib/realtime/liveBroadcast.ts`).
 *
 * A new field of this kind is added here, to the element schema, and to the engine's two
 * rules — and nowhere else.
 */
export const BLOB_FIELDS = ["dataUrl", "sound"] as const;

export type BlobField = (typeof BLOB_FIELDS)[number];

/**
 * As much of an element as the big-bytes rules read. Each field may be absent or
 * `undefined`: a parsed element and a hand-built one are both one of these.
 */
export interface BlobBearer {
  type?: string | undefined;
  isDeleted?: boolean | undefined;
  dataUrl?: string | undefined;
  sound?: string | undefined;
  scene?: { voice?: { id?: string | undefined } | null | undefined } | null | undefined;
}

/** Each big-bytes field `element` carries, with its bytes. */
export function blobsOf(element: object): [BlobField, string][] {
  const bearer = element as BlobBearer;
  const found: [BlobField, string][] = [];
  for (const field of BLOB_FIELDS) {
    const bytes = bearer[field];
    if (typeof bytes === "string") found.push([field, bytes]);
  }
  return found;
}

/** `element` without any of its big bytes; the same object when it carries none. */
export function withoutBlobs<T extends object>(element: T): T {
  if (BLOB_FIELDS.every((field) => !(field in element))) return element;
  const bare = { ...element } as T & BlobBearer;
  for (const field of BLOB_FIELDS) delete bare[field];
  return bare;
}

/**
 * The bytes a `copy` that arrived without its `field` keeps: the ones the `known` copy
 * of the same element has — or `undefined` when it keeps none.
 *
 * A copy arrives without its bytes for one of two reasons, and only one of them means
 * "you have them already":
 *
 * - **A picture never changes** once an image has one, so a live image without its
 *   picture was sent by someone who knew it was here.
 * - **A voice can be recorded again, or taken away.** So a frame without its sound keeps
 *   the sound here only when it names the **same take** (`scene.voice.id`): another
 *   take's sound is still on its way, and a frame with no voice has none to keep.
 *
 * A deleted element keeps nothing: nothing draws or plays a tombstone.
 */
export function blobKept(
  field: BlobField,
  copy: BlobBearer,
  known: BlobBearer | undefined,
): string | undefined {
  if (!known || copy.isDeleted || known.isDeleted || copy[field] !== undefined) return undefined;
  const bytes = known[field];
  if (bytes === undefined) return undefined;
  if (field === "dataUrl") return copy.type === "image" ? bytes : undefined;
  const take = copy.scene?.voice?.id;
  return take !== undefined && take === known.scene?.voice?.id ? bytes : undefined;
}
