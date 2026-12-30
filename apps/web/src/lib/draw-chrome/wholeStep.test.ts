import { describe, expect, it } from "vitest";
import { WholeStep } from "./wholeStep.ts";

/** A board whose slides are each decoded after so many asks, and a frame the test turns. */
function setup(asks: Record<string, number>, board = Object.keys(asks).length) {
  const log: string[] = [];
  let next: (() => void) | null = null;
  let left = board;
  const step = new WholeStep({
    slideReady: (frameId) => {
      const more = asks[frameId] ?? 0;
      if (more > 0) asks[frameId] = more - 1;
      return more <= 0;
    },
    allReady: () => left-- <= 0,
    release: () => log.push("release"),
    raf: (run) => {
      expect(next, "one frame asked for at a time").toBeNull();
      next = run;
      return 1;
    },
    caf: () => (next = null),
  });
  return {
    step,
    log,
    go: (name: string) => step.to(name, (fly) => log.push(`${fly ? "fly" : "cut"} ${name}`)),
    turn: (times = 1) => {
      for (let i = 0; i < times; i++) {
        const run = next;
        next = null;
        run?.();
      }
    },
    ticking: () => next !== null,
  };
}

describe("a step of a presentation, by hand", () => {
  it("flies at once on a board with every picture there, and asks for no frame", () => {
    const { go, log, ticking } = setup({}, 0);
    go("one");
    go("two");
    expect(log).toEqual(["fly one", "fly two"]);
    expect(ticking(), "nothing ticks on a board with nothing to wait for").toBe(false);
  });

  it("stays where it is until the slide is whole, and is then simply there", () => {
    const { go, log, turn } = setup({ one: 0, two: 2 }, 100);
    go("one");
    expect(log).toEqual(["cut one"]);
    go("two");
    expect(log, "a step to a slide of empty boxes").toEqual(["cut one"]);
    turn();
    expect(log).toEqual(["cut one"]);
    turn();
    expect(log).toEqual(["cut one", "cut two"]);
  });

  it("goes only to the last slide asked for while it waited", () => {
    const { go, log, turn } = setup({ two: 5, three: 5, four: 1 }, 100);
    for (const each of ["two", "three", "four"]) go(each);
    turn(10);
    expect(log).toEqual(["cut four"]);
  });

  it("gets the rest of the board ready while a slide is looked at, and flies from then on", () => {
    const { go, log, turn, ticking } = setup({ one: 0, two: 0 }, 3);
    go("one");
    turn(3);
    expect(ticking(), "all of it is there: nothing more to ask").toBe(false);
    go("two");
    expect(log).toEqual(["cut one", "fly two"]);
  });

  it("is let go by a play, which gets its own scenes ready, and begins again after it", () => {
    const { step, go, log, turn, ticking } = setup({ one: 0, two: 3 }, 2);
    go("one");
    turn(2);
    go("two");
    step.cancel();
    expect(ticking()).toBe(false);
    turn(5);
    expect(log, "a wait that was cancelled never lands").toEqual(["cut one", "fly two"]);
  });

  it("lets the pictures go with the presentation", () => {
    const { step, go, log, turn, ticking } = setup({ one: 4 }, 100);
    go("one");
    step.stop();
    turn(9);
    expect(ticking()).toBe(false);
    expect(log).toEqual(["release"]);
  });

  it("does not wait for a slide that is no frame", () => {
    const { step, log } = setup({}, 100);
    step.to(null, (fly) => log.push(String(fly)));
    expect(log).toEqual(["true"]);
  });
});
