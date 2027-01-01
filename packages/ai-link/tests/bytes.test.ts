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

  it("writes a picture's worth of bytes", () => {
    expect(toBase64Url(new Uint8Array(50_000))).toBe("A".repeat(66_667));
  });
});
