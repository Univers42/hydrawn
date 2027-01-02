import { describe, expect, it } from "vitest";
import { distance, field, normal, smin } from "./field.ts";
import { concentric, rect, resolve } from "./shapes.ts";

// Ported from meniscus@3a23ac0, tests/field.test.ts.

const circle = (x: number) => resolve({ x, y: 0, width: 40, height: 40 });
const box = { x: 0, y: 0, width: 120, height: 60 };

describe("liquid field", () => {
  it("is continuous in value and slope at the smooth-min boundary", () => {
    const e = 0.001;
    for (const a of [-10, 0, 10]) {
      const f = (x: number) => smin(x, 0, 10);
      expect(f(a + e)).toBeCloseTo(f(a - e), 2);
      expect((f(a + e) - f(a)) / e).toBeCloseTo((f(a) - f(a - e)) / e, 3);
    }
    expect(smin(1, Infinity, 4)).toBe(1);
    expect(smin(1, 2, 0)).toBe(1);
  });

  it("forms a neck strictly within spacing and separates beyond it", () => {
    const middle = (gap: number) => field([circle(0), circle(40 + gap)], 12)(40 + gap / 2, 20);
    expect(middle(11)).toBeLessThan(0);
    expect(middle(12)).toBeCloseTo(0);
    expect(middle(13)).toBeGreaterThan(0);
    expect(field([circle(0), circle(48)], 0)(44, 20)).toBe(4);
  });

  it("turns the normal along a chain of three shapes", () => {
    const sample = field([circle(0), circle(48), circle(96)], 12);
    expect(sample(92, 20)).toBeLessThan(0);
    expect(normal(sample, 44, 14)).toEqual({ x: 0, y: -1 });
    expect(normal(sample, 136, 20)).toEqual({ x: 1, y: 0 });
    expect(normal(sample, 44, 20)).toEqual({ x: 0, y: 0 });
  });

  it("does not swell the outer surface around a submerged shape", () => {
    const body = resolve(box);
    const sample = field([body, { ...circle(40), y: 10 }], 24);
    expect(sample(60, 0)).toBe(0);
    expect(distance(body, 60, 30)).toBe(-30);
  });

  // Not upstream's: the port keeps the shapes that are not inside another in a list of
  // its own, and what a sample names must still be the index the caller gave the shape.
  it("names the nearest shape by the index it was given, past one that is submerged", () => {
    const body = resolve(box);
    const sample = field([body, { ...circle(40), y: 10 }, circle(200)], 12);
    const out = { nearest: -1, distance: 0 };
    expect(sample(220, 20, out)).toBe(-20);
    expect(out).toEqual({ nearest: 2, distance: -20 });
    sample(60, 30, out);
    expect(out.nearest).toBe(0);
  });
});

describe("shapes", () => {
  it("resolves capsule, concentric, clamped and continuous corners", () => {
    expect(resolve(box).radius).toBe(30);
    expect(resolve(box, concentric(30, 8)).radius).toBe(22);
    expect(resolve(box, concentric(undefined, 8, 18)).radius).toBe(18);
    expect(resolve(box, concentric(4, 8)).radius).toBe(0);
    const card = resolve(box, rect(52));
    expect(card.radius).toBe(30);
    expect(distance(card, 2, 8)).toBeLessThan(distance(resolve(box), 2, 8));
    expect(distance(card, 30 - 0.1, 0)).toBeCloseTo(0, 6);
  });
});
