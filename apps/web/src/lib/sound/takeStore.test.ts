import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import type { VoiceFacts } from "@osionos/draw-engine/types";
import { TakeStoreError, idbTakeStore, takesToPutBack, type KeptTake } from "./takeStore.ts";

const take = (id: string, frameId: string, more: Partial<KeptTake> = {}): KeptTake => ({
  slug: "drawing",
  id,
  frameId,
  sound: `data:audio/webm;base64,${id}`,
  voice: { id, ms: 4200 },
  createdAt: 1,
  ...more,
});

const facts = (frameId: string, id: string, hasSound: boolean): VoiceFacts => ({
  frameId,
  id,
  ms: 4200,
  playedMs: 4200,
  hasSound,
  chars: hasSound ? 100 : 0,
});

describe("idbTakeStore", () => {
  it("keeps one take a scene: a new one replaces the one before", async () => {
    const store = idbTakeStore(new FakeIDBFactory());
    await store.keep(take("t1", "one"));
    await store.keep(take("t2", "two"));
    await store.keep(take("t3", "one"));
    const kept = await store.all("drawing");
    expect(kept.map((each) => each.id).sort((a, b) => a.localeCompare(b))).toEqual(["t2", "t3"]);
    expect(kept.find((each) => each.id === "t3")?.sound).toBe("data:audio/webm;base64,t3");
  });

  it("forgets a scene's take when she takes the voice away, and a drawing's with the drawing", async () => {
    const store = idbTakeStore(new FakeIDBFactory());
    await store.keep(take("t1", "one"));
    await store.keep(take("t2", "two"));
    await store.keep(take("x1", "one", { slug: "other" }));
    await store.forgetScene("drawing", "one");
    expect((await store.all("drawing")).map((each) => each.id)).toEqual(["t2"]);
    await store.removeAll("drawing");
    expect(await store.all("drawing")).toEqual([]);
    expect((await store.all("other")).map((each) => each.id)).toEqual(["x1"]);
  });

  it("says so where the browser has no database", async () => {
    const store = idbTakeStore(undefined);
    await expect(store.keep(take("t1", "one"))).rejects.toBeInstanceOf(TakeStoreError);
  });
});

describe("takesToPutBack", () => {
  it("puts a sound back at once where the scene names the take and has lost its bytes", () => {
    const back = takesToPutBack([take("t1", "one")], [facts("one", "t1", false)]);
    expect(back).toEqual({
      sounds: [{ frameId: "one", id: "t1", sound: "data:audio/webm;base64,t1" }],
      offers: [],
    });
  });

  it("offers a take back where the scene has no voice left, and does nothing by itself", () => {
    const back = takesToPutBack([take("t1", "one")], []);
    expect(back.sounds).toEqual([]);
    expect(back.offers.map((each) => each.id)).toEqual(["t1"]);
  });

  it("keeps the take of a scene that is gone on offer: it can be redone", () => {
    const back = takesToPutBack([take("t9", "gone")], [facts("one", "t1", true)]);
    expect(back.offers.map((each) => each.frameId)).toEqual(["gone"]);
  });

  it("leaves alone a scene that has its sound, and one that names another take", () => {
    const takes = [take("t1", "one"), take("t2", "two")];
    const voices = [facts("one", "t1", true), facts("two", "other", false)];
    expect(takesToPutBack(takes, voices)).toEqual({ sounds: [], offers: [] });
  });
});
