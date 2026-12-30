import { describe, expect, it } from "vitest";
import { ebmlSize, muxWebm, type WebmFrame } from "./webm.ts";

/** One EBML element as read back: its id as hex, and its body. */
interface Read {
  id: string;
  body: Uint8Array;
  /** Where the element began in what was read. */
  at: number;
}

/**
 * An EBML reader, as small as the test needs and written from the Matroska layout rather
 * than from the muxer: an id whose first byte says how long it is, a length likewise, a
 * body. If the muxer and this agree, the file is the tree it claims to be.
 */
function read(bytes: Uint8Array): Read[] {
  const out: Read[] = [];
  let at = 0;
  const lengthOf = (first: number): number => {
    for (let n = 1; n <= 8; n++) if (first & (1 << (8 - n))) return n;
    throw new Error(`no length marker in 0x${first.toString(16)}`);
  };
  while (at < bytes.length) {
    const start = at;
    const idLength = lengthOf(bytes[at]!);
    const id = [...bytes.subarray(at, at + idLength)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    at += idLength;
    const sizeLength = lengthOf(bytes[at]!);
    let size = bytes[at]! & ((1 << (8 - sizeLength)) - 1);
    for (let i = 1; i < sizeLength; i++) size = size * 256 + bytes[at + i]!;
    at += sizeLength;
    if (at + size > bytes.length) throw new Error(`element ${id} runs past the end`);
    out.push({ id, body: bytes.subarray(at, at + size), at: start });
    at += size;
  }
  return out;
}

const find = (elements: Read[], id: string): Read => {
  const found = elements.find((element) => element.id === id);
  if (!found) throw new Error(`no element ${id}`);
  return found;
};
const all = (elements: Read[], id: string): Read[] => elements.filter((e) => e.id === id);
const uint = (body: Uint8Array): number => body.reduce((value, byte) => value * 256 + byte, 0);
const text = (body: Uint8Array): string => String.fromCharCode(...body);

const frame = (timestampMs: number, key: boolean, fill: number, size = 5): WebmFrame => ({
  data: new Uint8Array(size).fill(fill),
  timestampMs,
  key,
});

const FRAMES: WebmFrame[] = [
  frame(0, true, 1),
  frame(33, false, 2),
  frame(67, false, 3),
  frame(100, true, 4),
  frame(133, false, 5),
];

describe("muxWebm", () => {
  const file = muxWebm({
    width: 640,
    height: 360,
    codec: "V_VP9",
    frames: FRAMES,
    durationMs: 167,
  });
  const top = read(file);
  const segment = read(find(top, "18538067").body);

  it("is one header saying it is WebM, and one segment that fills the rest of the file", () => {
    expect(top.map((element) => element.id)).toEqual(["1a45dfa3", "18538067"]);
    const header = read(top[0]!.body);
    expect(text(find(header, "4282").body)).toBe("webm");
    expect(top[1]!.body.length + (top[1]!.body.byteOffset - file.byteOffset)).toBe(file.length);
  });

  it("says how long it is, in milliseconds, so a player can show it and seek in it", () => {
    const info = read(find(segment, "1549a966").body);
    expect(uint(find(info, "2ad7b1").body), "one unit is a millisecond").toBe(1_000_000);
    const duration = find(info, "4489").body;
    expect(new DataView(duration.buffer, duration.byteOffset, 8).getFloat64(0)).toBe(167);
  });

  it("has one video track of the codec and the size it was given", () => {
    const entries = all(read(find(segment, "1654ae6b").body), "ae");
    expect(entries).toHaveLength(1);
    const track = read(entries[0]!.body);
    expect(text(find(track, "86").body)).toBe("V_VP9");
    expect(uint(find(track, "83").body), "1 is video").toBe(1);
    const video = read(find(track, "e0").body);
    expect(uint(find(video, "b0").body)).toBe(640);
    expect(uint(find(video, "ba").body)).toBe(360);
  });

  it("starts a cluster on each key frame, and times every frame from its cluster", () => {
    const made = all(segment, "1f43b675").map((cluster) => read(cluster.body));
    expect(made.map((cluster) => uint(find(cluster, "e7").body))).toEqual([0, 100]);
    const blocks = made.map((cluster) =>
      all(cluster, "a3").map(({ body }) => ({
        track: body[0],
        relative: new DataView(body.buffer, body.byteOffset + 1, 2).getInt16(0),
        key: (body[3]! & 0x80) !== 0,
        data: [...body.subarray(4)],
      })),
    );
    expect(blocks[0]!.map((b) => b.relative)).toEqual([0, 33, 67]);
    expect(blocks[1]!.map((b) => b.relative)).toEqual([0, 33]);
    expect(blocks.flat().map((b) => b.key)).toEqual([true, false, false, true, false]);
    expect(blocks.flat().every((b) => b.track === 0x81)).toBe(true);
    expect(blocks[1]![1]!.data, "the frame's bytes, untouched").toEqual([5, 5, 5, 5, 5]);
  });

  it("ends with a cue for each cluster that points at where the cluster really is", () => {
    expect(segment.at(-1)!.id, "after the clusters, so it moves none of them").toBe("1c53bb6b");
    const points = all(read(find(segment, "1c53bb6b").body), "bb").map((point) => {
      const inside = read(point.body);
      const where = read(find(inside, "b7").body);
      return { time: uint(find(inside, "b3").body), position: uint(find(where, "f1").body) };
    });
    const clusters = all(segment, "1f43b675");
    expect(points.map((point) => point.time)).toEqual([0, 100]);
    // A position is counted from the first byte of the segment's body.
    expect(points.map((point) => point.position)).toEqual(clusters.map((cluster) => cluster.at));
  });

  it("breaks a cluster before a frame is too late to be timed from it", () => {
    // One key frame and then a minute of others: no relative time may pass 32,767.
    const long = [
      frame(0, true, 1),
      ...Array.from({ length: 60 }, (_, i) => frame((i + 1) * 1000, false, 2)),
    ];
    const made = all(
      read(
        find(
          read(muxWebm({ width: 2, height: 2, codec: "V_VP8", frames: long, durationMs: 61_000 })),
          "18538067",
        ).body,
      ),
      "1f43b675",
    );
    expect(made.length).toBeGreaterThan(1);
    for (const cluster of made) {
      for (const { body } of all(read(cluster.body), "a3")) {
        const relative = new DataView(body.buffer, body.byteOffset + 1, 2).getInt16(0);
        expect(relative).toBeGreaterThanOrEqual(0);
        expect(relative).toBeLessThan(30_000);
      }
    }
  });

  it("is still a file with nothing in it but a header and an empty segment", () => {
    const empty = read(muxWebm({ width: 2, height: 2, codec: "V_VP9", frames: [], durationMs: 0 }));
    const inside = read(find(empty, "18538067").body);
    expect(inside.map((element) => element.id)).toEqual(["1549a966", "1654ae6b"]);
  });
});

describe("muxWebm with sound", () => {
  /** Pictures at 25 a second, a key one every ten, and packets of 20 ms under them. */
  const pictures = Array.from({ length: 50 }, (_, i) => frame(i * 40, i % 10 === 0, 1));
  const packets = Array.from({ length: 101 }, (_, i) => ({
    data: new Uint8Array(3).fill(i),
    samples: 960,
  }));
  const head = new TextEncoder().encode("OpusHead-and-the-rest");
  const file = muxWebm({
    width: 640,
    height: 360,
    codec: "V_VP9",
    frames: pictures,
    durationMs: 2000,
    fps: 25,
    sound: { head, channels: 2, sampleRate: 48_000, lead: 312, packets },
  });
  const segment = read(find(read(file), "18538067").body);
  const tracks = all(read(find(segment, "1654ae6b").body), "ae").map((entry) => read(entry.body));

  it("has a second track that says it is Opus, and how much of it is the encoder's own", () => {
    expect(tracks).toHaveLength(2);
    const [video, audio] = tracks;
    expect(uint(find(video!, "23e383").body), "a picture's length, in billionths").toBe(40_000_000);
    expect(text(find(audio!, "86").body)).toBe("A_OPUS");
    expect(uint(find(audio!, "83").body), "2 is audio").toBe(2);
    expect(find(audio!, "63a2").body, "the encoder's header, untouched").toEqual(head);
    expect(uint(find(audio!, "56aa").body), "312 samples of 48,000").toBe(6_500_000);
    expect(uint(find(audio!, "56bb").body)).toBe(80_000_000);
    const inside = read(find(audio!, "e1").body);
    expect(uint(find(inside, "9f").body)).toBe(2);
    expect(find(read(read(file)[0]!.body), "4287").body, "a version that knows Opus").toEqual(
      Uint8Array.of(4),
    );
  });

  it("lays both tracks in the order they are played, every packet at its own time", () => {
    const blocks = all(segment, "1f43b675").flatMap((cluster) => {
      const inside = read(cluster.body);
      const start = uint(find(inside, "e7").body);
      return all(inside, "a3").map(({ body }) => ({
        track: body[0]! & 0x7f,
        ms: start + new DataView(body.buffer, body.byteOffset + 1, 2).getInt16(0),
        first: body[4],
      }));
    });
    const times = blocks.map((block) => block.ms);
    expect(times, "never back in time").toEqual([...times].sort((a, b) => a - b));
    const heard = blocks.filter((block) => block.track === 2);
    expect(heard.map((block) => block.ms)).toEqual(packets.map((_, i) => i * 20));
    expect(heard.map((block) => block.first)).toEqual(packets.map((_, i) => i));
    expect(blocks.filter((block) => block.track === 1)).toHaveLength(50);
  });

  it("begins every cluster with a key picture, so a seek has its sound from there", () => {
    for (const cluster of all(segment, "1f43b675")) {
      const first = all(read(cluster.body), "a3")[0]!.body;
      expect([first[0]! & 0x7f, first[3]! & 0x80]).toEqual([1, 0x80]);
    }
  });
});

describe("ebmlSize", () => {
  it("writes a length in the fewest bytes, the first marked with how many", () => {
    expect(ebmlSize(0)).toEqual([0x80]);
    expect(ebmlSize(126)).toEqual([0x80 | 126]);
    // 127 in one byte is all ones, which means "unknown": it takes two.
    expect(ebmlSize(127)).toEqual([0x40, 127]);
    expect(ebmlSize(16_382)).toEqual([0x40 | 0x3f, 0xfe]);
    expect(ebmlSize(16_383)).toEqual([0x20, 0x3f, 0xff]);
    expect(ebmlSize(5_000_000)).toHaveLength(4);
  });
});
