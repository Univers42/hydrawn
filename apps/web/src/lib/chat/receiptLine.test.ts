import { describe, expect, it } from "vitest";
import { receiptLine } from "./receiptLine.ts";
import type { Delivery } from "./receipts.ts";

const delivery = (patch: Partial<Delivery>): Delivery => ({
  stage: "sent",
  total: 0,
  seen: [],
  got: [],
  missing: [],
  silent: [],
  later: false,
  ...patch,
});
const room = { isPrivate: false, crowded: false };
const line = (patch: Partial<Delivery>, how = room): string =>
  receiptLine(delivery(patch), how).line;
const detail = (patch: Partial<Delivery>, how = room): string =>
  receiptLine(delivery(patch), how).detail;

describe("the line under her newest message", () => {
  it("says how far it got, in the room", () => {
    expect(line({ stage: "waiting" })).toBe("Waiting for the link…");
    expect(line({ missing: ["Bea"], total: 1 })).toBe("Sent");
    expect(line({ stage: "received", got: ["Bea", "Cam"], missing: ["Dan"], total: 3 })).toBe(
      "Received by 2 of 3",
    );
    expect(line({ stage: "received", got: ["Bea", "Cam"], total: 2 })).toBe(
      "Received by everyone here",
    );
    expect(line({ stage: "seen", seen: ["Bea"], got: ["Cam"], total: 2 })).toBe("Seen by Bea");
    expect(line({ stage: "seen", seen: ["Bea", "Cam"], got: ["Dan"], total: 3 })).toBe(
      "Seen by Bea and Cam",
    );
    expect(line({ stage: "seen", seen: ["Bea", "Cam"], total: 2 })).toBe("Seen by everyone here");
    expect(line({ stage: "seen", seen: ["A", "B", "C", "D"], got: ["E"], total: 5 })).toBe(
      "Seen by 4 of 5",
    );
  });

  it("does not call everyone who was there everyone who is", () => {
    expect(line({ stage: "received", got: ["Bea"], total: 1, later: true })).toBe(
      "Received by everyone who was here",
    );
    expect(line({ stage: "seen", seen: ["Bea", "Cam"], total: 2, later: true })).toBe(
      "Seen by everyone who was here",
    );
  });

  it("does not count a page that never says among those who received it", () => {
    expect(line({ stage: "received", got: ["Bea"], silent: ["Old"], total: 2 })).toBe(
      "Received by 1 of 2",
    );
    expect(line({ silent: ["Old"], total: 1 })).toBe("Sent");
    const why = detail({ silent: ["Old"], total: 1 });
    expect(why).toContain("Old has a page from an earlier version, which does not say");
    expect(why).not.toMatch(/not received/i);
  });

  it("names them in what is under it", () => {
    expect(
      detail({ stage: "seen", seen: ["Bea"], got: ["Cam"], missing: ["Dan", "Eve"], total: 4 }),
    ).toBe("Seen by Bea. Received by Cam. No word from Dan and Eve yet.");
    expect(detail({})).toBe(
      "Nobody else was connected then. Whoever comes while you are here is told it.",
    );
    expect(detail({ stage: "waiting" })).toBe("");
  });

  it("only counts in a crowded room, and says that it does", () => {
    const crowded = { isPrivate: false, crowded: true };
    const twelve = delivery({ stage: "seen", seen: ["Bea"], got: ["Cam"], total: 12 });
    expect(receiptLine(twelve, crowded)).toEqual({
      line: "Seen by 1 of 12",
      detail: "In a room this full it is only counted.",
    });
  });

  it("is one word in private", () => {
    const pair = { isPrivate: true, crowded: false };
    expect(line({ total: 1, missing: ["Bea"] }, pair)).toBe("Sent");
    expect(line({ stage: "received", got: ["Bea"], total: 1 }, pair)).toBe("Received");
    expect(line({ stage: "seen", seen: ["Bea"], total: 1 }, pair)).toBe("Seen");
    expect(detail({ stage: "seen", seen: ["Bea"], total: 1 }, pair)).toBe("");
  });
});
