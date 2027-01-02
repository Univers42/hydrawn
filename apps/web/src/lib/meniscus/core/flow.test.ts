import { expect, it } from "vitest";
import { Morph } from "./morph.ts";
import { resolve } from "./shapes.ts";
import type { GlassOptions } from "./types.ts";

// Ported from meniscus@3a23ac0, tests/flow.test.ts.

const geometry = (x: number) => resolve({ x, y: 0, width: 40, height: 40 });
const element = (x: number) =>
  ({ getBoundingClientRect: () => geometry(x) }) as unknown as HTMLElement;
const at = (x: number, options: GlassOptions = { id: "lozenge", flow: true }) => ({
  elements: [element(x)],
  geometry: geometry(x),
  options,
});

it("flows across any distance without materializing, and retargets mid-flight", () => {
  const m = new Morph(at(0));
  m.retarget(at(400), 12);
  m.step(0.05);
  const mid = m.read("lozenge");
  expect(mid.presence).toBe(1);
  expect(mid.x).toBeGreaterThan(0);
  expect(mid.x).toBeLessThan(400);
  m.retarget(at(0), 12);
  expect(m.read("lozenge")).toEqual(mid);
  for (let i = 0; i < 90; i++) m.step(1 / 60);
  expect(m.read("lozenge")).toMatchObject({ x: 0, presence: 1 });
});

it("follows the pointer 1:1 while dragged and relaxes a held-still stretch", () => {
  const m = new Morph(at(0));
  m.dragging = true;
  m.retarget(at(120), 12);
  m.fling({ x: 2000 });
  m.step(0);
  const held = m.read("lozenge");
  expect(held.x + held.width / 2).toBe(140);
  expect(held.width).toBeGreaterThan(40);
  let moving = true;
  for (let i = 0; i < 90 && moving; i++) moving = m.step(1 / 60);
  expect(moving).toBe(false);
  // The stretch relaxes; the held lens lift (1.16x) remains while dragged.
  expect(m.read("lozenge").width).toBeCloseTo(40 * 1.16, 1);
});

it("keeps release velocity in the spring and settles without a jump", () => {
  const m = new Morph(at(0));
  m.dragging = true;
  m.retarget(at(120), 12);
  m.step(0.016);
  m.dragging = false;
  m.fling({ x: 1500 });
  m.retarget(at(200), 12);
  const start = m.read("lozenge");
  expect(start.x + start.width / 2).toBeCloseTo(140, 1);
  m.step(0.016);
  const next = m.read("lozenge");
  expect(next.x + next.width / 2).toBeGreaterThan(start.x + start.width / 2);
  expect(next.width).toBeGreaterThan(40);
  for (let i = 0; i < 120; i++) m.step(1 / 60);
  expect(m.read("lozenge")).toMatchObject({ x: 200, width: 40 });
  expect(m.read("lozenge").lens).toBeUndefined();
});

it("ramps a pressed shape into a clear lens and snaps under reduced motion", () => {
  const m = new Morph(at(0));
  m.pressed = true;
  m.step(0.016);
  const rising = m.read("lozenge");
  expect(rising.lens).toBeGreaterThan(0);
  expect(rising.lens).toBeLessThan(1);
  for (let i = 0; i < 60; i++) m.step(1 / 60);
  const held = m.read("lozenge");
  expect(held.lens).toBe(1);
  expect(held.width / 40).toBeGreaterThan(1.1);
  expect(held.width / 40).toBeLessThanOrEqual(1.2);
  m.pressed = false;
  m.focused = true;
  m.step(Infinity);
  expect(m.read("lozenge").width / 40).toBeLessThan(1.1);
  m.focused = false;
  m.step(Infinity);
  expect(m.read("lozenge")).toMatchObject({ width: 40, lens: undefined });
});
