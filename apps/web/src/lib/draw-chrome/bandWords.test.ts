import { describe, expect, it } from "vitest";
import { BAND_WORDS_EN, BAND_WORDS_FR, type BandWords } from "./bandWords.ts";

const LANGUAGES = [
  ["English", BAND_WORDS_EN],
  ["French", BAND_WORDS_FR],
] as const;

/** Every word said, each sentence given something to say. */
function said(words: BandWords): Record<string, string> {
  return {
    ...(Object.fromEntries(
      Object.entries(words).filter(([, value]) => typeof value === "string"),
    ) as Record<string, string>),
    clock: words.clock(7400),
    time: words.time("0:07.4", "0:28.0"),
    markAt: words.markAt("0:07.4", 3, "Bye"),
    block: words.block(3, "Bye", "4.2 s", false),
    voiced: words.block(3, "Bye", "4.2 s", true),
    asked: words.asked("4.2 s"),
    lasts: words.lasts(3, "2.0 s"),
    keptDrawing: words.keptDrawing("2.0 s"),
    keptMoving: words.keptMoving("2.0 s"),
    keptPen: words.keptPen("2.0 s"),
    nowGlides: words.nowGlides(3),
    nowCuts: words.nowCuts(3),
    glides: words.glides(3),
    cuts: words.cuts(3),
    moved: words.moved(3, 7),
  };
}

describe.each(LANGUAGES)("the timeline's words in %s", (_, words) => {
  it("say something each, and no two controls share a name", () => {
    const all = said(words);
    for (const [key, text] of Object.entries(all)) expect(text.trim(), key).not.toBe("");
    expect(new Set(Object.values(all)).size).toBe(Object.keys(all).length);
  });

  it("carry what they are given", () => {
    expect(words.block(3, "Bye", "4.2 s", true)).toMatch(/3.*Bye.*4\.2 s.*(voice|voix)/);
    expect(words.block(3, "Bye", "4.2 s", false)).not.toMatch(/voice|voix/);
    expect(words.markAt("0:07.4", 3, "Bye")).toMatch(/0:07\.4.*3.*Bye/);
    expect(words.lasts(3, "2.0 s")).toMatch(/3.*2\.0 s/);
    expect(words.keptDrawing("2.0 s")).toContain("2.0 s");
    expect(words.keptMoving("2.0 s")).toContain("2.0 s");
    expect(words.keptPen("2.0 s")).toContain("2.0 s");
    expect(words.nowGlides(3)).toContain("3");
    expect(words.nowCuts(3)).toContain("3");
    expect(words.moved(3, 7)).toMatch(/3.*7/);
  });
});

describe("the two languages", () => {
  it("are not one another, but for the bare time", () => {
    const [english, french] = [said(BAND_WORDS_EN), said(BAND_WORDS_FR)];
    const same = Object.keys(english).filter((key) => english[key] === french[key]);
    expect(same).toEqual(["time"]);
    expect(BAND_WORDS_FR.clock(7400)).toBe("0:07,4");
  });
});
