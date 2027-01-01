/**
 * Recording the board to a video file, in the browser and nowhere else.
 *
 * The board is one `<canvas>` and every control floats above it in the DOM, so the
 * canvas's own stream (`captureStream`) is the drawing with none of the chrome on it. A
 * `MediaRecorder` turns that stream into a file as it plays: what is recorded is what the
 * board showed, at the speed it showed it. Nothing is uploaded — there is no server to
 * upload to (`mode.ts`), and the file is kept in this browser (`recordingStore.ts`).
 *
 * This is the live recorder. It cannot produce a frame the board did not paint, so a slow
 * computer records a slow video; the frame-exact export is a different mechanism.
 *
 * No oracle: Excalidraw records nothing. Pure and injected on purpose — the recorder class
 * and the clock come in from outside, so every state here is a unit test.
 *
 * Approximation, stated once: the container a browser's `MediaRecorder` writes is the
 * browser's choice. Chromium's WebM carries no duration in its header, so some players
 * cannot seek in it until it has played through; its MP4 does not have that limit.
 */

export type RecordingFormat = "mp4" | "webm";

export interface RecordingType {
  format: RecordingFormat;
  /** What `MediaRecorder` is asked for, codecs included. */
  mime: string;
  ext: string;
}

/**
 * Every type worth asking for, best first. MP4 leads because it is the one file every
 * phone, every editor and every chat app opens; WebM is what a browser without an H.264
 * encoder still records. A bare container is last in each family, for a browser that
 * knows the container but not the codec string.
 */
export const RECORDING_TYPES: readonly RecordingType[] = [
  { format: "mp4", mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
  { format: "mp4", mime: "video/mp4", ext: "mp4" },
  { format: "webm", mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { format: "webm", mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { format: "webm", mime: "video/webm", ext: "webm" },
];

/** `MediaRecorder.isTypeSupported`, or anything shaped like it. */
export type TypeProbe = (mime: string) => boolean;

/** A probe that throws — no `MediaRecorder` at all — supports nothing. */
function supports(probe: TypeProbe, mime: string): boolean {
  try {
    return probe(mime);
  } catch {
    return false;
  }
}

/**
 * The type to record in: the first this browser supports of the format asked for, else
 * the first it supports at all. `null` means this browser cannot record the board.
 */
export function pickRecordingType(
  probe: TypeProbe,
  prefer?: RecordingFormat,
): RecordingType | null {
  const usable = RECORDING_TYPES.filter((type) => supports(probe, type.mime));
  return usable.find((type) => type.format === prefer) ?? usable[0] ?? null;
}

/** The formats on offer, each once, best first — what the panel's format row lists. */
export function supportedFormats(probe: TypeProbe): RecordingFormat[] {
  const formats: RecordingFormat[] = [];
  for (const type of RECORDING_TYPES) {
    if (!formats.includes(type.format) && supports(probe, type.mime)) formats.push(type.format);
  }
  return formats;
}

const two = (value: number): string => String(value).padStart(2, "0");

/**
 * `Title-2026-12-28-0905.mp4`: the drawing's name and the local minute it was made.
 * Everything a file system or a shell might object to becomes a dash; letters of any
 * alphabet stay, because a title in French or Japanese is still the title.
 */
export function recordingFileName(title: string, at: Date, ext: string): string {
  const stem =
    title
      .normalize("NFC")
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      // One dash at most at either end: the line above makes one of any run.
      .replace(/^-|-$/g, "") || "drawing";
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  return `${stem}-${day}-${two(at.getHours())}${two(at.getMinutes())}.${ext}`;
}

/** `0:07`, `1:05`, `1:02:05` — whole seconds, the way a player shows them. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${two(minutes)}:${two(seconds)}` : `${minutes}:${two(seconds)}`;
}

/** A size as a file manager prints it: binary units, one decimal from a megabyte up. */
export function formatBytes(bytes: number): string {
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.ceil(kb)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(1)} MB`;
  return `${(mb / 1024).toFixed(1)} GB`;
}

/** The part of `MediaRecorder` this uses, so a test can stand in for it. */
export interface RecorderLike {
  readonly state: "inactive" | "recording" | "paused";
  ondataavailable: ((event: { data: Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
}

export type RecorderConstructor = new (
  stream: MediaStream,
  options: { mimeType: string },
) => RecorderLike;

/** One finished recording, before it has a name or a place. */
export interface Take {
  blob: Blob;
  ms: number;
  type: RecordingType;
}

/** How often the recorder hands over what it has, so a crash loses a second, not a take. */
const CHUNK_MS = 1000;

/**
 * One recording at a time: `start` with a stream, `stop` for the file.
 *
 * It owns the stream it is given. Stopping — or failing — stops every track, which is
 * what turns the browser's recording indicator and the microphone off; a stream left
 * running after the button says "stopped" is the one thing this must never do.
 */
export class BoardRecorder {
  private active: {
    recorder: RecorderLike;
    stream: MediaStream;
    chunks: Blob[];
    type: RecordingType;
    startedAt: number;
  } | null = null;

  constructor(private readonly deps: { Recorder: RecorderConstructor; now: () => number }) {}

  get recording(): boolean {
    return this.active !== null;
  }

  /** Milliseconds since `start`, or 0 when nothing is being recorded. */
  elapsed(): number {
    return this.active ? this.deps.now() - this.active.startedAt : 0;
  }

  /** `onFail` is told when the browser's recorder dies mid-take; the take is lost. */
  start(stream: MediaStream, type: RecordingType, onFail?: (cause: unknown) => void): void {
    if (this.active) throw new Error("already recording");
    const recorder = new this.deps.Recorder(stream, { mimeType: type.mime });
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

  /** Ends the take and resolves with it — `null` when there was none to end. */
  stop(): Promise<Take | null> {
    const active = this.active;
    if (!active) return Promise.resolve(null);
    const ms = this.deps.now() - active.startedAt;
    return new Promise((resolve) => {
      active.recorder.onstop = () => {
        this.release();
        // The container without its codecs: a `type` with a codec list is one some
        // players and every file dialog read as "unknown".
        const mime = active.type.mime.split(";")[0]!;
        resolve({ blob: new Blob(active.chunks, { type: mime }), ms, type: active.type });
      };
      active.recorder.stop();
    });
  }

  private release(): void {
    const active = this.active;
    this.active = null;
    for (const track of active?.stream.getTracks() ?? []) track.stop();
  }
}
