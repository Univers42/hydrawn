import { describe, expect, it } from "vitest";
import { SceneScrub, momentOf, sameMoment, sameSelection, type Moment } from "./scrub.ts";

function harness(readyAfter = 0) {
  const log: string[] = [];
  const frames: Array<(() => void) | null> = [];
  const seen: Array<Moment | null> = [];
  const again: boolean[] = [];
  let asked = 0;
  const scrub = new SceneScrub({
    ready: (frameId) => {
      asked += 1;
      log.push(`ready? ${frameId}`);
      return asked > readyAfter;
    },
    show: (frameId, tMs, showMs, before) => {
      log.push(`show ${frameId} ${tMs} ${showMs}`);
      again.push(before);
    },
    clear: () => log.push("clear"),
    raf: (run) => frames.push(run) - 1,
    caf: (handle) => {
      frames[handle] = null;
    },
    onChange: (at) => seen.push(at),
  });
  /** Runs the frames asked for so far; ones they ask for wait for the next call. */
  const frame = (): void => {
    const due = frames.splice(0, frames.length);
    for (const run of due) run?.();
  };
  return { scrub, log, seen, again, frame, pending: () => frames.filter(Boolean).length };
}

describe("a moment of a scene, from the slider", () => {
  it("shows the moment once the scene is ready, on the scene's own clock", () => {
    const { scrub, log, seen } = harness();
    scrub.to("one", 1200);
    expect(log).toEqual(["ready? one", "show one 1200 1200"]);
    expect(scrub.current).toEqual({ frameId: "one", tMs: 1200 });
    expect(seen).toEqual([{ frameId: "one", tMs: 1200 }]);
  });

  it("shows nothing of a scene whose pictures are not ready, and asks again each frame", () => {
    const { scrub, log, frame, pending } = harness(2);
    scrub.to("one", 800);
    expect(log).toEqual(["ready? one"]);
    expect(pending()).toBe(1);
    frame();
    expect(log).toEqual(["ready? one", "ready? one"]);
    frame();
    expect(log.at(-1)).toBe("show one 800 800");
    expect(pending()).toBe(0);
  });

  it("shows the last moment asked for, and asks for one frame however fast she drags", () => {
    const { scrub, log, frame, pending } = harness(3);
    scrub.to("one", 100);
    scrub.to("one", 300);
    scrub.to("one", 900);
    expect(pending(), "one frame asked for, not three").toBe(1);
    frame();
    expect(log.filter((line) => line.startsWith("show"))).toEqual(["show one 900 900"]);
  });

  it("puts the board back when it is let go, and only if it had shown anything", () => {
    const shown = harness();
    shown.scrub.to("one", 500);
    shown.scrub.stop();
    expect(shown.log.at(-1)).toBe("clear");
    expect(shown.scrub.current).toBeNull();
    expect(shown.seen.at(-1)).toBeNull();

    const waiting = harness(5);
    waiting.scrub.to("one", 500);
    waiting.scrub.stop();
    expect(waiting.log).toEqual(["ready? one"]);
    expect(waiting.pending(), "the frame it was waiting on is let go").toBe(0);
    waiting.frame();
    expect(waiting.log, "and a late frame shows nothing").toEqual(["ready? one"]);
  });

  it("does nothing when let go at rest", () => {
    const { scrub, log, seen } = harness();
    scrub.stop();
    expect(log).toEqual([]);
    expect(seen).toEqual([]);
  });

  it("never looks before a scene's start", () => {
    const { scrub, log } = harness();
    scrub.to("one", -40);
    expect(log.at(-1)).toBe("show one 0 0");
  });
});

describe("a write while a moment is up", () => {
  const lasting =
    (lengths: Record<string, number>) =>
    (frameId: string): number | null =>
      lengths[frameId] ?? null;

  it("lands on the board as it is, and the moment comes back", () => {
    const { scrub, log } = harness();
    scrub.to("one", 1200);
    log.length = 0;
    scrub.aside(() => log.push("write"), lasting({ one: 3000 }));
    expect(log).toEqual(["clear", "write", "ready? one", "show one 1200 1200"]);
    expect(scrub.current).toEqual({ frameId: "one", tMs: 1200 });
  });

  it("comes back even when the write itself let the moment go", () => {
    // A write that selects its scene first fires the board's selection event, which lets
    // go of whatever is being looked at.
    const { scrub } = harness();
    scrub.to("one", 1200);
    scrub.aside(() => scrub.stop(), lasting({ one: 3000 }));
    expect(scrub.current).toEqual({ frameId: "one", tMs: 1200 });
  });

  it("comes back cut to a scene that is shorter now, and not at all when it is gone", () => {
    const { scrub, log } = harness();
    scrub.to("one", 1200);
    scrub.aside(() => {}, lasting({ one: 800 }));
    expect(log.at(-1)).toBe("show one 800 800");
    scrub.aside(() => {}, lasting({}));
    expect(scrub.current).toBeNull();
    expect(log.at(-1)).toBe("clear");
  });

  it("comes back after a write that threw, which is still heard", () => {
    const { scrub } = harness();
    scrub.to("one", 1200);
    const broken = (): void => {
      throw new Error("the engine gave up");
    };
    expect(() => scrub.aside(broken, lasting({ one: 3000 }))).toThrow("the engine gave up");
    expect(scrub.current).toEqual({ frameId: "one", tMs: 1200 });
  });

  it("is only the write with nothing up", () => {
    const { scrub, log, seen } = harness();
    scrub.aside(() => log.push("write"), lasting({ one: 3000 }));
    expect(log).toEqual(["write"]);
    expect(seen).toEqual([]);
  });

  it("`again` shows the same moment of a scene changed from elsewhere, and clears nothing", () => {
    const { scrub, log } = harness();
    scrub.to("one", 1200);
    log.length = 0;
    scrub.again(lasting({ one: 3000 }));
    expect(log).toEqual(["ready? one", "show one 1200 1200"]);
    scrub.again(lasting({ one: 500 }));
    expect(scrub.current).toEqual({ frameId: "one", tMs: 500 });
    scrub.again(lasting({}));
    expect(scrub.current).toBeNull();
    log.length = 0;
    scrub.again(lasting({ one: 500 }));
    expect(log, "nothing to do at rest").toEqual([]);
  });
});

describe("a moment asked for, and one only put back", () => {
  const length = (): number => 3000;

  it("is new each time it is asked for, the same one too", () => {
    const { scrub, again } = harness();
    scrub.to("one", 1200);
    scrub.stop();
    scrub.to("one", 1200);
    scrub.to("one", 1200);
    expect(again).toEqual([false, false, false]);
  });

  it("is not new after a write, nor after an undo, cut shorter or not", () => {
    const { scrub, again } = harness();
    scrub.to("one", 1200);
    scrub.aside(() => {}, length);
    scrub.again(length);
    scrub.again(() => 800);
    expect(again).toEqual([false, true, true, true]);
    scrub.to("one", 800);
    expect(again.at(-1), "and new when it is asked for next").toBe(false);
  });

  it("is still new when a write came before it could be shown", () => {
    const { scrub, again, frame } = harness(3);
    scrub.to("one", 1200);
    scrub.aside(() => {}, length);
    scrub.again(length);
    frame();
    expect(again).toEqual([false]);
  });
});

describe("the same moment, and the same selection", () => {
  it("are told apart from another", () => {
    const one = { frameId: "one", tMs: 5 };
    expect(sameMoment(one, { ...one })).toBe(true);
    expect(sameMoment(null, null)).toBe(true);
    for (const other of [null, { frameId: "two", tMs: 5 }, { frameId: "one", tMs: 6 }]) {
      expect(sameMoment(one, other)).toBe(false);
    }
    expect(sameSelection(["a", "b"], ["b", "a"])).toBe(true);
    expect(sameSelection([], [])).toBe(true);
    for (const now of [[], ["a"], ["a", "c"], ["a", "b", "c"]]) {
      expect(sameSelection(["a", "b"], now)).toBe(false);
    }
  });
});

describe("the slider's value as a moment", () => {
  it("stays inside the scene and is a whole millisecond", () => {
    expect(momentOf(1234.4, 5600)).toBe(1234);
    expect(momentOf(-5, 5600)).toBe(0);
    expect(momentOf(9000, 5600)).toBe(5600);
    expect(momentOf(Number.NaN, 5600)).toBe(0);
    expect(momentOf(10, -1)).toBe(0);
  });
});
