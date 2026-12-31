import type { SelectionItem } from "@osionos/draw-engine/types";
import { IDBFactory as FakeIDBFactory } from "fake-indexeddb";
import { describe, expect, it, vi } from "vitest";
import { SlugDbError } from "../idb/slugDb.ts";
import { idbLibraryStore, type LibraryStore } from "./libraryStore.ts";
import { LibrarySession, type LibraryDeps, type LibraryState } from "./session.ts";
import { LIBRARY_WORDS_EN, LIBRARY_WORDS_FR } from "./words.ts";

const png = (text = "png"): Blob => new Blob([text], { type: "image/png" });

/** A session over a real store, with an engine that takes what the test says it does. */
function library(over: Partial<LibraryDeps> = {}, idb = new FakeIDBFactory()) {
  const said: string[] = [];
  const placed: string[] = [];
  const states: LibraryState[] = [];
  const selection: { now: SelectionItem | null } = { now: { item: "puppet" } };
  let ids = 0;
  const deps: LibraryDeps = {
    store: idbLibraryStore(idb),
    take: () => selection.now,
    selected: () => JSON.stringify(selection.now),
    letGo: () => (selection.now = null),
    place: (items) => (items.includes("junk") ? false : (placed.push(...items), true)),
    picture: (item) => (item === "junk" ? "unreadable" : Promise.resolve(png(item))),
    busy: () => false,
    pause: () => Promise.resolve(),
    persist: vi.fn(),
    now: () => 1_000,
    newId: () => `item-${++ids}`,
    say: (text) => said.push(text),
    onChange: (state) => states.push(state),
    ...over,
  };
  const session = new LibrarySession(deps);
  const ids_ = (): string[] => session.current.items.map((item) => item.id);
  return { session, deps, said, placed, states, selection, ids: ids_, idb };
}

const refusing = (reason: SlugDbError["reason"], idb = new FakeIDBFactory()): LibraryStore => ({
  ...idbLibraryStore(idb),
  add: () => Promise.reject(new SlugDbError(reason, "no")),
});

describe("adding", () => {
  it("says so, and shows the item first with its picture", async () => {
    const { session, said, ids, selection, deps } = library();
    await session.setShown(true);
    expect(await session.add()).toBe(true);
    selection.now = { item: "tree" };
    // The same millisecond: the last one added is still the first.
    expect(await session.add()).toBe(true);

    expect(said).toEqual(["Added to library", "Added to library"]);
    expect(ids()).toEqual(["item-2", "item-1"]);
    expect(await session.current.items[0]?.picture?.text()).toBe("tree");
    expect((await deps.store.list()).map((item) => item.id)).toEqual(["item-2", "item-1"]);
    expect(await deps.store.item("item-1")).toBe("puppet");
  });

  it("lets go of what the tile added, and of nothing selected since", async () => {
    const { session, selection } = library();
    await session.add();
    expect(selection.now).toEqual({ item: "puppet" });
    const adding = session.add({ letGo: true });
    selection.now = { item: "tree" };
    await adding;
    expect(selection.now).toEqual({ item: "tree" });
    await session.add({ letGo: true });
    expect(selection.now).toBeNull();
  });

  it("asks once for the browser to keep this site's data", async () => {
    const { session, deps } = library();
    await session.add();
    await session.add();
    expect(deps.persist).toHaveBeenCalledTimes(1);
  });

  it("refuses an embed and an empty selection, with the reason, and keeps nothing", async () => {
    const { session, said, selection, deps } = library();
    selection.now = { refused: "embed" };
    expect(await session.add()).toBe(false);
    selection.now = null;
    expect(await session.add()).toBe(false);
    expect(said).toEqual([
      "Embeddable elements cannot be added to the library.",
      "Nothing selected can be added to the library.",
    ]);
    expect(await deps.store.list()).toEqual([]);
    expect(deps.persist).not.toHaveBeenCalled();
  });

  it("does not show as added what the browser did not keep", async () => {
    for (const [reason, sentence] of [
      ["full", LIBRARY_WORDS_EN.full],
      ["unavailable", LIBRARY_WORDS_EN.unavailable],
      ["failed", LIBRARY_WORDS_EN.notKept],
    ] as const) {
      const { session, said, ids } = library({ store: refusing(reason) });
      await session.setShown(true);
      expect(await session.add()).toBe(false);
      expect(said).toEqual([sentence]);
      expect(ids()).toEqual([]);
    }
  });

  it("asks again for a picture that is not ready, and does without one that never is", async () => {
    let asked = 0;
    const late = library({
      picture: () => (++asked < 3 ? null : Promise.resolve(png("late"))),
    });
    await late.session.add();
    expect(await (await late.deps.store.list())[0]?.picture?.text()).toBe("late");

    const never = library({ picture: () => null });
    expect(await never.session.add()).toBe(true);
    expect((await never.deps.store.list())[0]?.picture).toBeNull();
  });
});

describe("adding to a library that has not been read", () => {
  it("shows no list of one: the reading will have it, with all the others", async () => {
    const { session, deps, ids } = library();
    await deps.store.add({ id: "old", created: 1, item: "old", picture: png() });
    expect(await session.add()).toBe(true);
    expect(session.current).toMatchObject({ status: "loading", items: [] });
    await session.setShown(true);
    expect(ids()).toEqual(["item-1", "old"]);
  });

  it("reads again when it could not be read before", async () => {
    const idb = new FakeIDBFactory();
    const store = idbLibraryStore(idb);
    await store.add({ id: "old", created: 1, item: "old", picture: png() });
    const list = vi.fn(store.list).mockRejectedValueOnce(new SlugDbError("failed", "no"));
    const { session, ids } = library({ store: { ...store, list } }, idb);
    await session.setShown(true);
    expect(session.current.status).toBe("failed");
    expect(await session.add()).toBe(true);
    expect(session.current).toMatchObject({ status: "ready", reason: null });
    expect(ids()).toEqual(["item-1", "old"]);
  });
});

describe("while a show runs", () => {
  it("pictures nothing, and makes the pictures once it is over", async () => {
    let busy = true;
    const picture = vi.fn(() => Promise.resolve(png()));
    const { session } = library({ busy: () => busy, picture });
    await session.setShown(true);
    expect(await session.add()).toBe(true);
    await session.refresh();
    expect(picture).not.toHaveBeenCalled();
    expect(session.current.items[0]?.picture).toBeNull();

    busy = false;
    await session.free();
    expect(await session.current.items[0]?.picture?.text()).toBe("png");
  });

  it("stops between two tries when one starts", async () => {
    let busy = false;
    const picture = vi.fn(() => null);
    const { session } = library({
      busy: () => busy,
      picture,
      pause: () => {
        busy = true;
        return Promise.resolve();
      },
    });
    await session.add();
    expect(picture).toHaveBeenCalledTimes(1);
  });
});

describe("the section", () => {
  it("reads nothing before it is on screen, and is loading until it has read", async () => {
    const idb = new FakeIDBFactory();
    const store = idbLibraryStore(idb);
    const list = vi.fn(store.list);
    const { session } = library({ store: { ...store, list } }, idb);
    await session.lookedAt();
    expect(list).not.toHaveBeenCalled();
    expect(session.current.status).toBe("loading");
    await session.setShown(true);
    expect(session.current.status).toBe("ready");
  });

  it("says why it could not read, and reads again when asked", async () => {
    const idb = new FakeIDBFactory();
    const store = idbLibraryStore(idb);
    const list = vi
      .fn(store.list)
      .mockRejectedValueOnce(new SlugDbError("unavailable", "none"))
      .mockRejectedValueOnce(new SlugDbError("failed", "no"));
    const { session } = library({ store: { ...store, list } }, idb);
    await session.setShown(true);
    expect(session.current).toMatchObject({
      status: "failed",
      reason: LIBRARY_WORDS_EN.unavailable,
    });
    await session.refresh();
    expect(session.current.reason).toBe(LIBRARY_WORDS_EN.notRead);
    await session.refresh();
    expect(session.current).toMatchObject({ status: "ready", reason: null });
  });

  it("has what another tab added once this one is looked at again", async () => {
    const mine = library();
    await mine.session.setShown(true);
    const theirs = library({ newId: () => "theirs" }, mine.idb);
    await theirs.session.add();
    expect(mine.ids()).toEqual([]);
    await mine.session.lookedAt();
    expect(mine.ids()).toEqual(["theirs"]);
  });

  it("makes the pictures that are missing, once each, and writes none of them back", async () => {
    const idb = new FakeIDBFactory();
    const store = idbLibraryStore(idb);
    await store.add({ id: "bare", created: 2, item: "bare", picture: null });
    await store.add({ id: "never", created: 1, item: "never", picture: null });
    const picture = vi.fn((item: string) => Promise.resolve(item === "never" ? null : png(item)));
    const { session } = library({ picture }, idb);
    await session.setShown(true);
    await session.refresh();
    expect(picture.mock.calls).toEqual([["bare"], ["never"]]);
    expect(await session.current.items[0]?.picture?.text()).toBe("bare");
    expect((await store.list()).map((item) => item.picture)).toEqual([null, null]);
  });
});

describe("the pictures that are missing", () => {
  /** Two items kept without a picture, `one` first, and an engine whose pictures wait. */
  async function waiting(over: Partial<LibraryDeps> = {}) {
    const idb = new FakeIDBFactory();
    const store = idbLibraryStore(idb);
    await store.add({ id: "one", created: 2, item: "one", picture: null });
    await store.add({ id: "two", created: 1, item: "two", picture: null });
    const ready: (() => void)[] = [];
    const picture = vi.fn(
      (item: string) => new Promise<Blob>((done) => ready.push(() => done(png(item)))),
    );
    const kept = library({ store, picture, ...over }, idb);
    return { ...kept, picture, ready };
  }

  it("are not gone on with once the section is folded", async () => {
    const { session, picture, ready } = await waiting();
    const looking = session.setShown(true);
    await vi.waitFor(() => expect(picture).toHaveBeenCalledTimes(1));
    await session.setShown(false);
    ready[0]?.();
    await looking;
    expect(picture.mock.calls).toEqual([["one"]]);
  });

  it("are made one at a time, however often the tab is looked at meanwhile", async () => {
    const { session, picture, ready } = await waiting();
    const looking = session.setShown(true);
    await vi.waitFor(() => expect(picture).toHaveBeenCalledTimes(1));
    // Not waited for: a second round would not end before its picture does.
    void session.lookedAt();
    await new Promise((later) => setTimeout(later, 30));
    expect(picture).toHaveBeenCalledTimes(1);
    ready[0]?.();
    await vi.waitFor(() => expect(picture).toHaveBeenCalledTimes(2));
    ready[1]?.();
    await looking;
    expect(picture.mock.calls).toEqual([["one"], ["two"]]);
  });

  it("are not the item's fault when it is the store that fails", async () => {
    const { session, deps } = await waiting();
    deps.store.item = () => Promise.reject(new SlugDbError("failed", "no"));
    await session.setShown(true);
    expect(session.current.items.map((item) => item.unreadable)).toEqual([false, false]);
  });
});

describe("inserting", () => {
  it("puts what was kept on the board", async () => {
    const { session, placed, said } = library();
    await session.add();
    said.length = 0;
    expect(await session.insert("item-1")).toBe(true);
    expect(placed).toEqual(["puppet"]);
    expect(said).toEqual([]);
  });

  it("says that an item cannot be read, marks it, and leaves the others", async () => {
    const idb = new FakeIDBFactory();
    const store = idbLibraryStore(idb);
    await store.add({ id: "bad", created: 2, item: "junk", picture: png() });
    await store.add({ id: "good", created: 1, item: "tree", picture: png() });
    const { session, placed, said } = library({}, idb);
    await session.setShown(true);
    expect(session.current.items.map((item) => item.unreadable)).toEqual([false, false]);
    expect(await session.insert("bad")).toBe(false);
    expect(said).toEqual([LIBRARY_WORDS_EN.cannotInsert]);
    expect(session.current.items.map((item) => item.unreadable)).toEqual([true, false]);
    expect(await session.insert("good")).toBe(true);
    expect(placed).toEqual(["tree"]);
  });

  it("says that an item is gone when another tab took it away", async () => {
    const { session, said, ids, deps } = library();
    await session.setShown(true);
    await session.add();
    deps.store.item = () => Promise.resolve(null);
    deps.store.list = () => Promise.resolve([]);
    expect(await session.insert("item-1")).toBe(false);
    expect(said.at(-1)).toBe(LIBRARY_WORDS_EN.gone);
    expect(ids()).toEqual([]);
  });
});

describe("several at once", () => {
  /** Three items kept and listed, the newest first: `item-3`, `item-2`, `item-1`. */
  async function three(names = ["one", "two", "three"]) {
    const kept = library();
    await kept.session.setShown(true);
    for (const item of names) {
      kept.selection.now = { item };
      await kept.session.add();
    }
    kept.said.length = 0;
    return kept;
  }

  it("puts in all the chosen ones, in the library's order, and another by itself", async () => {
    const { session, placed } = await three();
    session.choose("item-1");
    session.choose("item-3");
    expect(session.current.chosen).toEqual(["item-3", "item-1"]);
    await session.insert("item-1");
    expect(placed.splice(0)).toEqual(["three", "one"]);
    await session.insert("item-2");
    expect(placed).toEqual(["two"]);
    expect(session.current.chosen, "they stay chosen").toEqual(["item-3", "item-1"]);
    session.letChoiceGo();
    expect(session.current.chosen).toEqual([]);
  });

  it("puts in none of them when one cannot be read, and marks that one", async () => {
    const { session, placed, said } = await three(["one", "junk", "three"]);
    session.choose("item-3");
    session.choose("item-1", true);
    expect(session.current.chosen).toEqual(["item-3", "item-2", "item-1"]);
    expect(await session.insert("item-3")).toBe(false);
    expect(placed).toEqual([]);
    expect(said).toEqual([LIBRARY_WORDS_EN.cannotInsertAll]);
    expect(session.current.items.map((item) => item.unreadable)).toEqual([false, true, false]);
  });

  it("asks for no picture, to tell which it is, while a show runs", async () => {
    let busy = false;
    const picture = vi.fn(() => Promise.resolve(png()));
    const { session, said, deps } = library({ busy: () => busy, picture, place: () => false });
    await deps.store.add({ id: "one", created: 1, item: "one", picture: png() });
    await deps.store.add({ id: "two", created: 2, item: "junk", picture: png() });
    await session.setShown(true);
    session.choose("one");
    session.choose("two");
    busy = true;
    expect(await session.insert("one")).toBe(false);
    expect(said).toEqual([LIBRARY_WORDS_EN.cannotInsertAll]);
    expect(picture).not.toHaveBeenCalled();
  });

  it("chooses nothing any more once the section has left the screen", async () => {
    const { session, placed } = await three();
    session.choose("item-1");
    session.choose("item-3");
    await session.setShown(false);
    expect(session.current.chosen).toEqual([]);
    await session.setShown(true);
    await session.insert("item-1");
    expect(placed).toEqual(["one"]);
  });

  it("removes what was named, and leaves what another tab added", async () => {
    const mine = await three();
    const theirs = library({ newId: () => "theirs", now: () => 9_000 }, mine.idb);
    await theirs.session.add();
    mine.session.choose("item-3");
    mine.session.choose("item-2");
    await mine.session.remove(["item-3", "item-2"]);
    expect(mine.ids()).toEqual(["theirs", "item-1"]);
    expect(mine.session.current.chosen).toEqual([]);
    expect((await mine.deps.store.list()).map((item) => item.id)).toEqual(["theirs", "item-1"]);

    // The other tab, with the old list still in front of it, brings none of them back.
    theirs.selection.now = { item: "more" };
    await theirs.session.add();
    await mine.session.lookedAt();
    expect(mine.ids()).toHaveLength(2);
    await mine.session.remove("all");
    expect(mine.ids()).toEqual([]);
  });

  it("says that it could not remove, and keeps what is there", async () => {
    const { session, said, ids, deps } = await three();
    deps.store.remove = () => Promise.reject(new SlugDbError("failed", "no"));
    await session.remove(["item-1"]);
    expect(said).toEqual([LIBRARY_WORDS_EN.notRemoved]);
    expect(ids()).toHaveLength(3);
  });
});

it("says and shows nothing once the board is left", async () => {
  const { session, said, states } = library();
  const adding = session.add();
  session.end();
  await adding;
  expect([said, states]).toEqual([[], []]);
});

it("says every sentence in French too", () => {
  for (const key of Object.keys(LIBRARY_WORDS_EN) as (keyof typeof LIBRARY_WORDS_EN)[]) {
    const [english, french] = [LIBRARY_WORDS_EN[key], LIBRARY_WORDS_FR[key]].map((word) =>
      typeof word === "function" ? word(1, 2) : word,
    );
    expect(french, key).not.toBe(english);
  }
});
