import { describe, expect, it } from "vitest";
import { paint, type Finish } from "./material.ts";

// Ported from meniscus@3a23ac0, tests/shadow.test.ts.

const finish: Finish = {
  depth: 0.5,
  rgba: new Uint8ClampedArray([255, 255, 255, 255]),
  strength: 1,
  tint: 0.2,
  bezel: 12,
  scatter: 4,
};

function alphaAt(d: number, ny: number, cell = 1) {
  const pixels = new Uint8ClampedArray(4);
  paint(pixels, 0, finish, "glass", 0, d, 0, ny, cell);
  return pixels[3]! / 255;
}

describe("contact shadow", () => {
  it("decays monotonically below the silhouette without a plateau", () => {
    const column = [0.5, 2, 4, 6, 8, 12].map((d) => alphaAt(d, 1));
    for (let i = 1; i < column.length; i++) expect(column[i]).toBeLessThan(column[i - 1]!);
    expect(column[0]).toBeGreaterThan(0.1);
    expect(column[column.length - 1]).toBeLessThan(0.05);
  });

  it("hugs the rim on every side instead of detaching below", () => {
    const below = alphaAt(1, 1);
    const above = alphaAt(1, -1);
    const side = alphaAt(1, 0);
    expect(Math.abs(below - above)).toBeLessThan(0.05);
    expect(Math.abs(below - side)).toBeLessThan(0.05);
  });

  it("keeps its extent in CSS pixels when the map resolution changes", () => {
    const fine = [2, 8, 16].map((d) => alphaAt(d, 1, 0.5));
    const coarse = [1, 4, 8].map((d) => alphaAt(d, 1, 1));
    fine.forEach((value, i) => expect(value).toBeCloseTo(coarse[i]!, 2));
  });
});
