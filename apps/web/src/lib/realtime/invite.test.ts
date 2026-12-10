import { describe, expect, it } from "vitest";
import { hasJoined, hasRoomKey, isInvited, rememberJoined } from "./invite.ts";

function store(): Pick<Storage, "getItem" | "setItem"> {
  const kept = new Map<string, string>();
  return {
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
  };
}

const KEY = "#room=mZ254WJLBz80-Fs7MgLXpJU6wJ_WhABNeTMbh_RIMfM";

describe("whether someone opening a drawing is greeted as invited", () => {
  it("greets someone who opens a link with a room key", () => {
    expect(isInvited(store(), "board", KEY)).toBe(true);
  });

  it("finds the key among other parameters", () => {
    expect(hasRoomKey("#theme=dark&room=abc")).toBe(true);
    expect(hasRoomKey("#room=")).toBe(false);
    expect(hasRoomKey("#bedroom=abc")).toBe(false);
  });

  it("does not greet someone who opened the board without a key", () => {
    expect(isInvited(store(), "board", "")).toBe(false);
  });

  it("does not greet the owner on a reload, though the address has a key by then", () => {
    // The owner opened the board from their list: no key. The page writes one into the
    // address, and a reload arrives with it.
    const tab = store();
    expect(isInvited(tab, "board", "")).toBe(false);
    rememberJoined(tab, "board");
    expect(isInvited(tab, "board", KEY)).toBe(false);
  });

  it("does not greet a guest twice in one tab, and does greet them on another board", () => {
    const tab = store();
    rememberJoined(tab, "board");
    expect(hasJoined(tab, "board")).toBe(true);
    expect(isInvited(tab, "board", KEY)).toBe(false);
    expect(isInvited(tab, "another", KEY)).toBe(true);
  });

  it("greets again where nothing can be kept", () => {
    const refusing = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    rememberJoined(refusing, "board");
    expect(isInvited(refusing, "board", KEY)).toBe(true);
    expect(isInvited(null, "board", KEY)).toBe(true);
  });
});
