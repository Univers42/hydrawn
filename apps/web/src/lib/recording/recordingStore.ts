import { SlugDbError, slugDb, type SlugDb } from "../idb/slugDb.ts";

/**
 * Where a drawing's recordings are kept: this browser's IndexedDB, and nowhere else.
 *
 * A database of its own, `hydrawn-recordings`, not a fourth store in the drawings'
 * (`idb/slugDb.ts` says why): a recording is megabytes where a scene is kilobytes, and
 * losing every one of them must not be able to cost a drawing.
 *
 * Nothing here is sent anywhere. A recording leaves the browser when its owner downloads
 * it (`draw-chrome/download.ts`), and at no other time.
 */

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

/** Why a write or a read did not happen — `idb/slugDb.ts` › `SlugDbError`, by its own name here. */
export { SlugDbError as RecordingStoreError };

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

/** The store over one IndexedDB factory; opened by the first call, not by this one. */
export function idbRecordingStore(idb: IDBFactory | undefined): RecordingStore {
  const db: SlugDb<Recording> = slugDb(idb, { name: "hydrawn-recordings", store: "recordings" });
  return {
    list: async (slug) =>
      (await db.all(slug))
        .map(({ blob: _footage, ...info }): RecordingInfo => info)
        .sort((a, b) => b.createdAt - a.createdAt),
    add: (recording) => db.put([recording]),
    blob: async (slug, id) => (await db.get(slug, id))?.blob ?? null,
    remove: (slug, id) => db.remove(slug, id),
    removeAll: (slug) => db.removeAll(slug),
  };
}
