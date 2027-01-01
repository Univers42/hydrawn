import { describe, expect, it, vi } from "vitest";
import {
  BoardRecorder,
  RECORDING_TYPES,
  formatBytes,
  formatElapsed,
  pickRecordingType,
  recordingFileName,
  supportedFormats,
  type RecorderLike,
} from "./recorder.ts";

const only =
  (...mimes: string[]) =>
  (mime: string) =>
    mimes.includes(mime);

describe("pickRecordingType", () => {
  it("prefers MP4, the format every player and every phone opens", () => {
    const type = pickRecordingType(() => true);
    expect(type?.format).toBe("mp4");
    expect(type?.mime).toBe(RECORDING_TYPES[0]!.mime);
  });

  it("falls back to WebM where the browser records no MP4", () => {
    const type = pickRecordingType(only("video/webm;codecs=vp9,opus", "video/webm"));
    expect(type).toEqual({ format: "webm", mime: "video/webm;codecs=vp9,opus", ext: "webm" });
  });

  it("takes the format asked for when the browser has it, and the other when it has not", () => {
    expect(pickRecordingType(() => true, "webm")?.format).toBe("webm");
    expect(pickRecordingType(only("video/webm"), "mp4")?.format).toBe("webm");
  });

  it("is null where nothing can be recorded, and never throws on a broken probe", () => {
    expect(pickRecordingType(() => false)).toBeNull();
    expect(
      pickRecordingType(() => {
        throw new Error("no MediaRecorder");
      }),
    ).toBeNull();
  });
});

describe("supportedFormats", () => {
  it("lists each format once, in order of preference", () => {
    expect(supportedFormats(() => true)).toEqual(["mp4", "webm"]);
    expect(supportedFormats(only("video/webm"))).toEqual(["webm"]);
    expect(supportedFormats(() => false)).toEqual([]);
  });
});

describe("recordingFileName", () => {
  it("is the drawing's title and the minute it was made, safe on every file system", () => {
    const at = new Date(2026, 11, 28, 9, 5);
    expect(recordingFileName("My  first: video?", at, "mp4")).toBe(
      "My-first-video-2026-12-28-0905.mp4",
    );
  });

  it("has a name when the title has nothing a file name can keep", () => {
    const at = new Date(2026, 0, 2, 14, 30);
    expect(recordingFileName("///", at, "webm")).toBe("drawing-2026-01-02-1430.webm");
    expect(recordingFileName("", at, "webm")).toBe("drawing-2026-01-02-1430.webm");
  });

  it("keeps letters that are not English", () => {
    const at = new Date(2026, 0, 2, 14, 30);
    expect(recordingFileName("Été à Lyon", at, "mp4")).toBe("Été-à-Lyon-2026-01-02-1430.mp4");
  });
});

describe("formatElapsed and formatBytes", () => {
  it("reads as a clock", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(7_400)).toBe("0:07");
    expect(formatElapsed(65_000)).toBe("1:05");
    expect(formatElapsed(3_725_000)).toBe("1:02:05");
  });

  it("reads as a size a person recognises", () => {
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(900)).toBe("1 KB");
    expect(formatBytes(1_500_000)).toBe("1.4 MB");
    expect(formatBytes(2_500_000_000)).toBe("2.3 GB");
  });
});

/** A MediaRecorder that hands back what the test feeds it. */
function fakeRecorder() {
  const made: Array<RecorderLike & { stream: MediaStream; mimeType: string }> = [];
  class Fake implements RecorderLike {
    state: "inactive" | "recording" | "paused" = "inactive";
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    constructor(
      readonly stream: MediaStream,
      readonly options: { mimeType: string },
    ) {
      made.push(this as never);
    }
    get mimeType(): string {
      return this.options.mimeType;
    }
    start(): void {
      this.state = "recording";
    }
    stop(): void {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["tail"]) });
      this.onstop?.();
    }
  }
  return { Fake, made };
}

function fakeStream(): MediaStream & { stopped: number } {
  const stream = {
    stopped: 0,
    getTracks: () => [{ stop: () => void stream.stopped++ }, { stop: () => void stream.stopped++ }],
  };
  return stream as unknown as MediaStream & { stopped: number };
}

describe("BoardRecorder", () => {
  const type = { format: "webm", mime: "video/webm", ext: "webm" } as const;

  it("records what it is given, and stops with one blob of the type it asked for", async () => {
    const { Fake, made } = fakeRecorder();
    let now = 1_000;
    const recorder = new BoardRecorder({ Recorder: Fake, now: () => now });
    const stream = fakeStream();

    recorder.start(stream, type);
    expect(recorder.recording).toBe(true);
    expect(made[0]!.stream).toBe(stream);

    made[0]!.ondataavailable?.({ data: new Blob(["head-"]) });
    // An empty chunk is what a recorder emits between frames; it is not footage.
    made[0]!.ondataavailable?.({ data: new Blob([]) });
    now = 4_500;
    expect(recorder.elapsed()).toBe(3_500);

    const take = await recorder.stop();
    expect(recorder.recording).toBe(false);
    expect(take?.ms).toBe(3_500);
    expect(take?.type).toEqual(type);
    expect(take?.blob.type).toBe("video/webm");
    expect(await take?.blob.text()).toBe("head-tail");
    expect(stream.stopped, "the camera light and the microphone go off").toBe(2);
  });

  it("is nothing to stop when nothing was started, and refuses a second start", async () => {
    const { Fake } = fakeRecorder();
    const recorder = new BoardRecorder({ Recorder: Fake, now: () => 0 });
    expect(await recorder.stop()).toBeNull();
    expect(recorder.elapsed()).toBe(0);

    recorder.start(fakeStream(), type);
    expect(() => recorder.start(fakeStream(), type)).toThrow(/already recording/);
  });

  it("lets go of the stream and rejects when the recorder fails", async () => {
    const { Fake, made } = fakeRecorder();
    const recorder = new BoardRecorder({ Recorder: Fake, now: () => 0 });
    const stream = fakeStream();
    const failed = vi.fn();
    recorder.start(stream, type, failed);

    made[0]!.onerror?.({ error: new Error("encoder died") });
    expect(failed).toHaveBeenCalledOnce();
    expect(recorder.recording).toBe(false);
    expect(stream.stopped).toBe(2);
    expect(await recorder.stop()).toBeNull();
  });
});

describe("the drawing's name in the file's", () => {
  const at = new Date(2026, 11, 28, 9, 5);
  const stem = (title: string) => recordingFileName(title, at, "mp4").replace(/-2026-.*$/, "");

  it.each([
    ["A film", "A-film"],
    ["--A--film--", "A-film"],
    ["  (L'été) ", "L-été"],
    ["-", "drawing"],
    ["", "drawing"],
    ["日本 1", "日本-1"],
    ["a\u{1F600}b\u{1F600}", "a-b"],
  ])("%j is %j", (title, expected) => {
    expect(stem(title)).toBe(expected);
  });

  it("is made at once of a title of 50,000 dashes", () => {
    const began = performance.now();
    expect(stem(`a${"-".repeat(50_000)}b`)).toBe("a-b");
    expect(performance.now() - began, "milliseconds").toBeLessThan(250);
  });
});
