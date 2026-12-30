import { describe, expect, it } from "vitest";
import { fillPictures, PictureLedger } from "./pictures.ts";

const PNG = "data:image/png;base64,AAAA";
const JPG = "data:image/jpeg;base64,BBBB";

const image = (id: string, patch: { dataUrl?: string; isDeleted?: boolean; x?: number } = {}) => ({
  id,
  type: "image",
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
  ...patch,
});

describe("PictureLedger", () => {
  it("sends a picture the first time and leaves it off after", () => {
    const ledger = new PictureLedger();
    const first = [image("a", { dataUrl: PNG })];
    expect(ledger.strip(first)).toEqual(first);
    ledger.note(first);

    const moved = [image("a", { dataUrl: PNG, x: 50 })];
    expect(ledger.strip(moved)).toEqual([image("a", { x: 50 })]);
    expect(moved[0]!.dataUrl, "only the copy sent loses it").toBe(PNG);
  });

  it("starts from what the other side loaded", () => {
    const ledger = new PictureLedger();
    ledger.reset([image("a", { dataUrl: PNG })]);
    expect(ledger.strip([image("a", { dataUrl: PNG })])).toEqual([image("a")]);
  });

  it("sends a different picture under the same id", () => {
    const ledger = new PictureLedger();
    ledger.reset([image("a", { dataUrl: PNG })]);
    expect(ledger.strip([image("a", { dataUrl: JPG })])).toEqual([image("a", { dataUrl: JPG })]);
  });

  it("forgets a picture once its image is deleted, so an undo sends it again", () => {
    // The server and the engine drop a tombstone's picture: nothing has it any more.
    const ledger = new PictureLedger();
    ledger.reset([image("a", { dataUrl: PNG })]);
    ledger.note([image("a", { isDeleted: true })]);
    expect(ledger.strip([image("a", { dataUrl: PNG })])).toEqual([image("a", { dataUrl: PNG })]);
  });

  it("keeps what it knew when a copy without the picture goes by", () => {
    const ledger = new PictureLedger();
    ledger.reset([image("a", { dataUrl: PNG })]);
    ledger.note([image("a", { x: 9 })]);
    expect(ledger.strip([image("a", { dataUrl: PNG })])).toEqual([image("a")]);
  });
});

describe("fillPictures", () => {
  const here = new Map([["a", image("a", { dataUrl: PNG })]]);
  const known = (id: string) => here.get(id);

  it("gives an image that came without its picture the one here", () => {
    expect(fillPictures([image("a", { x: 5 })], known)).toEqual([
      image("a", { x: 5, dataUrl: PNG }),
    ]);
  });

  it("leaves a tombstone, an image it does not know, and anything that is not an image", () => {
    const shape = { ...image("a"), type: "rectangle" };
    const elements = [image("a", { isDeleted: true }), image("b"), shape];
    expect(fillPictures(elements, known)).toEqual(elements);
  });
});

const SOUND = "data:audio/webm;base64,CCCC";
const RETAKE = "data:audio/webm;base64,DDDD";

/** A frame as a scene: narrated with take `take`, or silent when it is `null`. */
const scene = (
  id: string,
  take: string | null,
  patch: { sound?: string; isDeleted?: boolean; name?: string } = {},
) => ({
  id,
  type: "frame",
  version: 1,
  versionNonce: 1,
  updated: 0,
  isDeleted: false,
  ...(take === null ? {} : { scene: { voice: { id: take, ms: 4200 } } }),
  ...patch,
});

describe("PictureLedger and a scene's sound", () => {
  it("sends a sound the first time and leaves it off every later edit of the scene", () => {
    const ledger = new PictureLedger();
    const recorded = [scene("s", "t1", { sound: SOUND })];
    expect(ledger.strip(recorded)).toEqual(recorded);
    ledger.note(recorded);

    const renamed = [scene("s", "t1", { sound: SOUND, name: "Opening" })];
    expect(ledger.strip(renamed)).toEqual([scene("s", "t1", { name: "Opening" })]);
    expect(renamed[0]!.sound, "only the copy sent loses it").toBe(SOUND);
  });

  it("sends a new take's sound", () => {
    const ledger = new PictureLedger();
    ledger.reset([scene("s", "t1", { sound: SOUND })]);
    const again = [scene("s", "t2", { sound: RETAKE })];
    expect(ledger.strip(again)).toEqual(again);
  });

  it("forgets a sound once the voice is taken away, so an undo sends it again", () => {
    // The other side drops the sound of a scene that names no take: nothing has it.
    const ledger = new PictureLedger();
    ledger.reset([scene("s", "t1", { sound: SOUND })]);
    ledger.note([scene("s", null)]);
    const undone = [scene("s", "t1", { sound: SOUND })];
    expect(ledger.strip(undone)).toEqual(undone);
  });

  it("forgets a sound once another take was named without its bytes", () => {
    // The bytes of the second take went another way; the other side no longer keeps the
    // first take's, so going back to the first take sends them again.
    const ledger = new PictureLedger();
    ledger.reset([scene("s", "t1", { sound: SOUND })]);
    ledger.note([scene("s", "t2")]);
    const back = [scene("s", "t1", { sound: SOUND })];
    expect(ledger.strip(back)).toEqual(back);
  });

  it("keeps what it knew when the same take goes by without its sound", () => {
    const ledger = new PictureLedger();
    ledger.reset([scene("s", "t1", { sound: SOUND })]);
    ledger.note([scene("s", "t1", { name: "Opening" })]);
    expect(ledger.strip([scene("s", "t1", { sound: SOUND })])).toEqual([scene("s", "t1")]);
  });

  it("sends the same file brought in twice with its bytes: the other side keeps one take's", () => {
    // The second time it is another take, and a copy that names a take the other side has
    // no sound of is left with none (`blobKept`) — the same bytes or not.
    const ledger = new PictureLedger();
    ledger.reset([scene("s", "t1", { sound: SOUND })]);
    const again = [scene("s", "t2", { sound: SOUND })];
    expect(ledger.strip(again)).toEqual(again);
  });

  it("knows a picture and a sound apart on the same board", () => {
    const ledger = new PictureLedger();
    ledger.reset([image("a", { dataUrl: PNG }), scene("s", "t1", { sound: SOUND })]);
    expect(
      ledger.strip([image("a", { dataUrl: PNG, x: 4 }), scene("s", "t1", { sound: SOUND })]),
    ).toEqual([image("a", { x: 4 }), scene("s", "t1")]);
  });
});

describe("fillPictures and a scene's sound", () => {
  const here = new Map([["s", scene("s", "t1", { sound: SOUND })]]);
  const known = (id: string) => here.get(id);

  it("gives a scene that came without its sound the one here, for the same take", () => {
    expect(fillPictures([scene("s", "t1", { name: "Opening" })], known)).toEqual([
      scene("s", "t1", { name: "Opening", sound: SOUND }),
    ]);
  });

  it("gives a new take, a silent scene and a tombstone nothing", () => {
    const elements = [scene("s", "t2"), scene("s", null), scene("s", "t1", { isDeleted: true })];
    expect(fillPictures(elements, known)).toEqual(elements);
  });
});
