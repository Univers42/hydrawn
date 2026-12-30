import { describe, expect, it } from "vitest";
import {
  readCarried,
  readPhoneMessage,
  readScreenMessage,
  tooLate,
  type At,
} from "./remoteWire.ts";

const at: At = {
  t: "at",
  s: 4,
  did: 2,
  late: false,
  show: "on",
  index: 1,
  count: 3,
  blank: null,
  sinceMs: 1200.5,
  leftMs: 0,
};

describe("what the phone sends", () => {
  it("is read when every field is what it says", () => {
    expect(readPhoneMessage({ t: "here", n: 1 })).toEqual({ t: "here", n: 1 });
    const press = { t: "do", n: 2, seen: 4, since: 900.25, act: "next" };
    expect(readPhoneMessage({ ...press, extra: "x" })).toEqual(press);
  });

  it.each([
    ["an act there is not", { t: "do", n: 2, seen: 4, since: 0, act: "delete" }],
    ["an act of another type", { t: "do", n: 2, seen: 4, since: 0, act: ["next"] }],
    ["no number", { t: "here" }],
    ["a number that is none", { t: "do", n: "2", seen: 4, since: 0, act: "next" }],
    ["a time before it was sent", { t: "do", n: 2, seen: 4, since: -1, act: "next" }],
    ["a time that is no time", { t: "do", n: 2, seen: 4, since: NaN, act: "next" }],
    ["a kind there is not", { t: "goto", n: 2 }],
    ["a list", [{ t: "here", n: 1 }]],
    ["nothing", null],
  ])("is dropped with %s", (_what, value) => {
    expect(readPhoneMessage(value)).toBeNull();
  });
});

describe("what the big screen sends", () => {
  it("is read when every field is what it says", () => {
    expect(readScreenMessage({ ...at, extra: 1 })).toEqual(at);
    expect(readScreenMessage({ t: "number", did: 1, digits: "47" })).not.toBeNull();
    expect(readScreenMessage({ t: "over", why: "taken" })).toEqual({ t: "over", why: "taken" });
    expect(readScreenMessage({ t: "note", text: "" })).toEqual({ t: "note", text: "" });
  });

  it.each([
    ["an index under the first", { ...at, index: -1 }],
    ["half a slide", { ...at, index: 0.5 }],
    ["a count past what a number holds", { ...at, count: 2 ** 60 }],
    ["a show there is not", { ...at, show: "yes" }],
    ["a blank there is not", { ...at, blank: "red" }],
    ["no word on the blank", { ...at, blank: undefined }],
    ["a late that is a word", { ...at, late: "false" }],
    ["a number of three digits", { t: "number", did: 1, digits: "470" }],
    ["a megabyte of notes", { t: "note", text: "a".repeat(1_000_000) }],
    ["a why there is not", { t: "over", why: "because" }],
  ])("is dropped with %s", (_what, value) => {
    expect(readScreenMessage(value)).toBeNull();
  });
});

describe("the frame round it", () => {
  const p = "A".repeat(86);
  it("is read from the end it is expected from, and no other", () => {
    expect(readCarried({ v: 1, k: "phone", p, f: 1 }, "phone")?.p).toBe(p);
    expect(readCarried({ v: 1, k: "phone", p, f: 1 }, "screen")).toBeNull();
    expect(readCarried({ v: 2, k: "phone", p, f: 1 }, "phone")).toBeNull();
    expect(readCarried({ v: 1, k: "phone", p: `${p}A`, f: 1 }, "phone")).toBeNull();
  });
});

describe("a press that comes late", () => {
  // The big screen sent its `at` at 10 s; the phone had it for two seconds before the press.
  const sent = { when: 10_000, show: 1 };
  const since = 2_000;

  it("the first press of a session, 20 s on its way, is not used", () => {
    expect(tooLate({ since }, sent, { when: 32_000, show: 1 })).toBe(true);
  });

  it("nor are three that were stuck together", () => {
    const taps = [2_000, 2_200, 2_400].map((held) =>
      tooLate({ since: held }, sent, { when: 32_400, show: 1 }),
    );
    expect(taps).toEqual([true, true, true]);
  });

  it("one a second on its way is used, however long the phone had been waiting", () => {
    expect(tooLate({ since }, sent, { when: 13_000, show: 1 })).toBe(false);
    expect(tooLate({ since: 600_000 }, sent, { when: 611_000, show: 1 })).toBe(false);
  });

  it("one of an earlier show, or on an `at` never sent, is not used", () => {
    expect(tooLate({ since }, sent, { when: 12_100, show: 2 })).toBe(true);
    expect(tooLate({ since }, undefined, { when: 12_100, show: 1 })).toBe(true);
  });
});
