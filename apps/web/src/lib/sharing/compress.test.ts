import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { compress, compressBlocks, decompress, gzipAsIs } from "./compress.ts";

const encoder = new TextEncoder();

/** The gzip of `bytes` read out of a Blob, as `compress` made it until 2026-12-30. */
const outOfABlob = async (bytes: Uint8Array): Promise<Uint8Array> =>
  new Uint8Array(
    await new Response(
      new Blob([bytes.slice()]).stream().pipeThrough(new CompressionStream("gzip")),
    ).arrayBuffer(),
  );

/** Bytes that compress, but not to nothing: a scene's JSON cut to `length`. */
const sceneBytes = (length: number): Uint8Array =>
  encoder
    .encode(
      Array.from({ length: length / 20 + 1 }, (_, i) => `{"id":"e${i}","x":${Math.sin(i)}}`).join(),
    )
    .subarray(0, length);

afterEach(() => vi.restoreAllMocks());

describe("compress", () => {
  it("gives back the bytes it was given", async () => {
    const bytes = encoder.encode(JSON.stringify({ elements: [{ id: "a", text: "héllo" }] }));
    expect(Buffer.from(await decompress(await compress(bytes)))).toEqual(Buffer.from(bytes));
  });

  it("makes a scene smaller: shapes repeat most of what they say", async () => {
    const shape = { type: "rectangle", strokeColor: "#1e1e1e", roughness: 1, opacity: 100 };
    const scene = encoder.encode(
      JSON.stringify({
        elements: Array.from({ length: 500 }, (_, i) => ({ ...shape, id: `e${i}` })),
      }),
    );
    const small = await compress(scene);
    expect(small.byteLength).toBeLessThan(scene.byteLength / 5);
  });

  it("gives back nothing at all, and refuses what it did not compress", async () => {
    expect((await decompress(await compress(new Uint8Array(0)))).byteLength).toBe(0);
    await expect(decompress(encoder.encode("not compressed"))).rejects.toThrow();
  });

  // Either side of the 64 KB a Blob is read by, and a scene of several.
  it.each([0, 1, 65_536, 65_537, 3_000_000])(
    "makes of %i bytes what it made of them out of a Blob, and gives them back",
    async (length) => {
      const bytes = sceneBytes(length);
      expect(bytes.byteLength).toBe(length);
      const small = await compress(bytes);
      expect(Buffer.compare(small, await outOfABlob(bytes))).toBe(0);
      expect(Buffer.compare(await decompress(small), bytes)).toBe(0);
    },
  );

  it("takes a view on part of a buffer for that part, and leaves it as it was", async () => {
    const whole = sceneBytes(3_000).slice();
    const before = whole.slice();
    const small = await compress(whole.subarray(1_000, 2_000));
    expect(Buffer.compare(await decompress(small), before.subarray(1_000, 2_000))).toBe(0);
    expect(Buffer.compare(whole, before)).toBe(0);
  });

  /** WebKit loads a Blob's bytes by a `blob:` URL, and refuses it once the page is leaving. */
  it("reads nothing out of a Blob, either way", async () => {
    vi.spyOn(Blob.prototype, "stream").mockImplementation(() => {
      throw new TypeError("Cannot load blob: due to access control checks.");
    });
    const bytes = sceneBytes(1_000);
    expect(Buffer.compare(await decompress(await compress(bytes)), bytes)).toBe(0);
  });
});

describe("compressBlocks", () => {
  // In blocks of no even length, as a scene's are.
  it.each([0, 1, 65_536, 3_000_000])("makes of %i bytes what `compress` does", async (length) => {
    const bytes = sceneBytes(length);
    const blocks: Uint8Array<ArrayBuffer>[] = [];
    for (let at = 0; at < length; at += 70_001) blocks.push(bytes.slice(at, at + 70_001));
    let rests = 0;
    const made = await compressBlocks(blocks, async () => void (rests += 1));
    expect(Buffer.compare(made, await compress(bytes))).toBe(0);
    expect(rests).toBe(blocks.length);
  });

  it("fails when a block cannot be made", async () => {
    function* broken() {
      yield new Uint8Array(10);
      throw new Error("no such shape");
    }
    await expect(compressBlocks(broken(), async () => undefined)).rejects.toThrow("no such shape");
  });
});

describe("gzipAsIs", () => {
  // Either side of the most one block of it holds, and of the next.
  it.each([0, 1, 65_535, 65_536, 131_071])("is a gzip of %i bytes, at once", async (length) => {
    const bytes = sceneBytes(length);
    const whole = gzipAsIs(bytes);
    expect(whole.byteLength).toBe(length + 18 + 5 * Math.max(1, Math.ceil(length / 65_535)));
    expect(Buffer.compare(await decompress(whole), bytes)).toBe(0);
    expect(Buffer.compare(gunzipSync(whole), bytes), "to another reader").toBe(0);
  });

  it("is refused when a byte of it changed", async () => {
    const whole = gzipAsIs(sceneBytes(1_000));
    whole[500]! ^= 1;
    await expect(decompress(whole)).rejects.toThrow();
  });
});
