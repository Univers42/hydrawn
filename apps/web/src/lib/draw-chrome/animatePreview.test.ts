import type { AnimationDraft } from "@osionos/draw-engine/types";
import { describe, expect, it } from "vitest";
import {
  AnimatePreview,
  asItIs,
  type Choice,
  FIRST_PICTURE_MS,
  type PreviewState,
  STILL_MS,
} from "./animatePreview.ts";

const POP: Choice = {
  group: "enter",
  row: "enter",
  value: "pop",
  name: "Pop",
  draft: { enter: { kind: "pop" } },
  same: false,
};
const SLIDE: Choice = {
  ...POP,
  value: "slide",
  name: "Slide",
  draft: { enter: { kind: "slide" } },
};
const BOB: Choice = {
  group: "move",
  row: "move-0",
  value: "bob",
  name: "Bob",
  draft: { move: { index: 0, kind: "bob" } },
  same: false,
};

/** A board, a clock and frames that go by when told to. */
function board() {
  let clock = 0;
  let last = 0;
  const frames = new Map<number, () => void>();
  const timers = new Map<number, { run: () => void; at: number }>();
  /** What the engine was asked for: the draft and the moment, `still`, or `clear`. */
  const log: string[] = [];
  const states: PreviewState[] = [];
  const facts = {
    length: 400,
    ready: true,
    flight: 0,
    /** How often the view was moved to it. */
    brought: 0,
    lessMotion: false,
    revision: 1,
    /** How long the engine takes over its first picture. */
    slow: 0,
  };
  const name = (draft: AnimationDraft): string => JSON.stringify(draft);
  const preview = new AnimatePreview({
    now: () => clock,
    raf: (run) => {
      frames.set(++last, run);
      return last;
    },
    caf: (handle) => void frames.delete(handle),
    after: (run, ms) => {
      timers.set(++last, { run, at: clock + ms });
      return last;
    },
    cancel: (timer) => void timers.delete(timer),
    show: (draft, tMs) => {
      log.push(tMs === undefined ? `still ${name(draft)}` : `${Math.round(tMs)} ${name(draft)}`);
      return facts.length;
    },
    clear: () => log.push("clear"),
    ready: () => facts.ready,
    bring: () => {
      facts.brought += 1;
      return facts.flight;
    },
    lessMotion: () => facts.lessMotion,
    revision: () => facts.revision,
    onChange: (state) => states.push(state),
  });
  /** One frame of the page, `ms` later. */
  const frame = (ms = 10): void => {
    clock += ms + facts.slow;
    facts.slow = 0;
    for (const [timer, { run, at }] of [...timers]) {
      if (at > clock) continue;
      timers.delete(timer);
      run();
    }
    const due = [...frames.values()];
    frames.clear();
    for (const run of due) run();
  };
  const write = () => {
    facts.revision += 1;
  };
  return { preview, facts, log, states, frame, write, idle: () => frames.size + timers.size === 0 };
}

const pop = JSON.stringify(POP.draft);
const kept = JSON.stringify({ enter: {} });

describe("a choice being tried", () => {
  it("plays once, from nothing to there, and puts the thing back", () => {
    const { preview, log, frame, idle } = board();
    preview.try(POP, "mouse");
    expect(log).toEqual([`0 ${pop}`]);
    for (let i = 0; i < 60; i += 1) frame();
    expect(log[1]).toBe(`10 ${pop}`);
    expect(log.at(-2)).toBe(`390 ${pop}`);
    expect(log.at(-1)).toBe("clear");
    expect(idle()).toBe(true);
    expect(preview.current.trying?.choice).toBe(POP);
  });

  it("writes nothing, and leaving it puts the thing back at once", () => {
    const { preview, log, frame, facts, idle } = board();
    preview.try(POP, "mouse");
    frame();
    frame();
    preview.leave();
    expect(log.at(-1)).toBe("clear");
    expect(idle()).toBe(true);
    expect(facts.revision).toBe(1);
    expect(preview.current).toEqual({ trying: null, kept: null, still: false });
  });

  it("gives way to the next one, and only the next one is played", () => {
    const { preview, log, frame } = board();
    preview.try(POP, "keys");
    frame();
    preview.try(SLIDE, "keys");
    const from = log.length;
    for (let i = 0; i < 60; i += 1) frame();
    expect(log.slice(from).some((line) => line.includes("pop"))).toBe(false);
    expect(log.filter((line) => line === "clear")).toHaveLength(1);
  });

  it("is nothing when there is nothing to see", () => {
    const { preview, log, facts, idle } = board();
    facts.length = 0;
    preview.try({ ...BOB, value: "still", draft: { move: { index: 0, kind: null } } }, "mouse");
    expect(log.at(-1)).toBe("clear");
    expect(idle()).toBe(true);
  });
});

describe("a choice that is kept", () => {
  it("is written, and plays as the thing now is", () => {
    const { preview, log, frame, write } = board();
    preview.keep(POP, () => {
      log.push("write");
      write();
    });
    expect(log.slice(0, 2)).toEqual(["write", `0 ${kept}`]);
    for (let i = 0; i < 60; i += 1) frame();
    expect(log.at(-1)).toBe("clear");
    expect(preview.current.kept).toMatchObject({ choice: POP, wrote: true });
  });

  it("goes on being said while another is tried, and after it", () => {
    const { preview, write } = board();
    preview.keep(POP, write);
    preview.try(SLIDE, "mouse");
    expect(preview.current.kept?.choice).toBe(POP);
    preview.leave();
    expect(preview.current).toMatchObject({ trying: null, kept: { choice: POP } });
  });

  it("has nothing to undo when it wrote nothing", () => {
    const { preview } = board();
    preview.keep(POP, () => undefined);
    expect(preview.current.kept?.wrote).toBe(false);
  });

  it("is forgotten at the next edit, so its Undo never undoes anything else", () => {
    const { preview, write } = board();
    preview.keep(POP, write);
    preview.readBack();
    expect(preview.current.kept).not.toBeNull();
    write();
    preview.readBack();
    expect(preview.current.kept).toBeNull();
  });

  it("is forgotten with the selection", () => {
    const { preview, log, frame, write, idle } = board();
    preview.keep(POP, write);
    frame();
    preview.forget();
    expect(log.at(-1)).toBe("clear");
    expect(idle()).toBe(true);
    expect(preview.current).toEqual({ trying: null, kept: null, still: false });
  });

  it("is not played beside the scene that is playing it", () => {
    const { preview, log, write, idle } = board();
    preview.keep(BOB, write, true);
    expect(log).toEqual([]);
    expect(idle()).toBe(true);
    expect(preview.current.kept?.choice).toBe(BOB);
  });

  it("shows the half it is about, as it is", () => {
    expect(asItIs(POP.draft)).toEqual({ enter: {} });
    expect(asItIs(BOB.draft)).toEqual({ move: {} });
    expect(asItIs({ move: {}, acts: true })).toEqual({ move: {}, acts: true });
  });
});

describe("before it can be seen", () => {
  it("waits for the pictures, and then plays from the start", () => {
    const { preview, log, frame, facts } = board();
    facts.ready = false;
    preview.try(POP, "mouse");
    for (let i = 0; i < 30; i += 1) frame();
    expect(log).toEqual([]);
    facts.ready = true;
    frame();
    expect(log).toEqual([`0 ${pop}`]);
    frame();
    frame();
    expect(log[1]).toBe(`10 ${pop}`);
  });

  it("waits for the view to get there, once it is kept or asked for", () => {
    const { preview, log, frame, facts, write } = board();
    facts.flight = 250;
    preview.keep(POP, write);
    for (let i = 0; i < 24; i += 1) frame();
    expect(log).toEqual([]);
    frame();
    expect(log).toEqual([`0 ${kept}`]);
    expect(facts.brought).toBe(1);
    preview.try(SLIDE, "mouse");
    preview.showIt();
    expect(facts.brought).toBe(2);
  });

  it("leaves the view where it is while a choice is only looked at", () => {
    const { preview, log, facts } = board();
    facts.flight = 250;
    preview.try(POP, "mouse");
    expect(log, "shown at once, where it is").toEqual([`0 ${pop}`]);
    preview.try(SLIDE, "keys");
    expect(facts.brought).toBe(0);
  });

  it("does not play when it was left meanwhile", () => {
    const { preview, log, frame, facts, idle } = board();
    facts.ready = false;
    preview.try(POP, "mouse");
    preview.leave();
    facts.ready = true;
    frame();
    expect(log).toEqual([]);
    expect(idle()).toBe(true);
  });
});

describe("a still moment instead", () => {
  it("is what somebody who asked for less motion sees, until it is asked to play", () => {
    const { preview, log, frame, facts, idle } = board();
    facts.lessMotion = true;
    preview.try(POP, "mouse");
    expect(log).toEqual([`still ${pop}`]);
    expect(preview.current.still).toBe(true);
    // Nothing goes on moving behind it, and it stays while it is looked at.
    expect(idle()).toBe(true);
    preview.showIt();
    expect(preview.current.still).toBe(false);
    for (let i = 0; i < 60; i += 1) frame();
    expect(log).toContain(`200 ${pop}`);
    expect(log.at(-1)).toBe("clear");
  });

  it("is what a board too heavy to start in time shows", () => {
    const { preview, log, frame, facts } = board();
    facts.slow = FIRST_PICTURE_MS;
    preview.try(POP, "mouse");
    frame();
    expect(log).toEqual([`0 ${pop}`, `still ${pop}`]);
    expect(preview.current.still).toBe(true);
    // Asked for, it plays however long the first picture takes.
    facts.slow = FIRST_PICTURE_MS;
    preview.showIt();
    frame();
    frame();
    expect(log.at(-1)).toBe(`10 ${pop}`);
  });

  it("is not left on the drawing once the choice is kept", () => {
    const { preview, log, frame, facts, write } = board();
    facts.lessMotion = true;
    preview.keep(POP, write);
    expect(log).toEqual([`still ${kept}`]);
    frame(STILL_MS - 1);
    expect(log).toHaveLength(1);
    frame(1);
    expect(log.at(-1)).toBe("clear");
    // "Show it" is still there to press.
    expect(preview.current.still).toBe(true);
    preview.showIt();
    expect(log.at(-1)).toBe(`0 ${kept}`);
  });

  it("is not offered of what there is nothing to see of", () => {
    const { preview, facts } = board();
    facts.lessMotion = true;
    facts.length = 0;
    preview.try(BOB, "mouse");
    expect(preview.current.still).toBe(false);
  });
});

describe("something else", () => {
  it("ends what is shown, and leaves the line its Undo", () => {
    const { preview, log, frame, write, idle } = board();
    preview.keep(POP, write);
    frame();
    preview.stop();
    expect(log.at(-1)).toBe("clear");
    expect(idle()).toBe(true);
    expect(preview.current.kept?.choice).toBe(POP);
  });

  it("clears nothing when nothing is shown", () => {
    const { preview, log } = board();
    preview.stop();
    preview.leave();
    preview.forget();
    expect(log).toEqual([]);
  });

  it("ends it when the engine has let go of it: a scene played, a peer's delete", () => {
    const { preview, frame, facts, idle } = board();
    preview.try(POP, "mouse");
    frame();
    facts.length = 0;
    frame();
    expect(idle()).toBe(true);
  });
});
