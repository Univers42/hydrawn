import { describe, expect, it } from "vitest";
import { Assembler, LinkChunkError, MAX_MESSAGE_BYTES, toParts } from "../src/chunks.ts";
import { newPairing } from "../src/code.ts";
import { BridgeSession, PageSession } from "../src/session.ts";

/** The relay's cap on one publish's payload (`packages/relay/src/relay.ts`, `MAX_PAYLOAD_BYTES`). */
const RELAY_PAYLOAD_CAP = 65_536;

const utf8 = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

function through(message: unknown): unknown {
  const assembler = new Assembler();
  let out: unknown;
  for (const part of toParts(1, message)) out = assembler.push(part);
  return out;
}

describe("a message cut into parts", () => {
  it("comes back the same, whatever it holds", () => {
    for (const message of [
      { t: "hb" },
      { t: "call", id: "c1", tool: "add_elements", args: { elements: [{ type: "rectangle" }] } },
      { text: "été — 日本語 — 🦖", quote: '"\\' },
      [],
    ]) {
      expect(through(message)).toEqual(message);
    }
  });

  it("is one part when it is small", () => {
    const parts = toParts(7, { t: "hb" });
    expect(parts).toHaveLength(1);
    expect(parts[0]).toMatchObject({ m: 7, seq: 0, last: true });
  });

  it("is several when it is a picture, each one under the relay's cap once sealed", async () => {
    // A 300 KB PNG as the page sends it: base64 inside a tool result.
    const picture = "A".repeat(400_000);
    const message = { t: "result", id: "c1", result: { ok: true, content: [{ data: picture }] } };
    const parts = toParts(3, message);
    expect(parts.length).toBeGreaterThan(5);

    const pairing = newPairing("wss://relay.example/ws");
    const bridge = new BridgeSession(pairing);
    const page = new PageSession(pairing);
    const heard = await page.receive(await bridge.hello({ inst: "i", client: "c", proto: 1 }), 0);
    if (heard?.kind !== "hello") throw new Error("no handshake");
    await bridge.receive(heard.reply);
    await page.receive(await bridge.seal(new TextEncoder().encode("open")), 0);

    const assembler = new Assembler();
    let out: unknown;
    for (const part of parts) {
      const sealed = await page.seal(new TextEncoder().encode(JSON.stringify(part)));
      expect(utf8(sealed)).toBeLessThanOrEqual(RELAY_PAYLOAD_CAP);
      const read = await bridge.receive(sealed!);
      if (read?.kind !== "data") throw new Error("a part did not arrive");
      out = assembler.push(JSON.parse(new TextDecoder().decode(read.bytes)));
    }
    expect(out).toEqual(message);
  });

  it("gives nothing until its last part", () => {
    const parts = toParts(1, { text: "x".repeat(100_000) });
    const assembler = new Assembler();
    for (const part of parts.slice(0, -1)) expect(assembler.push(part)).toBeUndefined();
    expect(assembler.push(parts.at(-1))).toEqual({ text: "x".repeat(100_000) });
  });
});

describe("parts that do not make a message", () => {
  it("refuses one that is not a part", () => {
    for (const part of [
      null,
      "x",
      {},
      { m: 1, seq: 0, last: true },
      { m: 1, seq: "0", data: "" },
    ]) {
      expect(() => new Assembler().push(part)).toThrow(LinkChunkError);
    }
  });

  it("refuses one out of turn, and starts clean on the next message", () => {
    const parts = toParts(1, { text: "x".repeat(100_000) });
    const assembler = new Assembler();
    assembler.push(parts[0]);
    expect(() => assembler.push(parts[2])).toThrow(LinkChunkError);
    expect(through({ ok: true })).toEqual({ ok: true });
    // The assembler that refused is usable again, from a first part.
    let out: unknown;
    for (const part of toParts(2, { again: true })) out = assembler.push(part);
    expect(out).toEqual({ again: true });
  });

  it("refuses a message that never ends", () => {
    const assembler = new Assembler();
    const filler = "A".repeat(32_000);
    expect(() => {
      for (let seq = 0; seq < MAX_MESSAGE_BYTES / 20_000 + 10; seq += 1) {
        assembler.push({ m: 1, seq, last: false, data: filler });
      }
    }).toThrow(LinkChunkError);
  });

  it("refuses to cut a message past the cap", () => {
    expect(() => toParts(1, { text: "x".repeat(MAX_MESSAGE_BYTES + 1) })).toThrow(LinkChunkError);
  });

  it("refuses what reassembles to something that is not JSON", () => {
    expect(() => new Assembler().push({ m: 1, seq: 0, last: true, data: "bm90IGpzb24" })).toThrow(
      LinkChunkError,
    );
  });
});
