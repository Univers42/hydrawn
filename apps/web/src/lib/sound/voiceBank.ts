import type { VoicePlan } from "@osionos/draw-engine/types";
import type { VoiceClip } from "./voicePlayer.ts";

/**
 * The scenes' voices, decoded: what the player plays (`voicePlayer.ts`) and an export
 * mixes.
 *
 * A take is kept as a compressed file on its scene and has to be decoded before a sample
 * of it can be heard, which takes the browser a moment. So a scene's voice is asked for
 * **before the scene is shown** — `ready`, the same poll as the engine's `sceneReady` for
 * pictures, and asked beside it: a show waits for the first scene's voice with the board
 * as it was, and each scene's is decoded while the one before plays.
 *
 * Decoded sound is large — a second of it is some 190 kB where the file is 4 — so only a
 * few are kept ({@link KEPT_CLIPS}): the scene on the board, the next, and the ones just
 * left. An export asks for one at a time (`decoded`).
 *
 * **A voice that cannot be decoded does not stop the show.** The scene is ready, and
 * silent: a film that will not start because of one bad file is worse than one with a
 * silent scene.
 *
 * Pure and injected: what the engine plans, the bytes and the decoder come from outside.
 */

/** How many decoded takes are kept at once. */
export const KEPT_CLIPS = 4;

export interface VoiceBankDeps {
  /** The engine's plan for scene `frameId`: which take, between which ends, how loud. */
  plan: (frameId: string) => VoicePlan | undefined;
  /** The scene's sound, as its `data:` URL (`engine.sceneSound`). */
  sound: (frameId: string) => string | null;
  /** Decodes a sound to what the loudspeaker plays; rejects for one it cannot read. */
  decode: (sound: string) => Promise<unknown>;
}

export class VoiceBank {
  /** Take id → its decoded sound; `null` for one that could not be decoded. Oldest first. */
  private readonly decoded = new Map<string, unknown>();
  private readonly decoding = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: VoiceBankDeps) {}

  /**
   * Whether the voice of scene `frameId` can be played: it has none, or it is decoded.
   * A poll — the first asking starts the decoding.
   */
  ready(frameId: string): boolean {
    const plan = this.deps.plan(frameId);
    if (!plan) return true;
    if (this.decoded.has(plan.id)) return true;
    void this.fetch(frameId, plan.id);
    return false;
  }

  /** The voice of scene `frameId`, when it has one and it is decoded. */
  clip(frameId: string): VoiceClip | null {
    const plan = this.deps.plan(frameId);
    if (!plan) return null;
    const buffer = this.decoded.get(plan.id);
    if (buffer === undefined || buffer === null) return null;
    return { buffer, fromMs: plan.fromMs, toMs: plan.toMs, gain: plan.gain };
  }

  /**
   * The voice of scene `frameId`, decoded now if it was not: for an export, which waits.
   * `null` for a scene with none, or one that cannot be decoded.
   */
  async clipWhenDecoded(frameId: string): Promise<VoiceClip | null> {
    const plan = this.deps.plan(frameId);
    if (!plan) return null;
    if (!this.decoded.has(plan.id)) await this.fetch(frameId, plan.id);
    return this.clip(frameId);
  }

  private fetch(frameId: string, take: string): Promise<unknown> {
    const under = this.decoding.get(take);
    if (under) return under;
    const sound = this.deps.sound(frameId);
    const work = (sound === null ? Promise.reject(new Error("no sound")) : this.deps.decode(sound))
      .then(
        (buffer) => buffer,
        () => null,
      )
      .then((buffer) => {
        this.decoding.delete(take);
        this.decoded.set(take, buffer);
        // The oldest go: what was decoded first is the scene furthest behind.
        while (this.decoded.size > KEPT_CLIPS) {
          const oldest = this.decoded.keys().next().value;
          if (oldest === undefined) break;
          this.decoded.delete(oldest);
        }
        return buffer;
      });
    this.decoding.set(take, work);
    return work;
  }

  /** Lets every decoded take go: the show is over. */
  forget(): void {
    this.decoded.clear();
  }
}
