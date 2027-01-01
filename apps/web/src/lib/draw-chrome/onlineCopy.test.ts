import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handle } from "@drawnosaurus/store/handlers";
import { memoryStore } from "@drawnosaurus/store/memory";
import type { ScenePatch, StampedElement } from "../autosave/sceneDiff.ts";
import type { OnlineCopyStore } from "./onlineCopy.ts";

const { StoredCopy: Copy } = await import("../sharing/storedCopy.ts");
const { OnlineCopy, ONLINE_COPY_THROTTLE_MS } = await import("./onlineCopy.ts");

interface Shape extends StampedElement {
  type: string;
  text?: string;
  dataUrl?: string;
}

const SLUG = "sharedsharedsharedshared12";

const shape = (id: string, version = 1, more: Partial<Shape> = {}): Shape => ({
  id,
  type: "rectangle",
  version,
  versionNonce: version * 10,
  updated: version,
  isDeleted: false,
  ...more,
});

const secret = () => new Uint8Array(randomBytes(32));

/**
 * The store's own handlers over its in-memory database, standing in for the network: every
 * request the copy makes is answered as the Pages Function would answer it.
 */
function network() {
  const db = memoryStore();
  const sent: { method: string; path: string; keepalive: boolean }[] = [];
  const fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input, "https://hydrawn.test");
    const body = init.body ? Buffer.from(init.body as Uint8Array) : Buffer.alloc(0);
    sent.push({
      method: init.method ?? "GET",
      path: url.pathname,
      keepalive: init.keepalive === true,
    });
    return handle(
      new Request(url, {
        method: init.method ?? "GET",
        headers: new Headers(init.headers),
        body: body.byteLength > 0 ? body : null,
      }),
      db,
    );
  };
  return { db, fetch, sent };
}

/** The page that saves the copy: the scene it holds, and the copy it writes to. */
function page(copy: OnlineCopyStore<Shape>, scene: Shape[] = []) {
  let held = scene;
  const online = new OnlineCopy<Shape>({
    slug: SLUG,
    copy,
    readScene: () => held,
    lookup: (id) => held.find((element) => element.id === id),
  });
  const put = (element: Shape) => {
    held = held.map((one) => (one.id === element.id ? element : one));
    if (!held.some((one) => one.id === element.id)) held = [...held, element];
  };
  return {
    online,
    /** This page's own edit. */
    edit: (element: Shape) => {
      put(element);
      online.noteChanged([element.id]);
    },
    /** A peer's edit: in the scene, and not this page's to write. */
    peer: put,
    scene: () => held,
  };
}

/** What the store holds, read back with the same secret. */
async function stored(net: ReturnType<typeof network>, raw: Uint8Array) {
  const read = await new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch }).read();
  return read?.elements ?? [];
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("OnlineCopy", () => {
  it("writes the whole scene as the drawing's first copy, and does not write it again", async () => {
    const net = network();
    const raw = secret();
    const copy = new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch });
    const { online } = page(copy, [shape("a"), shape("b")]);

    await online.writeFirstCopy();

    expect(await stored(net, raw)).toEqual([shape("a"), shape("b")]);
    const before = net.sent.length;
    // The copy holds the scene, so the saver must not send it again.
    await online.saveNow();
    expect(net.sent.length, "the copy was written twice").toBe(before);
  });

  it("writes the first copy without asking for the one nobody has written", async () => {
    const net = network();
    const copy = new Copy<Shape>({ slug: SLUG, secret: secret(), fetch: net.fetch });

    await page(copy, [shape("a")]).online.writeFirstCopy();

    expect(net.sent.map(({ method }) => method)).toEqual(["PUT"]);
  });

  /**
   * A first write can land with its answer lost, and sharing is then tried again under the same
   * secret. By then somebody may have written the copy: theirs is merged, never written over.
   */
  it("keeps what is in the copy when the first write had landed after all", async () => {
    const net = network();
    const raw = secret();
    const lost = async (input: string, init?: RequestInit): Promise<Response> => {
      await net.fetch(input, init);
      throw new TypeError("the answer was lost");
    };
    const first = new Copy<Shape>({ slug: SLUG, secret: raw, fetch: lost });
    await expect(first.save({ elements: [shape("a")] }, { first: true })).rejects.toThrow();
    await new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch }).save({
      elements: [shape("peer")],
    });
    net.sent.length = 0;

    const again = new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch });
    await page(again, [shape("a", 2)]).online.writeFirstCopy();

    expect(net.sent.map(({ method }) => method)).toEqual(["PUT", "GET", "PUT"]);
    const held = await stored(net, raw);
    expect(held.map(({ id, version }) => `${id} ${version}`).sort()).toEqual(["a 2", "peer 1"]);
  });

  it("writes this page's own edits, and leaves a peer's edit to the peer", async () => {
    const net = network();
    const raw = secret();
    const copy = new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch });
    const { online, peer, edit } = page(copy, [shape("a")]);
    await online.writeFirstCopy();

    // A peer's edit: it is in the scene, and this page never notes it as its own.
    peer(shape("peer", 2));
    await online.saveNow();
    expect(await stored(net, raw), "a peer's edit was written here").toEqual([shape("a")]);

    // This page's own edit.
    edit(shape("a", 3));
    await online.saveNow();

    const held = await stored(net, raw);
    expect(held.find((element) => element.id === "a")?.version).toBe(3);
    expect(
      held.some((element) => element.id === "peer"),
      "the peer's edit again",
    ).toBe(false);
  });

  /**
   * A peer's change is no edit of hers: nothing is pending, so her header says nothing of the
   * kind, and no save is due.
   */
  it.each([
    ["a shape they drew", ["peer"]],
    ["the stack they moved", null],
  ])("arms no timer and says nothing, for %s", async (_, theirs) => {
    const said: string[] = [];
    const online = new OnlineCopy<Shape>({
      slug: SLUG,
      copy: { leaving: false, save: async () => {} },
      readScene: () => [shape("a"), shape("peer")],
      onStatus: (status) => said.push(status),
    });
    online.resetKnown([shape("a")]);

    online.noteTheirs(theirs);
    expect(vi.getTimerCount(), "a save was armed").toBe(0);
    await vi.advanceTimersByTimeAsync(ONLINE_COPY_THROTTLE_MS);
    expect(said).toEqual([]);

    // Hers, through the same page: the two lines above can fail.
    online.noteChanged(["a"]);
    expect(vi.getTimerCount()).toBe(1);
    expect(said).toEqual(["pending"]);
  });

  /**
   * Someone on a build ahead of the site is in the room (`lib/reloadGate.ts`). This page goes
   * on saving beside them, so what it writes back of theirs must be what they wrote: a field
   * this build has never heard of included.
   */
  it("leaves a newer build's element as that build wrote it, whatever this page saves", async () => {
    const net = network();
    const raw = secret();
    const copy = new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch });
    const { online, edit, peer } = page(copy, [shape("ours")]);
    await online.writeFirstCopy();
    const theirs = { ...shape("theirs", 4), fieldOfTheirs: { any: [1, "two"] } };
    await new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch }).save({
      elements: [theirs],
    });
    const heldOfTheirs = async () =>
      (await stored(net, raw)).find((element) => element.id === "theirs");

    // An edit of ours, on a revision theirs has moved: the copy is read again and merged.
    edit(shape("ours", 2));
    await online.saveNow();
    expect(await heldOfTheirs(), "an edit").toEqual(theirs);

    // An undo or a reorder compares the whole board, on which theirs is not.
    edit(shape("ours", 3));
    online.noteEverything(true);
    await online.saveNow();
    expect(await heldOfTheirs(), "not on this board: not deleted").toEqual(theirs);

    // And on a board that did read it, it is here without what this build does not know.
    peer(shape("theirs", 4));
    edit(shape("ours", 4));
    online.noteEverything(true);
    await online.saveNow();
    expect(await heldOfTheirs(), "stripped here").toEqual(theirs);
    expect((await stored(net, raw)).find(({ id }) => id === "ours")?.version).toBe(4);
  });

  it("writes at most once every 20 seconds while the edits keep coming", async () => {
    // A copy that answers at once: the clock is the only thing under test here.
    const writes: ScenePatch<Shape>[] = [];
    const copy = {
      leaving: false,
      save: async (patch: ScenePatch<Shape>) => {
        writes.push(patch);
      },
    };
    const { edit } = page(copy, [shape("a")]);

    for (let second = 0; second < 60; second += 1) {
      edit(shape("a", second + 2));
      await vi.advanceTimersByTimeAsync(1000);
    }
    await vi.advanceTimersByTimeAsync(60_000);

    // One edit a second for a minute is three throttled writes, not sixty.
    expect(writes).toHaveLength(3);
    expect(ONLINE_COPY_THROTTLE_MS).toBe(20_000);
  });

  /**
   * A large board's save lets the page draw while it is made, so what she does then is no longer
   * only done while it is sent. What is written is the board as it was when the save began.
   */
  it("writes an edit made while a save is being made with the next one", async () => {
    const net = network();
    const raw = secret();
    const scene = Array.from({ length: 1_000 }, (_, i) =>
      shape(`s${i}`, 1, { text: "words ".repeat(200) }),
    );
    let clock = 0;
    let between: (() => void) | null = null;
    const copy = new Copy<Shape>({
      slug: SLUG,
      secret: raw,
      fetch: net.fetch,
      // Each look at it is four milliseconds later: a rest after every block.
      now: () => (clock += 4),
      breathe: async () => {
        between?.();
        between = null;
      },
    });
    const { online, edit, scene: now } = page(copy, scene);
    await online.writeFirstCopy();

    edit(shape("s0", 2));
    // One already written out by then, one not yet, one new: none is half in.
    between = () => {
      edit(shape("s0", 3));
      edit(shape("s999", 2));
      edit(shape("new"));
    };
    await online.saveNow();
    expect(between, "the save never let the page draw").toBeNull();
    const held = await stored(net, raw);
    expect(held).toHaveLength(1_000);
    expect(held[0]?.version).toBe(2);
    expect(held[999]?.version).toBe(1);

    // By the throttle, and not by anything the page has to ask for.
    await vi.advanceTimersByTimeAsync(ONLINE_COPY_THROTTLE_MS);
    vi.useRealTimers();
    await vi.waitFor(async () => expect(await stored(net, raw)).toEqual(now()), 4_000);
  });

  it("sends what is left when the page is hidden, on a keepalive request", async () => {
    const net = network();
    const raw = secret();
    const copy = new Copy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch });
    const { online, edit } = page(copy, [shape("a")]);
    await online.writeFirstCopy();
    edit(shape("a", 2));

    await online.leave();

    const writes = net.sent.filter((request) => request.method === "PUT");
    expect(writes.length, "the pending edit was not sent").toBeGreaterThan(0);
    expect(writes.at(-1)?.keepalive, "a leaving request must ride keepalive").toBe(true);
  });

  describe("the stack that places a save's new shapes", () => {
    /** A copy that is not there yet: each save waits to be answered, its stack then read. */
    function slow() {
      const saves: { land: () => void; fail: () => void; stack: () => string[] }[] = [];
      const save: OnlineCopyStore<Shape>["save"] = (_, { stack } = {}) =>
        new Promise((resolve, reject) => {
          saves.push({
            land: resolve,
            fail: () => reject(new TypeError("the link is down")),
            stack: () => stack!().map(({ id }) => id),
          });
        });
      return { saves, ...page({ leaving: false, save }) };
    }

    it("is this page's, but for somebody who joins", async () => {
      const { saves, online, edit } = slow();
      edit(shape("a"));
      const joined = online.saveForNewcomer();
      expect(saves[0]!.stack()).toEqual([]);
      saves[0]!.land();
      await joined;

      edit(shape("b"));
      void online.saveNow();
      expect(saves[1]!.stack()).toEqual(["a", "b"]);
    });

    it("is this page's again after the save for somebody who joined has failed", async () => {
      const { saves, online, edit } = slow();
      edit(shape("a"));
      const joined = online.saveForNewcomer();
      saves[0]!.fail();
      await joined;
      await vi.advanceTimersByTimeAsync(ONLINE_COPY_THROTTLE_MS);
      expect(saves).toHaveLength(2);
      expect(saves[1]!.stack()).toEqual(["a"]);
    });

    it("is none for the first, once a second joins before their save has landed", async () => {
      const { saves, online, edit } = slow();
      edit(shape("a"));
      const joined = [online.saveForNewcomer(), online.saveForNewcomer()];
      expect(saves[0]!.stack()).toEqual([]);
      saves[0]!.land();
      await Promise.all(joined);

      edit(shape("b"));
      void online.saveNow();
      expect(saves[1]!.stack()).toEqual(["a", "b"]);
    });

    it("is none for the second who joins while the save for the first is under way", async () => {
      const { saves, online, edit } = slow();
      edit(shape("a"));
      const first = online.saveForNewcomer();
      edit(shape("b"));
      void online.saveForNewcomer();
      saves[0]!.land();
      await first;
      expect(saves).toHaveLength(2);
      expect(saves[1]!.stack()).toEqual([]);
    });
  });

  it("is leaving no more once the page is drawn on again: it was only hidden", async () => {
    const net = network();
    const copy = new Copy<Shape>({ slug: SLUG, secret: secret(), fetch: net.fetch });
    const { online, edit } = page(copy, [shape("a")]);
    await online.writeFirstCopy();
    edit(shape("a", 2));
    await online.leave();

    edit(shape("a", 3));
    await online.saveNow();
    expect(net.sent.at(-1), "an edit").toMatchObject({ method: "PUT", keepalive: false });

    await online.leave();
    online.noteEverything(true);
    expect(copy.leaving, "an undo").toBe(false);
  });
});
