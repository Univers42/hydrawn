import { describe, expect, it } from "vitest";
import type { SceneTiming } from "@osionos/draw-engine/types";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import { BandWrites, type BandBoard } from "./bandWrites.ts";

/** A board of three scenes that keeps what it is asked, in order, and answers as told. */
function harness(
  options: {
    selection?: string[];
    held?: string[];
    unselectable?: string[];
    /** The hold what a scene waits for keeps it at. */
    floor?: number;
    /** What that is: something that still moves, unless it is the pen that draws. */
    waitsFor?: "acts" | "pen";
    /** The hold every scene has to begin with. */
    holdMs?: number;
  } = {},
) {
  const log: string[] = [];
  let selection = options.selection ?? [];
  const plan: PlayerScene[] = ["one", "two", "three"].map((frameId) => ({
    frameId,
    drawMs: 1000,
    holdMs: options.holdMs ?? 1500,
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
    // As the engine answers: a scene of another length each time, never the same object.
    scenePlan: () => plan.map((scene) => ({ ...scene })),
    selectionStyle: () => {
      const scene = plan.find((each) => each.frameId === selection[0]);
      const from = scene && scene.holdMs === options.floor ? (options.waitsFor ?? "acts") : "hold";
      return { scene: { from } } as ReturnType<BandBoard["selectionStyle"]>;
    },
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
  return { writes, log, plan, selected: () => selection };
}

describe("a scene's length, from the timeline", () => {
  it("selects the scene and writes once, with the moment looked at set aside", () => {
    const { writes, log, selected } = harness();
    expect(writes.length("two", 4000)).toEqual({ lengthMs: 4000, kept: null });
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

  it("says what kept a scene longer than was asked: its drawing, or what still moves", () => {
    const { writes, log } = harness();
    expect(writes.length("two", 400)).toEqual({ lengthMs: 1000, kept: "drawing" });
    expect(log).toContain('timing two {"hold":0}');
    const acted = harness({ floor: 800 });
    expect(acted.writes.length("two", 1200)).toEqual({ lengthMs: 1800, kept: "moving" });
  });

  it("writes no hold on a scene that is as short as it can be already", () => {
    const timings = (log: string[]) => log.filter((line) => line.startsWith("timing"));
    // Its voice ends within its drawing: no hold, and none typed.
    const drawn = harness({ holdMs: 0 });
    expect(drawn.writes.length("two", 400)).toEqual({ lengthMs: 1000, kept: "drawing" });
    expect(timings(drawn.log)).toEqual([]);
    const acted = harness({ floor: 800, holdMs: 800 });
    expect(acted.writes.length("two", 1200)).toEqual({ lengthMs: 1800, kept: "moving" });
    expect(timings(acted.log)).toEqual([]);
    // Longer is another matter.
    expect(drawn.writes.length("two", 1500)).toEqual({ lengthMs: 1500, kept: null });
    expect(timings(drawn.log)).toEqual(['timing two {"hold":500}']);
  });

  it("says it was the pen leaving, and types no hold under that either", () => {
    const { writes, log } = harness({ floor: 350, waitsFor: "pen" });
    expect(writes.length("two", 1100)).toEqual({ lengthMs: 1350, kept: "pen" });
    const before = log.filter((line) => line.startsWith("timing"));
    expect(before).toHaveLength(1);
    expect(writes.length("two", 1100)).toEqual({ lengthMs: 1350, kept: "pen" });
    expect(log.filter((line) => line.startsWith("timing"))).toEqual(before);
  });

  it("asked for less than nothing, a scene with nothing drawn in it is kept by nothing", () => {
    const { writes, plan } = harness();
    plan[1]!.drawMs = 0;
    expect(writes.length("two", -300)).toEqual({ lengthMs: 0, kept: null });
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
