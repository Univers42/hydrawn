import { describe, expect, it } from "vitest";
import {
  aacConfig,
  aacLead,
  avcCodecs,
  leadHeard,
  opusHead,
  opusLead,
  opusSamples,
  tidyAvcC,
} from "./codecs.ts";

const bytes = (hex: string): Uint8Array =>
  Uint8Array.from(hex.match(/../g)!.map((byte) => parseInt(byte, 16)));

describe("avcCodecs", () => {
  it("claims the lowest level that holds the picture and the rate, best profile first", () => {
    expect(avcCodecs(1280, 720, 30)).toEqual(["avc1.64001f", "avc1.4d001f", "avc1.42001f"]);
    expect(avcCodecs(1080, 1920, 30)[0], "a phone's own: level 4").toBe("avc1.640028");
    expect(avcCodecs(1920, 1080, 25)[0]).toBe("avc1.640028");
    expect(avcCodecs(1920, 1080, 60)[0], "level 4.2").toBe("avc1.64002a");
    expect(avcCodecs(3840, 1080, 30)[0]).toBe("avc1.640032");
    expect(avcCodecs(9000, 9000, 60)[0], "past them all: the highest there is").toBe("avc1.640034");
  });
});

describe("tidyAvcC", () => {
  it("takes the doubled header bytes out of what Firefox 155 hands back", () => {
    const firefox =
      "01640028030100196767640028acd9405005ba10000003001001e84800f18319600100066868ebecb22c";
    expect(tidyAvcC(bytes(firefox))).toEqual(
      bytes(
        "01640028ffe10018" +
          "67640028acd9405005ba10000003001001e84800f18319600" +
          "1000568ebecb22cfdf8f800",
      ),
    );
    const baseline =
      "0142c02803010018676742c028d9005005ba10000003001001e84800f18324800100056868cb8cb2";
    expect(tidyAvcC(bytes(baseline)).slice(0, 12)).toEqual(bytes("0142c028ffe100176742c028"));
  });

  it("leaves what Chromium and WebKit hand back as it is, and what it cannot read", () => {
    for (const right of [
      "01640c1fffe1001367640c1fac18d00a00b74dc0434041e1108d4001000468ce3c80fdf8f800",
      "0142c01fffe1000f6742c01f8c8d402802dd00f08846a001000468ce3c80",
    ]) {
      expect(tidyAvcC(bytes(right)), right).toEqual(bytes(right));
    }
    for (const wrong of ["", "00", "0164002803010fff67", "01640028ffe1"]) {
      const given = wrong === "" ? new Uint8Array(0) : bytes(wrong);
      expect(tidyAvcC(given)).toBe(given);
    }
  });
});

describe("Opus", () => {
  it("reads how long a packet is from its first byte, whatever made it", () => {
    // Hybrid and CELT at 20 ms, SILK at 60, two frames in one, five in one.
    expect(opusSamples(Uint8Array.of(0xfc))).toBe(960);
    expect(opusSamples(Uint8Array.of(0x78))).toBe(960);
    expect(opusSamples(Uint8Array.of(0x58))).toBe(2880);
    expect(opusSamples(Uint8Array.of(0xf9))).toBe(1920);
    expect(opusSamples(Uint8Array.of(0xe3, 0x05))).toBe(600);
  });

  it("reads the encoder's own samples from its header, and writes one that says the same", () => {
    // What Chromium 153 hands back for one channel at 48 kHz.
    const said = bytes("4f707573486561640101380180bb0000000000");
    expect(opusLead(said)).toBe(312);
    expect(opusHead(1)).toEqual(said);
    expect(opusLead(new Uint8Array(3))).toBe(312);
  });
});

describe("what an AAC encoder says of itself", () => {
  // 48 kHz, two channels: the two bytes an MP4 carries, whoever wrapped them in what.
  const config = Uint8Array.of(0x11, 0x90);

  it("is taken out of the descriptor WebKit on a Mac wraps it in", () => {
    // Byte for byte what WebKit 26 hands back there: an ES descriptor (tag 3) with the
    // decoder's in it (4) and, in that, the two bytes (5). Written into a file as it came,
    // it was a decoder no player knows, and the video had no sound.
    const said = bytes(
      "038080802200000004808080144014001800000000000000000005808080021190068080800102",
    );
    expect(aacConfig(said)).toEqual(config);
  });

  it("comes back as it is from an encoder that says only that, and when it cannot be read", () => {
    expect(aacConfig(config)).toBe(config);
    const longer = Uint8Array.of(0x11, 0x90, 0x56, 0xe5, 0);
    expect(aacConfig(longer)).toBe(longer);
    for (const broken of [[3, 0x80], [3, 5, 0, 0, 0, 4], [3, 3, 0, 0, 0], []]) {
      const given = Uint8Array.from(broken);
      expect(aacConfig(given)).toBe(given);
    }
  });
});

describe("where the first sound of an AAC file is", () => {
  const heard = (at: number, level = 0.5): Float32Array => {
    const samples = new Float32Array(20_000);
    for (let i = 0; i < 2_400; i++) samples[at + i] = level * Math.cos(i / 8);
    return samples;
  };

  it("is what the burst comes out late by, settled on a lead encoders have", () => {
    expect(leadHeard(heard(9_600 + 1024), 9_600)).toBe(1024);
    expect(leadHeard(heard(9_600 + 2112 - 20), 9_600)).toBe(2112);
    // What WebKit 26 begins with on Linux: every MP4 it was measured making says so.
    expect(leadHeard(heard(9_600 + 1600 - 7), 9_600)).toBe(1600);
    expect(leadHeard(heard(9_600 + 2624), 9_600), "one of its own").toBe(2624);
  });

  it("is not made up from silence, nor from a decoder that took it off by itself", () => {
    expect(leadHeard(new Float32Array(100), 10)).toBeNull();
    expect(aacLead(null)).toBe(2112);
    expect(aacLead(0)).toBe(2112);
    expect(aacLead(100_000)).toBe(2112);
    expect(aacLead(1024)).toBe(1024);
  });
});
