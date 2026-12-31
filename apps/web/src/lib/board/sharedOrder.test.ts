import { randomBytes } from "node:crypto";
import { applyOrder, liveElements, reconcileElements } from "@drawnosaurus/contract";
import { handle } from "@drawnosaurus/store/handlers";
import { memoryStore } from "@drawnosaurus/store/memory";
import { describe, expect, it } from "vitest";
import { SceneAutosaver } from "../autosave/autosaver.ts";
import type { StampedElement } from "../autosave/sceneDiff.ts";
import { SceneMirror, type MirrorDelta } from "../autosave/sceneMirror.ts";
import { OnlineCopy } from "../draw-chrome/onlineCopy.ts";
import { StoredCopy } from "../sharing/storedCopy.ts";
import { noteChange } from "./noteChange.ts";

/**
 * The order a store ends up holding once two people have worked on one drawing, over the
 * store's own handlers and the contract's own merge. What a saver sends can look right and
 * still leave the order behind: the merge drops an element it already has, and its place too.
 */

const SLUG = "sharedsharedsharedshared12";

const shape = (id: string, version = 1): StampedElement => ({
  id,
  version,
  versionNonce: version * 10,
  updated: version,
  isDeleted: false,
});

const drawn = (id: string): MirrorDelta<StampedElement> => ({ updated: [shape(id)], removed: [] });
const moved = (...order: string[]): MirrorDelta<StampedElement> => ({
  updated: [],
  removed: [],
  order,
});
const ids = (elements: readonly StampedElement[]) => liveElements(elements).map(({ id }) => id);

/** A shared drawing's store, and the pages that write to it. */
function shared() {
  const db = memoryStore();
  const secret = new Uint8Array(randomBytes(32));
  const network = async (input: string, init: RequestInit = {}) =>
    handle(new Request(new URL(input, "https://hydrawn.test"), init), db);

  function person() {
    /** Set, the next write lands and its answer does not come back. */
    const line = { losesAnswer: false };
    const live = new SceneMirror<StampedElement>();
    const copy = new StoredCopy<StampedElement>({
      slug: SLUG,
      secret,
      fetch: async (input, init) => {
        const answer = await network(input, init);
        if (init?.method !== "PUT" || !line.losesAnswer) return answer;
        line.losesAnswer = false;
        throw new TypeError("the answer was lost");
      },
    });
    const online = new OnlineCopy<StampedElement>({
      slug: SLUG,
      copy,
      readScene: () => live.elements,
      lookup: live.lookup,
    });
    const own = { noteChanged: () => {}, noteEverything: () => {}, noteTheirs: () => {} };
    return {
      line,
      live,
      online,
      async open() {
        const { elements } = (await copy.read())!;
        live.replace(elements);
        online.resetKnown(elements);
      },
      does(change: MirrorDelta<StampedElement>, origin: "local" | "remote" = "local") {
        live.apply(change);
        noteChange(change, origin, own, online);
      },
      undoes(scene: StampedElement[]) {
        live.replace(scene);
        noteChange(null, "local", own, online);
      },
    };
  }

  /** The stack somebody finds who opens the link with nobody in the room. */
  async function found() {
    const read = await new StoredCopy<StampedElement>({
      slug: SLUG,
      secret,
      fetch: network,
    }).read();
    return ids(read?.elements ?? []);
  }

  /** She shares `scene`, and a peer opens the link. */
  async function two(...scene: string[]) {
    const her = person();
    her.live.replace(scene.map((id) => shape(id)));
    await her.online.writeFirstCopy();
    const peer = person();
    await peer.open();
    return { her, peer };
  }

  return { person, found, two };
}

describe("the online copy's order", () => {
  it("has hers of shapes a peer drew and wrote", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    for (const id of ["first", "second"]) {
      peer.does(drawn(id));
      her.does(drawn(id), "remote");
    }
    await peer.online.saveNow();
    expect(await found()).toEqual(["low", "first", "second"]);

    her.does(moved("low", "second", "first"));
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "second", "first"]);
  });

  /**
   * Why a full comparison sends the peer's shapes as well as the order: an order names a
   * place only for what the copy holds, and a shape it learns of later goes on top.
   */
  it("has hers of shapes a peer drew and has not written yet", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    for (const id of ["first", "second"]) {
      peer.does(drawn(id));
      her.does(drawn(id), "remote");
    }
    her.does(moved("low", "second", "first"));
    await her.online.saveNow();
    await peer.online.saveNow();
    expect(await found()).toEqual(["low", "second", "first"]);
  });

  it("has hers of her own shapes, whose write landed with its answer lost", async () => {
    const { two, found } = shared();
    const { her } = await two("low");
    her.does(drawn("first"));
    her.does(drawn("second"));
    her.line.losesAnswer = true;
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "first", "second"]);

    her.does(moved("low", "second", "first"));
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "second", "first"]);
  });

  it("has the one she put back, when the write of the other landed with its answer lost", async () => {
    const { two, found } = shared();
    const { her } = await two("a", "b");
    her.does(moved("b", "a"));
    her.line.losesAnswer = true;
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "a"]);

    her.does(moved("a", "b"));
    await her.online.saveNow();
    expect(await found()).toEqual(["a", "b"]);
  });

  it("has hers from the first copy, tried again after its answer was lost", async () => {
    const { person, found } = shared();
    const her = person();
    her.live.replace([shape("a"), shape("b")]);
    her.line.losesAnswer = true;
    await expect(her.online.writeFirstCopy()).rejects.toThrow();
    her.does(moved("b", "a"));
    await her.online.writeFirstCopy();
    expect(await found()).toEqual(["b", "a"]);
  });

  it("has a shape on top that she took away, brought back and sent to the front", async () => {
    const { two, found } = shared();
    const { her } = await two("a", "b", "c");
    her.does({ updated: [], removed: ["a"] });
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "c"]);

    her.undoes([shape("a", 5), shape("b"), shape("c")]);
    her.does(moved("b", "c", "a"));
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "c", "a"]);
  });
});

/**
 * The Docker build's board: everybody's page saves everybody's changes to one server, so what
 * a peer drew may be there before this page's own save of it.
 */
describe("the server's order", () => {
  async function after(...changes: [MirrorDelta<StampedElement>, "local" | "remote"][]) {
    let board = [shape("a"), shape("b")];
    const live = new SceneMirror<StampedElement>();
    live.replace(board);
    const saver = new SceneAutosaver<StampedElement>({
      readScene: () => live.elements,
      lookup: live.lookup,
      send: async ({ elements, order }) => {
        const kept = reconcileElements(board, elements).elements;
        board = order ? applyOrder(kept, order) : kept;
      },
    });
    saver.tracker.reset(board);
    for (const [change, origin] of changes) {
      live.apply(change);
      noteChange(change, origin, saver.tracker, null);
      if (origin === "local") continue;
      // The peer's own page saved it first.
      const kept = reconcileElements(board, [...change.updated]).elements;
      board = change.order ? applyOrder(kept, change.order) : kept;
    }
    await saver.flush();
    return ids(board);
  }

  it("is hers of shapes a peer drew and saved before her page did", async () => {
    expect(
      await after(
        [drawn("first"), "remote"],
        [drawn("second"), "remote"],
        [moved("a", "b", "second", "first"), "local"],
      ),
    ).toEqual(["a", "b", "second", "first"]);
  });

  it("is hers when she puts back what a peer moved, before her page saved either", async () => {
    expect(await after([moved("b", "a"), "remote"], [moved("a", "b"), "local"])).toEqual([
      "a",
      "b",
    ]);
  });
});
