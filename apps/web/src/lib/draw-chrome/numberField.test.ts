import { describe, expect, it } from "vitest";
import { readFontSize } from "./fonts.ts";
import { readNumber, readWithin, stepped } from "./numberField.ts";
import { readAngle } from "./lettering.ts";

/** The field itself, its arrows and its comma on the page: `e2e/numberFields.spec.ts`. */

const RANGE = { min: -10, max: 100, step: 1 };

describe("a number typed into the panel", () => {
  it("is the same with a comma and with a point", () => {
    for (const read of [readNumber, readAngle, readFontSize]) {
      expect(read("12,5"), read.name).toBe(12.5);
      expect(read(" 12.5 "), read.name).toBe(12.5);
      for (const none of ["", "  ", "12,5,1", "1.2,3", "big", "Infinity"]) {
        expect(read(none), `${read.name} "${none}"`).toBeNull();
      }
    }
    expect(readWithin("4,5", RANGE)).toBe(4.5);
    expect(readWithin("-12,5", RANGE)).toBe(-10);
    expect(readWithin("", RANGE)).toBeNull();
  });

  it("goes a step by an arrow key, and stops at its ends", () => {
    expect(stepped(4.5, true, RANGE)).toBe(5.5);
    expect(stepped(100, true, RANGE)).toBe(100);
    expect(stepped(-9.5, false, RANGE)).toBe(-10);
    expect(stepped(0.2, true, { min: 0, max: 5, step: 0.1 })).toBe(0.3);
    expect(stepped(3, false, { min: -Infinity, max: Infinity, step: 1 })).toBe(2);
  });
});
