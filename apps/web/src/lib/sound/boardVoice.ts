import { MAX_SCENE_HOLD_MS } from "@drawnosaurus/contract";
import type { DrawEngine } from "@osionos/draw-engine/engine";
import type { VoiceFacts } from "@osionos/draw-engine/types";
import { browserVoice, type BrowserVoice } from "./browserVoice.ts";
import { measureClip, newTakeId } from "./clip.ts";
import { idbTakeStore, takesToPutBack, type TakeStore } from "./takeStore.ts";
import { VoiceBank } from "./voiceBank.ts";
import { voiceFor } from "./voiceHost.ts";
import { VoicePlayer } from "./voicePlayer.ts";
import { VoiceRecorder } from "./voiceRecorder.ts";
import { VoiceSession, type TakeEnd, type VoiceState } from "./voiceSession.ts";
import { SOUND_WORDS } from "./words.ts";

/**
 * A board's voices, wired to a real browser: the session that records and brings in
 * (`voiceSession.ts`), the decoded takes (`voiceBank.ts`), the player that follows a
 * scene's clock (`voicePlayer.ts`) and this browser's spare copies (`takeStore.ts`).
 *
 * Browser-only, like `recording/boardRecording.ts`: the one place the pieces are put
 * together, so each of them is tested alone and the browser specs are what run this
 * (`e2e/voice.spec.ts`). `DrawSurface.svelte` makes one for the life of a board.
 */

/** The one store a page has: the gallery deletes through it what the board kept. */
let shared: TakeStore | null = null;

export function takeStore(): TakeStore {
  shared ??= idbTakeStore(globalThis.indexedDB);
  return shared;
}

export interface BoardVoiceOptions {
  slug: () => string;
  engine: () => DrawEngine | null;
  /** The scenes' voices as last read from the engine (`engine.sceneVoices`). */
  voices: () => readonly VoiceFacts[];
  /** Whether someone else in the room holds scene `frameId`: nothing is written on it then. */
  held: (frameId: string) => boolean;
  /**
   * A sound could not be put back just now — its scene is held, or something is being
   * dragged: {@link BoardVoice.lookForLost} is to be asked again.
   */
  onNotYet: () => void;
  /** Plays scene `frameId` where it stands, from its start: the prompter's picture. */
  prompt: (frameId: string) => void;
  unprompt: () => void;
  onChange: (state: VoiceState) => void;
  /** The engine was written to: the panel reads the voices again. */
  onWritten: () => void;
  /** This browser keeps another take: what can be offered back is looked at again. */
  onKept: () => void;
}

export interface VoiceEnd extends TakeEnd {
  /**
   * Whether the scene had no voice before it: only such a scene is offered the take this
   * browser keeps, once it is found without one again (`takesToPutBack`).
   */
  first: boolean;
}

export interface BoardVoice {
  session: VoiceSession;
  bank: VoiceBank;
  player: VoicePlayer;
  /** Whether this browser can record sound at all. */
  canRecord: boolean;
  /**
   * To be called inside the press that will lead to sound (`BrowserVoice.wake`): Play,
   * Listen, Record, the slider, the button that opens the file picker.
   */
  wake(): void;
  /** What is played from now on, as a stream to record (`BrowserVoice.tap`). */
  tap(microphone: MediaStream | null): MediaStream;
  /** Takes the voice of scene `frameId` away, and this browser's spare copy with it. */
  remove(frameId: string): Promise<void>;
  /** Gives scene `frameId` back the take this browser keeps for it. */
  putBack(frameId: string): Promise<void>;
  /**
   * Looks at what this browser keeps against what the scenes have: a sound a scene names
   * and has lost is put back at once, and the scenes with no voice left for which a take
   * is kept are handed back, to be offered (`takeStore.ts` › `takesToPutBack`) — those
   * that are not on the board now among them.
   */
  lookForLost(): Promise<string[]>;
  /** Ends whatever is under way and keeps it; no voice is given from here on. */
  finish(): Promise<VoiceEnd> | null;
  dispose(): void;
}

export function browserBoardVoice(options: BoardVoiceOptions): BoardVoice {
  const voice: BrowserVoice = browserVoice(window);
  const store = takeStore();
  /** Takes whose sound was put back by itself once: a second loss is hers to decide on. */
  const restored = new Set<string>();
  let asked = false;

  const bank = new VoiceBank({
    // From the list the surface already holds: asked once a frame while a scene plays.
    plan: (frameId) => voiceFor(options.voices(), frameId)?.plan,
    sound: (frameId) => options.engine()?.sceneSound(frameId) ?? null,
    decode: (sound) => voice.decode(sound),
  });

  const player = new VoicePlayer({
    clip: (frameId) => bank.clip(frameId),
    start: (clip, offsetMs, forMs) => voice.start(clip, offsetMs, forMs),
    now: () => performance.now(),
  });

  const session = new VoiceSession({
    type: () => voice.type(),
    microphone: () => voice.microphone(),
    recorder: new VoiceRecorder({
      Recorder: voice.Recorder,
      now: () => performance.now(),
      nextTurn: () => new Promise((done) => setTimeout(done)),
    }),
    meter: (stream) => voice.meter(stream),
    measure: (file) =>
      measureClip(file, {
        decode: (bytes) => voice.decodeFile(bytes),
        id: () => newTakeId((bytes) => crypto.getRandomValues(bytes)),
      }),
    write: (frameId, sound, measured) => {
      const written = options.engine()?.setSceneVoice(frameId, sound, measured) ?? false;
      if (written) options.onWritten();
      return written;
    },
    here: (frameId) =>
      options
        .engine()
        ?.scenePlan()
        .some((scene) => scene.frameId === frameId) ?? false,
    held: options.held,
    keep: async (frameId, sound, measured) => {
      // The first take is when a browser is asked to keep this site's data for good.
      if (!asked) {
        asked = true;
        void voice.persist();
      }
      await store.keep({
        slug: options.slug(),
        id: measured.id,
        frameId,
        sound,
        voice: measured,
        createdAt: Date.now(),
      });
      options.onKept();
    },
    prompt: (frameId) => {
      // A take must not hear the take before it out of the loudspeaker.
      player.muted = true;
      options.prompt(frameId);
    },
    unprompt: () => {
      options.unprompt();
      player.muted = false;
    },
    every: (ms, run) => setInterval(run, ms),
    stopEvery: (timer) => clearInterval(timer as ReturnType<typeof setInterval>),
    onChange: options.onChange,
    words: SOUND_WORDS,
    maxMs: MAX_SCENE_HOLD_MS,
  });

  return {
    session,
    bank,
    player,
    canRecord: voice.type() !== null,
    wake: () => voice.wake(),
    tap: (microphone) => voice.tap(microphone),
    remove: async (frameId) => {
      // Refused, its spare copy must not go either.
      if (options.held(frameId)) return;
      // The spare copy first: gone from the scene with its take still kept, the scene
      // would at once be offered the voice she has just taken away.
      await store.forgetScene(options.slug(), frameId).catch(() => {});
      if (options.engine()?.clearSceneVoice(frameId)) options.onWritten();
    },
    putBack: async (frameId) => {
      const takes = await store.all(options.slug()).catch(() => []);
      const take = takes.find((each) => each.frameId === frameId);
      if (!take) return;
      if (options.engine()?.setSceneVoice(frameId, take.sound, take.voice)) options.onWritten();
    },
    lookForLost: async () => {
      const engine = options.engine();
      if (!engine) return [];
      const takes = await store.all(options.slug()).catch(() => []);
      if (takes.length === 0) return [];
      const back = takesToPutBack(takes, engine.sceneVoices());
      let written = false;
      for (const lost of back.sounds) {
        if (restored.has(lost.id)) continue;
        if (engine.restoreSceneSound(lost.frameId, lost.sound)) {
          restored.add(lost.id);
          written = true;
        } else options.onNotYet();
      }
      if (written) options.onWritten();
      return back.offers.map((take) => take.frameId);
    },
    finish: () => {
      const { frameId } = session.current;
      const first = frameId === null || voiceFor(options.voices(), frameId) === null;
      return session.finish()?.then((end) => ({ ...end, first })) ?? null;
    },
    dispose: () => {
      session.cancel();
      player.stop();
      bank.forget();
      voice.close();
    },
  };
}
