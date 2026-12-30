import type { SceneVoice } from "@osionos/draw-engine/types";
import type { Measured, SoundFile } from "./clip.ts";
import type { VoiceType } from "./voiceRecorder.ts";
import type { SoundWords } from "./words.ts";

/**
 * Giving a scene its voice: one take recorded from the microphone, or one sound brought
 * in — from the press of the button to the voice on the scene.
 *
 * **Two presses a scene.** Record: the microphone is asked for, the take begins, and the
 * scene plays from its start with its sentence in front of her as the prompter. Stop and
 * keep: the take is measured (`clip.ts`), written on the scene by the engine in one step
 * (`engine.setSceneVoice`) — from which the scene lasts as long as the voice — and kept
 * in this browser as well (`takeStore.ts`). Record again replaces it; one undo takes it
 * back.
 *
 * Every path that is not that one ends in a sentence she can act on, never in silence: a
 * microphone refused, a browser that cannot record, a recorder that dies, a file the
 * browser cannot read, one too long or too large for a scene.
 *
 * Pure and injected: the microphone, the recorder, the decoder, the engine and the
 * clock are handed in, so every state here is a unit test.
 */

export interface VoiceState {
  /** `waiting`: the voice is ready, and someone else holds its scene (`held`). */
  status: "idle" | "asking" | "recording" | "reading" | "waiting";
  /** The scene being given a voice; `null` at rest. */
  frameId: string | null;
  /** How long the take has run. */
  ms: number;
  /** How loud the microphone hears her now, 0 to 1. */
  level: number;
  /** One sentence about what just went wrong, until the next thing she does. */
  notice: string | null;
  /** The scene that sentence is about: it is said on that scene's row, where she pressed. */
  about: string | null;
}

/** As much of `VoiceRecorder` as the session drives. */
export interface TakeRecorder {
  start(stream: MediaStream, type: VoiceType, onFail?: (cause: unknown) => void): void;
  stop(): Promise<Blob | null>;
  cancel(): void;
  elapsed(): number;
}

export interface VoiceSessionDeps {
  /** The format this browser records a voice in, or `null` when it cannot. */
  type: () => VoiceType | null;
  /** Asks for the microphone. Rejects when she, or the browser, says no. */
  microphone: () => Promise<MediaStream>;
  recorder: TakeRecorder;
  /** A reading of the microphone's level, 0 to 1, and the way to let it go. */
  meter?: (stream: MediaStream) => { level: () => number; close: () => void };
  /** Makes a file into a scene's voice (`clip.ts` › `measureClip`). */
  measure: (file: SoundFile) => Promise<Measured>;
  /** The engine's `setSceneVoice`: whether it was written. */
  write: (frameId: string, sound: string, voice: SceneVoice) => boolean;
  /** Whether scene `frameId` is still on the board: it can be undone while she records. */
  here: (frameId: string) => boolean;
  /**
   * Whether someone else in the room holds the scene, when the engine writes nothing on it
   * (`engine/peers.rs`). They may take it while she records, so a take the engine refuses
   * for that is held here until they let go, never lost.
   */
  held: (frameId: string) => boolean;
  /** Keeps the take in this browser as well (`takeStore.ts`). Rejects when it cannot. */
  keep: (frameId: string, sound: string, voice: SceneVoice) => Promise<void>;
  /** Plays the scene from its start, silent, as the prompter's picture; and lets it go. */
  prompt: (frameId: string) => void;
  unprompt: () => void;
  every: (ms: number, run: () => void) => unknown;
  stopEvery: (timer: unknown) => void;
  onChange: (state: VoiceState) => void;
  words: SoundWords;
  /** The longest a take may run before it is stopped and kept: a scene's longest. */
  maxMs: number;
}

/** What became of a take that was ended from outside ({@link VoiceSession.finish}). */
export interface TakeEnd {
  frameId: string;
  /** The take, by the name its scene has for it (`scene.voice.id`). */
  id: string;
  /** On its scene. */
  written: boolean;
  /** In this browser as well. */
  kept: boolean;
}

const REST: VoiceState = {
  status: "idle",
  frameId: null,
  ms: 0,
  level: 0,
  notice: null,
  about: null,
};

/** How often the clock and the level are read while a take runs. */
export const TAKE_TICK_MS = 100;

/**
 * Why `getUserMedia` gave nothing, by the name of its error. There is nothing to allow on a
 * device with no microphone, nor where another program has it: only a refusal is a refusal.
 */
function microphoneSaid(error: unknown, words: SoundWords): string {
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "NotFoundError" || name === "OverconstrainedError") return words.noMicrophone;
  if (name === "NotReadableError" || name === "AbortError") return words.microphoneBusy;
  return words.microphoneRefused;
}

export class VoiceSession {
  private state: VoiceState = REST;
  private ticking: unknown = null;
  private meter: { level: () => number; close: () => void } | null = null;
  /** Goes up with every take begun or ended, so a late answer is recognised and dropped. */
  private turn = 0;
  /** A voice on its way to its scene: settles once it is there, or known not to be. */
  private working: Promise<void> | null = null;
  /** Ends the wait for whoever holds the scene. */
  private waitNoMore: (() => void) | null = null;
  /** `finish()` was called: no voice is given to a scene any more. */
  private finished = false;
  /** The last take that was put on its scene, or could not be. */
  private last: TakeEnd | null = null;

  constructor(private readonly deps: VoiceSessionDeps) {}

  get current(): VoiceState {
    return this.state;
  }

  private set(patch: Partial<VoiceState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.state);
  }

  private rest(notice: string | null = null): void {
    if (this.ticking !== null) this.deps.stopEvery(this.ticking);
    this.ticking = null;
    this.meter?.close();
    this.meter = null;
    const about = notice === null ? null : this.state.frameId;
    this.state = { ...REST, notice, about };
    this.deps.onChange(this.state);
  }

  /** Begins a take for scene `frameId`. Nothing to do while another is under way. */
  async record(frameId: string): Promise<void> {
    if (this.state.status !== "idle" || this.finished) return;
    const type = this.deps.type();
    const turn = ++this.turn;
    this.set({ status: "asking", frameId, ms: 0, level: 0, notice: null, about: null });
    if (type === null) {
      this.rest(this.deps.words.cannotRecord);
      return;
    }
    let stream: MediaStream;
    try {
      stream = await this.deps.microphone();
    } catch (error) {
      if (turn === this.turn) this.rest(microphoneSaid(error, this.deps.words));
      return;
    }
    if (turn !== this.turn) {
      // Cancelled while the browser was asking: the microphone it gave is let go.
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    try {
      this.deps.recorder.start(stream, type, () => {
        if (turn !== this.turn) return;
        this.turn += 1;
        this.deps.unprompt();
        this.rest(this.deps.words.recorderFailed);
      });
    } catch {
      this.rest(this.deps.words.cannotRecord);
      return;
    }
    this.meter = this.deps.meter?.(stream) ?? null;
    this.set({ status: "recording" });
    this.deps.prompt(frameId);
    this.ticking = this.deps.every(TAKE_TICK_MS, () => {
      const ms = this.deps.recorder.elapsed();
      this.set({ ms, level: this.meter?.level() ?? 0 });
      if (ms >= this.deps.maxMs) void this.stop();
    });
  }

  /** Ends the take and keeps it on its scene. */
  stop(): Promise<void> {
    const { status, frameId } = this.state;
    if (status !== "recording" || frameId === null) return Promise.resolve();
    return (this.working = this.end(frameId));
  }

  private async end(frameId: string): Promise<void> {
    const turn = ++this.turn;
    if (this.ticking !== null) this.deps.stopEvery(this.ticking);
    this.ticking = null;
    this.meter?.close();
    this.meter = null;
    this.deps.unprompt();
    this.set({ status: "reading", level: 0 });
    const take = await this.deps.recorder.stop();
    if (turn !== this.turn) return;
    if (take === null) {
      this.rest(this.deps.words.recorderFailed);
      return;
    }
    await this.take(frameId, take, turn);
  }

  /** Ends the take, or the asking, and keeps nothing. */
  cancel(): void {
    if (this.state.status === "idle") return;
    this.turn += 1;
    this.deps.recorder.cancel();
    this.deps.unprompt();
    this.rest();
    this.waitNoMore?.();
  }

  /**
   * Nobody can reach the take any more (`board/Board.svelte` › `stopEditing`): what was
   * recorded or brought in is kept, and no other is begun. A microphone still being asked
   * for is let go. A scene someone else holds is not waited for: its take is kept in this
   * browser alone. What became of it, or `null` at once when no voice was on its way.
   */
  finish(): Promise<TakeEnd> | null {
    this.finished = true;
    if (this.state.status === "asking") this.cancel();
    const { status, frameId } = this.state;
    if (status === "idle" || frameId === null) return null;
    this.last = null;
    if (status === "recording") void this.stop();
    this.waitNoMore?.();
    // Nothing was put anywhere: a recorder that gave nothing, a sound that cannot be read.
    const nowhere: TakeEnd = { frameId, id: "", written: false, kept: false };
    return Promise.resolve(this.working).then(() => this.last ?? nowhere);
  }

  /** Gives scene `frameId` the sound in `file` as its voice. */
  bringIn(frameId: string, file: SoundFile): Promise<void> {
    if (this.state.status !== "idle" || this.finished) return Promise.resolve();
    const turn = ++this.turn;
    this.set({ status: "reading", frameId, ms: 0, level: 0, notice: null, about: null });
    return (this.working = this.take(frameId, file, turn));
  }

  private async take(frameId: string, file: SoundFile, turn: number): Promise<void> {
    let measured: Measured;
    try {
      measured = await this.deps.measure(file);
    } catch {
      measured = { ok: false, why: "unreadable" };
    }
    if (turn !== this.turn) return;
    if (!measured.ok) {
      this.rest(this.deps.words.refused[measured.why]);
      return;
    }
    if (this.deps.held(frameId) && !this.finished) {
      this.set({ status: "waiting" });
      await new Promise<void>((free) => {
        this.waitNoMore = free;
        this.ticking = this.deps.every(TAKE_TICK_MS, () => {
          if (!this.deps.held(frameId)) free();
        });
      });
      this.waitNoMore = null;
      // Thrown away meanwhile.
      if (turn !== this.turn) return;
      this.deps.stopEvery(this.ticking);
      this.ticking = null;
    }
    await this.put(frameId, measured.sound, measured.voice, turn);
  }

  /** Writes a voice on its scene, and keeps the spare copy. */
  private async put(
    frameId: string,
    sound: string,
    voice: SceneVoice,
    turn: number,
  ): Promise<void> {
    const { words } = this.deps;
    // Held still, when `finish()` would not wait: the engine would refuse it.
    const held = this.deps.held(frameId);
    const written = !held && this.deps.write(frameId, sound, voice);
    if (!written && !held && this.deps.here(frameId)) {
      // The engine took nothing: the file is not what it claims.
      this.rest(words.refused.unreadable);
      return;
    }
    // A take whose scene went meanwhile — she pressed Undo while she spoke — is kept in
    // this browser as every take is, and offered back to the scene if it returns.
    let notice = written || held ? null : words.sceneGone;
    let kept = true;
    try {
      await this.deps.keep(frameId, sound, voice);
    } catch {
      kept = false;
      // Held, the tab has stopped, and what it says of it is the board's (`ReloadNotice`).
      if (!held) notice = written ? words.notKeptHere : words.sceneGoneLost;
    }
    this.last = { frameId, id: voice.id, written, kept };
    if (turn === this.turn) this.rest(notice);
  }

  /** The sentence about what went wrong has been read. */
  dismiss(): void {
    if (this.state.notice !== null) this.set({ notice: null, about: null });
  }
}
