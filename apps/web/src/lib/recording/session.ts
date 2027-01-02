import {
  pickRecordingType,
  recordingFileName,
  supportedFormats,
  type BoardRecorder,
  type RecordingFormat,
  type TypeProbe,
} from "./recorder.ts";
import { RecordingStoreError, type RecordingInfo, type RecordingStore } from "./recordingStore.ts";

/**
 * One board's recording, from the button to the kept file: what the panel's Video section
 * shows, and the only thing that touches the recorder and the store on its behalf.
 *
 * A plain class that reports its state through one callback, so the component stays a
 * view and every path here — a refused microphone, a full disk, a browser that records
 * nothing — is a unit test and not a thing to reproduce by hand. Everything from outside
 * (the board's stream, the microphone, the clock) is handed in.
 */

export type RecordingStatus = "idle" | "starting" | "recording" | "saving";

export interface RecordingState {
  status: RecordingStatus;
  /** What this browser can record. Empty: it cannot record the board at all. */
  formats: RecordingFormat[];
  format: RecordingFormat | null;
  microphone: boolean;
  elapsedMs: number;
  recordings: RecordingInfo[];
  /** The last thing worth telling her, in words, until the next action clears it. */
  notice: string | null;
  /** The take just kept, until the list has shown it ({@link RecordingSession.seen}). */
  fresh: string | null;
  /** A take the browser could not keep. Still in memory: download it or lose it. */
  unsaved: { name: string; bytes: number; ms: number } | null;
}

export interface RecordingDeps {
  store: RecordingStore;
  recorder: BoardRecorder;
  /** `MediaRecorder.isTypeSupported`. */
  probe: TypeProbe;
  /**
   * Called once a take is asked for and before its first picture, which is copied off the
   * canvas as the canvas stands: whatever is on the board and must not be in the file is
   * off it when this resolves (`docs/reference/tracing.md`).
   */
  clearBoard?: () => Promise<void>;
  /** The board's canvas as a stream, or null when there is no canvas yet. May throw. */
  boardStream: () => MediaStream | null;
  microphone: () => Promise<MediaStream>;
  /** One stream out of the board's picture and a sound. */
  combine: (video: MediaStream, audio: MediaStream) => MediaStream;
  now: () => number;
  today: () => Date;
  newId: () => string;
  slug: () => string;
  title: () => string;
  /** Calls back about four times a second while recording; returns the way to stop. */
  tick: (run: () => void) => () => void;
  onChange: (state: RecordingState) => void;
}

/** The id `file` and `remove` take for the take that was never stored. */
export const UNSAVED = "unsaved";

const words = (error: unknown): string =>
  error instanceof Error ? error.message : "something went wrong";

export class RecordingSession {
  private state: RecordingState = {
    status: "idle",
    formats: [],
    format: null,
    microphone: false,
    elapsedMs: 0,
    recordings: [],
    notice: null,
    fresh: null,
    unsaved: null,
  };
  private unsavedBlob: Blob | null = null;
  private stopTick: (() => void) | null = null;
  /** Settles when the take being ended is kept, or known not to be. */
  private ending: Promise<void> | null = null;
  /** `finish()` was called: nothing is recorded any more. */
  private finished = false;

  constructor(private readonly deps: RecordingDeps) {}

  get current(): RecordingState {
    return this.state;
  }

  private set(patch: Partial<RecordingState>): void {
    this.state = { ...this.state, ...patch };
    this.deps.onChange(this.state);
  }

  /** What this browser records, and what this drawing already holds. */
  async load(): Promise<void> {
    const formats = supportedFormats(this.deps.probe);
    this.set({ formats, format: this.state.format ?? formats[0] ?? null });
    await this.refresh();
  }

  private async refresh(): Promise<void> {
    try {
      this.set({ recordings: await this.deps.store.list(this.deps.slug()) });
    } catch (error) {
      // A browser with nowhere to keep recordings still records: each take is offered
      // for download as it ends. Only say so when it is something she could act on.
      if (!(error instanceof RecordingStoreError) || error.reason !== "unavailable") {
        this.set({ notice: `The saved recordings could not be read: ${words(error)}.` });
      }
    }
  }

  setFormat(format: RecordingFormat): void {
    if (this.state.status === "idle" && this.state.formats.includes(format)) this.set({ format });
  }

  setMicrophone(on: boolean): void {
    if (this.state.status === "idle") this.set({ microphone: on });
  }

  toggle(): Promise<void> {
    return this.state.status === "recording" ? this.stop() : this.start();
  }

  /**
   * Starts a take. `voices` is for a take of the video as it plays: it gives the sound of
   * the scenes' voices, the microphone's with it when that is on — one stream, since a
   * recorder writes one sound.
   */
  async start(voices?: (microphone: MediaStream | null) => MediaStream): Promise<void> {
    if (this.state.status !== "idle" || this.finished) return;
    const type = pickRecordingType(this.deps.probe, this.state.format ?? undefined);
    if (!type) {
      this.set({ notice: "This browser cannot record the board." });
      return;
    }
    this.set({ status: "starting", notice: null, elapsedMs: 0 });

    await this.deps.clearBoard?.();
    let stream: MediaStream | null;
    try {
      stream = this.deps.boardStream();
    } catch (error) {
      this.set({ status: "idle", notice: `The board could not be recorded: ${words(error)}.` });
      return;
    }
    if (!stream) {
      this.set({ status: "idle", notice: "The board is not ready to be recorded yet." });
      return;
    }

    let notice: string | null = null;
    let microphone: MediaStream | null = null;
    if (this.state.microphone) {
      try {
        microphone = await this.deps.microphone();
      } catch {
        notice = voices
          ? "The microphone was not available, so this recording has the scenes' voices only."
          : "The microphone was not available, so this recording has no sound.";
      }
      // Asked to finish while the browser was still asking for the microphone.
      if (this.finished) {
        for (const each of [stream, microphone])
          for (const track of each?.getTracks() ?? []) track.stop();
        this.set({ status: "idle" });
        return;
      }
    }
    const sound = voices ? voices(microphone) : microphone;
    if (sound) stream = this.deps.combine(stream, sound);

    try {
      this.deps.recorder.start(stream, type, (cause) => {
        this.stopTick?.();
        this.stopTick = null;
        this.set({ status: "idle", notice: `The recording stopped: ${words(cause)}.` });
      });
    } catch (error) {
      for (const track of stream.getTracks()) track.stop();
      this.set({ status: "idle", notice: `The recording could not start: ${words(error)}.` });
      return;
    }
    this.stopTick = this.deps.tick(() => this.set({ elapsedMs: this.deps.recorder.elapsed() }));
    this.set({ status: "recording", notice });
  }

  /** Ends the take and keeps it. Asked again meanwhile, it is the same end that is waited for. */
  stop(): Promise<void> {
    if (this.state.status !== "recording") return this.ending ?? Promise.resolve();
    this.ending = this.end().finally(() => (this.ending = null));
    return this.ending;
  }

  private async end(): Promise<void> {
    this.stopTick?.();
    this.stopTick = null;
    this.set({ status: "saving" });

    const take = await this.deps.recorder.stop();
    if (!take) {
      this.set({ status: "idle" });
      return;
    }
    // A recorder that was given no frames hands back a file of no bytes, in a container
    // that looks like a video and plays as nothing. It is not kept, and she is told.
    if (take.blob.size === 0) {
      this.set({
        status: "idle",
        elapsedMs: 0,
        notice: "Nothing was recorded: the browser produced an empty video. Try again.",
      });
      return;
    }
    await this.keep(take.blob, take.type.ext, take.ms);
  }

  /**
   * Keeps a finished video — a take, or one made elsewhere, an export — under the
   * drawing's name, and lists it. A file the browser has no room for is not lost: it
   * stays in hand, named, to be downloaded. Its name.
   *
   * `saved`: the browser is handed the file as well, and she is told where she pressed
   * (`PanelDownload.svelte`), so the list has nothing new to bring her to.
   */
  async keep(
    blob: Blob,
    ext: string,
    ms: number,
    { saved = false, title }: { saved?: boolean; title?: string | undefined } = {},
  ): Promise<string> {
    const name = recordingFileName(title ?? this.deps.title(), this.deps.today(), ext);
    const info = { name, bytes: blob.size, ms };
    const id = this.deps.newId();
    try {
      await this.deps.store.add({
        ...info,
        slug: this.deps.slug(),
        id,
        mime: blob.type,
        createdAt: this.deps.now(),
        blob,
      });
      this.set({ status: "idle", elapsedMs: 0 });
      await this.refresh();
      if (!saved) this.set({ fresh: id });
    } catch (error) {
      // Never lose a take to a full disk: it stays in memory, named, ready to download.
      this.unsavedBlob = blob;
      const why =
        error instanceof RecordingStoreError && error.reason === "full"
          ? "This browser has no room left to keep the recording"
          : "The recording could not be kept in this browser";
      this.set({
        status: "idle",
        elapsedMs: 0,
        unsaved: info,
        fresh: saved ? null : UNSAVED,
        notice: `${why}. Download it now, or it is lost when this page closes.`,
      });
    }
    return name;
  }

  /** The panel has brought the take just kept into view: it is new to her no longer. */
  seen(): void {
    if (this.state.fresh !== null) this.set({ fresh: null });
  }

  /** A recording as a file to hand to the browser's download — `UNSAVED` for the unkept one. */
  async file(id: string): Promise<{ name: string; blob: Blob } | null> {
    if (id === UNSAVED) {
      return this.state.unsaved && this.unsavedBlob
        ? { name: this.state.unsaved.name, blob: this.unsavedBlob }
        : null;
    }
    const info = this.state.recordings.find((recording) => recording.id === id);
    if (!info) return null;
    try {
      const blob = await this.deps.store.blob(this.deps.slug(), id);
      return blob ? { name: info.name, blob } : null;
    } catch (error) {
      this.set({ notice: `That recording could not be read: ${words(error)}.` });
      return null;
    }
  }

  async remove(id: string): Promise<void> {
    if (id === UNSAVED) {
      this.unsavedBlob = null;
      this.set({ unsaved: null, notice: null });
      return;
    }
    try {
      await this.deps.store.remove(this.deps.slug(), id);
    } catch (error) {
      this.set({ notice: `That recording could not be deleted: ${words(error)}.` });
    }
    await this.refresh();
  }

  /**
   * The board is going away, or nobody can reach its Stop any more: ends the take and keeps
   * it, and begins no other. Settles once it is kept — or could not be, and is `unsaved`.
   */
  async finish(): Promise<void> {
    this.finished = true;
    await this.stop();
  }
}
