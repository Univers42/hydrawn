import { expect, it } from "vitest";
import { stretch } from "./stretch.ts";

// Ported from meniscus@3a23ac0, tests/stretch.test.ts.

const box = { x: 100, y: 50, width: 60, height: 30 };
const centre = (b: { x: number; y: number; width: number; height: number }) => [
  b.x + b.width / 2,
  b.y + b.height / 2,
];

it("is the identity at rest and settles back as velocity decays", () => {
  expect(stretch(box, 0, 0)).toBe(box);
  const fast = stretch(box, 2000, 0);
  const slow = stretch(box, 20, 0);
  expect(fast.width).toBeGreaterThan(slow.width);
  expect(slow.width).toBeGreaterThan(box.width);
  expect(stretch(box, 0.001, 0).width).toBeCloseTo(box.width, 2);
});

it("elongates along travel, squashes across it, and keeps the centre", () => {
  const wide = stretch(box, 3000, 0);
  expect(wide.width).toBeGreaterThan(box.width);
  expect(wide.height).toBeLessThan(box.height);
  expect(centre(wide)).toEqual(centre(box));
  const tall = stretch(box, 0, -3000);
  expect(tall.height).toBeGreaterThan(box.height);
  expect(tall.width).toBeLessThan(box.width);
  expect(centre(tall)).toEqual(centre(box));
});

it("caps the deformation for extreme flicks and splits diagonal travel", () => {
  const capped = stretch(box, 1e6, 0);
  expect(capped.width / box.width).toBeLessThanOrEqual(1.3);
  const diagonal = stretch(box, 2000, 2000);
  expect(diagonal.width).toBeGreaterThan(box.width);
  expect(diagonal.height).toBeGreaterThan(box.height);
  expect(centre(diagonal)).toEqual(centre(box));
});
