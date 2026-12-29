import { describe, expect, it } from "vitest";
import { BLOB_FIELDS, blobKept, blobsOf, withoutBlobs } from "../src/blobs.ts";
import { drawElementSchema } from "../src/element.ts";

const PICTURE = "data:image/png;base64,AAAA";
const SOUND = "data:audio/webm;base64,BBBB";

const image = (more: object = {}) => ({ id: "i", type: "image", isDeleted: false, ...more });
const scene = (
  take: string | null,
  more: { sound?: string; isDeleted?: boolean } = {},
): { id: string; type: string; isDeleted: boolean; sound?: string; scene?: object } => ({
  id: "f",
  type: "frame",
  isDeleted: false,
  ...(take === null ? {} : { scene: { voice: { id: take, ms: 1000 } } }),
  ...more,
});

describe("the big-bytes fields", () => {
  it("are fields the element schema knows, each a string", () => {
    // A field listed here and absent from the schema would be stripped at the boundary:
    // sent once, stored never.
    for (const field of BLOB_FIELDS) {
      expect(Object.keys(drawElementSchema.shape), field).toContain(field);
    }
    expect([...BLOB_FIELDS]).toEqual(["dataUrl", "sound"]);
  });

  it("lists what an element carries, and takes them all off", () => {
    const narrated = scene("t1", { sound: SOUND });
    expect(blobsOf(narrated)).toEqual([["sound", SOUND]]);
    expect(blobsOf(image({ dataUrl: PICTURE }))).toEqual([["dataUrl", PICTURE]]);
    expect(blobsOf(scene(null))).toEqual([]);
    const bare = withoutBlobs(narrated);
    expect("sound" in bare).toBe(false);
    expect(bare.scene).toEqual(narrated.scene);
    expect(narrated.sound, "the element handed in is not changed").toBe(SOUND);
    const plain = scene(null);
    expect(withoutBlobs(plain), "nothing to take: the same object").toBe(plain);
  });
});

describe("blobKept: what a copy that arrives without its big bytes keeps", () => {
  it("an image keeps the picture the known copy has", () => {
    expect(blobKept("dataUrl", image(), image({ dataUrl: PICTURE }))).toBe(PICTURE);
    expect(
      blobKept(
        "dataUrl",
        image({ dataUrl: "data:image/png;base64,CCCC" }),
        image({ dataUrl: PICTURE }),
      ),
    ).toBeUndefined();
    expect(
      blobKept("dataUrl", image({ isDeleted: true }), image({ dataUrl: PICTURE })),
    ).toBeUndefined();
    expect(
      blobKept("dataUrl", image(), image({ dataUrl: PICTURE, isDeleted: true })),
    ).toBeUndefined();
    expect(
      blobKept("dataUrl", { ...image(), type: "rectangle" }, image({ dataUrl: PICTURE })),
    ).toBeUndefined();
    expect(blobKept("dataUrl", image(), undefined)).toBeUndefined();
  });

  it("a scene keeps its sound only for the same take", () => {
    const known = scene("t1", { sound: SOUND });
    expect(blobKept("sound", scene("t1"), known)).toBe(SOUND);
    // Recorded again: the new take's sound is still on its way, and the old one is not it.
    expect(blobKept("sound", scene("t2"), known)).toBeUndefined();
    // The voice taken away: nothing is put back under it.
    expect(blobKept("sound", scene(null), known)).toBeUndefined();
    expect(blobKept("sound", scene("t1", { isDeleted: true }), known)).toBeUndefined();
    expect(blobKept("sound", scene("t1"), scene("t1"))).toBeUndefined();
  });
});
