import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { comeBack, draw, drawThrough, strokesOf } from "./pen.ts";

/**
 * Smoothing: how much the hand is steadied, and what it costs a corner
 * (`docs/reference/drawing.md` › Smoothing). `ci_pen_smoothing.rs` has the arithmetic.
 */

/**
 * The five tips and five notches of a star, and the way round them in steps of 4. On whole
 * pixels, because Safari and Firefox tell a page the whole pixel the mouse is in.
 */
const corners: [number, number][] = Array.from({ length: 10 }, (_, i) => {
  const reach = i % 2 === 0 ? 90 : 38;
  const angle = -Math.PI / 2 + (i * Math.PI) / 5;
  return [Math.round(760 + reach * Math.cos(angle)), Math.round(360 + reach * Math.sin(angle))];
});
const star = corners.flatMap(([x, y], i): [number, number][] => {
  const [toX, toY] = corners[(i + 1) % 10]!;
  const steps = Math.round(Math.hypot(toX - x, toY - y) / 4);
  return Array.from({ length: steps }, (_, step) => [
    x + ((toX - x) * step) / steps,
    y + ((toY - y) * step) / steps,
  ]);
});

/** How far the stroke stays from each tip of the star, at its nearest. */
async function shortOfTheTips(page: Page): Promise<number[]> {
  const stroke = (await strokesOf(page)).at(-1)!;
  return corners
    .filter((_, i) => i % 2 === 0 && i > 0)
    .map(([x, y]) =>
      Math.min(
        ...stroke.points!.map(([px, py]) => Math.hypot(stroke.x + px - x, stroke.y + py - y)),
      ),
    );
}

test("with Smoothing at 0 a star keeps every tip where the pointer turned", async ({ page }) => {
  const board = await draw(page);
  const slider = page.getByRole("slider", { name: "Smoothing" });
  await expect(slider).toHaveValue("50");
  await expect(
    page.getByText("Lower keeps sharp corners. Higher steadies the hand.", { exact: true }),
  ).toBeVisible();
  await slider.fill("0");
  await expect(page.getByText("Smoothing — 0%", { exact: true })).toBeVisible();
  await drawThrough(board, [...star, star[0]!]);
  for (const short of await shortOfTheTips(page)) expect(short).toBeLessThan(1);

  // Steadied, the same hand rounds them.
  await slider.fill("90");
  await drawThrough(board, [...star, star[0]!]);
  for (const short of await shortOfTheTips(page)) expect(short).toBeGreaterThan(4);

  // Kept for the next visit.
  await comeBack(page);
  await expect(slider).toHaveValue("90");
});

test("a loop drawn back onto its start closes on it", async ({ page }) => {
  const board = await draw(page);
  await drawThrough(board, [...star, star[0]!]);
  const [stroke] = await strokesOf(page);
  const [first, last] = [stroke!.points![0]!, stroke!.points!.at(-1)!];
  // The mouse is on whole pixels, so the place it was let go is the place it was pressed.
  expect(Math.hypot(first[0] - last[0], first[1] - last[1])).toBeLessThan(0.01);
});
