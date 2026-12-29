import { describe, expect, it } from "vitest";
import { answer, capabilities, type BenchHost } from "./capabilities.ts";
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

const by = async (browser: BenchHost) =>
  Object.fromEntries((await capabilities(browser)).map((row) => [row.name, row]));

describe("capabilities", () => {
  it("says no to everything a browser with nothing has, and cannot tell what it cannot ask", async () => {
    const table = await by(host());
    for (const name of [rows.videoH264, rows.audioAac, rows.videoVp9, rows.audioOpus]) {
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

  it("asks the encoders for a 1920 by 1080 video and a mono voice, by codec", async () => {
    const asked: Array<Record<string, unknown>> = [];
    const table = await by(
      host({
        VideoEncoder: {
          isConfigSupported: async (config) => {
            asked.push(config);
            // A Linux Chromium: VP8 and VP9, no H.264.
            return { supported: String(config["codec"]).startsWith("vp") };
          },
        },
        AudioEncoder: {
          isConfigSupported: async (config) => {
            asked.push(config);
            if (config["codec"] === "mp4a.40.2") throw new TypeError("unknown codec");
            return { supported: true };
          },
        },
      }),
    );
    expect(table[rows.videoH264]!.has).toBe(false);
    expect(table[rows.videoVp9]!.has).toBe(true);
    expect(table[rows.videoVp8]!.has).toBe(true);
    expect(table[rows.audioOpus]!.has).toBe(true);
    expect(table[rows.audioAac]!.has, "a codec the browser throws on is one it has not").toBe(
      false,
    );
    expect(asked[0]).toMatchObject({ codec: "avc1.640028", width: 1920, height: 1080 });
    expect(asked.find((config) => config["codec"] === "opus")).toMatchObject({
      sampleRate: 48_000,
      numberOfChannels: 1,
    });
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
