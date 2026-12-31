import { describe, expect, it } from "vitest";
import type { ScenePatch, StampedElement } from "../autosave/sceneDiff.ts";
import { SceneMirror, type MirrorDelta } from "../autosave/sceneMirror.ts";
import { SceneAutosaver } from "../autosave/autosaver.ts";
import { OnlineCopy } from "../draw-chrome/onlineCopy.ts";
import { noteChange } from "./noteChange.ts";

const shape = (id: string, version = 1): StampedElement => ({
  id,
  version,
  versionNonce: version * 10,
  updated: version,
  isDeleted: false,
});

/**
 * A page with a, b and c on it, which both savers know, over the real diff: what each one
 * sends for a change is what is held here, not which of its methods was called.
 */
function page() {
  const scene = [shape("a"), shape("b"), shape("c")];
  const live = new SceneMirror<StampedElement>();
  live.replace(scene);
  const sent: Record<"own" | "online", ScenePatch<StampedElement>[]> = { own: [], online: [] };
  const from = { readScene: () => live.elements, lookup: live.lookup };
  const own = new SceneAutosaver<StampedElement>({
    ...from,
    send: async (patch) => void sent.own.push(patch),
  });
  const online = new OnlineCopy<StampedElement>({
    ...from,
    slug: "shared",
    copy: { leaving: false, save: async (patch) => void sent.online.push(patch) },
  });
  own.tracker.reset(scene);
  online.resetKnown(scene);
  const settle = async () => {
    await own.flush();
    await online.saveNow();
    return sent;
  };
  return {
    async delta(change: MirrorDelta<StampedElement>, origin: "local" | "remote" = "local") {
      live.apply(change);
      noteChange(change, origin, own.tracker, online);
      return settle();
    },
    async whole(elements: StampedElement[], origin: "local" | "remote" = "local") {
      // Taken for a move, whatever it is: what an undo of a colour does is `sharedOrder.test.ts`.
      noteChange({ ...live.replace(elements), moved: true }, origin, own.tracker, online);
      return settle();
    },
  };
}

/** What both savers send, when it is the same for both. */
const both = (patch: ScenePatch<StampedElement>) => ({ own: [patch], online: [patch] });

describe("noteChange, her own change", () => {
  it("a z-order command alone: its order goes to both", async () => {
    const order = ["c", "a", "b"];
    expect(await page().delta({ updated: [], removed: [], order })).toEqual(
      both({ elements: [], order }),
    );
  });

  it("an order with changed elements: both go to both", async () => {
    const order = ["b", "a", "c"];
    expect(await page().delta({ updated: [shape("a", 2)], removed: [], order })).toEqual(
      both({ elements: [shape("a", 2)], order }),
    );
  });

  it("a shape that joins a frame goes to its place in both", async () => {
    const order = ["a", "new", "b", "c"];
    expect(await page().delta({ updated: [shape("new")], removed: [], order })).toEqual(
      both({ elements: [shape("new")], order }),
    );
  });

  it("nothing moved in the stack: what changed, and no order", async () => {
    expect(await page().delta({ updated: [shape("b", 2)], removed: [] })).toEqual(
      both({ elements: [shape("b", 2)] }),
    );
  });

  it("a shape taken away goes to both as deleted", async () => {
    const sent = await page().delta({ updated: [], removed: ["b"] });
    for (const [patch] of [sent.own, sent.online]) {
      expect(patch?.elements).toMatchObject([{ id: "b", isDeleted: true }]);
      expect(patch?.order).toBeUndefined();
    }
  });

  it("a whole scene, an undo: what it changed goes to both", async () => {
    const order = ["c", "b", "a"];
    expect(await page().whole([shape("c"), shape("b", 2), shape("a")])).toEqual(
      both({ elements: [shape("b", 2)], order }),
    );
  });

  it("a drawing that is not shared has one saver to tell", () => {
    const told: string[] = [];
    const own = {
      noteChanged: () => void told.push("changed"),
      noteEverything: () => void told.push("everything"),
      noteTheirs: () => void told.push("theirs"),
    };
    noteChange({ updated: [], removed: [], order: ["a"] }, "local", own, null);
    expect(told.at(-1)).toBe("everything");
  });
});

describe("noteChange, a peer's change", () => {
  it("their whole scene that moves nothing here is no order of hers", async () => {
    const sent = await page().whole([shape("a"), shape("b"), shape("c")], "remote");
    expect(sent).toEqual({ own: [], online: [] });
  });

  it("is kept in this browser, and left to the peer in the copy", async () => {
    const sent = await page().delta({ updated: [shape("a", 2)], removed: [] }, "remote");
    expect(sent).toEqual({ own: [{ elements: [shape("a", 2)] }], online: [] });
  });

  it("their order too, in a delta or in a whole scene", async () => {
    const order = ["c", "a", "b"];
    const patch = { elements: [], order };
    expect(await page().delta({ updated: [], removed: [], order }, "remote")).toEqual({
      own: [patch],
      online: [],
    });
    expect(await page().whole([shape("c"), shape("a"), shape("b")], "remote")).toEqual({
      own: [patch],
      online: [],
    });
  });

  it("shapes a peer drew, restacked by her: the order is hers to write", async () => {
    const hers = page();
    await hers.delta({ updated: [shape("y"), shape("z")], removed: [] }, "remote");
    const order = ["a", "b", "c", "z", "y"];
    const sent = await hers.delta({ updated: [], removed: [], order });
    expect(sent.online).toEqual([{ elements: [shape("z"), shape("y")], order }]);
  });

  /**
   * c went to the back in a peer's hands, and their page wrote that to the copy. Hers brings
   * it back to where it was when she came in: to the copy that is a new order all the same.
   */
  it("their order undone by hers is hers to write, though it is the one she came in on", async () => {
    const hers = page();
    await hers.whole([shape("c"), shape("a"), shape("b")], "remote");
    const order = ["a", "b", "c"];
    const sent = await hers.delta({ updated: [], removed: [], order });
    expect(sent.online).toEqual([{ elements: [], order }]);
    expect(sent.own.at(-1)).toEqual({ elements: [], order });
  });

  it("and once hers is written, what she changes next takes no order with it", async () => {
    const hers = page();
    await hers.whole([shape("c"), shape("a"), shape("b")], "remote");
    await hers.delta({ updated: [], removed: [], order: ["a", "b", "c"] });
    const sent = await hers.whole([shape("a", 2), shape("b"), shape("c")]);
    expect(sent.online.at(-1)).toEqual({ elements: [shape("a", 2)] });
  });
});
