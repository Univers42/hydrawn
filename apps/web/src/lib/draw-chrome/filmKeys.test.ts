import { describe, expect, it } from "vitest";
import { ANIMATE_WORDS_EN, ANIMATE_WORDS_FR } from "./animateWords.ts";
import { initials } from "./choiceRow.ts";
import { animateKey, sceneMeant, sceneStep } from "./filmKeys.ts";

const press = (key: string, mods: Partial<KeyboardEvent> = {}) => ({
  key,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});
const board = { onBoard: true, row: null };
const inRow = (row: string | null) => ({ onBoard: false, row });

describe("M", () => {
  it("goes to how it appears, to how it moves, and back", () => {
    expect(animateKey(press("m"), board)).toBe("appears");
    expect(animateKey(press("m"), inRow("enter"))).toBe("moves");
    expect(animateKey(press("m"), inRow("move-0"))).toBe("appears");
    expect(animateKey(press("m"), inRow("move-1"))).toBe("appears");
  });

  it("is that row's and the board's alone", () => {
    expect(animateKey(press("m"), inRow(null))).toBeNull();
    // In another row it is a first letter still.
    expect(animateKey(press("m"), inRow("speed"))).toBeNull();
    for (const mod of ["ctrlKey", "metaKey", "altKey", "shiftKey"]) {
      expect(animateKey(press("m", { [mod]: true }), board), mod).toBeNull();
    }
    expect(animateKey(press("n"), board)).toBeNull();
  });

  it("with Caps Lock on, is M all the same", () => {
    expect(animateKey(press("M"), board)).toBe("appears");
  });

  it("takes no move's first letter, and one way to appear's in French", () => {
    for (const words of [ANIMATE_WORDS_EN, ANIMATE_WORDS_FR]) {
      expect(initials(Object.values(words.motion.choices))).not.toContain("m");
    }
    // « Monte »: reached with the arrows, as BUILD 16 has it.
    expect(initials(Object.values(ANIMATE_WORDS_FR.enter.choices))).toContain("m");
  });
});

describe("sceneStep", () => {
  const scenes = ["one", "two", "three"];

  it("goes to the scene before and the one after, and past neither end", () => {
    expect(sceneStep(scenes, "two", 1)).toBe("three");
    expect(sceneStep(scenes, "two", -1)).toBe("one");
    expect(sceneStep(scenes, "three", 1)).toBeNull();
    expect(sceneStep(scenes, "one", -1)).toBeNull();
  });

  it("begins at the first, or at the last, from none of them", () => {
    expect(sceneStep(scenes, null, 1)).toBe("one");
    expect(sceneStep(scenes, null, -1)).toBe("three");
    expect(sceneStep(scenes, "gone", 1)).toBe("one");
    expect(sceneStep([], null, 1)).toBeNull();
  });
});

describe("sceneMeant", () => {
  const at = { flyingTo: null, selected: null, left: false, inView: () => "seen" };

  it("is the scene of what is selected, else the one that fills the view", () => {
    expect(sceneMeant({ ...at, selected: "hers" })).toBe("hers");
    expect(sceneMeant(at)).toBe("seen");
    expect(sceneMeant({ ...at, inView: () => null })).toBeNull();
  });

  it("is the one she went to since, and on the way there already", () => {
    expect(sceneMeant({ ...at, selected: "hers", left: true })).toBe("seen");
    expect(sceneMeant({ ...at, selected: "hers", left: true, flyingTo: "next" })).toBe("next");
  });
});
