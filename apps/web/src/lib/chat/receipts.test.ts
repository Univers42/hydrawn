import { describe, expect, it } from "vitest";
import {
  Deliveries,
  RECEIPT_IDS,
  ReceiptsOwed,
  cleanReceipt,
  type Delivery,
  type Listener,
} from "./receipts.ts";

const who = (name: string, tells: boolean | undefined = true): Listener => ({
  id: `user_${name.toLowerCase()}`,
  name,
  tells,
});
const [ann, bea, cam] = [who("Ann"), who("Bea"), who("Cam")];
const old = who("Old", false);

/** How far message "m" of the room got, with `here` in it now. */
const of = (deliveries: Deliveries, here: Listener[], settled = true): Delivery | undefined =>
  deliveries.all(here, settled).get("m");

describe("how far a message got", () => {
  it("waits for the link, and is sent when it has gone", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", null);
    expect(of(deliveries, [bea])!.stage).toBe("waiting");
    deliveries.sent("m", [bea]);
    expect(of(deliveries, [bea])).toMatchObject({ stage: "sent", total: 1, got: [], seen: [] });
  });

  it("is received by some of them, by all of them, and then seen", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", [bea, cam]);
    deliveries.heard("*", bea.id, { got: ["m"], seen: [] });
    expect(of(deliveries, [bea, cam])).toMatchObject({
      stage: "received",
      total: 2,
      got: ["Bea"],
      seen: [],
      missing: ["Cam"],
    });
    deliveries.heard("*", cam.id, { got: ["m"], seen: [] });
    expect(of(deliveries, [bea, cam])).toMatchObject({ got: ["Bea", "Cam"], missing: [] });
    // Seen says received too, and received said late takes nothing back.
    deliveries.heard("*", cam.id, { got: [], seen: ["m"] });
    deliveries.heard("*", cam.id, { got: ["m"], seen: [] });
    expect(of(deliveries, [bea, cam])).toMatchObject({
      stage: "seen",
      got: ["Bea"],
      seen: ["Cam"],
    });
  });

  it("stays at sent for a page that never says, which is named as such and not as missing", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", [old]);
    expect(of(deliveries, [old])).toMatchObject({ stage: "sent", silent: ["Old"], missing: [] });
    deliveries.said("*", "n", [bea, old]);
    deliveries.heard("*", bea.id, { got: ["n"], seen: [] });
    expect(deliveries.all([bea, old], true).get("n")).toMatchObject({
      stage: "received",
      total: 2,
      got: ["Bea"],
      silent: ["Old"],
    });
  });

  it("counts whoever has left only if they had received it", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", [bea, cam]);
    deliveries.heard("*", bea.id, { got: ["m"], seen: [] });
    expect(of(deliveries, [])).toMatchObject({ total: 1, got: ["Bea"], missing: [] });
    // Nobody is known to have left while the link is down or only just back.
    expect(of(deliveries, [], false)).toMatchObject({ total: 2, missing: ["Cam"] });
  });

  it("does not count who came after it, and says that some did", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", [bea]);
    deliveries.heard("*", bea.id, { got: ["m"], seen: [] });
    expect(of(deliveries, [bea])).toMatchObject({ total: 1, later: false });
    expect(of(deliveries, [bea, cam])).toMatchObject({ total: 1, later: true });
  });

  it("is for those met in the moments after the link came back, but for newcomers", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", null);
    deliveries.sent("m", []);
    deliveries.meet([bea, cam]);
    deliveries.newcomer(cam.id);
    expect(of(deliveries, [bea, cam])).toMatchObject({ total: 1, missing: ["Bea"] });
    deliveries.settled();
    deliveries.meet([bea, cam, ann]);
    expect(of(deliveries, [bea, cam, ann])!.total).toBe(1);
  });
});

describe("a receipt", () => {
  it("is of her own messages in the conversation it came by, and makes none appear", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", [bea]);
    deliveries.said(bea.id, "p", [bea]);
    expect(deliveries.heard("*", bea.id, { got: ["nobody-said-this", "p"], seen: [] })).toBe(false);
    expect(deliveries.heard(bea.id, bea.id, { got: ["m"], seen: ["m"] })).toBe(false);
    expect([...deliveries.all([bea], true).keys()]).toEqual(["m", "p"]);
    expect(of(deliveries, [bea])!.stage).toBe("sent");
    expect(deliveries.heard("*", bea.id, { got: ["m"], seen: [] })).toBe(true);
    expect(deliveries.heard("*", bea.id, { got: ["m"], seen: [] }), "nothing new").toBe(false);
  });

  it("is from somebody it was sent to: a stranger's, or a latecomer's, is dropped", () => {
    const deliveries = new Deliveries();
    deliveries.said("*", "m", [bea]);
    expect(deliveries.heard("*", "user_nobody", { got: [], seen: ["m"] })).toBe(false);
    expect(of(deliveries, [bea])!.stage).toBe("sent");
  });

  it("is read as untrusted", () => {
    expect(cleanReceipt({ got: ["a"], seen: ["b"], more: 1 })).toEqual({ got: ["a"], seen: ["b"] });
    for (const junk of [null, "x", [], {}, { got: "a", seen: [] }, { got: ["a"] }]) {
      expect(cleanReceipt(junk), JSON.stringify(junk)).toBeNull();
    }
    expect(cleanReceipt({ got: ["ok", 3, "", null, "x".repeat(65)], seen: [] })!.got).toEqual([
      "ok",
    ]);
    const many = Array.from({ length: 5_000 }, (_, i) => String(i));
    expect(cleanReceipt({ got: many, seen: many })!.got).toHaveLength(RECEIPT_IDS);
  });
});

describe("what this page owes the others", () => {
  it("is one frame for ten messages, and says seen once where it said both", () => {
    const owed = new ReceiptsOwed();
    for (let i = 0; i < 10; i++) owed.owe("*", `m${i}`, false);
    owed.owe("*", "m3", true);
    owed.owe("*", "m3", false);
    const next = owed.next()!;
    expect(next.talk).toBe("*");
    expect(next.receipt.got).toHaveLength(9);
    expect(next.receipt.seen).toEqual(["m3"]);
    expect(owed.next()).toBeNull();
  });

  it("is one conversation at a time, and no more than a frame holds", () => {
    const owed = new ReceiptsOwed();
    for (let i = 0; i < RECEIPT_IDS + 5; i++) owed.owe("*", `m${i}`, false);
    owed.owe(bea.id, "p", true);
    expect(owed.next()!.receipt.got).toHaveLength(RECEIPT_IDS);
    // Turn by turn: a busy room does not keep a private one waiting.
    expect(owed.next()).toEqual({ talk: bea.id, receipt: { got: [], seen: ["p"] } });
    expect(owed.next()!.receipt.got).toHaveLength(5);
    expect(owed.next()).toBeNull();
  });
});
