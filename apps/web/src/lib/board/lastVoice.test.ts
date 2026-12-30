import { describe, expect, it } from "vitest";
import { LastVoice } from "./lastVoice.ts";

const change = (...ids: string[]) => ({ updated: ids.map((id) => ({ id })), removed: [] });

describe("LastVoice", () => {
  it("takes the voice this tab writes on its scene", () => {
    expect(new LastVoice().takes(change("one"), "local")).toBe(true);
  });

  it("takes nothing a peer sends", () => {
    expect(new LastVoice().takes(change("one"), "remote")).toBe(false);
  });

  it("does not write back a scene a peer has changed since, and still writes another", () => {
    const last = new LastVoice();
    last.takes(change("one"), "remote");
    last.takes({ updated: [], removed: ["gone"] }, "remote");
    expect(last.takes(change("one"), "local"), "a newer build's fields are lost").toBe(false);
    expect(last.takes(change("gone"), "local"), "what they deleted is back").toBe(false);
    expect(last.takes(change("two"), "local")).toBe(true);
  });

  it("does not write the order of the board, which names everybody's things", () => {
    expect(new LastVoice().takes({ ...change("one"), order: ["one", "two"] }, "local")).toBe(false);
  });

  it("takes no whole drawing, and nothing more once a peer has sent one", () => {
    const last = new LastVoice();
    expect(last.takes(null, "local")).toBe(false);
    expect(last.takes(change("one"), "local")).toBe(true);
    last.takes(null, "remote");
    expect(last.takes(change("one"), "local")).toBe(false);
  });
});
