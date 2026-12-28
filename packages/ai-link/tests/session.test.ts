import { describe, expect, it } from "vitest";
import { newPairing } from "../src/code.ts";
import { BridgeSession, PageSession, type Envelope } from "../src/session.ts";

/*
 * The relay is not trusted with anything but delivery, and not much with that: it hands
 * every frame back to its sender (`packages/relay/src/relay.ts`, "the router excludes no
 * one"), anyone may subscribe to every topic, and anyone may publish to one. So each case
 * here is something a relay, or a stranger on it, can do to a frame.
 */

const RELAY = "wss://relay.example/ws";
const WHO = { inst: "inst-1", client: "test-client/1.0", proto: 1 };
const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const text = (data: Uint8Array): string => new TextDecoder().decode(data);

/** A page and a bridge that have shaken hands, and the frames that did it. */
async function shaken() {
  const pairing = newPairing(RELAY);
  const bridge = new BridgeSession(pairing);
  const page = new PageSession(pairing);
  const hello = await bridge.hello(WHO);
  const heard = await page.receive(hello, 0);
  if (heard?.kind !== "hello") throw new Error("the page did not hear the hello");
  const ready = heard.reply;
  const answered = await bridge.receive(ready);
  if (answered?.kind !== "ready") throw new Error("the bridge did not hear the ready");
  return { pairing, bridge, page, hello, ready, heard };
}

describe("the handshake", () => {
  it("tells the page who is asking, sealed", async () => {
    const { heard, hello } = await shaken();
    expect(heard.info).toEqual(WHO);
    expect(JSON.stringify(hello)).not.toContain("test-client");
  });

  it("gives both ends a session neither had before", async () => {
    const { bridge, page } = await shaken();
    const first = await bridge.seal(bytes("open"));
    const got = await page.receive(first, 0);
    expect(got).toMatchObject({ kind: "data", adopted: true });
    expect(got?.kind === "data" && text(got.bytes)).toBe("open");

    const back = await page.seal(bytes("state"));
    expect(back).not.toBeNull();
    const read = await bridge.receive(back!);
    expect(read?.kind === "data" && text(read.bytes)).toBe("state");
  });

  it("is refused by a page holding another key", async () => {
    const bridge = new BridgeSession(newPairing(RELAY));
    const page = new PageSession(newPairing(RELAY));
    expect(await page.receive(await bridge.hello(WHO), 0)).toBeNull();
  });

  it("answers at most one hello a second", async () => {
    const pairing = newPairing(RELAY);
    const page = new PageSession(pairing);
    const one = await new BridgeSession(pairing).hello(WHO);
    const two = await new BridgeSession(pairing).hello(WHO);
    expect((await page.receive(one, 1_000))?.kind).toBe("hello");
    expect(await page.receive(two, 1_500)).toBeNull();
    expect((await page.receive(two, 2_100))?.kind).toBe("hello");
  });

  it("has nothing to seal with before it is done", async () => {
    const pairing = newPairing(RELAY);
    await expect(new BridgeSession(pairing).seal(bytes("x"))).rejects.toThrow();
    expect(await new PageSession(pairing).seal(bytes("x"))).toBeNull();
  });
});

describe("a frame the relay plays again", () => {
  it("is dropped, and the one after it still read", async () => {
    const { bridge, page } = await shaken();
    const one = await bridge.seal(bytes("one"));
    expect((await page.receive(one, 0))?.kind).toBe("data");
    expect(await page.receive(one, 0), "the same frame, twice").toBeNull();

    const two = await bridge.seal(bytes("two"));
    const got = await page.receive(two, 0);
    expect(got?.kind === "data" && text(got.bytes)).toBe("two");
  });

  it("is dropped when it comes back to the end that sent it", async () => {
    // What the relay does with every frame.
    const { bridge, page } = await shaken();
    const out = await bridge.seal(bytes("mine"));
    expect(await bridge.receive(out)).toBeNull();
    const back = await page.seal(bytes("x"));
    // The page has no session yet: its first frame comes only after the bridge's.
    expect(back).toBeNull();
    expect((await page.receive(out, 0))?.kind).toBe("data");
    const mine = await page.seal(bytes("page's"));
    expect(await page.receive(mine!, 0)).toBeNull();
  });

  it("is dropped when it is relabelled as the other end's", async () => {
    const { bridge, page } = await shaken();
    await page.receive(await bridge.seal(bytes("open")), 0);
    const out = await bridge.seal(bytes("call"));
    const relabelled: Envelope = { ...out, d: "p" };
    expect(await bridge.receive(relabelled)).toBeNull();
  });

  it("is dropped out of order, and does not cost the frame it overtook", async () => {
    const { bridge, page } = await shaken();
    const one = await bridge.seal(bytes("one"));
    const two = await bridge.seal(bytes("two"));
    expect(await page.receive(two, 0), "the second, before the first").toBeNull();
    expect((await page.receive(one, 0))?.kind).toBe("data");
    expect((await page.receive(two, 0))?.kind).toBe("data");
  });

  it("is dropped when a byte of it changed", async () => {
    const { bridge, page } = await shaken();
    const out = await bridge.seal(bytes("call"));
    const flipped = out.ct.startsWith("A") ? `B${out.ct.slice(1)}` : `A${out.ct.slice(1)}`;
    expect(await page.receive({ ...out, ct: flipped }, 0)).toBeNull();
    expect((await page.receive(out, 0))?.kind, "and the real one is still next").toBe("data");
  });
});

describe("a hello played again", () => {
  it("does not take a live session away", async () => {
    const { bridge, page, hello } = await shaken();
    await page.receive(await bridge.seal(bytes("open")), 0);

    // The stranger has the old hello and nothing else: the page answers it — it cannot
    // tell — but goes on reading the live session until someone proves the new one.
    expect((await page.receive(hello, 5_000))?.kind).toBe("hello");
    const next = await bridge.seal(bytes("still here"));
    const got = await page.receive(next, 5_000);
    expect(got).toMatchObject({ kind: "data", adopted: false });
    expect(got?.kind === "data" && text(got.bytes)).toBe("still here");
  });

  it("gives its sender nothing to read the page with", async () => {
    const { bridge, page, ready } = await shaken();
    await page.receive(await bridge.seal(bytes("open")), 0);
    // The old `ready`, sent to a bridge that has since asked again: another question.
    await bridge.hello(WHO);
    expect(await bridge.receive(ready)).toBeNull();
  });
});

describe("a bridge that comes back", () => {
  it("takes the session over once it has proved the new one", async () => {
    const { pairing, bridge, page } = await shaken();
    await page.receive(await bridge.seal(bytes("open")), 0);

    const again = new BridgeSession(pairing);
    const heard = await page.receive(await again.hello({ ...WHO, inst: "inst-2" }), 9_000);
    if (heard?.kind !== "hello") throw new Error("no answer");
    await again.receive(heard.reply);
    const proof = await page.receive(await again.seal(bytes("open")), 9_000);
    expect(proof).toMatchObject({ kind: "data", adopted: true });

    // And the session it replaced is over: its next frame is nobody's.
    expect(await page.receive(await bridge.seal(bytes("late")), 9_000)).toBeNull();
  });
});

describe("what is not a frame", () => {
  it.each([
    ["null", null],
    ["a string", "hello"],
    ["another version", { v: 2, k: "data", d: "b", n: 0, ct: "AAAA" }],
    ["no counter", { v: 1, k: "data", d: "b", ct: "AAAA" }],
    ["a counter that is no integer", { v: 1, k: "data", d: "b", n: 0.5, ct: "AAAA" }],
    ["a negative counter", { v: 1, k: "data", d: "b", n: -1, ct: "AAAA" }],
    ["an unknown kind", { v: 1, k: "state", d: "b", n: 0, ct: "AAAA" }],
    ["text that is not base64url", { v: 1, k: "data", d: "b", n: 0, ct: "***" }],
  ])("%s is dropped", async (_what, frame) => {
    const { bridge, page } = await shaken();
    expect(await page.receive(frame, 0)).toBeNull();
    expect(await bridge.receive(frame)).toBeNull();
  });
});
