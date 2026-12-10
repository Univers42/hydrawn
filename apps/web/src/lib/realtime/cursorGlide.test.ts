import { describe, expect, it } from "vitest";
import { GLIDE_MIN_MS, glideTime, snapGlide, startGlide, stepGlide } from "./cursorGlide.ts";

/** Runs `glide` at 60 frames a second for `ms`, returning every position it was drawn at. */
function run(glide: ReturnType<typeof startGlide>, ms: number, smooth = GLIDE_MIN_MS): number[] {
  const drawn: number[] = [];
  for (let t = 0; t < ms; t += 1000 / 60) {
    stepGlide(glide, 1000 / 60, smooth, 0.01);
    drawn.push(glide.x);
  }
  return drawn;
}

describe("a peer's cursor gliding to where it was last said to be", () => {
  it("is simply there when first heard of", () => {
    const glide = startGlide(40, 60);
    expect(stepGlide(glide, 16, GLIDE_MIN_MS, 0.01)).toBe(false);
    expect([glide.x, glide.y]).toEqual([40, 60]);
  });

  it("arrives, and never passes where it is going", () => {
    const glide = startGlide(0, 0);
    glide.tx = 100;
    const drawn = run(glide, 1_000);
    expect(Math.max(...drawn)).toBeLessThanOrEqual(100);
    expect(glide.x).toBe(100);
    expect(glide.vx).toBe(0);
  });

  it("never goes backwards on the way", () => {
    const glide = startGlide(0, 0);
    glide.tx = 100;
    const drawn = [0, ...run(glide, 1_000)];
    for (let i = 1; i < drawn.length; i += 1) {
      expect(drawn[i]!).toBeGreaterThanOrEqual(drawn[i - 1]!);
    }
  });

  it("keeps moving through a burst and a gap, where drawing what arrives would stall and jump", () => {
    // A cursor moving steadily, 1 unit a millisecond, whose positions arrive three at a
    // time every 50 ms: the link's rhythm, not the hand's.
    const glide = startGlide(0, 0);
    const steps: number[] = [];
    let before = glide.x;
    for (let frame = 0; frame < 60; frame += 1) {
      const now = frame * (1000 / 60);
      if (frame % 3 === 0) glide.tx = now;
      stepGlide(glide, 1000 / 60, GLIDE_MIN_MS, 0.01);
      steps.push(glide.x - before);
      before = glide.x;
    }
    // Once up to speed, every frame moves, and none by more than about twice a fair share.
    const cruising = steps.slice(20);
    const fair = 1000 / 60;
    expect(Math.min(...cruising)).toBeGreaterThan(fair * 0.4);
    expect(Math.max(...cruising)).toBeLessThan(fair * 2);
    // Drawn as they arrive, the same positions are 0, 0, 50 — the defect this replaces.
  });

  it("lands in the same place after one long frame as after many short ones", () => {
    const short = startGlide(0, 0);
    short.tx = 100;
    for (let i = 0; i < 10; i += 1) stepGlide(short, 5, GLIDE_MIN_MS, 0);
    const long = startGlide(0, 0);
    long.tx = 100;
    stepGlide(long, 50, GLIDE_MIN_MS, 0);
    expect(long.x).toBeCloseTo(short.x, 6);
    expect(long.vx).toBeCloseTo(short.vx, 6);
  });

  it("stops being stepped once it has arrived", () => {
    const glide = startGlide(0, 0);
    glide.tx = 10;
    let frames = 0;
    while (stepGlide(glide, 1000 / 60, GLIDE_MIN_MS, 0.01)) frames += 1;
    expect(frames).toBeGreaterThan(3);
    expect(frames).toBeLessThan(60);
  });

  it("can be put somewhere without travelling", () => {
    const glide = startGlide(0, 0);
    glide.tx = 100;
    stepGlide(glide, 16, GLIDE_MIN_MS, 0.01);
    snapGlide(glide, 500, 500);
    expect(stepGlide(glide, 16, GLIDE_MIN_MS, 0.01)).toBe(false);
    expect([glide.x, glide.y]).toEqual([500, 500]);
  });

  it("takes longer in a room whose cursors are repeated less often", () => {
    expect(glideTime(0)).toBe(GLIDE_MIN_MS);
    expect(glideTime(800)).toBe(400);
  });
});
