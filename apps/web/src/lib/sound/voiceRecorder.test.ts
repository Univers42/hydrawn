import { describe, expect, it } from "vitest";
import {
  VOICE_BITS_PER_SECOND,
  VOICE_TYPES,
  VoiceRecorder,
  pickVoiceType,
  type VoiceRecorderLike,
} from "./voiceRecorder.ts";

function fakeRecorder() {
  const made: (VoiceRecorderLike & {
    options: { mimeType: string; audioBitsPerSecond: number };
    started: number[];
    stopped: number;
  })[] = [];
  class Fake implements VoiceRecorderLike {
    ondataavailable: ((event: { data: Blob }) => void) | null = null;
    onstop: (() => void) | null = null;
    onerror: ((event: unknown) => void) | null = null;
    started: number[] = [];
    stopped = 0;
    constructor(
      _stream: MediaStream,
      readonly options: { mimeType: string; audioBitsPerSecond: number },
    ) {
      made.push(this);
    }
    start(timeslice?: number): void {
      this.started.push(timeslice ?? 0);
    }
    stop(): void {
      this.stopped += 1;
      this.onstop?.();
    }
  }
  return { Fake, made };
}

function fakeStream(): MediaStream & { stopped: number } {
  const stream = {
    stopped: 0,
    getTracks: () => [{ stop: () => (stream.stopped += 1) }],
  };
  return stream as unknown as MediaStream & { stopped: number };
}

const nextTurn = (): Promise<void> => Promise.resolve();

describe("pickVoiceType", () => {
  it("asks for Opus first, AAC where the browser records only that, and says when it cannot", () => {
    expect(pickVoiceType(() => true)?.mime).toBe("audio/webm;codecs=opus");
    // Safari before 18.4: MP4 with AAC, and nothing else.
    const safari = pickVoiceType((mime) => mime.startsWith("audio/mp4"));
    expect(safari).toEqual({ mime: "audio/mp4;codecs=mp4a.40.2", kept: "audio/mp4" });
    expect(pickVoiceType(() => false)).toBeNull();
    expect(
      pickVoiceType(() => {
        throw new Error("no MediaRecorder");
      }),
    ).toBeNull();
  });

  it("keeps every take as a plain audio type the contract takes", () => {
    for (const type of VOICE_TYPES) expect(type.kept).toMatch(/^audio\/[a-z0-9.+-]+$/);
  });
});

describe("VoiceRecorder", () => {
  it("records one channel of speech at 32 kbit/s and hands back the file", async () => {
    const { Fake, made } = fakeRecorder();
    let now = 1000;
    const recorder = new VoiceRecorder({ Recorder: Fake, now: () => now, nextTurn });
    const stream = fakeStream();
    recorder.start(stream, VOICE_TYPES[0]!);
    expect(made[0]!.options).toEqual({
      mimeType: "audio/webm;codecs=opus",
      audioBitsPerSecond: VOICE_BITS_PER_SECOND,
    });
    expect(recorder.recording).toBe(true);
    now = 3500;
    expect(recorder.elapsed()).toBe(2500);
    made[0]!.ondataavailable?.({ data: new Blob(["ab"]) });
    made[0]!.ondataavailable?.({ data: new Blob([]) });
    made[0]!.ondataavailable?.({ data: new Blob(["cd"]) });

    const take = await recorder.stop();
    expect(take?.type, "kept without its codec list").toBe("audio/webm");
    expect(await take?.text()).toBe("abcd");
    expect(stream.stopped, "the microphone goes off").toBe(1);
    expect(recorder.recording).toBe(false);
    expect(await recorder.stop()).toBeNull();
  });

  it("lets in the sound still waiting for the page before it ends the take", async () => {
    const { Fake, made } = fakeRecorder();
    const recorder = new VoiceRecorder({
      Recorder: Fake,
      now: () => 0,
      // The browser's packets, handed over once the page has a turn to take them.
      nextTurn: async () => made[0]!.ondataavailable?.({ data: new Blob(["cd"]) }),
    });
    recorder.start(fakeStream(), VOICE_TYPES[0]!);
    made[0]!.ondataavailable?.({ data: new Blob(["ab"]) });
    const ending = recorder.stop();
    expect(made[0]!.stopped, "stopped with sound still on its way").toBe(0);
    expect(await (await ending)?.text()).toBe("abcd");
    expect(made[0]!.stopped).toBe(1);
  });

  it("ends with nothing when the take is cancelled while its last sound is let in", async () => {
    const { Fake, made } = fakeRecorder();
    const recorder = new VoiceRecorder({ Recorder: Fake, now: () => 0, nextTurn });
    recorder.start(fakeStream(), VOICE_TYPES[0]!);
    const ending = recorder.stop();
    recorder.cancel();
    expect(await ending).toBeNull();
    expect(made[0]!.stopped, "stopped once, by the cancel").toBe(1);
  });

  it("throws a cancelled take away and turns the microphone off", async () => {
    const { Fake, made } = fakeRecorder();
    const recorder = new VoiceRecorder({ Recorder: Fake, now: () => 0, nextTurn });
    const stream = fakeStream();
    recorder.start(stream, VOICE_TYPES[0]!);
    made[0]!.ondataavailable?.({ data: new Blob(["ab"]) });
    recorder.cancel();
    expect(stream.stopped).toBe(1);
    expect(made[0]!.stopped).toBe(1);
    expect(recorder.recording).toBe(false);
    expect(await recorder.stop()).toBeNull();
  });

  it("turns the microphone off when the browser's recorder dies, and says so", () => {
    const { Fake, made } = fakeRecorder();
    const recorder = new VoiceRecorder({ Recorder: Fake, now: () => 0, nextTurn });
    const stream = fakeStream();
    const failed: unknown[] = [];
    recorder.start(stream, VOICE_TYPES[0]!, (cause) => failed.push(cause));
    made[0]!.onerror?.("boom");
    expect(failed).toEqual(["boom"]);
    expect(stream.stopped).toBe(1);
    expect(recorder.recording).toBe(false);
  });

  it("turns the microphone off when the recorder cannot be made at all", () => {
    class Refuses {
      constructor() {
        throw new Error("NotSupportedError");
      }
    }
    const recorder = new VoiceRecorder({ Recorder: Refuses as never, now: () => 0, nextTurn });
    const stream = fakeStream();
    expect(() => recorder.start(stream, VOICE_TYPES[0]!)).toThrow(/NotSupported/);
    expect(stream.stopped).toBe(1);
  });

  it("records one take at a time", () => {
    const { Fake } = fakeRecorder();
    const recorder = new VoiceRecorder({ Recorder: Fake, now: () => 0, nextTurn });
    recorder.start(fakeStream(), VOICE_TYPES[0]!);
    expect(() => recorder.start(fakeStream(), VOICE_TYPES[0]!)).toThrow(/already recording/);
  });
});
