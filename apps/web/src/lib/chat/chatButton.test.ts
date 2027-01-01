import { describe, expect, it } from "vitest";
import { chatPress, showsPreview, unreadBadge } from "./chatButton.ts";

describe("chatPress", () => {
  it("goes to the chat, unless she is already writing in it", () => {
    expect(chatPress({ shown: false, writing: false })).toBe("go");
    // Unfolded but rolled out of sight, or on the screen with the keys elsewhere: she asked for it.
    expect(chatPress({ shown: true, writing: false })).toBe("go");
    expect(chatPress({ shown: true, writing: true })).toBe("close");
    // The caret is in the box pinned on the board, and the panel is shut.
    expect(chatPress({ shown: false, writing: true })).toBe("go");
  });
});

describe("showsPreview", () => {
  const quiet = { presenting: false, filming: false, zen: false, stopped: false };

  it("is for a board being worked on", () => {
    expect(showsPreview(quiet)).toBe(true);
  });

  it.each(["presenting", "filming", "zen", "stopped"] as const)("not while %s", (what) => {
    expect(showsPreview({ ...quiet, [what]: true })).toBe(false);
  });
});

describe("unreadBadge", () => {
  it("is a number that fits its place", () => {
    expect(unreadBadge(0)).toBe("");
    expect(unreadBadge(7)).toBe("7");
    expect(unreadBadge(99)).toBe("99");
    expect(unreadBadge(100)).toBe("99+");
  });
});
