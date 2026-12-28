import { IDBFactory as FakeIDBFactory, IDBObjectStore as FakeIDBObjectStore } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  RecordingStoreError,
  idbRecordingStore,
  totalBytes,
  type Recording,
} from "./recordingStore.ts";

const take = (slug: string, id: string, more: Partial<Recording> = {}): Recording => ({
  slug,
  id,
  name: `${id}.webm`,
  mime: "video/webm",
  bytes: 4,
  ms: 2_000,
  createdAt: 1_000,
  blob: new Blob(["data"], { type: "video/webm" }),
  ...more,
});

afterEach(() => vi.restoreAllMocks());

describe("idbRecordingStore", () => {
  it("lists a drawing's recordings newest first, without loading the footage", async () => {
    const store = idbRecordingStore(new FakeIDBFactory());
    await store.add(take("a", "one", { createdAt: 1_000 }));
    await store.add(take("a", "two", { createdAt: 3_000 }));
    await store.add(take("b", "other", { createdAt: 2_000 }));

    const listed = await store.list("a");
    expect(listed.map((recording) => recording.id)).toEqual(["two", "one"]);
    expect(listed[0]).not.toHaveProperty("blob");
    expect(await store.list("nobody")).toEqual([]);
  });

  it("gives the footage back as it was kept", async () => {
    const store = idbRecordingStore(new FakeIDBFactory());
    await store.add(take("a", "one"));
    const blob = await store.blob("a", "one");
    expect(blob?.type).toBe("video/webm");
    expect(await blob?.text()).toBe("data");
    expect(await store.blob("a", "missing")).toBeNull();
  });

  it("removes one, and removes a drawing's all, and no other drawing's", async () => {
    const store = idbRecordingStore(new FakeIDBFactory());
    await store.add(take("a", "one"));
    await store.add(take("a", "two"));
    await store.add(take("b", "other"));

    await store.remove("a", "one");
    expect((await store.list("a")).map((r) => r.id)).toEqual(["two"]);

    await store.removeAll("a");
    expect(await store.list("a")).toEqual([]);
    expect((await store.list("b")).map((r) => r.id)).toEqual(["other"]);
  });

  it("survives a reopening: a second store over the same database reads the first's", async () => {
    const idb = new FakeIDBFactory();
    await idbRecordingStore(idb).add(take("a", "one"));
    expect((await idbRecordingStore(idb).list("a")).map((r) => r.id)).toEqual(["one"]);
  });

  it("says the browser is full, by name, when the quota refuses the write", async () => {
    const store = idbRecordingStore(new FakeIDBFactory());
    await store.list("a");
    vi.spyOn(FakeIDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("no room", "QuotaExceededError");
    });
    const refused = store.add(take("a", "big"));
    await expect(refused).rejects.toBeInstanceOf(RecordingStoreError);
    await expect(refused).rejects.toMatchObject({ reason: "full" });
  });

  it("says it failed, and does not throw at construction, where there is no database", async () => {
    const store = idbRecordingStore(undefined);
    await expect(store.list("a")).rejects.toMatchObject({ reason: "unavailable" });
    await expect(store.add(take("a", "one"))).rejects.toMatchObject({ reason: "unavailable" });
  });
});

describe("totalBytes", () => {
  it("adds up what the list holds", () => {
    expect(totalBytes([])).toBe(0);
    expect(totalBytes([take("a", "one", { bytes: 10 }), take("a", "two", { bytes: 32 })])).toBe(42);
  });
});
