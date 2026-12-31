import { IDBFactory as FakeIDBFactory, IDBObjectStore as FakeIDBObjectStore } from "fake-indexeddb";
import { afterEach, describe, expect, it, vi } from "vitest";
import { slugDb } from "../idb/slugDb.ts";
import { idbLibraryStore, type LibraryItem } from "./libraryStore.ts";

const thing = (id: string, more: Partial<LibraryItem> = {}): LibraryItem => ({
  id,
  created: 1_000,
  item: `{"elements":"${id}"}`,
  picture: new Blob(["png"], { type: "image/png" }),
  ...more,
});

afterEach(() => vi.restoreAllMocks());

describe("idbLibraryStore", () => {
  it("lists the newest first, and without what each is made of", async () => {
    const store = idbLibraryStore(new FakeIDBFactory());
    await store.add(thing("a", { created: 2_000 }));
    await store.add(thing("z", { created: 3_000 }));
    await store.add(thing("d"));
    await store.add(thing("c"));

    const listed = await store.list();
    expect(listed.map((entry) => entry.id)).toEqual(["z", "a", "c", "d"]);
    expect(listed[0]).not.toHaveProperty("item");
    expect(await listed[0]?.picture?.text()).toBe("png");
  });

  it("gives back what an item is made of, as it was kept", async () => {
    const store = idbLibraryStore(new FakeIDBFactory());
    await store.add(thing("a", { item: "é\u{1F600}" }));
    expect(await store.item("a")).toBe("é\u{1F600}");
    expect(await store.item("gone")).toBeNull();
  });

  it("keeps what two tabs add at once, and is the same library after a reopening", async () => {
    const idb = new FakeIDBFactory();
    const [one, other] = [idbLibraryStore(idb), idbLibraryStore(idb)];
    expect([await one.list(), await other.list()]).toEqual([[], []]);
    await Promise.all([one.add(thing("mine")), other.add(thing("theirs"))]);
    expect((await idbLibraryStore(idb).list()).map((entry) => entry.id)).toEqual([
      "mine",
      "theirs",
    ]);
  });

  it("lists a row that holds no item and no picture, and gives nothing for it", async () => {
    const idb = new FakeIDBFactory();
    await slugDb(idb, { name: "hydrawn-library", store: "items" }).put([
      { slug: "library", id: "broken", created: 1, picture: "no" } as never,
    ]);
    const store = idbLibraryStore(idb);
    expect(await store.list()).toEqual([{ id: "broken", created: 1, picture: null }]);
    expect(await store.item("broken")).toBeNull();
  });

  it("says the browser is full, or has no database", async () => {
    const store = idbLibraryStore(new FakeIDBFactory());
    vi.spyOn(FakeIDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("no room", "QuotaExceededError");
    });
    await expect(store.add(thing("a"))).rejects.toMatchObject({ reason: "full" });
    await expect(idbLibraryStore(undefined).list()).rejects.toMatchObject({
      reason: "unavailable",
    });
  });
});
