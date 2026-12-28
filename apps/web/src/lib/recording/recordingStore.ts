/**
 * Where a drawing's recordings are kept: this browser's IndexedDB, and nowhere else.
 *
 * A database of its own, not a fourth store in the drawings' (`autosave/draftDb.ts`). A
 * recording is not a drawing: it is megabytes where a scene is kilobytes, it is never
 * synced, shared or merged, and losing every one of them must not be able to cost a
 * drawing. Keeping them apart also means adding this needs no upgrade of the database
 * every open board holds — an upgrade an old tab can block.
 *
 * Nothing here is sent anywhere. A recording leaves the browser when its owner downloads
 * it (`draw-chrome/download.ts`), and at no other time.
 */

const NAME = "hydrawn-recordings";
const VERSION = 1;
const RECORDINGS = "recordings";

export interface Recording {
  /** The drawing it was recorded from. */
  slug: string;
  id: string;
  /** The file name a download gets (`recorder.ts` › `recordingFileName`). */
  name: string;
  /** The container's type, without codecs. */
  mime: string;
  bytes: number;
  ms: number;
  createdAt: number;
  blob: Blob;
}

/** A recording as a list shows it: everything but the footage. */
export type RecordingInfo = Omit<Recording, "blob">;

/**
 * Why a write or a read did not happen, in the three ways a person can act on:
 * - `full`: the browser has no room left — delete a recording, or download and delete;
 * - `unavailable`: this browser has no database to keep one in (some private windows);
 * - `failed`: anything else, with the browser's own words.
 */
export class RecordingStoreError extends Error {
  constructor(
    readonly reason: "full" | "unavailable" | "failed",
    message: string,
  ) {
    super(message);
    this.name = "RecordingStoreError";
  }
}

export interface RecordingStore {
  /** A drawing's recordings, newest first. */
  list(slug: string): Promise<RecordingInfo[]>;
  add(recording: Recording): Promise<void>;
  blob(slug: string, id: string): Promise<Blob | null>;
  remove(slug: string, id: string): Promise<void>;
  /** Every recording of one drawing — what deleting the drawing takes with it. */
  removeAll(slug: string): Promise<void>;
}

export function totalBytes(recordings: readonly RecordingInfo[]): number {
  return recordings.reduce((sum, recording) => sum + recording.bytes, 0);
}

function reported(error: unknown): RecordingStoreError {
  if (error instanceof RecordingStoreError) return error;
  if ((error as { name?: unknown } | null)?.name === "QuotaExceededError") {
    return new RecordingStoreError("full", "this browser has no room left for the recording");
  }
  const reason = error instanceof Error ? error.message : String(error);
  return new RecordingStoreError("failed", `the browser could not store it: ${reason}`);
}

function open(idb: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = idb.open(NAME, VERSION);
    request.onupgradeneeded = (event) => {
      if (event.oldVersion < 1) {
        const store = request.result.createObjectStore(RECORDINGS, { keyPath: ["slug", "id"] });
        store.createIndex("slug", "slug");
      }
    };
    request.onsuccess = () => {
      // A newer version in another tab: step aside, as the drawings' database does.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * The store over one IndexedDB factory. Constructing it opens nothing: the database is
 * opened by the first call, so a browser without one fails where it is asked and says so,
 * not where the page loads.
 */
export function idbRecordingStore(idb: IDBFactory | undefined): RecordingStore {
  let database: Promise<IDBDatabase> | null = null;

  function connect(): Promise<IDBDatabase> {
    if (!idb) {
      return Promise.reject(
        new RecordingStoreError("unavailable", "this browser has nowhere to keep recordings"),
      );
    }
    database ??= open(idb).catch((error: unknown) => {
      database = null;
      throw reported(error);
    });
    return database;
  }

  /** One transaction over the recordings, settled when it has committed. */
  async function transact<T>(
    mode: IDBTransactionMode,
    body: (store: IDBObjectStore) => () => T,
  ): Promise<T> {
    const db = await connect();
    try {
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(RECORDINGS, mode);
        let read: (() => T) | null = null;
        let thrown: unknown = null;
        tx.oncomplete = () => resolve(read!());
        tx.onabort = () => reject(thrown ?? tx.error);
        tx.onerror = () => reject(tx.error);
        try {
          read = body(tx.objectStore(RECORDINGS));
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
    list: (slug) =>
      transact("readonly", (store) => {
        const request = store.index("slug").getAll(slug) as IDBRequest<Recording[]>;
        return () =>
          request.result
            .map(({ blob: _footage, ...info }): RecordingInfo => info)
            .sort((a, b) => b.createdAt - a.createdAt);
      }),

    add: (recording) =>
      transact("readwrite", (store) => {
        store.put(recording);
        return () => undefined;
      }),

    blob: (slug, id) =>
      transact("readonly", (store) => {
        const request = store.get([slug, id]) as IDBRequest<Recording | undefined>;
        return () => request.result?.blob ?? null;
      }),

    remove: (slug, id) =>
      transact("readwrite", (store) => {
        store.delete([slug, id]);
        return () => undefined;
      }),

    removeAll: (slug) =>
      transact("readwrite", (store) => {
        // The key itself is the range: every record whose slug is exactly this one.
        const cursor = store.index("slug").openKeyCursor(slug);
        cursor.onsuccess = () => {
          const at = cursor.result;
          if (!at) return;
          store.delete(at.primaryKey);
          at.continue();
        };
        return () => undefined;
      }),
  };
}
