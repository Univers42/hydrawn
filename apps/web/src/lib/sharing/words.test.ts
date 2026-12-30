import { describe, expect, it } from "vitest";
import { SHARE_WORDS_EN, SHARE_WORDS_FR } from "./words.ts";

describe("what is said of a drawing too large to share", () => {
  it("says what it is over, what its voices weigh, and what to do, in both languages", () => {
    const english = SHARE_WORDS_EN.tooLarge("10 MB", "9.8 MB");
    expect(english).toContain("over the 10 MB a shared drawing holds, so it was not shared.");
    expect(english).toContain("Its voices come to 9.8 MB. Remove a voice or a picture");
    expect(SHARE_WORDS_EN.tooLarge("10 MB", null)).not.toContain("voice");
    const french = SHARE_WORDS_FR.tooLarge("10 Mo", "9,8 Mo");
    expect(french).toContain("Ses voix pèsent 9,8 Mo.");
    expect(SHARE_WORDS_FR.tooLarge("10 Mo", null)).not.toContain("voix");
  });
});
