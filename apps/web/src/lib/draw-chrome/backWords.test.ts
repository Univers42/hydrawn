import { describe, expect, it } from "vitest";
import { BACK_WORDS_EN, BACK_WORDS_FR } from "./backWords.ts";

describe("what turning a scene is called", () => {
  for (const [language, words] of [
    ["English", BACK_WORDS_EN],
    ["French", BACK_WORDS_FR],
  ] as const) {
    it(`is nothing like what flips a shape, in ${language}`, () => {
      const { button, back, front, allBacks, allFronts, key } = words;
      for (const name of [button("Intro"), back, front, allBacks, allFronts, key]) {
        expect(name).not.toMatch(/flip|turn|retourne|miroir|horizontal|vertical/i);
      }
    });

    it(`says the same side for one and for all, and the button the same as the row, in ${language}`, () => {
      const start = (name: string) => name.split(" ").slice(0, 3).join(" ");
      expect(start(words.allBacks)).toBe(start(words.back));
      expect(start(words.button("Intro"))).toBe(start(words.back));
      expect(start(words.key)).toBe(start(words.back));
      expect(start(words.allFronts)).toBe(start(words.front));
      expect(start(words.front)).not.toBe(start(words.back));
    });
  }
});
