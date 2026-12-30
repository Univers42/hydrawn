import { describe, expect, it } from "vitest";
import type { SceneTiming } from "@osionos/draw-engine/types";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import { BandWrites, type BandBoard } from "./bandWrites.ts";

/** A board of three scenes that keeps what it is asked, in order, and answers as told. */
function harness(
  options: { selection?: string[]; held?: string[]; unselectable?: string[]; floor?: number } = {},
) {
  const log: string[] = [];
  let selection = options.selection ?? [];
  const plan: PlayerScene[] = ["one", "two", "three"].map((frameId) => ({
    frameId,
    drawMs: 1000,
    holdMs: 1500,
    transition: "cut",
  }));
  const board: BandBoard = {
    getSelection: () => selection,
    select: (ids) => {
      log.push(`select ${ids.join(",")}`);
      // The engine drops a frame somebody else holds from any selection.
      selection = ids.filter((id) => !options.unselectable?.includes(id));
    },
    setSceneTiming: (patch: SceneTiming) => {
      log.push(`timing ${selection.join(",")} ${JSON.stringify(patch)}`);
      for (const scene of plan) {
        if (!selection.includes(scene.frameId)) continue;
        if (patch.hold !== undefined) scene.holdMs = Math.max(patch.hold, options.floor ?? 0);
      }
    },
    setPresentationPath: (ids) => log.push(`path ${ids.join(",")}`),
    scenePlan: () => plan,
  };
  const writes = new BandWrites({
    run: (action) => {
      log.push("run");
      action(board);
    },
    held: (frameId) => options.held?.includes(frameId) ?? false,
    aside: (write) => {
      log.push("aside");
      write();
      log.push("back");
    },
  });
  return { writes, log, selected: () => selection };
}

describe("a scene's length, from the timeline", () => {
  it("selects the scene and writes once, with the moment looked at set aside", () => {
    const { writes, log, selected } = harness();
    expect(writes.length("two", 4000)).toEqual({ lengthMs: 4000, longer: false });
    expect(log).toEqual(["aside", "run", "select two", 'timing two {"hold":3000}', "back"]);
    expect(selected(), "and it is left selected").toEqual(["two"]);
  });

  it("selects only when the selection is not exactly that scene", () => {
    const { writes, log } = harness({ selection: ["two"] });
    writes.length("two", 4000);
    expect(log.some((line) => line.startsWith("select"))).toBe(false);
  });

  it("changes one scene when two are selected", () => {
    const { writes, log } = harness({ selection: ["one", "two"] });
    writes.length("two", 4000);
    expect(log).toContain('timing two {"hold":3000}');
  });

  it("writes nothing to a scene that would not be selected", () => {
    const { writes, log } = harness({ selection: ["one"], unselectable: ["two"] });
    expect(writes.length("two", 4000)).toBeNull();
    expect(writes.seam("two", true)).toBe(false);
    expect(log.filter((line) => line.startsWith("timing"))).toEqual([]);
  });

  it("says a scene is longer than was asked: than its drawing, and than its acts", () => {
    const { writes, log } = harness();
    expect(writes.length("two", 400)).toEqual({ lengthMs: 1000, longer: true });
    expect(log).toContain('timing two {"hold":0}');
    const acted = harness({ floor: 800 });
    expect(acted.writes.length("two", 1200)).toEqual({ lengthMs: 1800, longer: true });
  });

  it("writes nothing to a scene somebody else holds, nor to one that is gone", () => {
    const { writes, log } = harness({ held: ["two"] });
    expect(writes.length("two", 4000)).toBeNull();
    expect(log).toEqual([]);
    expect(writes.length("gone", 4000)).toBeNull();
    expect(log.some((line) => line.startsWith("timing"))).toBe(false);
  });
});

describe("a seam, from the timeline", () => {
  it("is written on the scene being left", () => {
    const { writes, log } = harness();
    expect(writes.seam("one", true)).toBe(true);
    expect(writes.seam("one", false)).toBe(true);
    expect(log.filter((line) => line.startsWith("timing"))).toEqual([
      'timing one {"transition":"fly"}',
      'timing one {"transition":"cut"}',
    ]);
  });
});

describe("the order, from the timeline", () => {
  const IDS = ["one", "two", "three"];

  it("is written once, as the whole order, and selects nothing", () => {
    const { writes, log } = harness({ selection: ["three"] });
    expect(writes.order(IDS, 0, 2)).toBe(true);
    expect(log).toEqual(["aside", "run", "path two,three,one", "back"]);
  });

  it("is not written when nothing moved", () => {
    const { writes, log } = harness();
    expect(writes.order(IDS, 1, 1)).toBe(false);
    expect(writes.order(IDS, 2, 9)).toBe(false);
    expect(log).toEqual([]);
  });

  it("is refused for a scene somebody else holds: the engine would take it", () => {
    const { writes, log } = harness({ held: ["one"] });
    expect(writes.order(IDS, 0, 2)).toBe(false);
    expect(log).toEqual([]);
    expect(writes.order(IDS, 2, 1), "another one moves").toBe(true);
  });
});
