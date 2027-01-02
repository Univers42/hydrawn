import { it, expect } from "vitest";
import { FILMS_WORDS_EN as en, FILMS_WORDS_FR as fr } from "./filmsWords.ts";
it("has a French word for each English word", () => {
  function keys(words: object): string[] {
    return Object.entries(words)
      .flatMap(([key, value]) =>
        typeof value === "object" ? keys(value).map((k) => key + "." + k) : [key],
      )
      .sort();
  }
  expect(keys(fr)).toEqual(keys(en));
  expect(en.count(1)).toBe("1 scene");
  expect(fr.count(1)).toBe("1 scène");
  expect(en.split.go(1)).toBe("Make 1 presentation");
  expect(fr.split.go(1)).toBe("Créer 1 présentation");
});
