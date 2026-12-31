import { describe, expect, it } from "vitest";
import { placeNew } from "./placeNew.ts";

const those = (...ids: string[]) => ids.map((id) => ({ id }));
/** Where `added` go in a copy that has `held`, for a page that has `stack` and knew of `known`. */
const placed = (held: string[], added: string[], stack: string[], known: string[] = []) =>
  placeNew(
    those(...held),
    those(...held, ...added),
    stack.map((id) => ({ id, known: known.includes(id) })),
  ).map(({ id }) => id);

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

  it("puts one at the very bottom under a peer's that is alone in the copy", () => {
    expect(placed(["p"], ["x"], ["x", "p"])).toEqual(["x", "p"]);
  });

  it("moves nothing the copy has, whatever the page's own stack says of it", () => {
    expect(placed(["c", "a", "b"], ["x"], ["a", "x", "b", "c"])).toEqual(["c", "a", "x", "b"]);
    expect(placed(["c", "a", "b"], [], ["a", "b", "c"])).toEqual(["c", "a", "b"]);
  });

  it("puts nothing under one the page knew the copy to have", () => {
    expect(placed(["a", "b"], ["x"], ["a", "x", "b"], ["a", "b"])).toEqual(["a", "b", "x"]);
  });

  it("puts nothing under what it lies on, though another is over it on the page", () => {
    // `p` is at the bottom of the copy, and on top of the page, which never heard where it is.
    expect(placed(["p", "a", "q"], ["x"], ["a", "x", "p", "q"], ["a"])).toEqual([
      "p",
      "a",
      "x",
      "q",
    ]);
    expect(placed(["p", "a"], ["x"], ["a", "x", "p"], ["a"])).toEqual(["p", "a", "x"]);
  });

  it("keeps the new ones in the page's order, though those over them are the other way about", () => {
    expect(placed(["q", "p"], ["x", "y"], ["x", "p", "y", "q"])).toEqual(["q", "x", "p", "y"]);
  });
});
