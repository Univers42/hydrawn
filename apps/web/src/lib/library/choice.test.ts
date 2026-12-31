import { describe, expect, it } from "vitest";
import { choose, NO_CHOICE, pressed, stillThere, type Choice } from "./choice.ts";

const items = ["a", "b", "c", "d", "e"];
const after = (choice: Choice, id: string, range = false): Choice =>
  choose(choice, id, { range, items });

describe("choosing items of the library", () => {
  it("takes one, takes another beside it in the library's order, and lets one go", () => {
    const two = after(after(NO_CHOICE, "d"), "b");
    expect(two.ids).toEqual(["b", "d"]);
    expect(after(two, "d").ids).toEqual(["b"]);
  });

  it("takes everything from the last one to this one, both ways", () => {
    expect(after(after(NO_CHOICE, "b"), "d", true).ids).toEqual(["b", "c", "d"]);
    expect(after(after(NO_CHOICE, "d"), "b", true).ids).toEqual(["b", "c", "d"]);
    // What was chosen outside the range stays.
    expect(after(after(after(NO_CHOICE, "a"), "c"), "e", true).ids).toEqual(["a", "c", "d", "e"]);
  });

  it("begins no range where none was chosen last", () => {
    expect(after(NO_CHOICE, "c", true).ids).toEqual(["c"]);
    const letGo = after(after(after(NO_CHOICE, "a"), "b"), "b");
    expect(after(letGo, "e", true).ids).toEqual(["a", "e"]);
  });

  it("forgets what is not in the library any more", () => {
    const chosen = after(after(NO_CHOICE, "a"), "b");
    expect(stillThere(chosen, ["a", "c"])).toEqual({ ids: ["a"], from: null });
    expect(stillThere(chosen, ["b", "a"])).toEqual({ ids: ["b", "a"], from: "b" });
    expect(stillThere(chosen, ["c"])).toBe(NO_CHOICE);
  });

  it("inserts all of them from any of them, and another by itself", () => {
    const chosen = after(after(NO_CHOICE, "d"), "a");
    expect(pressed(chosen, "d")).toEqual(["a", "d"]);
    expect(pressed(chosen, "b")).toEqual(["b"]);
  });
});
