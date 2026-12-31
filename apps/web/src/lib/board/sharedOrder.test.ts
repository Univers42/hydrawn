import { randomBytes } from "node:crypto";
import { liveElements } from "@drawnosaurus/contract";
import { handle } from "@drawnosaurus/store/handlers";
import { memoryStore } from "@drawnosaurus/store/memory";
import { describe, expect, it } from "vitest";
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
    const live = new SceneMirror<StampedElement>();
    const copy = new StoredCopy<StampedElement>({ slug: SLUG, secret, fetch: network });
    const online = new OnlineCopy<StampedElement>({
      slug: SLUG,
      copy,
      readScene: () => live.elements,
      lookup: live.lookup,
    });
    const own = { noteChanged: () => {}, noteEverything: () => {} };
    return {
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

  return { found, two };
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
});
