import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";
import { describe, expect, it } from "vitest";
import { slugDb } from "../idb/slugDb.ts";
import { AUTHOR_KEY, chatAuthor, forgetKeptChats } from "./leftovers.ts";

function memory(seed: Record<string, string> = {}) {
  const map = new Map(Object.entries(seed));
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
    map,
  };
}

const names = async (idb: IDBFactory) => (await idb.databases()).map(({ name }) => name);

describe("forgetKeptChats", () => {
  it("deletes what an earlier version kept, every drawing's, and nothing else", async () => {
    const idb = new FakeIDBFactory();
    // As that version wrote it, and with its connection still open, as an older tab's is.
    const kept = slugDb(idb, { name: "hydrawn-chat", store: "messages" });
    await kept.put([{ slug: "a", id: "1" }]);
    await slugDb(idb, { name: "hydrawn-voices", store: "takes" }).put([{ slug: "a", id: "1" }]);
    const local = memory({ [AUTHOR_KEY]: "older", other: "stays" });

    await forgetKeptChats(idb, local);
    expect(await names(idb)).toEqual(["hydrawn-voices"]);
    expect([...local.map.keys()]).toEqual(["other"]);
  });

  it("is quiet where there was nothing, no database, or a store that refuses", async () => {
    const idb = new FakeIDBFactory();
    await forgetKeptChats(idb, memory());
    expect(await names(idb)).toEqual([]);
    await forgetKeptChats(undefined, null);
    const refusing = {
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    const failing = {
      deleteDatabase: () => {
        throw new Error("blocked");
      },
    } as unknown as IDBFactory;
    await forgetKeptChats(failing, refusing);
  });
});

describe("chatAuthor", () => {
  it("is made once a tab, so her messages are still hers after a reload", () => {
    const tab = memory();
    expect(chatAuthor(tab, () => "made-1")).toBe("made-1");
    expect(chatAuthor(tab, () => "made-2")).toBe("made-1");
  });

  it("is the page's own where the browser keeps nothing", () => {
    expect(chatAuthor(null, () => "page-only")).toBe("page-only");
    const refusing = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {},
    };
    expect(chatAuthor(refusing, () => "page-only")).toBe("page-only");
  });
});
