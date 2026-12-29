import { describe, expect, it } from "vitest";
import { pace, quantile, shapes, shown } from "./measure.ts";

describe("pace", () => {
  it("reads frames a second off the median time between two frames", () => {
    const times = Array.from({ length: 61 }, (_, index) => index * (1000 / 60));
    const kept = pace(times);
    expect(kept.frames).toBe(61);
    expect(kept.perSecond).toBeCloseTo(60, 5);
    expect(kept.longestMs).toBeCloseTo(1000 / 60, 5);
  });

  it("is not fooled by one long gap, and says how long it was", () => {
    const times = [0, 16, 32, 48, 548, 564, 580, 596, 612, 628, 644, 660];
    const kept = pace(times);
    expect(kept.medianMs).toBe(16);
    expect(kept.longestMs).toBe(500);
    expect(kept.p95Ms).toBe(500);
  });

  it("has nothing to say of no frames, or of one", () => {
    expect(pace([])).toEqual({ frames: 0, perSecond: 0, medianMs: 0, p95Ms: 0, longestMs: 0 });
    expect(pace([5]).perSecond).toBe(0);
  });
});

describe("quantile, shown, shapes", () => {
  it("takes the value a share of the values fall under", () => {
    expect(quantile([5, 1, 3, 2, 4], 0.5)).toBe(3);
    expect(quantile([5, 1, 3, 2, 4], 0.95)).toBe(5);
    expect(quantile([], 0.5)).toBe(0);
  });

  it("writes a small number with one decimal and a large one with none", () => {
    expect(shown(2.46)).toBe("2.5");
    expect(shown(59.94)).toBe("60");
  });

  it("makes as many shapes as asked, each with an id of its own", () => {
    const made = shapes(5000);
    expect(made).toHaveLength(5000);
    expect(new Set(made.map((shape) => shape["id"])).size).toBe(5000);
  });
});
