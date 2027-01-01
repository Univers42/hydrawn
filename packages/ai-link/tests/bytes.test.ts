import { describe, expect, it } from "vitest";
import { fromBase64Url, toBase64Url } from "../src/bytes.ts";

describe("base64url", () => {
  it.each([
    [[], ""],
    [[0], "AA"],
    [[0, 0], "AAA"],
    [[0, 0, 0], "AAAA"],
    [[255], "_w"],
    [[251, 255], "-_8"],
    [[251, 255, 190], "-_--"],
  ])("writes %j as %j, with no padding, and reads it back", (bytes, text) => {
    expect(toBase64Url(new Uint8Array(bytes))).toBe(text);
    expect([...fromBase64Url(text)!]).toEqual(bytes);
  });

  it("is as quick for a picture's worth of bytes", () => {
    const bytes = new Uint8Array(50_000);
    const began = performance.now();
    expect(toBase64Url(bytes)).toBe("A".repeat(66_667));
    expect(performance.now() - began, "milliseconds").toBeLessThan(250);
  });
});
