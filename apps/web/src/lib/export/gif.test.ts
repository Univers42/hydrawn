import { describe, expect, it } from "vitest";
import { buildPalette, encodeGif, lzw, newBytes, type GifFrame } from "./gif.ts";

/** A frame of one colour per pixel, row by row. */
function frame(pixels: Array<[number, number, number]>, delayMs = 100): GifFrame {
  const rgba = new Uint8ClampedArray(pixels.length * 4);
  pixels.forEach(([r, g, b], i) => rgba.set([r, g, b, 255], i * 4));
  return { rgba, delayMs };
}

/**
 * A GIF decoder, as small as the test needs and written from the specification rather
 * than from the encoder: the header, the global table, each image's LZW stream, and each
 * graphic control's delay. If the encoder and this agree, they agree with GIF89a.
 */
function decodeGif(bytes: Uint8Array) {
  let at = 0;
  const byte = () => bytes[at++]!;
  const short = () => byte() | (byte() << 8);
  const text = (n: number) => String.fromCharCode(...bytes.subarray(at, (at += n)));

  const signature = text(6);
  const width = short();
  const height = short();
  const packed = byte();
  at += 2;
  const tableSize = packed & 0x80 ? 2 << (packed & 7) : 0;
  const palette = bytes.subarray(at, (at += tableSize * 3));

  const subBlocks = (): Uint8Array => {
    const parts: number[] = [];
    for (let size = byte(); size > 0; size = byte()) {
      for (let i = 0; i < size; i++) parts.push(byte());
    }
    return Uint8Array.from(parts);
  };

  const frames: Array<{ delayMs: number; pixels: Array<[number, number, number]> }> = [];
  let loop: number | null = null;
  let delayMs = 0;
  for (;;) {
    const marker = byte();
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      const label = byte();
      if (label === 0xf9) {
        byte();
        byte();
        delayMs = short() * 10;
        byte();
        byte();
      } else if (label === 0xff) {
        const size = byte();
        const app = text(size);
        const data = subBlocks();
        if (app === "NETSCAPE2.0") loop = data[1]! | (data[2]! << 8);
      } else {
        subBlocks();
      }
      continue;
    }
    if (marker !== 0x2c) throw new Error(`unexpected block 0x${marker.toString(16)} at ${at - 1}`);
    at += 4;
    const w = short();
    const h = short();
    byte();
    const minCodeSize = byte();
    const data = subBlocks();

    const clear = 1 << minCodeSize;
    const end = clear + 1;
    let codeSize = minCodeSize + 1;
    let table: number[][] = [];
    const reset = () => {
      table = Array.from({ length: clear }, (_, i) => [i]);
      table.push([], []);
      codeSize = minCodeSize + 1;
    };
    reset();
    const indices: number[] = [];
    let bits = 0;
    let bitCount = 0;
    let previous: number[] | null = null;
    let i = 0;
    for (;;) {
      while (bitCount < codeSize && i < data.length) {
        bits |= data[i++]! << bitCount;
        bitCount += 8;
      }
      if (bitCount < codeSize) break;
      const code = bits & ((1 << codeSize) - 1);
      bits >>>= codeSize;
      bitCount -= codeSize;
      if (code === clear) {
        reset();
        previous = null;
        continue;
      }
      if (code === end) break;
      let entry: number[];
      if (code < table.length) entry = table[code]!;
      else if (previous) entry = [...previous, previous[0]!];
      else throw new Error("a code before any");
      indices.push(...entry);
      if (previous && table.length < 4096) {
        table.push([...previous, entry[0]!]);
        if (table.length === 1 << codeSize && codeSize < 12) codeSize += 1;
      }
      previous = entry;
    }
    if (indices.length !== w * h) throw new Error(`decoded ${indices.length} of ${w * h} pixels`);
    frames.push({
      delayMs,
      pixels: indices.map(
        (index) =>
          [palette[index * 3]!, palette[index * 3 + 1]!, palette[index * 3 + 2]!] as [
            number,
            number,
            number,
          ],
      ),
    });
  }
  return { signature, width, height, loop, frames };
}

const INK: [number, number, number] = [30, 30, 30];
const PAPER: [number, number, number] = [255, 255, 255];
const BLUE: [number, number, number] = [165, 216, 255];

describe("encodeGif", () => {
  it("writes frames a decoder reads back pixel for pixel, with their timing", () => {
    const first = [PAPER, PAPER, INK, PAPER, BLUE, BLUE];
    const second = [INK, INK, INK, BLUE, PAPER, PAPER];
    const gif = decodeGif(
      encodeGif({ width: 3, height: 2, frames: [frame(first, 80), frame(second, 250)] }),
    );
    expect(gif.signature).toBe("GIF89a");
    expect([gif.width, gif.height]).toEqual([3, 2]);
    expect(gif.loop, "for ever, unless told otherwise").toBe(0);
    expect(gif.frames.map((f) => f.delayMs)).toEqual([80, 250]);
    expect(gif.frames[0]!.pixels).toEqual(first);
    expect(gif.frames[1]!.pixels).toEqual(second);
  });

  it("keeps a flat colour exactly, and repeats as many times as it is told", () => {
    const gif = decodeGif(
      encodeGif({ width: 2, height: 1, frames: [frame([BLUE, BLUE])], loop: 3 }),
    );
    expect(gif.frames[0]!.pixels).toEqual([BLUE, BLUE]);
    expect(gif.loop).toBe(3);
  });

  it("survives a picture long enough to fill the code table and start it again", () => {
    // 128 by 128 of a pattern that never repeats a run: thousands of new codes, past the
    // 4096 a table holds, across every code size from 3 bits to 12.
    const colours: Array<[number, number, number]> = [INK, PAPER, BLUE, [224, 49, 49]];
    let seed = 7;
    const pixels = Array.from({ length: 128 * 128 }, () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return colours[(seed >> 16) % colours.length]!;
    });
    const gif = decodeGif(encodeGif({ width: 128, height: 128, frames: [frame(pixels)] }));
    expect(gif.frames[0]!.pixels).toEqual(pixels);
  });

  it("holds a frame for at least the 20 ms a browser will honour", () => {
    const gif = decodeGif(encodeGif({ width: 1, height: 1, frames: [frame([INK], 1)] }));
    expect(gif.frames[0]!.delayMs).toBe(20);
  });
});

describe("buildPalette", () => {
  it("has a power-of-two table, and sends every pixel to a colour in it", () => {
    const { colors, indexOf } = buildPalette([frame([INK, PAPER, BLUE])]);
    expect(colors.length / 3).toBe(4);
    const index = indexOf[((165 >> 3) << 10) | ((216 >> 3) << 5) | (255 >> 3)]!;
    expect([...colors.subarray(index * 3, index * 3 + 3)]).toEqual(BLUE);
  });

  it("keeps the 256 most used colours of a picture with more, and the rest go to the nearest", () => {
    // 300 distinct colours, the first used a hundred times: it must survive, exactly.
    const many: Array<[number, number, number]> = Array.from({ length: 300 }, (_, i) => [
      (i * 8) % 256,
      (Math.floor(i / 32) * 8) % 256,
      40,
    ]);
    const pixels = [...Array.from({ length: 100 }, () => BLUE), ...many];
    const { colors, indexOf } = buildPalette([frame(pixels)]);
    expect(colors.length / 3).toBe(256);
    const blue = indexOf[((165 >> 3) << 10) | ((216 >> 3) << 5) | (255 >> 3)]!;
    expect([...colors.subarray(blue * 3, blue * 3 + 3)]).toEqual(BLUE);
    // Every bucket that is used has somewhere to go.
    for (const [r, g, b] of many) {
      expect(indexOf[((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)]).toBeLessThan(256);
    }
  });
});

describe("lzw", () => {
  it("ends its stream with an empty sub-block, and never writes one longer than 255", () => {
    const out = newBytes();
    // Noise, which LZW cannot shorten: enough of it to need several sub-blocks.
    let seed = 3;
    const noise = Uint8Array.from({ length: 5000 }, () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return (seed >> 16) & 3;
    });
    lzw(noise, 2, out);
    const bytes = out.done();
    expect(bytes[0], "the minimum code size leads").toBe(2);
    let at = 1;
    let blocks = 0;
    while (bytes[at] !== 0) {
      expect(bytes[at]).toBeLessThanOrEqual(255);
      at += bytes[at]! + 1;
      blocks += 1;
    }
    expect(at).toBe(bytes.length - 1);
    expect(blocks).toBeGreaterThan(1);
  });
});
