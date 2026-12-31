import { randomBytes } from "node:crypto";
import { applyOrder, liveElements, reconcileElements } from "@drawnosaurus/contract";
import { handle } from "@drawnosaurus/store/handlers";
import { memoryStore } from "@drawnosaurus/store/memory";
import { describe, expect, it } from "vitest";
import { SceneAutosaver } from "../autosave/autosaver.ts";
import type { ScenePatch, StampedElement } from "../autosave/sceneDiff.ts";
import { SceneMirror, type MirrorDelta } from "../autosave/sceneMirror.ts";
import { OnlineCopy } from "../draw-chrome/onlineCopy.ts";
import { LiveSceneBroadcaster, remotePatchToSceneEvent } from "../realtime/liveBroadcast.ts";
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

/** A saver that is not looked at. */
const quiet = { noteChanged: () => {}, noteEverything: () => {}, noteTheirs: () => {} };

/** A shared drawing's store, and the pages that write to it. */
function shared() {
  const db = memoryStore();
  const secret = new Uint8Array(randomBytes(32));
  const network = async (input: string, init: RequestInit = {}) =>
    handle(new Request(new URL(input, "https://hydrawn.test"), init), db);

  function person() {
    const line = {
      /** The next write lands and its answer does not come back. */
      losesAnswer: false,
      writes: 0,
      /** What happens while a picture is on its way. */
      sending: async (): Promise<void> => {},
      /** What happens as her next write of the scene leaves, before the store has it. */
      writing: async (): Promise<void> => {},
    };
    const live = new SceneMirror<StampedElement>();
    const copy = new StoredCopy<StampedElement>({
      slug: SLUG,
      secret,
      fetch: async (input, init) => {
        if (input.includes("/pictures/")) await line.sending();
        else if (init?.method === "PUT") {
          const { writing } = line;
          line.writing = async () => {};
          await writing();
        }
        const answer = await network(input, init);
        if (init?.method === "PUT") line.writes += 1;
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
        noteChange(change, origin, quiet, online);
      },
      /** A peer's change that carried an order: the engine hands the page the whole scene. */
      hears(scene: StampedElement[]) {
        noteChange(live.replace(scene), "remote", quiet, online);
      },
      undoes(scene: StampedElement[]) {
        noteChange(live.replace(scene), "local", quiet, online);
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

  it("has a shape on top that she sent there and took away before a save, once brought back", async () => {
    const { two, found } = shared();
    const { her } = await two("a", "b", "c");
    her.does(moved("b", "c", "a"));
    her.does({ updated: [], removed: ["a"] });
    await her.online.saveNow();
    her.undoes([shape("b"), shape("c"), shape("a", 5)]);
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "c", "a"]);
  });

  it("has a shape on top that she drew, took away and brought back over one drawn since", async () => {
    const { two, found } = shared();
    const { her } = await two("a");
    her.does(drawn("x"));
    await her.online.saveNow();
    her.does({ updated: [], removed: ["x"] });
    await her.online.saveNow();
    her.does(drawn("y"));
    await her.online.saveNow();
    her.undoes([shape("a"), shape("y"), shape("x", 5)]);
    await her.online.saveNow();
    expect(await found()).toEqual(["a", "y", "x"]);
  });

  /** The order does not name x, which is deleted: the copy leaves it above what it names. */
  it("has a shape on top that she took away before a z-order command and brought back after", async () => {
    const { two, found } = shared();
    const { her } = await two("a", "x", "b");
    her.does({ updated: [], removed: ["x"] });
    await her.online.saveNow();
    her.does(moved("b", "a"));
    await her.online.saveNow();
    her.does(drawn("y"));
    await her.online.saveNow();
    her.undoes([shape("b"), shape("a"), shape("y"), shape("x", 5)]);
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "a", "y", "x"]);
  });

  it("has a shape on top that was deleted before she came, brought back and sent there", async () => {
    const { person, two, found } = shared();
    const { her: peer } = await two("a", "x", "b");
    peer.does({ updated: [], removed: ["x"] });
    await peer.online.saveNow();
    const her = person();
    await her.open();

    peer.undoes([shape("a"), shape("x", 5), shape("b")]);
    await peer.online.saveNow();
    her.does({ updated: [shape("x", 5)], removed: [] }, "remote");
    her.does(moved("a", "b", "x"));
    await her.online.saveNow();
    expect(await found()).toEqual(["a", "b", "x"]);
  });

  it("has the one an undo of hers goes back to, after a peer moved it", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("a", "b");
    for (const page of [her, peer]) page.does(moved("b", "a"), page === her ? "local" : "remote");
    await her.online.saveNow();
    peer.does(moved("a", "b"));
    her.does(moved("a", "b"), "remote");
    await peer.online.saveNow();
    expect(await found()).toEqual(["a", "b"]);

    her.undoes([shape("b"), shape("a")]);
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "a"]);
  });

  it("has the one she put back after a peer moved it and she saved something else", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("a", "b");
    peer.does(moved("b", "a"));
    her.does(moved("b", "a"), "remote");
    await peer.online.saveNow();
    her.does({ updated: [shape("a", 2)], removed: [] });
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "a"]);

    her.does(moved("a", "b"));
    await her.online.saveNow();
    expect(await found()).toEqual(["a", "b"]);
  });

  it("has a shape where she put it that she took away and a peer brought back", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("a", "b", "c");
    her.does({ updated: [], removed: ["a"] });
    peer.does({ updated: [], removed: ["a"] }, "remote");
    await her.online.saveNow();

    const scene = [shape("a", 5), shape("b"), shape("c")];
    peer.undoes(scene);
    await peer.online.saveNow();
    expect(await found()).toEqual(["a", "b", "c"]);
    her.live.replace(scene);
    noteChange({ updated: [shape("a", 5)], removed: [] }, "remote", quiet, her.online);

    her.does(moved("b", "c", "a"));
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "c", "a"]);
  });
});

/**
 * Two people draw within one interval, and each page writes what is its own when its own timer
 * says: what one drew under the other's may reach the copy after it.
 */
describe("a shape she drew under or over a peer's", () => {
  /** She has a and c, and theirs is b, between the two. */
  async function interleaved() {
    const drawing = shared();
    const { her, peer } = await drawing.two("low");
    for (const [id, by] of [
      ["a", her],
      ["b", peer],
      ["c", her],
    ] as const) {
      by.does(drawn(id));
      (by === her ? peer : her).does(drawn(id), "remote");
    }
    return { ...drawing, her, peer };
  }

  it("is under it when the peer saved first", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    for (const id of ["mine", "mine too"]) {
      her.does(drawn(id));
      peer.does(drawn(id), "remote");
    }
    peer.does(drawn("over"));
    her.does(drawn("over"), "remote");
    await peer.online.saveNow();
    expect(await found()).toEqual(["low", "over"]);

    await her.online.saveNow();
    expect(await found()).toEqual(["low", "mine", "mine too", "over"]);
  });

  it("is over it, and her change to theirs saved with hers, before they saved", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    peer.does(drawn("theirs"));
    her.does(drawn("theirs"), "remote");
    her.does(drawn("mine"));
    her.does({ updated: [shape("theirs", 2)], removed: [] });
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "theirs", "mine"]);
  });

  it("is under it when she saved first", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    her.does(drawn("mine"));
    peer.does(drawn("mine"), "remote");
    peer.does(drawn("over"));
    her.does(drawn("over"), "remote");
    await her.online.saveNow();
    await peer.online.saveNow();
    expect(await found()).toEqual(["low", "mine", "over"]);
  });

  it("is under it, and her next one over it, when the peer saved first", async () => {
    const { her, peer, found } = await interleaved();
    await peer.online.saveNow();
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "a", "b", "c"]);
  });

  it("is under it, and her next one over it, when she saved first", async () => {
    const { her, peer, found } = await interleaved();
    await her.online.saveNow();
    await peer.online.saveNow();
    expect(await found()).toEqual(["low", "a", "b", "c"]);
  });

  it("is under it when the peer drew it and saved while her picture was being sent", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    const photo = { ...shape("photo"), dataUrl: "data:image/png;base64,AAAA" };
    her.does({ updated: [photo], removed: [] });
    peer.does({ updated: [photo], removed: [] }, "remote");
    her.line.sending = async () => {
      peer.does(drawn("over"));
      her.does(drawn("over"), "remote");
      await peer.online.saveNow();
    };
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "photo", "over"]);
  });

  /** Her write is refused on its rev, and the stack she had when it left is not hers now. */
  it("is under it when the peer drew it and saved as her own write was on its way", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("low");
    her.does(drawn("mine"));
    peer.does(drawn("mine"), "remote");
    her.line.writing = async () => {
      peer.does(drawn("over"));
      her.does(drawn("over"), "remote");
      await peer.online.saveNow();
      expect(await found()).toEqual(["low", "over"]);
    };
    await her.online.saveNow();
    expect(await found()).toEqual(["low", "mine", "over"]);
  });

  it("is under it, and a restack of the peer's she never heard stays", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("a", "b", "c");
    her.does(drawn("mine"));
    peer.does(moved("c", "a", "b"));
    peer.does(drawn("over"));
    her.does(drawn("over"), "remote");
    await peer.online.saveNow();
    expect(await found()).toEqual(["c", "a", "b", "over"]);

    await her.online.saveNow();
    expect(await found()).toEqual(["c", "a", "b", "mine", "over"]);
  });

  /** Heard as an element alone, it is on top of her screen until the peer's order is. */
  it.each(["a", "b"])(
    "is on top of %s, in the copy before, that the peer brought back",
    async (id) => {
      const { two, found } = shared();
      const { her, peer } = await two("a", "b");
      peer.does({ updated: [], removed: [id] });
      her.does({ updated: [], removed: [id] }, "remote");
      await peer.online.saveNow();
      her.does(drawn("mine"));
      peer.undoes(["a", "b"].map((each) => shape(each, each === id ? 5 : 1)));
      her.does({ updated: [shape(id, 5)], removed: [] }, "remote");
      await peer.online.saveNow();
      await her.online.saveNow();
      expect(await found()).toEqual(["a", "b", "mine"]);
    },
  );

  /**
   * Her link was down, and the copy read again says what the peer drew and not where: it is on
   * top of her screen, over what she drew meanwhile, wherever the peer put it.
   */
  describe("when she reads theirs from the copy, its place not heard", () => {
    /** The peer draws a backdrop and saves it at the back; she has drawn `mine` by then. */
    async function backdrop() {
      const drawing = shared();
      const { her, peer } = await drawing.two("low", "top");
      peer.does(drawn("backdrop"));
      peer.does(moved("backdrop", "low", "top"));
      await peer.online.saveNow();
      her.does(drawn("mine"));
      her.does(drawn("backdrop"), "remote");
      peer.does(drawn("mine"), "remote");
      return { ...drawing, her, peer };
    }

    it("is not under what the peer put at the back", async () => {
      const { her, found } = await backdrop();
      await her.online.saveNow();
      expect(await found()).toEqual(["backdrop", "low", "top", "mine"]);
    });

    it("is under the next one the peer drew over it", async () => {
      const { her, peer, found } = await backdrop();
      peer.does(drawn("over"));
      her.does(drawn("over"), "remote");
      await peer.online.saveNow();
      await her.online.saveNow();
      expect(await found()).toEqual(["backdrop", "low", "top", "mine", "over"]);
    });

    it("is not under one of her own that she drew before it", async () => {
      const { two, found } = shared();
      const { her, peer } = await two("low");
      peer.does(drawn("theirs"));
      await peer.online.saveNow();
      her.does(drawn("first"));
      await her.online.saveNow();
      her.does(drawn("second"));
      her.does(drawn("theirs"), "remote");
      await her.online.saveNow();
      expect(await found()).toEqual(["low", "theirs", "first", "second"]);
    });
  });
});

/**
 * Somebody opens the link while the copy lacks a shape on everybody's screen: joining, they hear
 * it without its place, on top, and their page takes the copy to have it there.
 */
describe("a shape the copy lacks when somebody opens the link", () => {
  it("is where every screen has it, once an undo of theirs has sent the room their stack", async () => {
    const { person, two, found } = shared();
    const { her, peer } = await two("low");
    peer.does(drawn("theirs"));
    her.does(drawn("theirs"), "remote");
    her.does(drawn("mine"));
    peer.does(drawn("mine"), "remote");
    await her.online.saveNow();
    const third = person();
    await third.open();
    await her.online.saveForNewcomer();
    await peer.online.saveForNewcomer();
    third.does(drawn("theirs"), "remote");
    expect(ids(third.live.elements)).toEqual(["low", "mine", "theirs"]);

    third.does({ updated: [], removed: ["low"] });
    const undone = [shape("low", 5), shape("mine"), shape("theirs")];
    third.undoes(undone);
    // The room is sent the order with it, and takes it.
    for (const page of [her, peer]) page.hears(undone);
    for (const page of [third, her, peer]) await page.online.saveNow();
    for (const page of [third, her, peer]) {
      expect(ids(page.live.elements)).toEqual(await found());
    }
  });
});

/**
 * Their deletion is theirs to write, though her page wrote the shape for them. Written by her as
 * well, it took from the copy what everybody still saw: she cannot say it below an undo of
 * theirs, nor be sure that a page is left to say the undo. A deleted shape that stays is the
 * lesser evil (`docs/reference/architecture.md`, the known limits).
 */
describe("a shape a peer deletes and brings back", () => {
  const gone: MirrorDelta<StampedElement> = { updated: [], removed: ["x"] };
  /** The engine stamps what an undo brings back one above the deletion. */
  const back = (versionNonce = 30): MirrorDelta<StampedElement> => ({
    updated: [{ ...shape("x", 3), versionNonce }],
    removed: [],
  });

  /** She sends a to the front, and saves, before the peer's first save of x. */
  async function carried() {
    const drawing = shared();
    const { her, peer } = await drawing.two("a", "b", "c");
    peer.does(drawn("x"));
    her.does(drawn("x"), "remote");
    const front = moved("b", "c", "x", "a");
    her.does(front);
    peer.does(front, "remote");
    await her.online.saveNow();
    expect(await drawing.found()).toEqual(["b", "c", "x", "a"]);
    return { ...drawing, her, peer };
  }

  /** Her link was down: her move of x is saved, and the peer, who has not heard, deletes x. */
  it.each([
    ["the lowest", 0],
    ["the highest", 0x7fffffff],
  ])("is in the copy, the undo's nonce %s there is", async (_, versionNonce) => {
    const { two, found } = shared();
    const { her, peer } = await two("a", "x");
    her.does({ updated: [{ ...shape("x", 2), versionNonce: 0 }], removed: [] });
    await her.online.saveNow();
    peer.does(gone);
    her.does(gone, "remote");
    await her.online.saveNow();

    peer.does(back(versionNonce));
    her.does(back(versionNonce), "remote");
    await peer.online.saveNow();
    await her.online.saveNow();
    expect(await found()).toEqual(["a", "x"]);
  });

  it("is in the copy when the peer's page goes before it saves the undo", async () => {
    const { her, peer, found } = await carried();
    peer.does(gone);
    her.does(gone, "remote");
    await her.online.saveNow();
    peer.does(back());
    her.does(back(), "remote");
    peer.online.dispose();
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "c", "x", "a"]);
  });

  it("is in the copy when her page has gone too, and a third still sees it", async () => {
    const { person, her, peer, found } = await carried();
    const third = person();
    await third.open();
    for (const page of [her, third]) page.does(gone, "remote");
    peer.does(gone);
    await her.online.leave();
    her.online.dispose();
    peer.does(back());
    third.does(back(), "remote");
    peer.online.dispose();
    await third.online.saveNow();
    expect(ids(third.live.elements)).toContain("x");
    expect(await found()).toContain("x");
  });

  it("is in the copy at its place when their page saves the undo", async () => {
    const { her, peer, found } = await carried();
    peer.does(gone);
    her.does(gone, "remote");
    await her.online.saveNow();
    peer.undoes([shape("b"), shape("c"), shape("x", 3), shape("a")]);
    her.does(back(), "remote");
    await peer.online.saveNow();
    await her.online.saveNow();
    expect(await found()).toEqual(["b", "c", "x", "a"]);
  });
});

describe("what is missing from a scene a peer moved", () => {
  /** Her page's record has x, of a newer build, and her engine cannot read it: never on screen. */
  it("is not taken for deleted: her page writes nothing", async () => {
    const { two, found } = shared();
    const { her, peer } = await two("a", "b");
    peer.does(drawn("x"));
    her.does(drawn("x"), "remote");
    her.does(moved("b", "x", "a"));
    await her.online.saveNow();
    const before = her.line.writes;

    her.hears([shape("a"), shape("b")]);
    await her.online.saveNow();
    expect(her.line.writes).toBe(before);
    expect(await found()).toEqual(["b", "x", "a"]);
  });
});

/**
 * Her link was down while a peer sent c to the back and recoloured b, and their page saved it.
 * Back on, she reads the stored drawing: its elements reach her screen, its order does not
 * (`DrawSurface.svelte` › `catchUp`). Until she moves something, that order is not hers to say.
 */
describe.each(["online copy", "server"] as const)("the %s, after a restack she missed", (kind) => {
  function board(...scene: StampedElement[]) {
    let stored = scene;
    /** Set, her next write fails before it reaches the store. */
    const line = { down: false };
    const merge = ({ elements, order }: ScenePatch<StampedElement>) => {
      const kept = reconcileElements(stored, elements).elements;
      stored = order ? applyOrder(kept, order) : kept;
    };
    const live = new SceneMirror<StampedElement>();
    live.replace(scene);
    const room = new LiveSceneBroadcaster<StampedElement>();
    room.reset(live.elements);
    const send = async (patch: ScenePatch<StampedElement>) => {
      if (line.down) throw new TypeError("the link is down");
      merge(patch);
    };
    const from = { readScene: () => live.elements, lookup: live.lookup };
    const online = new OnlineCopy({ ...from, slug: SLUG, copy: { leaving: false, save: send } });
    const own = new SceneAutosaver({ ...from, send });
    own.tracker.reset(live.elements);
    online.resetKnown(live.elements);
    const tell = (change: Parameters<typeof noteChange>[0], by: "local" | "remote") =>
      kind === "server"
        ? noteChange(change, by, own.tracker, null)
        : noteChange(change, by, quiet, online);
    return {
      line,
      merge,
      stored: () => ids(stored),
      save: () => (kind === "server" ? own.flush() : online.saveNow()),
      does(change: MirrorDelta<StampedElement>) {
        live.apply(change);
        room.observe(JSON.stringify({ type: "osidraw-delta", ...change }));
        tell(change, "local");
      },
      /** An undo or a redo: the whole scene again, `change` made to it. */
      goesTo(change: (scene: StampedElement[]) => StampedElement[]) {
        const scene = change([...live.elements]);
        room.observe(JSON.stringify({ type: "osidraw", version: 1, elements: scene }));
        tell(live.replace(scene), "local");
      },
      catchesUp() {
        room.takePatch();
        const patch = { elements: room.taken(room.withPictures(stored)) };
        room.adoptRemote(patch);
        const change = JSON.parse(remotePatchToSceneEvent(patch)) as MirrorDelta<StampedElement>;
        live.apply(change);
        tell(change, "remote");
      },
    };
  }
  const [a, b, c] = [shape("a"), shape("b"), shape("c")];
  const restack = { elements: [shape("b", 2)], order: ["c", "a", "b"] };
  /** She recolours a, it is saved, and she takes that back. */
  async function recoloursAndUndoes(her: ReturnType<typeof board>) {
    her.does({ updated: [shape("a", 2)], removed: [] });
    await her.save();
    her.goesTo((scene) => scene.map((element) => (element.id === "a" ? shape("a", 3) : element)));
    await her.save();
  }

  it("keeps it through her undo, when the peer drew something too", async () => {
    const her = board(a, b, c);
    her.merge({ ...restack, elements: [shape("b", 2), shape("y")] });
    her.catchesUp();
    await recoloursAndUndoes(her);
    expect(her.stored()).toEqual(["c", "a", "b", "y"]);
  });

  it("keeps it through her undo, when it holds a shape deleted before she came", async () => {
    const her = board(a, b, c, { ...shape("gone"), isDeleted: true });
    her.merge(restack);
    her.catchesUp();
    await recoloursAndUndoes(her);
    expect(her.stored()).toEqual(["c", "a", "b"]);
  });

  it("keeps it through her undo, when a save of a new shape of hers had failed", async () => {
    const her = board(a, b, c);
    her.line.down = true;
    her.does({ updated: [shape("n")], removed: [] });
    await her.save();
    her.line.down = false;
    her.merge(restack);
    her.catchesUp();
    await recoloursAndUndoes(her);
    expect(her.stored()).toEqual(["c", "a", "b", "n"]);
  });

  it("keeps it through her undo, when she had moved something and saved it before", async () => {
    const her = board(c, b, a);
    her.does(moved("a", "b", "c"));
    await her.save();
    her.merge({ ...restack, elements: [shape("b", 2), shape("y")] });
    her.catchesUp();
    await recoloursAndUndoes(her);
    expect(her.stored()).toEqual(["c", "a", "b", "y"]);
  });

  it("keeps it through her undo, saved with what it undoes, when she had moved something", async () => {
    const her = board(c, b, a);
    her.does(moved("a", "b", "c"));
    await her.save();
    her.merge({ ...restack, elements: [shape("b", 2), shape("y")] });
    her.catchesUp();
    her.does({ updated: [shape("a", 2)], removed: [] });
    her.goesTo((scene) => scene.map((element) => (element.id === "a" ? shape("a", 3) : element)));
    await her.save();
    expect(her.stored()).toEqual(["c", "a", "b", "y"]);
  });

  it("keeps it when she moves something and back before a save", async () => {
    const her = board(a, b, c, { ...shape("gone"), isDeleted: true });
    her.merge(restack);
    her.catchesUp();
    her.does(moved("b", "a", "c"));
    her.goesTo(([first, second, third]) => [second!, first!, third!]);
    await her.save();
    expect(her.stored()).toEqual(["c", "a", "b"]);
  });

  it("keeps it through her redo of a shape she drew", async () => {
    const her = board(c, b, a);
    her.does(moved("a", "b", "c"));
    await her.save();
    her.merge({ ...restack, elements: [shape("b", 2), shape("y")] });
    her.catchesUp();
    her.does({ updated: [shape("x")], removed: [] });
    await her.save();
    her.goesTo((scene) => scene.filter(({ id }) => id !== "x"));
    await her.save();
    her.goesTo((scene) => [...scene, shape("x", 5)]);
    her.does(drawn("z"));
    await her.save();
    expect(her.stored()).toEqual(["c", "a", "b", "y", "x", "z"]);
  });

  it("keeps it through her redo of the last of two shapes she drew", async () => {
    const her = board(a, b, c);
    her.merge(restack);
    her.catchesUp();
    her.does({ updated: [shape("w"), shape("x")], removed: [] });
    await her.save();
    her.goesTo((scene) => scene.filter(({ id }) => id !== "x"));
    await her.save();
    her.goesTo((scene) => [...scene, shape("x", 5)]);
    await her.save();
    expect(her.stored()).toEqual(["c", "a", "b", "w", "x"]);
  });

  it("has her order once she moves something", async () => {
    const her = board(a, b, c);
    her.merge({ ...restack, elements: [shape("b", 2), shape("y")] });
    her.catchesUp();
    await recoloursAndUndoes(her);
    her.does(moved("a", "c", "b", "y"));
    her.goesTo((scene) => [scene[0]!, scene[2]!, scene[1]!, scene[3]!]);
    await her.save();
    expect(her.stored()).toEqual(["a", "b", "c", "y"]);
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
