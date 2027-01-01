/**
 * The online copy's scene, made smaller before it is sealed: sealed bytes do not compress,
 * and a scene's JSON repeats most of what it says from one element to the next.
 *
 * The browser's own gzip (`CompressionStream`): no dependency, in every browser the app
 * supports (Chromium and Firefox, Safari from 16.4), and in Node, where the tests run.
 * Pictures are not passed through it: their bytes are compressed already.
 */

async function pipe(bytes: Uint8Array, through: CompressionStream | DecompressionStream) {
  // Not `new Blob([bytes]).stream()`: WebKit loads that from a `blob:` URL, which it refuses
  // once the page is leaving, and that is when a shared drawing's last edit is written.
  // Held by `compress.test.ts` ("reads nothing out of a Blob, either way"): a small drawing's
  // last write no longer comes through here, so `e2e/public/lastEdit.spec.ts` cannot see it.
  const source = new ReadableStream<Uint8Array<ArrayBuffer>>({
    start(controller) {
      // A copy, on an ArrayBuffer of its own whatever view it was handed.
      controller.enqueue(bytes.slice());
      controller.close();
    },
  });
  return new Uint8Array(await new Response(source.pipeThrough(through)).arrayBuffer());
}

export const compress = (bytes: Uint8Array): Promise<Uint8Array> =>
  pipe(bytes, new CompressionStream("gzip"));

/**
 * `compress` of the `blocks` one after the other, with `rest` after each. The browser compresses
 * on the thread that asks (Chromium 154: 250 ms of it for a board of 18 MB, in one task), so a
 * block is done when its write has answered, and the page is free in between.
 */
export async function compressBlocks(
  blocks: Iterable<Uint8Array<ArrayBuffer>>,
  rest: () => Promise<void>,
): Promise<Uint8Array> {
  const gzip = new CompressionStream("gzip");
  const made = new Response(gzip.readable).arrayBuffer();
  const writer = gzip.writable.getWriter();
  const write = async () => {
    for (const block of blocks) {
      await writer.write(block);
      await rest();
    }
    await writer.close();
  };
  const [bytes] = await Promise.all([made, write()]);
  return new Uint8Array(bytes);
}

/** Rejects bytes that are not gzip, or are cut short. */
export const decompress = (bytes: Uint8Array): Promise<Uint8Array> =>
  pipe(bytes, new DecompressionStream("gzip"));

/** The most bytes one block of a gzip holds uncompressed: its length is 16 bits. */
const BLOCK = 0xffff;

/** A gzip's header with nothing to say: no name, no time, no system. */
const HEADER = [0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff];

function crc32(bytes: Uint8Array): number {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
  }
  return ~crc;
}

/**
 * A gzip of `bytes` made at once, and no smaller than they are: for a page that is leaving,
 * which may be gone before `CompressionStream` has answered. `decompress` reads both alike.
 */
export function gzipAsIs(bytes: Uint8Array): Uint8Array {
  const blocks = Math.max(1, Math.ceil(bytes.byteLength / BLOCK));
  const out = new Uint8Array(HEADER.length + 5 * blocks + bytes.byteLength + 8);
  const view = new DataView(out.buffer);
  out.set(HEADER);
  let at = HEADER.length;
  for (let n = 0; n < blocks; n++) {
    const block = bytes.subarray(n * BLOCK, (n + 1) * BLOCK);
    out[at] = n === blocks - 1 ? 1 : 0;
    view.setUint16(at + 1, block.byteLength, true);
    view.setUint16(at + 3, ~block.byteLength, true);
    out.set(block, at + 5);
    at += 5 + block.byteLength;
  }
  view.setInt32(at, crc32(bytes), true);
  view.setUint32(at + 4, bytes.byteLength, true);
  return out;
}
