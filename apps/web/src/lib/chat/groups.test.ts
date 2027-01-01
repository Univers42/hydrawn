import { describe, expect, it } from "vitest";
import type { ChatMessage } from "./chat.ts";
import { goesOn, SAME_BREATH_MS } from "./groups.ts";

const line = (over: Partial<ChatMessage> = {}): ChatMessage => ({
  id: "m1",
  author: "author-bea",
  name: "Bea",
  color: "#1971c2",
  text: "Hello",
  at: 1_000_000,
  ...over,
});

/** Which page of the room each line came from. */
const from = (...pairs: [string, string][]): ReadonlyMap<string, string> => new Map(pairs);

describe("goesOn", () => {
  const first = line();
  const senders = from(["m1", "page-bea"], ["m2", "page-bea"]);

  it("is not so of the first line of a conversation", () => {
    expect(goesOn(undefined, first, senders)).toBe(false);
  });

  it("is so of a line its author adds soon after", () => {
    expect(goesOn(first, line({ id: "m2", at: first.at + 20_000 }), senders)).toBe(true);
    // By the sender's clock, which a line heard late may be behind.
    expect(goesOn(first, line({ id: "m2", at: first.at - 20_000 }), senders)).toBe(true);
  });

  it("is not so once she has been silent for a while: the time is said again", () => {
    const later = line({ id: "m2", at: first.at + SAME_BREATH_MS });
    expect(goesOn(first, later, senders)).toBe(false);
    expect(goesOn(first, line({ id: "m2", at: later.at - 1 }), senders)).toBe(true);
  });

  it("is not so of somebody else's line", () => {
    const other = line({ id: "m2", author: "author-cam", name: "Cam", at: first.at + 1 });
    expect(goesOn(first, other, senders)).toBe(false);
  });

  it("is not so of a line under another name or colour: what changed is shown", () => {
    expect(goesOn(first, line({ id: "m2", name: "Beatrice" }), senders)).toBe(false);
    expect(goesOn(first, line({ id: "m2", color: "#e03131" }), senders)).toBe(false);
  });

  it("is not so of a line from another page, though its author be the same", () => {
    // Who reloads keeps her author and is a new page: the name over her lines writes to that one.
    const reloaded = from(["m1", "page-bea"], ["m2", "page-bea-again"]);
    expect(goesOn(first, line({ id: "m2" }), reloaded)).toBe(false);
  });

  it("is so of her own lines, which came from no page of the room", () => {
    expect(goesOn(first, line({ id: "m2" }), from())).toBe(true);
  });
});
