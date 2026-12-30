import { describe, expect, it } from "vitest";
import { MOST_WAITING, room } from "./encoderQueue.ts";

/** An encoder holding `held` pictures that takes one every `every` rests; 0 is never. */
function setup(held: number, every: number, more: { overAfter?: number } = {}) {
  let rests = 0;
  const deps = {
    waiting: () => held,
    over: () => more.overAfter !== undefined && rests >= more.overAfter,
    now: () => rests * 10,
    rest: async () => {
      rests += 1;
      if (every > 0 && rests % every === 0) held -= 1;
    },
  };
  return { deps, rests: () => rests };
}

describe("an encoder's queue", () => {
  it("is not waited for while there is room in it", async () => {
    const { deps, rests } = setup(MOST_WAITING, 0);
    expect(await room(deps, 100)).toBe(true);
    expect(rests()).toBe(0);
  });

  it("is waited for as long as it goes on taking pictures, however slowly", async () => {
    const { deps, rests } = setup(MOST_WAITING + 20, 9);
    expect(await room(deps, 100)).toBe(true);
    expect(rests(), "longer in all than any one wait may be").toBe(180);
  });

  it("is given up on once it takes none: two that wait for each other wait for ever", async () => {
    const { deps, rests } = setup(MOST_WAITING + 1, 0);
    expect(await room(deps, 100)).toBe(false);
    expect(rests()).toBe(11);
  });

  it("is left at once when the film is cancelled or the encoder has failed", async () => {
    const { deps, rests } = setup(MOST_WAITING + 1, 0, { overAfter: 3 });
    expect(await room(deps, 60_000)).toBe(false);
    expect(rests()).toBe(3);
  });
});
