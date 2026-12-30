import { describe, expect, it } from "vitest";
import { NO_PREVIEW, type Choice, type PreviewState } from "./animatePreview.ts";
import { lineOf } from "./previewLine.ts";
import { PREVIEW_WORDS_EN, PREVIEW_WORDS_FR } from "./previewWords.ts";

const POP: Choice = {
  group: "enter",
  row: "enter",
  value: "pop",
  name: "Pop",
  draft: {},
  same: false,
};
const plain = { mixed: false, lessMotion: false, finger: false };
const kept = (wrote = true): PreviewState => ({
  ...NO_PREVIEW,
  kept: { choice: POP, revision: 1, wrote },
});

describe("the line over the choices", () => {
  it("says how to see one, by what there is to point with", () => {
    const rest = (facts: Partial<typeof plain>) =>
      lineOf("enter", NO_PREVIEW, { ...plain, ...facts }).says;
    expect(rest({})).toBe("Point at one to see it.");
    expect(rest({ finger: true })).toBe("Tap one: it is kept, and it plays.");
    expect(rest({ finger: true, lessMotion: true })).toBe("Choose one: a still picture shows it.");
    expect(rest({ mixed: true })).toBe("Pick one to see it.");
  });

  it("says what is tried, and how to keep it by the hand that tries it", () => {
    const trying = (by: "mouse" | "keys", same = false) =>
      lineOf("enter", { ...NO_PREVIEW, trying: { choice: { ...POP, same }, by } }, plain);
    expect(trying("mouse").says).toBe("Trying Pop. Click to keep it.");
    expect(trying("keys").says).toBe("Trying Pop. Enter keeps it.");
    expect(trying("mouse", true).says).toBe("Pop: what it does now.");
    expect(trying("mouse").undo).toBe(false);
  });

  it("says what was kept, with its Undo, and keeps the Undo while another is tried", () => {
    expect(lineOf("enter", kept(), plain)).toEqual({
      says: "Pop: kept.",
      showIt: false,
      undo: true,
    });
    const slide = { ...POP, name: "Slide" };
    const over = lineOf("enter", { ...kept(), trying: { choice: slide, by: "mouse" } }, plain);
    expect(over).toEqual({ says: "Trying Slide. Click to keep it.", showIt: false, undo: true });
  });

  it("offers no Undo of a pick that changed nothing", () => {
    expect(lineOf("enter", kept(false), plain)).toEqual({
      says: "Pop: what it does now.",
      showIt: false,
      undo: false,
    });
  });

  it("offers to show what is only a still moment, in the line that speaks of it", () => {
    const still = { ...kept(), still: true };
    expect(lineOf("enter", still, plain).showIt).toBe(true);
    expect(lineOf("move", still, plain).showIt).toBe(false);
    const bob: Choice = { ...POP, group: "move", name: "Bob" };
    const other = { ...still, trying: { choice: bob, by: "mouse" as const } };
    expect(lineOf("enter", other, plain).showIt).toBe(false);
    expect(lineOf("move", other, plain).showIt).toBe(true);
  });
});

describe("its words", () => {
  it("names the choice in every sentence that speaks of one", () => {
    for (const words of [PREVIEW_WORDS_EN, PREVIEW_WORDS_FR]) {
      const { tryingMouse, tryingKeys, already, kept: isKept, said } = words;
      const sentences = [tryingMouse, tryingKeys, already, isKept, said].map((say) => say("X"));
      expect(sentences.every((sentence) => sentence.includes("X"))).toBe(true);
      expect(new Set(sentences).size).toBe(5);
    }
  });
});
