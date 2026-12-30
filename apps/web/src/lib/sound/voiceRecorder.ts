/**
 * Recording a voice from the microphone, in the browser and nowhere else.
 *
 * A `MediaRecorder` over the microphone's stream, one channel at 32 kbit/s: a second of
 * speech is about 4 kB, so a scene's sentence is tens of kilobytes and a whole narrated
 * film a megabyte or two — small enough to live on the scene and travel with the drawing
 * (`packages/contract/src/blobs.ts`).
 *
 * **Which format is the browser's**, and it is asked, never assumed: Opus in WebM where
 * the recorder writes it (Chromium, Firefox, Safari 18.4 and later), AAC in MP4 where it
 * does not (earlier Safari). Either is decoded by every browser this app runs in, so a
 * take recorded in one plays in another — that it does, on real devices, is on the
 * checklist a person runs (`docs/reference/device-checklist.md`).
 *
 * Pure and injected: the recorder class, the clock and the wait for the page's next turn
 * come from outside.
 */

/** A format worth asking the recorder for. */
export interface VoiceType {
  /** What `MediaRecorder` is asked for, codecs included. */
  mime: string;
  /** What the take is kept as: `audio/…`, no parameters (the contract's `soundDataUrl`). */
  kept: string;
}

/** Every type worth asking for, best first: Opus, then AAC, then a bare container. */
export const VOICE_TYPES: readonly VoiceType[] = [
  { mime: "audio/webm;codecs=opus", kept: "audio/webm" },
  { mime: "audio/mp4;codecs=mp4a.40.2", kept: "audio/mp4" },
  { mime: "audio/ogg;codecs=opus", kept: "audio/ogg" },
  { mime: "audio/webm", kept: "audio/webm" },
  { mime: "audio/mp4", kept: "audio/mp4" },
];

/** A voice is speech: 32 kbit/s, one channel. */
export const VOICE_BITS_PER_SECOND = 32_000;

/**
 * What the microphone is asked for: one channel, with the browser's own echo and noise
 * clean-up — the free first step, and enough for a laptop's microphone in a room.
 */
export const VOICE_CONSTRAINTS: MediaStreamConstraints = {
  audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
};

/** `MediaRecorder.isTypeSupported`, or anything shaped like it. */
export type TypeProbe = (mime: string) => boolean;

/** The type to record a voice in, or `null` when this browser cannot record one. */
export function pickVoiceType(probe: TypeProbe): VoiceType | null {
  for (const type of VOICE_TYPES) {
    try {
      if (probe(type.mime)) return type;
    } catch {
      // No `MediaRecorder` at all: it supports nothing.
    }
  }
  return null;
}

/** The part of `MediaRecorder` this uses, so a test can stand in for it. */
export interface VoiceRecorderLike {
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
}

export type VoiceRecorderConstructor = new (
  stream: MediaStream,
  options: { mimeType: string; audioBitsPerSecond: number },
) => VoiceRecorderLike;

/** How often the recorder hands over what it has. */
const CHUNK_MS = 500;

/**
 * One take at a time: `start` with the microphone's stream, `stop` for the file, `cancel`
 * to throw it away.
 *
 * It owns the stream it is given: stopping, cancelling or failing stops every track,
 * which is what turns the microphone — and the browser's red dot — off.
 */
export class VoiceRecorder {
  private active: {
    recorder: VoiceRecorderLike;
    stream: MediaStream;
    chunks: Blob[];
    type: VoiceType;
    startedAt: number;
  } | null = null;

  constructor(
    private readonly deps: {
      Recorder: VoiceRecorderConstructor;
      now: () => number;
      /** Resolves once what was already waiting for the page's thread has had its turn. */
      nextTurn: () => Promise<void>;
    },
  ) {}

  get recording(): boolean {
    return this.active !== null;
  }

  /** Milliseconds since `start`, or 0 when nothing is being recorded. */
  elapsed(): number {
    return this.active ? this.deps.now() - this.active.startedAt : 0;
  }

  /** `onFail` is told when the browser's recorder dies mid-take; the take is lost. */
  start(stream: MediaStream, type: VoiceType, onFail?: (cause: unknown) => void): void {
    if (this.active) throw new Error("already recording");
    let recorder: VoiceRecorderLike;
    try {
      recorder = new this.deps.Recorder(stream, {
        mimeType: type.mime,
        audioBitsPerSecond: VOICE_BITS_PER_SECOND,
      });
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      throw error;
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onerror = (event) => {
      this.release();
      onFail?.(event);
    };
    this.active = { recorder, stream, chunks, type, startedAt: this.deps.now() };
    recorder.start(CHUNK_MS);
  }

  /**
   * Ends the take and resolves with its file — `null` when there was none to end, or it was
   * cancelled or failed meanwhile.
   *
   * A turn of the page's thread is given up first. The sound is encoded on another thread and
   * handed to this one packet by packet, and Chromium's `stop()` throws away the packets still
   * waiting: a page busy for half a second as she pressed Stop lost the last half second said.
   */
  async stop(): Promise<Blob | null> {
    const active = this.active;
    if (!active) return null;
    await this.deps.nextTurn();
    if (this.active !== active) return null;
    return new Promise((resolve) => {
      active.recorder.onstop = () => {
        this.release();
        resolve(new Blob(active.chunks, { type: active.type.kept }));
      };
      active.recorder.stop();
    });
  }

  /** Ends the take and keeps nothing of it. */
  cancel(): void {
    const active = this.active;
    if (!active) return;
    active.recorder.onstop = null;
    active.recorder.ondataavailable = null;
    this.release();
    try {
      active.recorder.stop();
    } catch {
      // Already stopped by the browser: there is nothing left to end.
    }
  }

  private release(): void {
    const active = this.active;
    this.active = null;
    for (const track of active?.stream.getTracks() ?? []) track.stop();
  }
}
