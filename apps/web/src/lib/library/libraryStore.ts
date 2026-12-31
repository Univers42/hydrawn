import { slugDb, type SlugDb } from "../idb/slugDb.ts";

/**
 * Where the library is kept: this browser's IndexedDB, in a database of its own
 * (`idb/slugDb.ts` says why). It is of no drawing — it is the same one in every drawing
 * opened here — so every row is under one fixed key where a drawing's slug would be.
 *
 * One row an item, never one row for all of them: two tabs adding at the same moment each
 * write their own, and neither can put back a list the other has changed.
 */

/** What stands where a drawing's slug would. No drawing is asked for by it. */
const LIBRARY = "library";

/** One item, as the tiles need it: without what it is made of. */
export interface LibraryEntry {
  id: string;
  /** When it was added; the list is by it. */
  created: number;
  /** Its picture, or null when none was made as it was added. */
  picture: Blob | null;
}

export interface LibraryItem extends LibraryEntry {
  /** What the engine gave for it (`selectionItem`), and takes back (`insertItems`). */
  item: string;
}

interface LibraryRow {
  slug: string;
  id: string;
  created: number;
  /** As in the oracle's items, for the file they are exchanged by. Never shown. */
  status: "unpublished";
  /** A Blob, not a string: a list of the library then reads handles and not megabytes. */
  item: Blob;
  picture: Blob | null;
}

export interface LibraryStore {
  /** Every item, the newest first. */
  list(): Promise<LibraryEntry[]>;
  /** What one is made of, or null when it is not there any more or holds nothing. */
  item(id: string): Promise<string | null>;
  add(item: LibraryItem): Promise<void>;
  /** Takes items away, all of them or none. Those another tab added meanwhile stay. */
  remove(ids: readonly string[]): Promise<void>;
  /** Everything there is, what another tab added with it. */
  empty(): Promise<void>;
}

/** The newest first (`actionAddToLibrary.ts@1118751f:32-44` puts a new one in front). */
const newestFirst = (one: LibraryEntry, other: LibraryEntry): number =>
  other.created - one.created || (one.id < other.id ? -1 : 1);

export function idbLibraryStore(idb: IDBFactory | undefined): LibraryStore {
  const db: SlugDb<LibraryRow> = slugDb(idb, { name: "hydrawn-library", store: "items" });
  return {
    list: async () =>
      (await db.all(LIBRARY))
        .map(({ id, created, picture }) => ({
          id,
          created,
          picture: picture instanceof Blob ? picture : null,
        }))
        .sort(newestFirst),
    item: async (id) => {
      const row = await db.get(LIBRARY, id);
      return row?.item instanceof Blob ? row.item.text() : null;
    },
    remove: (ids) => db.removeMany(LIBRARY, ids),
    empty: () => db.removeAll(LIBRARY),
    add: ({ id, created, item, picture }) =>
      db.put([
        {
          slug: LIBRARY,
          id,
          created,
          status: "unpublished",
          item: new Blob([item], { type: "application/json" }),
          picture,
        },
      ]),
  };
}
