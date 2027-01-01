/**
 * A small IndexedDB store of rows that belong to a drawing: keyed by `[slug, id]`, with
 * every row of one drawing reachable by its slug.
 *
 * It is what a board keeps in this browser **beside** its drawing — recordings, voices, and
 * the library, which is no drawing's and has one fixed slug (`library/libraryStore.ts`) —
 * each in a database of its own rather than in the drawings' (`autosave/draftDb.ts`).
 * Those rows are never synced through the store, never merged, and losing every one of
 * them must not be able to cost a drawing; and a database of their own needs no upgrade of
 * the one every open board holds, which an old tab can block.
 *
 * Nothing here is sent anywhere.
 */

import { idbFailure } from "./idbFailure.ts";

/**
 * Why a read or a write did not happen, in the three ways a person can act on:
 * - `full`: the browser has no room left;
 * - `unavailable`: this browser has no database (some private windows);
 * - `failed`: anything else, with the browser's own words.
 */
export class SlugDbError extends Error {
  constructor(
    readonly reason: "full" | "unavailable" | "failed",
    message: string,
  ) {
    super(message);
    this.name = "SlugDbError";
  }
}

export interface SlugRow {
  slug: string;
  id: string;
}

export interface SlugDb<Row extends SlugRow> {
  /** Every row of one drawing, in no promised order. */
  all(slug: string): Promise<Row[]>;
  get(slug: string, id: string): Promise<Row | null>;
  /** Adds or replaces, all of `rows` or none. */
  put(rows: readonly Row[]): Promise<void>;
  remove(slug: string, id: string): Promise<void>;
  /** Some rows of one drawing, all of `ids` or none. One that is not there is no error. */
  removeMany(slug: string, ids: readonly string[]): Promise<void>;
  /** Every row of one drawing — what deleting the drawing takes with it. */
  removeAll(slug: string): Promise<void>;
}

function reported(error: unknown): SlugDbError {
  if (error instanceof SlugDbError) return error;
  if ((error as { name?: unknown } | null)?.name === "QuotaExceededError") {
    return new SlugDbError("full", "this browser has no room left");
  }
  const reason = error instanceof Error ? error.message : String(error);
  return new SlugDbError("failed", `the browser could not store it: ${reason}`);
}

/**
 * The store named `store` in the database named `name`. Constructing it opens nothing:
 * the database is opened by the first call, so a browser without one fails where it is
 * asked and says so, not where the page loads.
 */
export function slugDb<Row extends SlugRow>(
  idb: IDBFactory | undefined,
  { name, store }: { name: string; store: string },
): SlugDb<Row> {
  let database: Promise<IDBDatabase> | null = null;

  function open(factory: IDBFactory): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
      const request = factory.open(name, 1);
      request.onupgradeneeded = (event) => {
        if (event.oldVersion < 1) {
          const rows = request.result.createObjectStore(store, { keyPath: ["slug", "id"] });
          rows.createIndex("slug", "slug");
        }
      };
      request.onsuccess = () => {
        // A newer version in another tab: step aside, as the drawings' database does.
        request.result.onversionchange = () => request.result.close();
        resolve(request.result);
      };
      request.onerror = () => reject(idbFailure(request.error, `${name} did not open`));
    });
  }

  function connect(): Promise<IDBDatabase> {
    if (!idb) {
      return Promise.reject(new SlugDbError("unavailable", "this browser has no database"));
    }
    database ??= open(idb).catch((error: unknown) => {
      database = null;
      throw reported(error);
    });
    return database;
  }

  /** One transaction, settled when it has committed. */
  async function transact<T>(
    mode: IDBTransactionMode,
    body: (rows: IDBObjectStore) => () => T,
  ): Promise<T> {
    const db = await connect();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        let read: (() => T) | null = null;
        let thrown: unknown = null;
        tx.oncomplete = () => resolve(read!());
        // Not `onerror`: a refused request fires that first, when `tx.error` is still null,
        // and the abort that follows always brings the reason.
        tx.onabort = () =>
          reject(idbFailure(thrown ?? tx.error, `a transaction of ${name} was aborted`));
        try {
          read = body(tx.objectStore(store));
        } catch (error) {
          thrown = error;
          tx.abort();
        }
      });
    } catch (error) {
      throw reported(error);
    }
  }

  return {
    all: (slug) =>
      transact("readonly", (rows) => {
        const request = rows.index("slug").getAll(slug) as IDBRequest<Row[]>;
        return () => request.result;
      }),

    get: (slug, id) =>
      transact("readonly", (rows) => {
        const request = rows.get([slug, id]) as IDBRequest<Row | undefined>;
        return () => request.result ?? null;
      }),

    put: (incoming) =>
      transact("readwrite", (rows) => {
        for (const row of incoming) rows.put(row);
        return () => undefined;
      }),

    remove: (slug, id) =>
      transact("readwrite", (rows) => {
        rows.delete([slug, id]);
        return () => undefined;
      }),

    removeMany: (slug, ids) =>
      transact("readwrite", (rows) => {
        for (const id of ids) rows.delete([slug, id]);
        return () => undefined;
      }),

    removeAll: (slug) =>
      transact("readwrite", (rows) => {
        // The key itself is the range: every row whose slug is exactly this one.
        const cursor = rows.index("slug").openKeyCursor(slug);
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at) return;
          rows.delete(at.primaryKey);
          at.continue();
        };
        return () => undefined;
      }),
  };
}
