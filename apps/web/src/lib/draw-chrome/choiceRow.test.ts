import { describe, expect, it } from "vitest";
import {
  choiceForKey,
  initials,
  Pointing,
  REST_MS,
  rowTakesKey,
  STILL_LINGER_MS,
} from "./choiceRow.ts";
import { ANIMATE_COLUMNS, ENTER_KIND_OPTIONS, MOTION_KIND_OPTIONS } from "./inspector.ts";

const key = (name: string, held: Partial<KeyboardEvent> = {}) => ({
  key: name,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  ...held,
});

const enters = initials(ENTER_KIND_OPTIONS.map((option) => option.label));
const at = (kind: string): number =>
  ENTER_KIND_OPTIONS.findIndex((option) => option.value === kind);
/** Which entrance a key goes to from `kind`, both by the engine's words. */
const from = (name: string, kind: string): string | undefined => {
  const next = choiceForKey(key(name), at(kind), enters, ANIMATE_COLUMNS);
  return next === null ? undefined : ENTER_KIND_OPTIONS[next]?.value;
};

describe("where a key goes in a row of choices", () => {
  it("goes left and right through all of them, and round", () => {
    expect(from("ArrowRight", "draw")).toBe("fade");
    expect(from("ArrowRight", "pop")).toBe("none");
    expect(from("ArrowRight", "wipe")).toBe("draw");
    expect(from("ArrowLeft", "draw")).toBe("wipe");
  });

  it("goes up and down by lines, and stays at the first and the last", () => {
    expect(from("ArrowDown", "fade")).toBe("none");
    expect(from("ArrowUp", "none")).toBe("fade");
    expect(from("ArrowUp", "fade")).toBe("fade");
    expect(from("ArrowDown", "wipe")).toBe("wipe");
  });

  it("lands on the last one when the line below is short", () => {
    // Thirteen motions in twos: the last line is Blinks alone.
    const letters = initials(MOTION_KIND_OPTIONS.map((option) => option.label));
    expect(letters).toHaveLength(13);
    expect(choiceForKey(key("ArrowDown"), 11, letters, 2)).toBe(12);
    expect(choiceForKey(key("ArrowDown"), 12, letters, 2)).toBe(12);
    expect(choiceForKey(key("ArrowUp"), 12, letters, 2)).toBe(10);
  });

  it("reads up and down as left and right on a single line", () => {
    expect(choiceForKey(key("ArrowDown"), 2, "snf")).toBe(0);
    expect(choiceForKey(key("ArrowUp"), 0, "snf")).toBe(2);
  });

  it("goes to the ends", () => {
    expect(from("Home", "slide")).toBe("draw");
    expect(from("End", "slide")).toBe("wipe");
  });

  it("goes to the next one that begins with a letter, accents and capitals aside", () => {
    expect(from("s", "draw")).toBe("slide");
    expect(from("S", "slide")).toBe("scratch");
    expect(from("s", "scratch")).toBe("slide");
    expect(from("p", "pop")).toBe("pop");
    expect(choiceForKey(key("d"), 0, initials(["Glisse", "Déjà là"]))).toBe(1);
    expect(choiceForKey(key("e"), 0, initials(["Glisse", "Éclair"]))).toBe(1);
  });

  it("leaves every other key alone, and every chord", () => {
    for (const name of ["z", "Tab", "Shift", "F1", "Delete", "?"]) {
      expect(from(name, "Draw")).toBeUndefined();
    }
    for (const held of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
      expect(choiceForKey(key("ArrowRight", held), 0, enters)).toBeNull();
      expect(choiceForKey(key("s", held), 0, enters)).toBeNull();
    }
    expect(choiceForKey(key("ArrowRight"), 0, "")).toBeNull();
  });
});

describe("whose a key is", () => {
  const on = (role: string, choices: string | null) => ({
    getAttribute: () => role,
    closest: () => (choices === null ? null : { dataset: { choices } }),
  });
  const asked = (name: string, target: unknown, held: Partial<KeyboardEvent> = {}) =>
    rowTakesKey({ ...key(name, held), target: target as EventTarget });

  it("is the row's when it goes somewhere in it, takes a choice or goes back", () => {
    for (const name of ["ArrowDown", "Home", "s", "Enter", " ", "Escape"]) {
      expect(asked(name, on("radio", enters)), name).toBe(true);
    }
  });

  it("is the board's otherwise", () => {
    expect(asked("z", on("radio", enters))).toBe(false);
    expect(asked("s", on("radio", enters), { ctrlKey: true })).toBe(false);
    expect(asked("s", on("button", null))).toBe(false);
    expect(asked("Enter", on("button", null))).toBe(false);
    expect(asked("s", null)).toBe(false);
  });
});

/** Timers that go off when told to, and what the row was told. */
function pointing(still = false) {
  const log: string[] = [];
  const timers = new Map<number, { run: () => void; at: number }>();
  let clock = 0;
  let last = 0;
  const facts = { still };
  const row = new Pointing({
    after: (run, ms) => {
      timers.set(++last, { run, at: clock + ms });
      return last;
    },
    cancel: (timer) => void timers.delete(timer),
    show: (index) => log.push(`show ${index}`),
    leave: () => log.push("leave"),
    still: () => facts.still,
  });
  const wait = (ms: number): void => {
    clock += ms;
    for (const [timer, { run, at }] of [...timers]) {
      if (at > clock) continue;
      timers.delete(timer);
      run();
    }
  };
  return { row, log, wait, facts };
}

describe("when pointing at a choice is meant", () => {
  it("is after a rest, and not on the way past", () => {
    const { row, log, wait } = pointing();
    row.over(0);
    wait(REST_MS - 1);
    row.over(1);
    wait(REST_MS - 1);
    expect(log).toEqual([]);
    wait(1);
    expect(log).toEqual(["show 1"]);
  });

  it("is at once for the one beside it", () => {
    const { row, log, wait } = pointing();
    row.over(0);
    wait(REST_MS);
    row.over(1);
    row.over(2);
    expect(log).toEqual(["show 0", "show 1", "show 2"]);
  });

  it("ends as the mouse leaves the row, and the next asks for its rest again", () => {
    const { row, log, wait } = pointing();
    row.over(0);
    wait(REST_MS);
    row.out();
    expect(log).toEqual(["show 0", "leave"]);
    row.over(1);
    expect(log).toHaveLength(2);
    wait(REST_MS);
    expect(log.at(-1)).toBe("show 1");
  });

  it("says nothing of leaving a row it never showed anything of", () => {
    const { row, log, wait } = pointing();
    row.over(0);
    row.out();
    wait(REST_MS);
    expect(log).toEqual([]);
  });

  it("starts over after a click: what was kept plays, whatever is passed over", () => {
    const { row, log, wait } = pointing();
    row.over(0);
    wait(REST_MS);
    row.settle();
    row.over(1);
    expect(log).toEqual(["show 0"]);
    row.out();
    wait(REST_MS);
    expect(log).toEqual(["show 0"]);
  });

  it("asks a rest of each when what is shown is a still picture, and lets it linger", () => {
    const { row, log, wait } = pointing(true);
    row.over(0);
    wait(REST_MS);
    row.over(1);
    expect(log).toEqual(["show 0"]);
    wait(REST_MS);
    expect(log).toEqual(["show 0", "show 1"]);
    row.out();
    wait(STILL_LINGER_MS - 1);
    expect(log).toHaveLength(2);
    wait(1);
    expect(log.at(-1)).toBe("leave");
  });
});
