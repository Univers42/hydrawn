import { describe, expect, it } from "vitest";
import { hardToRead } from "./darkSheet.ts";

const dark = { mode: "dark", paper: null, oneInk: false } as const;

describe("a template's black ink on the open board", () => {
  it("is hard to read on the dark theme's sheet", () => {
    expect(hardToRead({}, dark)).toBe(true);
  });

  it("is not on the light theme's", () => {
    expect(hardToRead({}, { ...dark, mode: "light" })).toBe(false);
  });

  it("is not where the template brings a ground of its own", () => {
    expect(hardToRead({ ownGround: true }, dark)).toBe(false);
  });

  it("is not on a paper she chose, which are all light and stay under the dark theme", () => {
    expect(hardToRead({}, { ...dark, paper: "#fffce8" })).toBe(false);
  });

  it("is not where the host has one ink for both themes, which is drawn light on dark", () => {
    expect(hardToRead({}, { ...dark, oneInk: true })).toBe(false);
  });
});
