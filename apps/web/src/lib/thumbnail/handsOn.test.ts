import { expect, it } from "vitest";
import { HANDS_QUIET_MS, handsOn } from "./handsOn.ts";

it("hands are on the board from a touch until half a second after the last", () => {
  let now = 0;
  const hands = handsOn(() => now);
  expect(hands.on(), "nothing was touched yet, at the page's first millisecond too").toBe(false);

  hands.touched();
  expect(hands.on()).toBe(true);
  now = HANDS_QUIET_MS - 1;
  expect(hands.on()).toBe(true);

  // Another touch counts from itself.
  hands.touched();
  now += HANDS_QUIET_MS - 1;
  expect(hands.on()).toBe(true);
  now += 1;
  expect(hands.on()).toBe(false);
});
