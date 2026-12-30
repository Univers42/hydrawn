import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_WORDS, errorWords } from "./errorWords.ts";
import { FRENCH, readsFrench } from "./language.ts";

const source = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");

describe("the words of a page that could not be shown", () => {
  it("are French for a French browser and English for any other", () => {
    for (const language of ["fr", "fr-FR", "FR-ca"]) {
      expect(readsFrench(language), language).toBe(true);
      expect(errorWords(language)).toBe(ERROR_WORDS.fr);
    }
    // Frisian is not French.
    for (const language of ["en-GB", "frr", "fy", "de", "", undefined]) {
      expect(readsFrench(language), String(language)).toBe(false);
      expect(errorWords(language)).toBe(ERROR_WORDS.en);
    }
  });

  it("are all said in both", () => {
    for (const [key, words] of Object.entries(ERROR_WORDS.en)) {
      const french = ERROR_WORDS.fr[key as keyof typeof ERROR_WORDS.fr];
      expect(french, key).toBeTruthy();
      expect(french, key).not.toBe(words);
    }
  });

  // No script of `error.html` runs: it holds the link in both, and `app.html` says which. That
  // one alone is seen is `e2e/public/beforeItsFiles.spec.ts`'s.
  it("are what error.html holds, and app.html knows French by the same pattern", () => {
    const page = source("../../error.html");
    for (const language of ["en", "fr"] as const) {
      expect(page).toContain(`<span lang="${language}">${ERROR_WORDS[language].again}</span>`);
    }
    expect(source("../../app.html")).toContain(`/${FRENCH.source}/${FRENCH.flags}`);
  });
});
