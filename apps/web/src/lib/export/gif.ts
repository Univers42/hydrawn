/**
 * A GIF encoder: frames of RGBA pixels in, an animated GIF89a out.
 *
 * Written here rather than installed. The repo holds every dependency for seven days and
 * needs the owner's word for a new one (`docs/reference/conventions.md`), and a GIF is two
 * small, old, fully specified things: a palette and LZW. Both are below, and both are
 * tested against a decoder written from the same specification (`gif.test.ts`) and against
 * the browser's own (`e2e/videoExport.spec.ts`), which is the one that matters.
 *
 * Approximation, stated once: a GIF has 256 colours. A hand-drawn board has few — inks,
 * fills, the paper — but their antialiased edges have many shades, so colours are counted
 * in 15-bit buckets (32 levels a channel) and the 256 most used are kept. An edge can come
 * out a shade off; a flat fill cannot. A board with a photograph on it will band.
 */

/** A GIF's pictures a second: it has no way to say "the same as before". */
export const GIF_RATE = 10;
/** The most a GIF is wide: it is a picture for a chat, and it grows with every pixel. */
export const GIF_WIDTH = 480;

export interface GifFrame {
  /** `width * height * 4` bytes, as `getImageData` gives them. Alpha is ignored. */
  rgba: Uint8ClampedArray | Uint8Array;
  /** How long the frame is shown, in milliseconds. GIF keeps hundredths of a second. */
  delayMs: number;
}

export interface GifInput {
  width: number;
  height: number;
  frames: readonly GifFrame[];
  /** How many times it repeats after the first play: 0 is for ever, the default. */
  loop?: number;
}

const BUCKETS = 1 << 15;

const bucketOf = (r: number, g: number, b: number): number =>
  ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);

/**
 * The colours of a video, counted a frame at a time: `add` each frame, then `palette`.
 * It holds a count and a sum per bucket, never the frames.
 */
export class GifHistogram {
  private readonly count = new Uint32Array(BUCKETS);
  private readonly sum = new Float64Array(BUCKETS * 3);

  add(rgba: Uint8ClampedArray | Uint8Array): void {
    const { count, sum } = this;
    for (let i = 0; i + 3 < rgba.length; i += 4) {
      const bucket = bucketOf(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
      count[bucket]! += 1;
      sum[bucket * 3]! += rgba[i]!;
      sum[bucket * 3 + 1]! += rgba[i + 1]!;
      sum[bucket * 3 + 2]! += rgba[i + 2]!;
    }
  }

  /**
   * The centre colour of each of the most used buckets, at most 256, and the table that
   * sends every bucket to its nearest palette entry.
   */
  palette(): { colors: Uint8Array; indexOf: Uint8Array } {
    const { count, sum } = this;
    const used: number[] = [];
    for (let bucket = 0; bucket < BUCKETS; bucket++) if (count[bucket]! > 0) used.push(bucket);
    used.sort((a, b) => count[b]! - count[a]! || a - b);
    const kept = used.slice(0, 256);

    // A colour table's length is a power of two, at least two.
    let size = 2;
    while (size < kept.length) size *= 2;
    const colors = new Uint8Array(size * 3);
    kept.forEach((bucket, index) => {
      // The mean of what fell in the bucket, so a flat fill keeps its exact colour.
      colors[index * 3] = Math.round(sum[bucket * 3]! / count[bucket]!);
      colors[index * 3 + 1] = Math.round(sum[bucket * 3 + 1]! / count[bucket]!);
      colors[index * 3 + 2] = Math.round(sum[bucket * 3 + 2]! / count[bucket]!);
    });

    const indexOf = new Uint8Array(BUCKETS);
    kept.forEach((bucket, index) => (indexOf[bucket] = index));
    // What did not make the palette goes to its nearest colour in it.
    for (const bucket of used.slice(256)) {
      const r = sum[bucket * 3]! / count[bucket]!;
      const g = sum[bucket * 3 + 1]! / count[bucket]!;
      const b = sum[bucket * 3 + 2]! / count[bucket]!;
      let best = 0;
      let bestDistance = Infinity;
      for (let index = 0; index < kept.length; index++) {
        const dr = r - colors[index * 3]!;
        const dg = g - colors[index * 3 + 1]!;
        const db = b - colors[index * 3 + 2]!;
        const distance = dr * dr + dg * dg + db * db;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
      indexOf[bucket] = best;
    }
    return { colors, indexOf };
  }
}

/** The palette for `frames`, all at once. */
export function buildPalette(frames: readonly GifFrame[]): {
  colors: Uint8Array;
  indexOf: Uint8Array;
} {
  const histogram = new GifHistogram();
  for (const frame of frames) histogram.add(frame.rgba);
  return histogram.palette();
}

/** Bytes, growing as they are written. */
class Bytes {
  private data = new Uint8Array(1 << 16);
  length = 0;

  private room(more: number): void {
    if (this.length + more <= this.data.length) return;
    const grown = new Uint8Array(Math.max(this.data.length * 2, this.length + more));
    grown.set(this.data.subarray(0, this.length));
    this.data = grown;
  }

  byte(value: number): void {
    this.room(1);
    this.data[this.length++] = value & 0xff;
  }

  short(value: number): void {
    this.byte(value);
    this.byte(value >> 8);
  }

  bytes(values: ArrayLike<number>): void {
    this.room(values.length);
    this.data.set(values, this.length);
    this.length += values.length;
  }

  text(value: string): void {
    for (let i = 0; i < value.length; i++) this.byte(value.charCodeAt(i));
  }

  done(): Uint8Array {
    return this.data.slice(0, this.length);
  }
}

/**
 * `indices` as GIF's variable-length LZW, in sub-blocks of at most 255 bytes, ended by an
 * empty one. The code size grows as the table does and the table is cleared when it is
 * full at 4096 codes — the GIF89a specification's Appendix F.
 */
export function lzw(indices: Uint8Array, minCodeSize: number, out: Bytes): void {
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  let codeSize = minCodeSize + 1;
  let next = end + 1;
  let table = new Map<number, number>();

  // Codes are packed low bit first into bytes, and bytes into sub-blocks.
  const block = new Uint8Array(255);
  let blockLength = 0;
  let bits = 0;
  let bitCount = 0;
  const emit = (code: number): void => {
    bits |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      block[blockLength++] = bits & 0xff;
      bits >>>= 8;
      bitCount -= 8;
      if (blockLength === 255) {
        out.byte(255);
        out.bytes(block);
        blockLength = 0;
      }
    }
  };

  out.byte(minCodeSize);
  emit(clear);
  let prefix = indices[0] ?? 0;
  for (let i = 1; i < indices.length; i++) {
    const value = indices[i]!;
    const key = (prefix << 8) | value;
    const known = table.get(key);
    if (known !== undefined) {
      prefix = known;
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(clear);
      table = new Map();
      next = end + 1;
      codeSize = minCodeSize + 1;
    } else {
      // The code about to be given needs another bit: every code from here is wider.
      if (next >= 1 << codeSize) codeSize += 1;
      table.set(key, next++);
    }
    prefix = value;
  }
  if (indices.length > 0) emit(prefix);
  emit(end);
  if (bitCount > 0) block[blockLength++] = bits & 0xff;
  if (blockLength > 0) {
    out.byte(blockLength);
    out.bytes(block.subarray(0, blockLength));
  }
  out.byte(0);
}

/**
 * A GIF written a frame at a time, so a long video is never held in memory as pixels:
 * the palette first, then each frame as it is rendered, then `finish`.
 *
 * The palette has to be known before the first frame is written, and it is made of every
 * frame's colours — so the exporter renders the timeline twice, once into a
 * [`GifHistogram`] and once into this. Playback is deterministic, so the two passes are
 * the same pictures.
 */
export class GifStream {
  private readonly out = new Bytes();
  private readonly indices: Uint8Array;
  private readonly tableBits: number;

  constructor(
    private readonly width: number,
    private readonly height: number,
    private readonly palette: { colors: Uint8Array; indexOf: Uint8Array },
    loop = 0,
  ) {
    this.indices = new Uint8Array(width * height);
    this.tableBits = Math.max(1, Math.log2(palette.colors.length / 3));
    const { out } = this;
    out.text("GIF89a");
    out.short(width);
    out.short(height);
    // A global colour table, eight bits a channel, of 2^tableBits entries.
    out.byte(0x80 | 0x70 | (this.tableBits - 1));
    out.byte(0);
    out.byte(0);
    out.bytes(palette.colors);
    // The Netscape extension is what makes it repeat.
    out.byte(0x21);
    out.byte(0xff);
    out.byte(11);
    out.text("NETSCAPE2.0");
    out.byte(3);
    out.byte(1);
    out.short(loop);
    out.byte(0);
  }

  add(frame: GifFrame): void {
    const { out, indices } = this;
    const { rgba } = frame;
    const { indexOf } = this.palette;
    for (let p = 0, i = 0; p < indices.length; p++, i += 4) {
      indices[p] = indexOf[bucketOf(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!)]!;
    }
    // How long it shows, and that it stays until the next one replaces it.
    out.byte(0x21);
    out.byte(0xf9);
    out.byte(4);
    out.byte(0x04);
    out.short(Math.max(2, Math.round(frame.delayMs / 10)));
    out.byte(0);
    out.byte(0);
    // The whole canvas, every frame.
    out.byte(0x2c);
    out.short(0);
    out.short(0);
    out.short(this.width);
    out.short(this.height);
    out.byte(0);
    lzw(indices, Math.max(2, this.tableBits), out);
  }

  finish(): Uint8Array {
    this.out.byte(0x3b);
    return this.out.done();
  }
}

/** Every frame at once, for a picture short enough to hold. */
export function encodeGif({ width, height, frames, loop = 0 }: GifInput): Uint8Array {
  const stream = new GifStream(width, height, buildPalette(frames), loop);
  for (const frame of frames) stream.add(frame);
  return stream.finish();
}

export type { Bytes };
export const newBytes = (): Bytes => new Bytes();
