import type { SceneVoice, VoiceFacts } from "@osionos/draw-engine/types";
import { SlugDbError, slugDb, type SlugDb } from "../idb/slugDb.ts";

/**
 * Every take, kept in this browser as well as on its scene: the last voice recorded or
 * brought in for each scene of a drawing.
 *
 * The scene is where a voice lives (`scene.voice` and `sound`), and it travels with the
 * drawing. This is the copy that does not travel, for the two ways a voice can go
 * missing from its scene without her taking it away:
 *
 * - **A page that does not know the fields edits the frame.** An app opened before a
 *   scene could have a voice writes the frame back without them. Where the frame still
 *   names the take, its sound is put back as soon as this page sees it gone; where the
 *   voice is gone altogether, she is offered it back ({@link takesToPutBack}).
 * - **An undo too many**, which the same offer answers.
 *
 * A database of its own, `hydrawn-voices`, beside the recordings' and the chat's
 * (`idb/slugDb.ts` says why): megabytes that are never synced through the store, and
 * whose loss must not be able to cost a drawing. One take a scene: a new one replaces the
 * one before, and a voice she takes away takes its take with it.
 *
 * Nothing here is sent anywhere.
 */

export interface KeptTake {
  /** The drawing it was recorded on. */
  slug: string;
  /** The take's id: `scene.voice.id`. */
  id: string;
  /** The scene it is the voice of. */
  frameId: string;
  /** The bytes, as the `data:audio/…` URL the scene carries. */
  sound: string;
  /** What was measured of it, as it was when kept. */
  voice: SceneVoice;
  createdAt: number;
}

/** Why a write or a read did not happen — `idb/slugDb.ts` › `SlugDbError`. */
export { SlugDbError as TakeStoreError };

export interface TakeStore {
  /** Keeps `take` as its scene's, in place of whatever take that scene had. */
  keep(take: KeptTake): Promise<void>;
  /** Every scene's take, of one drawing. */
  all(slug: string): Promise<KeptTake[]>;
  /** Forgets the take of one scene: she took the voice away. */
  forgetScene(slug: string, frameId: string): Promise<void>;
  /** Every take of one drawing — what deleting the drawing takes with it. */
  removeAll(slug: string): Promise<void>;
}

/** The store over one IndexedDB factory; opened by the first call, not by this one. */
export function idbTakeStore(idb: IDBFactory | undefined): TakeStore {
  const db: SlugDb<KeptTake> = slugDb(idb, { name: "hydrawn-voices", store: "takes" });
  const ofScene = async (slug: string, frameId: string): Promise<KeptTake[]> =>
    (await db.all(slug)).filter((take) => take.frameId === frameId);
  return {
    keep: async (take) => {
      const before = await ofScene(take.slug, take.frameId);
      await db.put([take]);
      for (const old of before) if (old.id !== take.id) await db.remove(take.slug, old.id);
    },
    all: (slug) => db.all(slug),
    forgetScene: async (slug, frameId) => {
      for (const take of await ofScene(slug, frameId)) await db.remove(slug, take.id);
    },
    removeAll: (slug) => db.removeAll(slug),
  };
}

/** What this browser's takes can give back to the scenes of a drawing. */
export interface PutBack {
  /**
   * Sounds to put back at once, no question asked: the scene names this very take and
   * has lost its bytes.
   */
  sounds: { frameId: string; id: string; sound: string }[];
  /**
   * The takes kept for a scene that has no voice: she is offered it back on that scene's
   * row, and nothing is done until she says. One whose scene is not on the board now is
   * among them — undone, it can be redone, and is then offered its take with no asking.
   */
  offers: KeptTake[];
}

/** What `takes` can give back, given the voices the drawing's scenes have now. */
export function takesToPutBack(takes: readonly KeptTake[], voices: readonly VoiceFacts[]): PutBack {
  const byFrame = new Map(voices.map((voice) => [voice.frameId, voice]));
  const back: PutBack = { sounds: [], offers: [] };
  for (const take of takes) {
    const has = byFrame.get(take.frameId);
    if (!has) back.offers.push(take);
    else if (!has.hasSound && has.id === take.id) {
      back.sounds.push({ frameId: take.frameId, id: take.id, sound: take.sound });
    }
  }
  return back;
}
