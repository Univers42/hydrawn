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
  // once the page is leaving, and that is when a shared drawing's last edit is written
  // (`e2e/public/lastEdit.spec.ts`).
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

/** Rejects bytes that are not gzip, or are cut short. */
export const decompress = (bytes: Uint8Array): Promise<Uint8Array> =>
  pipe(bytes, new DecompressionStream("gzip"));
