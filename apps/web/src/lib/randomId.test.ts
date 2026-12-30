import { afterEach, describe, expect, it, vi } from "vitest";
import { randomId } from "./randomId.ts";

/** A `crypto` whose random bytes count up, so an id made from them can be read back. */
const counting = (): Pick<Crypto, "getRandomValues"> => ({
  getRandomValues: <T extends ArrayBufferView | null>(into: T): T => {
    if (into instanceof Uint8Array) into.forEach((_, at) => (into[at] = at + 1));
    return into;
  },
});

describe("an id for something kept in this browser", () => {
  afterEach(() => vi.restoreAllMocks());

  it("is the browser's own, where the page may ask for one", () => {
    const source = { ...counting(), randomUUID: () => "0000-from-the-browser" };
    expect(randomId(source as unknown as Crypto)).toBe("0000-from-the-browser");
  });

  // Plain http on a LAN has no `randomUUID`. The bytes still come from `crypto`, never from
  // `Math.random`, which anyone who has seen a few ids can run forward.
  it("is 96 bits from crypto where it may not, and never Math.random", () => {
    const guessable = vi.spyOn(Math, "random");
    const id = randomId(counting() as Crypto);
    expect(id).toBe("0102030405060708090a0b0c");
    expect(guessable).not.toHaveBeenCalled();
  });

  it("is a different one each time", () => {
    const plain = { getRandomValues: crypto.getRandomValues.bind(crypto) } as Crypto;
    expect(randomId(plain)).not.toBe(randomId(plain));
  });
});
