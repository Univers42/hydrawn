import { describe, expect, it } from "vitest";
import { TRACE_WORDS_EN, TRACE_WORDS_FR } from "./traceWords.ts";

describe("the tracing picture's words", () => {
  it("say in both languages that it is in no video, no picture and no play, and is shared", () => {
    expect(TRACE_WORDS_EN.hint).toMatch(/never in the video.*export.*play.*share/);
    expect(TRACE_WORDS_FR.hint).toMatch(/jamais dans la vidéo.*exportée.*lecture.*partagez/);
  });

  it("name every button in French too, and no two alike", () => {
    for (const words of [TRACE_WORDS_EN, TRACE_WORDS_FR]) {
      const buttons = [
        words.choose,
        words.adjust,
        words.remove,
        words.removeAll,
        words.show,
        words.hide,
        words.done,
        words.ordinary,
        words.thisPicture,
        words.adjustThis,
        words.removeThis,
      ];
      expect(new Set(buttons).size).toBe(buttons.length);
      expect(words.all(3)).toContain("3");
      expect(words.strength(30)).toContain("30");
    }
    expect(TRACE_WORDS_FR.choose).not.toBe(TRACE_WORDS_EN.choose);
  });
});
