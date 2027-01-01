import { describe, expect, it } from "vitest";
import { keepNotify, keepTellSeen, readNotify, readTellSeen } from "./preferences.ts";

const kept = () => {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  };
};

describe("the chat's two switches", () => {
  it("are what anyone would have before choosing: seen is told, and nothing notifies", () => {
    for (const storage of [kept(), null]) {
      expect(readTellSeen(storage)).toBe(true);
      expect(readNotify(storage)).toBe(false);
    }
  });

  it("are kept apart, and a browser that keeps nothing goes on", () => {
    const storage = kept();
    keepTellSeen(storage, false);
    keepNotify(storage, true);
    expect([readTellSeen(storage), readNotify(storage)]).toEqual([false, true]);
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(() => keepNotify(blocked, true)).not.toThrow();
    expect([readTellSeen(blocked), readNotify(blocked)]).toEqual([true, false]);
  });
});
