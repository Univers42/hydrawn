import {
  BLOB_FIELDS,
  blobKept,
  blobsOf,
  type BlobBearer,
  type BlobField,
} from "@drawnosaurus/contract";

/**
 * Sending an element's big bytes once, rather than with every edit of the element.
 *
 * Big bytes are the fields of `BLOB_FIELDS` (`packages/contract/src/blobs.ts`): an image's
 * picture, a `data:` URL of up to megabytes, and a scene's voice, the same for sound.
 * Every edit sent the whole element: moving a photo sent the photo — to the server, and
 * to everyone in the room, who each saved it to the server again. Now what the other
 * side is known to have is left off, and it keeps the bytes it has for an edit that
 * arrives without them: the server (`api/src/boards/pictures.ts`), the engine
 * (`engine/clipboard.rs`, `engine/voice.rs`), and the page (`fillPictures`).
 *
 * What "keeps" means is one rule, `blobKept`: a picture never changes once an image has
 * one; a voice can be recorded again or taken away, so a scene keeps its sound only for
 * the take it names. The ledger follows the same rule, or it would believe the other
 * side still had a sound that side has just dropped.
 */

interface Borne extends BlobBearer {
  id: string;
}

const borne = (element: object): Borne => element as Borne;

/** What the other side holds for one field of one element, and for which take. */
interface Held {
  bytes: string;
  take: string | undefined;
}

/** The other side's copy, as much as `blobKept` reads of it. */
const asKnown = (field: BlobField, held: Held): BlobBearer => ({
  isDeleted: false,
  [field]: held.bytes,
  ...(held.take === undefined ? {} : { scene: { voice: { id: held.take } } }),
});

/** What one other side — the server, or the room — is known to hold as each element's big bytes. */
export class PictureLedger {
  private readonly held = new Map<string, Map<BlobField, Held>>();

  /** Starts over, from what the other side is known to have. */
  reset(elements: readonly object[]): void {
    this.held.clear();
    this.note(elements);
  }

  /**
   * The other side now has these, as they are. A copy that carries its bytes: it has
   * them. A copy without: it has whatever it keeps for that copy (`blobKept`) — the
   * picture it had, the sound of the same take — and nothing else. A tombstone keeps none.
   */
  note(elements: readonly object[]): void {
    for (const element of elements.map(borne)) {
      if (element.isDeleted) {
        this.held.delete(element.id);
        continue;
      }
      for (const field of BLOB_FIELDS) {
        const bytes = element[field];
        if (bytes !== undefined) {
          this.fields(element.id).set(field, { bytes, take: element.scene?.voice?.id });
          continue;
        }
        const had = this.held.get(element.id)?.get(field);
        if (had && blobKept(field, element, asKnown(field, had)) === undefined) {
          this.held.get(element.id)?.delete(field);
        }
      }
    }
  }

  /** `elements`, each without the big bytes the other side already has and would keep. */
  strip<T extends object>(elements: readonly T[]): T[] {
    return elements.map((element) => {
      const { id, isDeleted } = borne(element);
      if (isDeleted) return element;
      let bare: (T & BlobBearer) | null = null;
      for (const [field, bytes] of blobsOf(element)) {
        const had = this.held.get(id)?.get(field);
        if (!had || had.bytes !== bytes) continue;
        // Sent without it, would the other side put the same bytes back?
        const without: BlobBearer = { ...borne(element) };
        delete without[field];
        if (blobKept(field, without, asKnown(field, had)) !== bytes) continue;
        bare ??= { ...element };
        delete bare[field];
      }
      return bare ?? element;
    });
  }

  private fields(id: string): Map<BlobField, Held> {
    let fields = this.held.get(id);
    if (!fields) {
      fields = new Map();
      this.held.set(id, fields);
    }
    return fields;
  }
}

/**
 * `elements`, each that arrived without its big bytes given the ones `known` has for it
 * — the same bytes, which the sender knew were already here (`blobKept`).
 */
export function fillPictures<T extends object>(
  elements: readonly T[],
  known: (id: string) => object | undefined,
): T[] {
  return elements.map((element) => {
    const copy = borne(element);
    const here = known(copy.id) as BlobBearer | undefined;
    if (here === undefined) return element;
    let filled: T | null = null;
    for (const field of BLOB_FIELDS) {
      const bytes = blobKept(field, copy, here);
      if (bytes !== undefined) filled = { ...(filled ?? element), [field]: bytes };
    }
    return filled ?? element;
  });
}
