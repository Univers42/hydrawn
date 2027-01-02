import { describe, expect, it } from "vitest";
import { dropAt, heldBox, type DropBar, type DropBox } from "./drop.ts";

/** A bar at a place on the screen, with a border, holding one tool in hand or none. */
function bar(at: { left: number; top: number }, border: number, held: DropBox | null): DropBar {
  return {
    getBoundingClientRect: () => at,
    clientLeft: border,
    clientTop: border,
    querySelector: (selector) => {
      expect(selector, "the tool in hand, by the two marks a bar gives it").toBe(
        ".active[data-tool]",
      );
      return held ? { getBoundingClientRect: () => held } : null;
    },
  };
}

describe("heldBox", () => {
  it("is the button's own box, counted from inside the bar's border", () => {
    const box = heldBox(
      bar({ left: 400, top: 12 }, 1, { left: 449, top: 17, width: 36, height: 36 }),
    );
    expect(box).toEqual({ left: 48, top: 4, width: 36, height: 36 });
  });

  it("does not move with the bar: the drop is the bar's child", () => {
    const near = heldBox(bar({ left: 0, top: 0 }, 0, { left: 50, top: 6, width: 36, height: 44 }));
    const far = heldBox(
      bar({ left: 300, top: 700 }, 0, { left: 350, top: 706, width: 36, height: 44 }),
    );
    expect(far).toEqual(near);
  });

  it("is nothing when no tool of the bar is in hand", () => {
    expect(heldBox(bar({ left: 0, top: 0 }, 1, null))).toBeNull();
  });
});

describe("dropAt", () => {
  const box: DropBox = { left: 48, top: 4, width: 36, height: 36 };

  it("is another number when the drop is moved along or across", () => {
    expect(dropAt({ ...box, left: 88 })).not.toBe(dropAt(box));
    expect(dropAt({ ...box, top: 52 })).not.toBe(dropAt(box));
  });

  it("is the same number for the same place, whatever the size", () => {
    expect(dropAt({ ...box, width: 90 })).toBe(dropAt(box));
  });

  it("does not take a step along for a step across", () => {
    // A pixel along and a pixel back across is not where it was: the two are not added up.
    expect(dropAt({ ...box, left: 49, top: 4 })).not.toBe(dropAt({ ...box, left: 48, top: 5 }));
  });
});
