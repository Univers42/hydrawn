import { expect, it } from "vitest";
import { match, measure, Morph } from "./morph.ts";
import { resolve } from "./shapes.ts";
import { spring, stepSpring } from "./spring.ts";
import type { GlassOptions } from "./types.ts";

// Ported from meniscus@3a23ac0, tests/morph.test.ts; the last test is this copy's own.

const box = (x: number) => resolve({ x, y: 0, width: 40, height: 40 });
const element = (x: number) => ({ getBoundingClientRect: () => box(x) }) as unknown as HTMLElement;
const at = (x: number, options: GlassOptions = { id: "test" }) => ({
  elements: [element(x)],
  geometry: box(x),
  options,
});

it.each([1, 0.7])("retargets with continuous position and velocity at damping %s", (zeta) => {
  const s = spring(0);
  const response = { omega: 24, zeta };
  stepSpring(s, 200, response, 0.1);
  const old = { ...s };
  expect(stepSpring(s, -50, response, 0)).toBe(true);
  expect(s.x).toBeCloseTo(old.x, 9);
  expect(s.v).toBeCloseTo(old.v, 9);
  for (let i = 0; i < 60; i++) stepSpring(s, -50, response, 1 / 60);
  expect(s).toEqual({ x: -50, v: 0 });
  expect(stepSpring(s, -50, response, 0.01)).toBe(false);
});

it("preserves a matching ID across DOM replacement and an interrupted return", () => {
  const m = new Morph(at(0));
  m.retarget(at(48), 10);
  m.step(0.06);
  const start = m.read("test");
  expect(start.x).toBeGreaterThan(0);
  expect(start.x).toBeLessThan(48);
  m.active = false;
  m.step(0.02);
  const previous = m.read("test");
  m.retarget(at(0), 10);
  expect(m.read("test")).toEqual(previous);
  expect(m.step(Infinity)).toBe(false);
  expect(m.read("test")).toMatchObject({ x: 0, presence: 1 });
});

it("uses materialization past the edge gap without flying between locations", () => {
  expect(match(box(0), box(50), 10)).toBe("morph");
  expect(match(box(0), box(51), 10)).toBe("materialize");
  const m = new Morph(at(0));
  m.retarget(at(51), 10);
  expect(m.read("test")).toMatchObject({ x: 51, presence: 0 });
  m.step(0.04);
  expect(m.read("test").presence).toBeGreaterThan(0);
  expect(m.read("test").presence).toBeLessThan(1);
});

it("groups contributions into a single enclosing shape", () => {
  const group = measure(
    new Map([
      [element(0), { id: "a", union: "pair" }],
      [element(85), { id: "b", union: "pair" }],
    ]),
  );
  expect(group.size).toBe(1);
  expect(group.get("union:pair")?.geometry.width).toBe(125);
});

it("reads a shape's density and frost into its surface, and says nothing where it says none", () => {
  const dense = new Morph(at(0, { id: "test", density: 0.5, frost: 9 })).read("test");
  expect(dense).toMatchObject({ density: 0.5, frost: 9 });
  const plain = new Morph(at(0)).read("test");
  expect(plain.density).toBeUndefined();
  expect(plain.frost).toBeUndefined();
  // Retargeted to a shape that asks for another body, the surface is that one's.
  const m = new Morph(at(0, { id: "test", density: 0.5, frost: 9 }));
  m.retarget(at(0, { id: "test", density: 0.2, frost: 4 }), 10);
  expect(m.read("test")).toMatchObject({ density: 0.2, frost: 4 });
});
