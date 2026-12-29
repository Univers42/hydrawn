import { createHash } from "node:crypto";
import type { Collection, ObjectId } from "mongodb";
import {
  BLOB_FIELDS,
  blobKept,
  type BlobBearer,
  type BlobField,
  type DrawElementDto,
} from "@drawnosaurus/contract";
import type { PictureDoc, StoredElement } from "../mongo.ts";

/**
 * Big bytes, kept beside their board rather than inside it: an image's picture and a
 * scene's voice (`BLOB_FIELDS`, `packages/contract/src/blobs.ts`).
 *
 * A board is one MongoDB document and an image carried its picture inline, so the
 * document's 16MB ceiling was reached at two or three photos and every save after that
 * was refused. Each picture is now its own document, and the board's element keeps only
 * the key to it — which is what Excalidraw's file store does, without changing the wire:
 * an element still arrives and leaves with its `dataUrl`, and only storage differs. A
 * frame's `sound` is kept the same way, in the same collection: to the store it is one
 * more `data:` URL under a key.
 *
 * They are also written once per element. Clients leave them off every later edit — a
 * photo moved is a few hundred bytes, not megabytes each time, and so is a narrated scene
 * renamed — and this side keeps the ones it has ({@link keepPictures}).
 */

/** The name each field's key is kept under on a stored element. */
const KEY_OF = { dataUrl: "picture", sound: "voiceKey" } as const satisfies Record<
  BlobField,
  keyof StoredElement
>;

/** Whether `element` has `field`: the bytes themselves, or the key to them. */
const has = (element: StoredElement, field: BlobField): boolean =>
  element[field] !== undefined || element[KEY_OF[field]] !== undefined;

/** `element` with neither the bytes nor the key of any field. */
function withoutPicture(element: StoredElement): StoredElement {
  if (BLOB_FIELDS.every((field) => !has(element, field))) return element;
  const bare = { ...element };
  for (const field of BLOB_FIELDS) {
    delete bare[field];
    delete bare[KEY_OF[field]];
  }
  return bare;
}

/**
 * A copy as `blobKept` reads it: one that holds a key is one that has the bytes, and the
 * key stands for them. A live copy with neither is `undefined`: it has nothing to give.
 */
function asKnown(copy: StoredElement | undefined, field: BlobField): BlobBearer | undefined {
  if (!copy || !has(copy, field)) return undefined;
  return { ...copy, [field]: copy[field] ?? copy[KEY_OF[field]] };
}

/**
 * What the merge chose, each live element with the big bytes some copy of it has and it
 * keeps (`blobKept`): the stored ones when an edit arrived without them, the incoming
 * ones when an edit reached here before its bytes did.
 *
 * A picture never changes once an image has one, so whichever copy carries it, it is the
 * same picture. A voice can be recorded again or taken away, so a scene keeps a copy's
 * sound only while it names the same take. Nothing draws or plays a deleted element, and
 * these bytes are most of its size, so a tombstone keeps none.
 */
export function keepPictures(
  merged: readonly StoredElement[],
  stored: readonly StoredElement[],
  incoming: readonly StoredElement[],
): StoredElement[] {
  // Incoming over stored, for each id: the copy that just arrived is the one whose
  // bytes, if it carries any, nothing here has yet.
  const copies = new Map<string, StoredElement[]>();
  for (const element of [...incoming, ...stored]) {
    const known = copies.get(element.id);
    if (known) known.push(element);
    else copies.set(element.id, [element]);
  }
  return merged.map((element) => {
    if (element.isDeleted) return withoutPicture(element);
    let filled: StoredElement | null = null;
    for (const field of BLOB_FIELDS) {
      if (has(element, field)) continue;
      const copy = (copies.get(element.id) ?? []).find(
        (candidate) => blobKept(field, element, asKnown(candidate, field)) !== undefined,
      );
      if (!copy) continue;
      filled ??= { ...element };
      const key = copy[KEY_OF[field]];
      if (key !== undefined) filled[KEY_OF[field]] = key;
      else filled[field] = copy[field] as string;
    }
    return filled ?? element;
  });
}

const keyOf = (boardId: ObjectId, dataUrl: string): string =>
  `${boardId.toHexString()}:${createHash("sha256").update(dataUrl).digest("hex")}`;

export class PictureStore {
  private readonly pictures: Collection<PictureDoc>;

  constructor(pictures: Collection<PictureDoc>) {
    this.pictures = pictures;
  }

  /**
   * The elements as they are kept: each picture and each sound written to its own
   * document — once, the same bytes twice are one — and replaced on the element by its
   * key.
   *
   * Written before the board, so a board never names bytes that are not there. A write
   * of the board that then loses its race leaves bytes nothing names yet, which the retry
   * names.
   */
  async stow(boardId: ObjectId, elements: readonly StoredElement[]): Promise<StoredElement[]> {
    const fresh = new Map<string, string>();
    const stowed = elements.map((element) => {
      if (element.isDeleted) return withoutPicture(element);
      let kept: StoredElement | null = null;
      for (const field of BLOB_FIELDS) {
        const bytes = element[field];
        if (bytes === undefined) continue;
        const key = keyOf(boardId, bytes);
        fresh.set(key, bytes);
        kept ??= { ...element };
        kept[KEY_OF[field]] = key;
        delete kept[field];
      }
      return kept ?? element;
    });
    if (fresh.size > 0) {
      const createdAt = new Date();
      await this.pictures.bulkWrite(
        [...fresh].map(([key, dataUrl]) => ({
          updateOne: {
            filter: { _id: key },
            update: { $setOnInsert: { boardId, dataUrl, createdAt } },
            upsert: true,
          },
        })),
        { ordered: false },
      );
    }
    return stowed;
  }

  /** The elements as they go out: each picture and sound back on its element, as a `data:` URL. */
  async restore(elements: readonly StoredElement[]): Promise<DrawElementDto[]> {
    const keys = [
      ...new Set(
        elements.flatMap((element) =>
          BLOB_FIELDS.flatMap((field) => {
            const key = element[KEY_OF[field]];
            return key === undefined ? [] : [key];
          }),
        ),
      ),
    ];
    const found = new Map<string, string>();
    if (keys.length > 0) {
      for await (const picture of this.pictures.find({ _id: { $in: keys } })) {
        found.set(picture._id, picture.dataUrl);
      }
    }
    return elements.map((element) => {
      if (BLOB_FIELDS.every((field) => element[KEY_OF[field]] === undefined)) return element;
      const restored: StoredElement = { ...element };
      for (const field of BLOB_FIELDS) {
        const key = restored[KEY_OF[field]];
        if (key === undefined) continue;
        delete restored[KEY_OF[field]];
        const bytes = found.get(key);
        if (bytes !== undefined) restored[field] = bytes;
      }
      return restored;
    });
  }
}
