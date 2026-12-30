import { captureBoard } from "./capture.ts";
import { BoardRecorder, type RecorderConstructor } from "./recorder.ts";
import { idbRecordingStore, type RecordingStore } from "./recordingStore.ts";
import { RecordingSession, type RecordingState } from "./session.ts";

/**
 * The recording session over the real browser: `MediaRecorder`, the canvas's stream, the
 * microphone, IndexedDB. The one place those globals are named, so `session.ts` and
 * everything it decides stay testable in node — this file is only the plugs.
 *
 * Browser-only, like `draw-chrome/download.ts`; the browser specs are what run it
 * (`e2e/recording.spec.ts`).
 */

/** How often the elapsed time on screen moves while recording. */
const TICK_MS = 250;

/** The one store a page has: the gallery deletes through it what the board recorded. */
let shared: RecordingStore | null = null;

export function recordingStore(): RecordingStore {
  shared ??= idbRecordingStore(globalThis.indexedDB);
  return shared;
}

/** A browser without `MediaRecorder` supports no type, so this is never constructed. */
const NoRecorder = class {
  constructor() {
    throw new Error("this browser has no MediaRecorder");
  }
} as unknown as RecorderConstructor;

export function browserRecordingSession(options: {
  canvas: () => HTMLCanvasElement | null;
  slug: () => string;
  title: () => string;
  clearBoard: () => Promise<void>;
  onChange: (state: RecordingState) => void;
}): RecordingSession {
  const Recorder =
    typeof MediaRecorder === "undefined"
      ? NoRecorder
      : (MediaRecorder as unknown as RecorderConstructor);
  return new RecordingSession({
    store: recordingStore(),
    recorder: new BoardRecorder({ Recorder, now: () => performance.now() }),
    probe: (mime) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(mime),
    clearBoard: options.clearBoard,
    boardStream: () => {
      const canvas = options.canvas();
      return canvas
        ? captureBoard(canvas, {
            createCanvas: (width, height) =>
              Object.assign(document.createElement("canvas"), { width, height }),
            setInterval: (run, ms) => window.setInterval(run, ms),
            clearInterval: (handle) => window.clearInterval(handle as number),
          })
        : null;
    },
    microphone: () => navigator.mediaDevices.getUserMedia({ audio: true }),
    combine: (video, audio) =>
      new MediaStream([...video.getVideoTracks(), ...audio.getAudioTracks()]),
    now: () => Date.now(),
    today: () => new Date(),
    // `randomUUID` needs a secure context; a board opened over plain http on a LAN has
    // none, and a recording's id only has to be unique among one drawing's own.
    newId: () =>
      typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    slug: options.slug,
    title: options.title,
    tick: (run) => {
      const handle = window.setInterval(run, TICK_MS);
      return () => window.clearInterval(handle);
    },
    onChange: options.onChange,
  });
}
