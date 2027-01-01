import {
  DEFAULT_PAGE_SIZE,
  SUPPORTED_OSIDRAW_VERSION,
  applyOrder,
  liveElements,
  reconcileElements,
  sceneBounds,
  type Board,
  type BoardSummary,
  type DrawElementDto,
  type WorldBounds,
} from "@drawnosaurus/contract";
import { ApiClientError, type PatchAck } from "../api/client.ts";
import { BOARDS, DRAWINGS, ELEMENTS, openDraftDb } from "../autosave/draftDb.ts";
import { fillPictures } from "../autosave/pictures.ts";
import { givenNames, type NameNotes } from "./givenNames.ts";
import type { BoardStore, SecretStore } from "./types.ts";

/**
 * The public build's store: drawings kept in this browser's IndexedDB, with no server.
 *
 * Every operation means what the API's does (`apps/api/src/boards`), down to the status it
 * fails with, so the pages that call it cannot tell which store they were built with. The
 * scene is the drafts' own — the `elements` and `boards` stores `draftStore.ts` writes — and
 * the gallery's row for it is in `drawings`, beside them (`draftDb.ts`).
 */

/** A drawing's gallery row. */
interface DrawingRow {
  slug: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  rev: number;
  /** Live elements. */
  elementCount: number;
  bounds: WorldBounds | null;
  thumbnail?: Blob;
  thumbnailAt?: string;
  /**
   * The secret it was shared with — the link's `#room=` key (`sharing/secret.ts`). Never in
   * what `summary` or `board` return: it stays in this browser, as the link does.
   */
  secret?: Uint8Array;
  /**
   * That `elementCount` and `bounds` are of every element stored, and that the stored order
   * names each of them and nothing else: what lets a save go without reading them. Only a
   * save that has made it so says it, so a row without it — made for a name or a secret over
   * drafts nobody counted, replaced, or written before this field — is counted afresh by the
   * next one. The drafts take it back when they write under a row (`draftStore.ts`).
   */
  exact?: boolean;
}

/** The drafts' rows, as `indexedDbBackend` writes them. */
interface ElementRow {
  slug: string;
  id: string;
  element: DrawElementDto;
}
interface OrderRow {
  slug: string;
  order: string[];
}

export interface BrowserStoreOptions {
  idb: IDBFactory;
  /** When a save, a creation or a picture happens. */
  now?: () => Date;
  /** Where a name waits while it is written: `localStorage`. */
  notes?: NameNotes | undefined;
}

const BASE32 = "abcdefghijklmnopqrstuvwxyz234567";

/**
 * 26 base32 characters, 130 random bits. A drawing's slug is also its relay topic and its
 * key in the online store once it is shared, so it must not be guessable. Thirty-two
 * letters divide 256, so a byte's low five bits pick one without bias. Also the address `/`
 * opens a new drawing at (`routes/+page.svelte`).
 */
export function mintSlug(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(26));
  return Array.from(bytes, (byte) => BASE32.charAt(byte & 31)).join("");
}

// Spelled out: `toLocaleDateString`'s short months differ between browsers ("Sep", "Sept").
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * A drawing saved before anyone named it is titled by its day. Also the title a board page
 * shows for a drawing not saved yet (`boards/openBoard.ts`).
 */
export const untitled = (at: Date): string => `Drawing — ${at.getDate()} ${MONTHS[at.getMonth()]}`;

const newRow = (slug: string, title: string, at: Date): DrawingRow => ({
  slug,
  title,
  createdAt: at.toISOString(),
  updatedAt: at.toISOString(),
  rev: 1,
  elementCount: 0,
  bounds: null,
});

type Tally = Pick<DrawingRow, "elementCount" | "bounds">;

/** What the gallery says of `elements`: counted and framed from what is live, as the API's. */
function tally(elements: readonly DrawElementDto[]): Tally {
  const live = liveElements(elements);
  return { elementCount: live.length, bounds: sceneBounds(live) };
}

/**
 * The tally of a whole board once its elements `was` have become `is`, or null when only the
 * whole board can say: something that reached an edge of its box no longer does, and how far
 * in the edge goes is up to all the others.
 */
function tallyAfter(
  { elementCount, bounds }: Tally,
  was: readonly DrawElementDto[],
  is: readonly DrawElementDto[],
): Tally | null {
  const gone = tally(was);
  const come = tally(is);
  const count = elementCount - gone.elementCount + come.elementCount;
  const [box, left, now] = [bounds, gone.bounds, come.bounds];
  if (left) {
    // Asked as "does it hold" rather than "has it moved": a NaN answers no, and is read.
    const holds =
      box &&
      (left.minX > box.minX || (now && now.minX <= box.minX)) &&
      (left.minY > box.minY || (now && now.minY <= box.minY)) &&
      (left.maxX < box.maxX || (now && now.maxX >= box.maxX)) &&
      (left.maxY < box.maxY || (now && now.maxY >= box.maxY));
    if (!holds) return null;
  }
  if (!box || !now) return { elementCount: count, bounds: box ?? now };
  return {
    elementCount: count,
    bounds: {
      minX: Math.min(box.minX, now.minX),
      minY: Math.min(box.minY, now.minY),
      maxX: Math.max(box.maxX, now.maxX),
      maxY: Math.max(box.maxY, now.maxY),
    },
  };
}

/** The row once a save has left the drawing with this tally. */
const savedRow = (row: DrawingRow, counted: Tally, at: Date): DrawingRow => ({
  ...row,
  ...counted,
  updatedAt: at.toISOString(),
  rev: row.rev + 1,
});

/** `incoming` merged into `stored`: every element of both, and the ones to write. */
function mergeInto(stored: readonly DrawElementDto[], incoming: readonly DrawElementDto[]) {
  const before = new Map(stored.map((element) => [element.id, element]));
  // The newer stamp wins per element; a tombstone is an edit like any other, kept so the
  // delete goes on winning.
  const { elements, applied, rejected } = reconcileElements(stored, incoming);
  // An image edited after its picture was saved arrives without it (`PictureLedger.strip`),
  // and keeps the one stored.
  const kept = fillPictures(elements, (id) => before.get(id));
  const changed = kept.filter((element) => before.get(element.id) !== element);
  return { before, kept, changed, counts: { applied, rejected } };
}

const summary = (row: DrawingRow): BoardSummary => ({
  slug: row.slug,
  title: row.title,
  elementCount: row.elementCount,
  bounds: row.bounds,
  rev: row.rev,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  thumbnailAt: row.thumbnailAt ?? null,
});

const board = (row: DrawingRow, elements: readonly DrawElementDto[]): Board => ({
  ...summary(row),
  scene: { type: "osidraw", version: SUPPORTED_OSIDRAW_VERSION, elements: [...elements] },
});

/**
 * Where a row stands in the gallery, as one string that sorts like the API's
 * `(updatedAt, _id)`: an ISO time is always 24 characters, so the slug breaks a tie. It is
 * also the cursor, read as "the rows after this one".
 */
const position = (row: DrawingRow): string => `${row.updatedAt}|${row.slug}`;

const notFound = (): ApiClientError => new ApiClientError(404, "not_found", "board not found");

/**
 * What a failure is reported as. The page's `classify` goes by the status: a full quota is
 * the API's 413, a board too large, which the same patch would only meet again. Anything
 * else is a 5xx, retried and shown. Nothing is swallowed: a drawing lost without the person
 * being told is the one thing this store must never do.
 */
function reported(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) return error;
  if ((error as { name?: unknown } | null)?.name === "QuotaExceededError") {
    return new ApiClientError(413, "board_too_large", "this browser has no room left for it");
  }
  const reason = error instanceof Error ? error.message : String(error);
  return new ApiClientError(500, "storage_failed", `the browser could not store it: ${reason}`);
}

/** Runs code inside a transaction; see `transact`. */
type Step = (run: () => void) => () => void;

/**
 * Runs `body` in one transaction over the three stores, and settles when it does: with
 * what `body`'s reader returns once it has committed, or with why it did not.
 *
 * A failed request and a commit the quota refuses abort the transaction on their own. A
 * throw does not say why: from `body` it would leave the requests made before it to
 * commit, and from a request's callback it aborts with a bare `AbortError`. So code that
 * runs inside goes through `step`, which aborts on a throw and keeps what was thrown.
 * Either way nothing is half written, and the caller is told the reason.
 */
function transact<T>(
  database: IDBDatabase,
  mode: IDBTransactionMode,
  body: (tx: IDBTransaction, step: Step) => () => T,
): Promise<T> {
  const tx = database.transaction([ELEMENTS, BOARDS, DRAWINGS], mode);
  let thrown: { error: unknown } | null = null;
  const committed = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(thrown ? thrown.error : tx.error);
  });
  const step: Step = (run) => () => {
    try {
      run();
    } catch (error) {
      thrown = { error };
      tx.abort();
    }
  };
  // Set unless `body` threw — and then the transaction aborted, and nothing reads it.
  let reader!: () => T;
  step(() => {
    reader = body(tx, step);
  })();
  return committed.then(() => reader());
}

/**
 * Asks for everything stored for `slug`: its row, its elements, their order. `result` reads
 * the answer once `last` has succeeded — the requests of one transaction land in the order
 * they were made — so a read calls it after the commit and a write in `last.onsuccess`.
 */
function readDrawing(tx: IDBTransaction, slug: string) {
  const row = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
  const rows = tx.objectStore(ELEMENTS).index("slug").getAll(slug) as IDBRequest<ElementRow[]>;
  const order = tx.objectStore(BOARDS).get(slug) as IDBRequest<OrderRow | undefined>;
  return {
    last: order,
    result: () => ({
      row: row.result,
      // An element the order does not name — the drafts write elements and order apart —
      // goes on top, as the drafts load it.
      elements: applyOrder(
        rows.result.map((stored) => stored.element),
        order.result?.order ?? [],
      ),
    }),
  };
}

export function browserStore({
  idb,
  now = () => new Date(),
  notes,
}: BrowserStoreOptions): BoardStore & SecretStore {
  let opened: Promise<IDBDatabase> | null = null;
  const names = givenNames(notes);

  const naming =
    (slug: string, title: string) =>
    (tx: IDBTransaction, step: Step): (() => void) => {
      const stored = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
      stored.onsuccess = step(() => {
        // Neither `rev` nor `updatedAt`, as on the API. One named before anything was drawn
        // on it gets its row here, as in `keepSecret`: a name is someone's wish to find it.
        const row = stored.result ?? newRow(slug, title, now());
        tx.objectStore(DRAWINGS).put({ ...row, title } satisfies DrawingRow);
      });
      return () => undefined;
    };

  /** The database, once the names a page did not live to write are in it. */
  async function open(): Promise<IDBDatabase> {
    const database = await openDraftDb(idb);
    for (const [slug, title] of names.left()) {
      // One that is refused stays noted for the next visit, and keeps nobody from her drawings.
      await transact(database, "readwrite", naming(slug, title)).then(
        () => names.forget(slug),
        () => undefined,
      );
    }
    return database;
  }

  async function run<T>(
    mode: IDBTransactionMode,
    body: (tx: IDBTransaction, step: Step) => () => T,
  ): Promise<T> {
    try {
      return await transact(await (opened ??= open()), mode, body);
    } catch (error) {
      throw reported(error);
    }
  }

  return {
    // ponytail: reads every row for each page; a browser holds tens of drawings, not
    // thousands. Upgrade path: an `updatedAt` index cursor opened at the position.
    //
    // Every row is listed, empty ones too. A row exists once a drawing was created with a
    // name (`create`) or first saved (`patchElements`); a drawing only opened has none, so
    // a visit to `/` lists nothing, and one someone named is theirs to find.
    list: (limit = DEFAULT_PAGE_SIZE, cursor) =>
      run("readonly", (tx) => {
        const rows = tx.objectStore(DRAWINGS).index("updatedAt").getAll() as IDBRequest<
          DrawingRow[]
        >;
        return () => {
          // The index holds them oldest first, a tie by slug: newest first is the reverse.
          const listed = rows.result
            .reverse()
            .filter((row) => cursor === undefined || position(row) < cursor);
          const page = listed.slice(0, limit);
          const last = page.at(-1);
          return {
            boards: page.map(summary),
            nextCursor: listed.length > limit && last ? position(last) : null,
          };
        };
      }),

    create: (title) =>
      run("readwrite", (tx) => {
        const row = newRow(mintSlug(), title, now());
        // `add`, not `put`: a slug already taken is refused rather than written over.
        tx.objectStore(DRAWINGS).add(row);
        return () => summary(row);
      }),

    get: (slug, { tombstones = false } = {}) =>
      run("readonly", (tx) => {
        const stored = readDrawing(tx, slug);
        return () => {
          const { row, elements } = stored.result();
          if (!row) throw notFound();
          // Tombstones exist so a delete wins a merge; a load leaves them out, as the API's.
          return board(row, tombstones ? elements : liveElements(elements));
        };
      }),

    patchElements: (slug, patch) =>
      run("readwrite", (tx, step) => {
        // Typed as the contract's: the API validates them on the way in, and here they
        // come from this page's own engine.
        const incoming = patch.elements as unknown as DrawElementDto[];
        let ack: PatchAck;

        /** Writes what the save changed; `order` is null where the stack did not move. */
        const write = (
          row: DrawingRow | undefined,
          counted: Tally,
          { changed, counts }: Pick<ReturnType<typeof mergeInto>, "changed" | "counts">,
          order: string[] | null,
        ): void => {
          for (const element of changed) {
            tx.objectStore(ELEMENTS).put({ slug, id: element.id, element } satisfies ElementRow);
          }
          if (order) tx.objectStore(BOARDS).put({ slug, order } satisfies OrderRow);
          // A slug never passed to `create` — a drawing opened at its address — gets its
          // row with its first save.
          const at = now();
          const saved = savedRow(row ?? newRow(slug, untitled(at), at), counted, at);
          tx.objectStore(DRAWINGS).put({ ...saved, exact: true } satisfies DrawingRow);
          ack = { ...summary(saved), ...counts };
        };

        /** Saves over everything stored, read: always right, and the board's length to do. */
        const overAll = (): void => {
          const stored = readDrawing(tx, slug);
          stored.last.onsuccess = step(() => {
            const { row, elements } = stored.result();
            const merged = mergeInto(elements, incoming);
            const next =
              patch.order === undefined ? merged.kept : applyOrder(merged.kept, patch.order);
            write(
              row,
              tally(next),
              merged,
              next.map(({ id }) => id),
            );
          });
        };

        /** Saves over an exact `row` and its `order`, with no element the patch does not name. */
        const overPatched = (row: DrawingRow, order: readonly string[]): void => {
          const named = [...new Set(incoming.map(({ id }) => id))].map(
            (id) => tx.objectStore(ELEMENTS).get([slug, id]) as IDBRequest<ElementRow | undefined>,
          );
          const merge = step(() => {
            const stored = named.flatMap(({ result }) => (result ? [result.element] : []));
            const merged = mergeInto(stored, incoming);
            const { before, changed } = merged;
            const was = changed.flatMap(({ id }) => before.get(id) ?? []);
            const counted = tallyAfter(row, was, changed);
            if (!counted) return overAll();
            const added = changed.filter(({ id }) => !before.has(id));
            if (added.length === 0 && patch.order === undefined) {
              return write(row, counted, merged, null);
            }
            const stack = [...order.map((id) => ({ id })), ...added];
            const next = patch.order === undefined ? stack : applyOrder(stack, patch.order);
            write(
              row,
              counted,
              merged,
              next.map(({ id }) => id),
            );
          });
          // The last one asked, so the others have answered: see `readDrawing`.
          const last = named.at(-1);
          if (last) last.onsuccess = merge;
          else merge();
        };

        const row = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
        const stacked = tx.objectStore(BOARDS).get(slug) as IDBRequest<OrderRow | undefined>;
        stacked.onsuccess = step(() => {
          const order = stacked.result?.order;
          // With most of the board named, one read of all of it costs about what one for each
          // does, and moving everything lets go of an edge of the box: that would be both.
          const few = order && incoming.length <= order.length / 2;
          if (row.result?.exact && few) overPatched(row.result, order);
          else overAll();
        });
        return () => ack;
      }),

    replace: (slug, scene, rev) =>
      run("readwrite", (tx, step) => {
        const stored = readDrawing(tx, slug);
        let replaced: Board;
        stored.last.onsuccess = step(() => {
          const { row, elements } = stored.result();
          if (!row) throw notFound();
          if (row.rev !== rev) {
            throw new ApiClientError(
              409,
              "conflict",
              `board has moved on (rev ${row.rev}, you sent ${rev})`,
            );
          }
          for (const { id } of elements) tx.objectStore(ELEMENTS).delete([slug, id]);
          for (const element of scene.elements) {
            tx.objectStore(ELEMENTS).put({ slug, id: element.id, element } satisfies ElementRow);
          }
          const order = scene.elements.map(({ id }) => id);
          tx.objectStore(BOARDS).put({ slug, order } satisfies OrderRow);
          // Not `exact`: a file may name an element twice, and the board then holds it once.
          const saved = { ...savedRow(row, tally(scene.elements), now()), exact: false };
          tx.objectStore(DRAWINGS).put(saved satisfies DrawingRow);
          replaced = board(saved, liveElements(scene.elements));
        });
        return () => replaced;
      }),

    remove: (slug) =>
      run("readwrite", (tx, step) => {
        const stored = readDrawing(tx, slug);
        stored.last.onsuccess = step(() => {
          const { row, elements } = stored.result();
          if (!row) throw notFound();
          for (const { id } of elements) tx.objectStore(ELEMENTS).delete([slug, id]);
          tx.objectStore(BOARDS).delete(slug);
          // The picture is on the row, and goes with it.
          tx.objectStore(DRAWINGS).delete(slug);
        });
        return () => undefined;
      }),

    rename: async (slug, title) => {
      names.note(slug, title);
      try {
        await run("readwrite", naming(slug, title));
      } finally {
        names.forget(slug);
      }
    },

    putThumbnail: (slug, blob) =>
      run("readwrite", (tx, step) => {
        const stored = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
        stored.onsuccess = step(() => {
          if (!stored.result) throw notFound();
          // Neither `rev` nor `updatedAt`, as on the API: a picture of the drawing is not an
          // edit, nor a reason to reorder the gallery.
          const row: DrawingRow = {
            ...stored.result,
            thumbnail: blob,
            thumbnailAt: now().toISOString(),
          };
          tx.objectStore(DRAWINGS).put(row);
        });
        return () => undefined;
      }),

    thumbnail: (slug) =>
      run("readonly", (tx) => {
        const stored = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
        return () => {
          const picture = stored.result?.thumbnail;
          // Kept alive until revoked: the gallery releases it (`gallery/cardPicture.ts`).
          return picture ? URL.createObjectURL(picture) : null;
        };
      }),

    secret: (slug) =>
      run("readonly", (tx) => {
        const stored = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
        return () => stored.result?.secret ?? null;
      }),

    keepSecret: (slug, secret) =>
      run("readwrite", (tx, step) => {
        const stored = tx.objectStore(DRAWINGS).get(slug) as IDBRequest<DrawingRow | undefined>;
        stored.onsuccess = step(() => {
          // A drawing opened from a link has no row until now: it gets one, listed like a
          // drawing someone named, so it can be found again. Not an edit: no rev, no date.
          const at = now();
          const row = stored.result ?? newRow(slug, untitled(at), at);
          tx.objectStore(DRAWINGS).put({ ...row, secret } satisfies DrawingRow);
        });
        return () => undefined;
      }),
  };
}
