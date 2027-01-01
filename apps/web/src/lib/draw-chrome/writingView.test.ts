import { describe, expect, it } from "vitest";
import { cameClose, viewToGoBackTo } from "./writingView.ts";

const far = { x: 0, y: 0, scale: 1 };
const near = { x: -900, y: -400, scale: 4 };
const nearOther = { x: -1900, y: -400, scale: 4 };
const moved = { x: -860, y: -400, scale: 4 };

describe("the view that came close to be written in", () => {
  it("goes back to where it was", () => {
    expect(viewToGoBackTo(cameClose(null, far, near), near)).toEqual(far);
  });

  it("goes back past every card she wrote on, to the view before the first", () => {
    const second = cameClose(cameClose(null, far, near), near, nearOther);
    expect(viewToGoBackTo(second, nearOther)).toEqual(far);
  });

  it("is hers once she has moved it: it stays, and is what the next one goes back to", () => {
    const held = cameClose(null, far, near);
    expect(viewToGoBackTo(held, moved)).toBeNull();
    expect(viewToGoBackTo(cameClose(held, moved, near), near)).toEqual(moved);
  });

  it("is hers when only its zoom is another", () => {
    const held = cameClose(null, far, near);
    expect(viewToGoBackTo(held, { ...near, scale: 2 })).toBeNull();
  });

  it("goes nowhere when it never came close", () => {
    expect(viewToGoBackTo(null, far)).toBeNull();
  });
});
