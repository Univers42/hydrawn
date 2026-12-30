import { describe, expect, it } from "vitest";
import type { FilmCan } from "../export/encoders.ts";
import { answer, capabilities, recorders, type BenchHost } from "./capabilities.ts";
import { BENCH_WORDS } from "./words.ts";

const rows = BENCH_WORDS.rows;

function host(more: Partial<BenchHost> = {}): BenchHost {
  return {
    navigator: { userAgent: "Test/1.0" },
    screen: { width: 390, height: 844 },
    devicePixelRatio: 3,
    ...more,
  };
}

const NOTHING: FilmCan = {
  mp4: { pictures: false, sound: false },
  webm: { pictures: false, sound: false },
};

const by = async (browser: BenchHost, can = NOTHING) =>
  Object.fromEntries((await capabilities(browser, can)).map((row) => [row.name, row]));

describe("capabilities", () => {
  it("says no to everything a browser with nothing has, and cannot tell what it cannot ask", async () => {
    const table = await by(host());
    for (const name of [rows.videoH264, rows.audioAac, rows.videoWebm, rows.audioOpus]) {
      expect(table[name]!.has, name).toBe(false);
    }
    expect(table[rows.recordMp4]!.has).toBe(false);
    expect(table[rows.wakeLock]!.has).toBe(false);
    expect(table[rows.idle]!.has).toBe(false);
    expect(table[rows.persistent]!.has, "no way to ask").toBeNull();
    expect(answer(table[rows.persistent]!)).toBe(BENCH_WORDS.unknown);
    expect(answer(table[rows.screen]!)).toBe("390 × 844, ×3");
    expect(answer(table[rows.cores]!)).toBe(BENCH_WORDS.unknown);
    expect(answer(table[rows.browser]!)).toBe("Test/1.0");
  });

  it("says of the encoders what they were seen to do, and not what the browser says of them", async () => {
    // Firefox on Linux, as it was measured: pictures for an MP4 and nothing else, while its
    // `isConfigSupported` says yes to VP9, VP8 and Opus.
    const seen: FilmCan = {
      mp4: { pictures: true, sound: false },
      webm: { pictures: false, sound: true },
    };
    const table = await by(host(), seen);
    expect(table[rows.videoH264]!.has).toBe(true);
    expect(table[rows.audioAac]!.has).toBe(false);
    expect(table[rows.videoWebm]!.has).toBe(false);
    expect(table[rows.audioOpus]!.has).toBe(true);
  });

  it("knows a recorder of video from one of a voice", () => {
    const recorder = (...types: string[]) =>
      recorders(
        host({
          MediaRecorder: { isTypeSupported: (type) => types.includes(type) },
          navigator: { userAgent: "Test/1.0", mediaDevices: {} },
        }),
      );
    expect(recorder("video/mp4", "audio/mp4")).toEqual({ video: true, voice: true });
    expect(recorder("video/webm")).toEqual({ video: true, voice: false });
    expect(recorders(host())).toEqual({ video: false, voice: false });
  });

  it("reads the recorder, the wake lock, idle time and storage off the browser", async () => {
    const table = await by(
      host({
        MediaRecorder: {
          isTypeSupported: (type) => type.startsWith("video/mp4") || type === "audio/mp4",
        },
        requestIdleCallback: () => 0,
        navigator: {
          userAgent: "Test/1.0",
          hardwareConcurrency: 8,
          deviceMemory: 4,
          wakeLock: {},
          storage: { persisted: async () => true },
        },
      }),
    );
    expect(table[rows.recordMp4]!.has).toBe(true);
    expect(table[rows.recordWebm]!.has).toBe(false);
    expect(table[rows.recordVoiceMp4]!.has).toBe(true);
    expect(table[rows.recordVoiceOpus]!.has).toBe(false);
    expect(table[rows.wakeLock]!.has).toBe(true);
    expect(table[rows.idle]!.has).toBe(true);
    expect(table[rows.persistent]!.has).toBe(true);
    expect(answer(table[rows.persistent]!)).toBe(BENCH_WORDS.yes);
    expect(answer(table[rows.cores]!)).toBe("8");
    expect(answer(table[rows.memory]!)).toBe("4 GB or more");
  });
});
