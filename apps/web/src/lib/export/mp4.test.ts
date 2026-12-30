import { describe, expect, it } from "vitest";
import { muxMp4, reorderDelay, type Mp4Frame, type Mp4Sound } from "./mp4.ts";

/** One box as read back: its type and its body. Written from ISO/IEC 14496-12, not the writer. */
interface Box {
  type: string;
  body: Uint8Array;
  /** Where the body begins in the file. */
  at: number;
}

function boxes(bytes: Uint8Array, base = 0): Box[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out: Box[] = [];
  for (let at = 0; at < bytes.length;) {
    const size = view.getUint32(at);
    const type = String.fromCharCode(...bytes.subarray(at + 4, at + 8));
    if (size < 8 || at + size > bytes.length) throw new Error(`${type} runs past the end`);
    out.push({ type, body: bytes.subarray(at + 8, at + size), at: base + at + 8 });
    at += size;
  }
  return out;
}

/** The box at a path of types, or `undefined`. */
function find(file: Uint8Array, ...path: string[]): Box | undefined {
  let inside = boxes(file);
  let found: Box | undefined;
  path.forEach((type, depth) => {
    found = inside.find((box) => box.type === type);
    if (found && depth < path.length - 1) inside = boxes(found.body, found.at);
    else if (!found) inside = [];
  });
  return found;
}

const u32 = (box: Box, at: number): number =>
  new DataView(box.body.buffer, box.body.byteOffset).getUint32(at);

/** The tracks' boxes, by what each is of: `vide` or `soun`. */
function track(file: Uint8Array, of: "vide" | "soun") {
  const moov = find(file, "moov")!;
  const mine = boxes(moov.body, moov.at)
    .filter((box) => box.type === "trak")
    .find((trak) => {
      const hdlr = find(trak.body, "mdia", "hdlr")!;
      return String.fromCharCode(...hdlr.body.subarray(8, 12)) === of;
    });
  return mine && { box: (...path: string[]) => find(mine.body, ...path) };
}

const frame = (index: number, key = index === 0): Mp4Frame => ({
  data: new Uint8Array(10 + index).fill(index + 1),
  index,
  key,
});

const sound = (packets: number, lead = 2112): Mp4Sound => ({
  head: Uint8Array.of(0x11, 0x90),
  channels: 2,
  sampleRate: 48_000,
  lead,
  packets: Array.from({ length: packets }, (_, i) => ({
    data: new Uint8Array(20).fill(200 + (i % 50)),
    samples: 1024,
  })),
});

const film = (frames: Mp4Frame[], more: Partial<Parameters<typeof muxMp4>[0]> = {}): Uint8Array =>
  muxMp4({
    width: 1080,
    height: 1920,
    fps: 25,
    pictures: frames.length,
    avcC: Uint8Array.of(1, 0x64, 0, 0x28, 0xff, 0xe1),
    frames,
    ...more,
  });

const inOrder = (count: number): Mp4Frame[] =>
  Array.from({ length: count }, (_, index) => frame(index));

describe("muxMp4", () => {
  it("puts what a player needs first, and one track of pictures of the size it was given", () => {
    const file = film(inOrder(50));
    expect(boxes(file).map((box) => box.type)).toEqual(["ftyp", "moov", "mdat"]);
    expect(track(file, "soun")).toBeUndefined();
    const video = track(file, "vide")!;
    const entry = video.box("mdia", "minf", "stbl", "stsd")!;
    const text = String.fromCharCode(...entry.body);
    expect(text).toContain("avc1");
    expect(text, "the encoder's description, as it gave it").toContain("avcC\u0001\u0064");
    expect(video.box("edts"), "pictures in order need nothing taken off").toBeUndefined();
    const mvhd = find(file, "moov", "mvhd")!;
    expect([u32(mvhd, 12), u32(mvhd, 16)], "two seconds, in thousandths").toEqual([1000, 2000]);
  });

  it("times every picture as one of the rate, exactly", () => {
    for (const fps of [24, 25, 30, 60]) {
      const file = film(inOrder(48), { fps });
      const video = track(file, "vide")!;
      const mdhd = video.box("mdia", "mdhd")!;
      expect(u32(mdhd, 12), "the track counts in pictures").toBe(fps);
      const stts = video.box("mdia", "minf", "stbl", "stts")!;
      expect([u32(stts, 4), u32(stts, 8), u32(stts, 12)], `${fps}`).toEqual([1, 48, 1]);
    }
  });

  it("starts the sound after the encoder's own samples, and ends it with the film", () => {
    const file = film(inOrder(50), { sound: sound(97) });
    const elst = track(file, "soun")!.box("edts", "elst")!;
    expect(u32(elst, 4), "one entry").toBe(1);
    expect(u32(elst, 8), "as long as the film, in thousandths").toBe(2000);
    expect(u32(elst, 12), "from the first of the film's samples").toBe(2112);
    const mvhd = find(file, "moov", "mvhd")!;
    expect(u32(mvhd, 16), "the packets past the end add nothing to the film").toBe(2000);
  });

  it("says the sound needs the packet before, or Apple's players take their own lead off instead", () => {
    // Measured: without these two boxes AVFoundation ignores the lead the edit list says,
    // assumes its own encoder's 2,112 samples, and the voice is 43 ms early.
    const audio = track(film(inOrder(50), { sound: sound(97, 1024) }), "soun")!;
    const described = audio.box("mdia", "minf", "stbl", "sgpd")!;
    expect([...described.body]).toEqual([
      ...[1, 0, 0, 0],
      ..."roll".split("").map((letter) => letter.charCodeAt(0)),
      ...[0, 0, 0, 2],
      ...[0, 0, 0, 1],
      // One packet back.
      ...[0xff, 0xff],
    ]);
    const grouped = audio.box("mdia", "minf", "stbl", "sbgp")!;
    expect([u32(grouped, 8), u32(grouped, 12), u32(grouped, 16)], "every packet").toEqual([
      1, 97, 1,
    ]);
    expect(track(film(inOrder(2)), "vide")!.box("mdia", "minf", "stbl", "sgpd")).toBeUndefined();
  });

  it("points at every sample where it really is", () => {
    const frames = inOrder(30);
    const packets = sound(58);
    const file = film(frames, { sound: packets });
    for (const [of, wanted] of [
      ["vide", frames.map(({ data }) => data)],
      ["soun", packets.packets.map(({ data }) => data)],
    ] as const) {
      const stbl = track(file, of)!;
      const sizes = stbl.box("mdia", "minf", "stbl", "stsz")!;
      const chunks = stbl.box("mdia", "minf", "stbl", "stco")!;
      const runs = stbl.box("mdia", "minf", "stbl", "stsc")!;
      const perChunk = (chunk: number): number => {
        let count = 0;
        for (let run = 0; run < u32(runs, 4); run++) {
          if (u32(runs, 8 + run * 12) <= chunk + 1) count = u32(runs, 12 + run * 12);
        }
        return count;
      };
      let sample = 0;
      for (let chunk = 0; chunk < u32(chunks, 4); chunk++) {
        let at = u32(chunks, 8 + chunk * 4);
        for (let i = 0; i < perChunk(chunk); i++) {
          const size = u32(sizes, 12 + sample * 4);
          expect([...file.subarray(at, at + size)], `${of} ${sample}`).toEqual([
            ...wanted[sample]!,
          ]);
          at += size;
          sample += 1;
        }
      }
      expect(sample).toBe(wanted.length);
    }
  });

  it("lays the sound down beside the pictures it is heard with, not after them all", () => {
    // Fifty pictures at 25 a second, two seconds, and the sound of them.
    const file = film(inOrder(50), { sound: sound(94, 0) });
    const starts = (of: "vide" | "soun"): number[] => {
      const chunks = track(file, of)!.box("mdia", "minf", "stbl", "stco")!;
      return Array.from({ length: u32(chunks, 4) }, (_, chunk) => u32(chunks, 8 + chunk * 4));
    };
    const [pictures, sounds] = [starts("vide"), starts("soun")];
    // The writer closes a piece every half a second: by turns, a picture's and a sound's.
    expect(sounds.length, "in pieces").toBeGreaterThanOrEqual(3);
    const turns = [
      ...pictures.map((at) => ({ at, of: "vide" })),
      ...sounds.map((at) => ({ at, of: "soun" })),
    ].sort((a, b) => a.at - b.at);
    const longest = turns.reduce(
      (runs, turn, index) =>
        turn.of === turns[index - 1]?.of ? [runs[0]! + 1, ...runs] : [1, ...runs],
      [0],
    );
    expect(
      Math.max(...longest),
      "a player that reads the file as it comes waits for one of them",
    ).toBeLessThanOrEqual(2);
  });

  it("decodes pictures that come out of order in time, and takes the wait off the start", () => {
    // What Firefox's encoder hands over: 0 1 3 2 5 4.
    const order = [0, 1, 3, 2, 5, 4];
    expect(reorderDelay(order.map((index) => ({ index })))).toBe(1);
    const file = film(order.map((index) => frame(index)));
    const video = track(file, "vide")!;
    const ctts = video.box("mdia", "minf", "stbl", "ctts")!;
    const offsets: number[] = [];
    for (let run = 0; run < u32(ctts, 4); run++) {
      const count = u32(ctts, 8 + run * 8);
      offsets.push(...Array.from({ length: count }, () => u32(ctts, 12 + run * 8)));
    }
    // Each is decoded at its place in the file and shown at its own, a picture late.
    expect(offsets.map((offset, decoded) => decoded + offset - 1)).toEqual(order);
    const elst = video.box("edts", "elst")!;
    expect([u32(elst, 8), u32(elst, 12)], "six pictures, from the second on").toEqual([240, 1]);
  });

  it("says nothing of colours it has no number for", () => {
    const wide = { primaries: "bt2020", transfer: "pq", matrix: "bt2020-ncl", fullRange: false };
    const odd = film(inOrder(2), { colorSpace: wide as unknown as VideoColorSpaceInit });
    expect(String.fromCharCode(...odd)).not.toContain("nclx");
    const usual = film(inOrder(2), {
      colorSpace: { primaries: "bt709", transfer: "bt709", matrix: "bt709", fullRange: false },
    });
    expect(String.fromCharCode(...usual)).toContain("nclx");
  });
});
