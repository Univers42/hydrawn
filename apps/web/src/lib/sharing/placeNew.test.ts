import { describe, expect, it } from "vitest";
import { placeNew } from "./placeNew.ts";

const those = (...ids: string[]) => ids.map((id) => ({ id }));
/** Where `added` go in a copy that has `held`, for a page that has `stack`. */
const placed = (held: string[], added: string[], stack: string[]) =>
  placeNew(those(...held), those(...held, ...added), stack).map(({ id }) => id);

describe("placeNew", () => {
  it("puts what is new on top, as the page has it, when nothing the copy has is above it", () => {
    expect(placed(["a", "b"], ["y", "x"], ["x", "y"])).toEqual(["a", "b", "x", "y"]);
    expect(placed(["a", "b"], ["x"], ["x", "not yet there"])).toEqual(["a", "b", "x"]);
  });

  it("keeps, on top, what the page does not have", () => {
    expect(placed(["a"], ["gone", "x"], ["x"])).toEqual(["a", "x", "gone"]);
    expect(placed(["a"], ["y", "x"], [])).toEqual(["a", "y", "x"]);
  });

  it("puts each under the nearest one above it, and nothing under one it has not heard of", () => {
    expect(placed(["a", "p", "q", "unheard"], ["z", "y", "x"], ["x", "y", "p", "z", "q"])).toEqual([
      "a",
      "x",
      "y",
      "p",
      "z",
      "q",
      "unheard",
    ]);
  });

  it("moves nothing the copy has, whatever the page's own stack says of it", () => {
    expect(placed(["c", "a", "b"], ["x"], ["a", "x", "b", "c"])).toEqual(["c", "a", "x", "b"]);
    expect(placed(["c", "a", "b"], [], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
  });
});
