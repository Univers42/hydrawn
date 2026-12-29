import { describe, expect, it } from "vitest";
import { MAX_SOUND_DATA_URL_LENGTH, drawElementSchema } from "@drawnosaurus/contract";
import { keptType, measureClip, mixedDown, newTakeId, soundBytes } from "./clip.ts";
import { decodeEnv } from "./envelope.ts";

const RATE = 8_000;

function file(bytes: Uint8Array, type: string) {
  return { type, arrayBuffer: async () => bytes.slice().buffer as ArrayBuffer };
}

/** A decoder that hands back `ms` of a tone at `level` after `lead` ms of silence. */
function decodes(ms: number, level: number, lead = 0) {
  return async () => {
    const samples = new Float32Array(Math.round(((lead + ms) / 1000) * RATE));
    for (let i = Math.round((lead / 1000) * RATE); i < samples.length; i++) {
      samples[i] = level * Math.sin((2 * Math.PI * 300 * i) / RATE);
    }
    return { sampleRate: RATE, channels: [samples] };
  };
}

describe("keptType", () => {
  it("keeps a sound's type without its parameters, and claims nothing for the rest", () => {
    expect(keptType("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(keptType("audio/mp4; codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(keptType("AUDIO/MPEG")).toBe("audio/mpeg");
    expect(keptType("audio/x-m4a")).toBe("audio/x-m4a");
    expect(keptType("video/mp4")).toBe("audio/mp4");
    expect(keptType("video/webm;codecs=vp9,opus")).toBe("audio/webm");
    expect(keptType("")).toBe("audio/x-unknown");
    expect(keptType("application/octet-stream")).toBe("audio/x-unknown");
    expect(keptType("audio/we bm")).toBe("audio/x-unknown");
  });
});

describe("measureClip", () => {
  it("makes a file into what a scene keeps, and the contract takes it", async () => {
    const bytes = Uint8Array.from([26, 69, 223, 163, 1, 2, 3, 4, 5]);
    const measured = await measureClip(file(bytes, "audio/webm;codecs=opus"), {
      decode: decodes(1000, 0.2, 400),
      id: () => "take-1",
    });
    if (!measured.ok) throw new Error(measured.why);
    expect(measured.sound).toBe(`data:audio/webm;base64,${btoa(String.fromCharCode(...bytes))}`);
    expect(measured.voice.id).toBe("take-1");
    expect(measured.voice.ms).toBe(1400);
    expect(decodeEnv(measured.voice.env ?? "")).toHaveLength(70);
    // 0.2 of full scale, brought to 0.89.
    expect(measured.voice.gain).toBe(445);
    // The quiet before the first word goes, but for a breath; it ends in speech.
    expect(measured.voice.from).toBe(300);
    expect(measured.voice.to).toBeUndefined();

    const frame = {
      id: "f",
      type: "frame",
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      angle: 0,
      strokeColor: "#000",
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 1,
      strokeStyle: "solid",
      roughness: 0,
      opacity: 100,
      roundness: null,
      seed: 1,
      version: 1,
      versionNonce: 1,
      updated: 0,
      isDeleted: false,
      scene: { voice: measured.voice },
      sound: measured.sound,
    };
    expect(drawElementSchema.safeParse(frame).success).toBe(true);
  });

  it("says nothing of a gain or a trim a take does not need", async () => {
    const measured = await measureClip(file(Uint8Array.from([1]), "audio/mp4"), {
      decode: decodes(500, 0.89),
      id: () => "t",
    });
    if (!measured.ok) throw new Error(measured.why);
    expect(measured.voice).toEqual({ id: "t", ms: 500, env: measured.voice.env });
  });

  it("refuses what the browser cannot decode, what is too long and what is too large", async () => {
    const unreadable = await measureClip(file(Uint8Array.from([1, 2]), "audio/mpeg"), {
      decode: async () => {
        throw new Error("EncodingError");
      },
      id: () => "t",
    });
    expect(unreadable).toEqual({ ok: false, why: "unreadable" });

    const empty = await measureClip(file(Uint8Array.from([1, 2]), "audio/mpeg"), {
      decode: async () => ({ sampleRate: RATE, channels: [] }),
      id: () => "t",
    });
    expect(empty).toEqual({ ok: false, why: "unreadable" });

    const long = await measureClip(file(Uint8Array.from([1, 2]), "audio/mpeg"), {
      decode: async () => ({ sampleRate: 100, channels: [new Float32Array(60_001)] }),
      id: () => "t",
    });
    expect(long).toEqual({ ok: false, why: "too-long" });

    let decoded = false;
    const large = await measureClip(
      file(new Uint8Array((MAX_SOUND_DATA_URL_LENGTH * 3) / 4 + 3), "audio/wav"),
      {
        decode: async () => {
          decoded = true;
          return { sampleRate: RATE, channels: [new Float32Array(8)] };
        },
        id: () => "t",
      },
    );
    expect(large).toEqual({ ok: false, why: "too-large" });
    expect(decoded, "megabytes were decoded only to be refused").toBe(false);
  });

  it("measures two channels as one", () => {
    const left = Float32Array.from([1, 0, -1]);
    const right = Float32Array.from([0, 0, -1]);
    expect([...mixedDown([left, right])]).toEqual([0.5, 0, -1]);
    expect(mixedDown([left])).toBe(left);
    expect(mixedDown([])).toHaveLength(0);
  });
});

describe("a take's id and a sound's bytes", () => {
  it("is 24 hex digits of whatever randomness it is given", () => {
    const id = newTakeId((bytes) => bytes.fill(171));
    expect(id).toBe("ab".repeat(12));
  });

  it("reads the bytes back out of a sound, and nothing out of what is not one", () => {
    const bytes = soundBytes("data:audio/webm;base64,AQID");
    expect([...new Uint8Array(bytes!)]).toEqual([1, 2, 3]);
    expect(soundBytes("data:audio/webm,AQID")).toBeNull();
    expect(soundBytes("nonsense")).toBeNull();
    expect(soundBytes("data:audio/webm;base64,***")).toBeNull();
  });
});
