import { describe, expect, it } from "vitest";
import {
  CODE_PREFIX,
  LinkCodeError,
  formatCode,
  linkPattern,
  linkTopic,
  newPairing,
  parseCode,
} from "../src/code.ts";

const RELAY = "wss://relay.example/ws";

describe("the pairing code", () => {
  it("carries the relay, the channel and the key, and reads back the same", () => {
    const pairing = newPairing(RELAY);
    expect(pairing.id).toHaveLength(16);
    expect(pairing.key).toHaveLength(32);

    const code = formatCode(pairing);
    expect(code.startsWith(CODE_PREFIX)).toBe(true);
    // One opaque word: it is pasted into a shell command and a JSON string alike.
    expect(code).toMatch(/^[A-Za-z0-9_-]+$/);

    const read = parseCode(code);
    expect(read.relay).toBe(RELAY);
    expect([...read.id]).toEqual([...pairing.id]);
    expect([...read.key]).toEqual([...pairing.key]);
  });

  it("is new every time", () => {
    expect(formatCode(newPairing(RELAY))).not.toBe(formatCode(newPairing(RELAY)));
  });

  it("is read with the spaces a paste leaves around it", () => {
    const code = formatCode(newPairing(RELAY));
    expect(parseCode(`  ${code}\n`).relay).toBe(RELAY);
  });

  it.each([
    ["nothing", ""],
    ["another prefix", "hydrawn9-AAAA"],
    ["no body", CODE_PREFIX],
    ["what is not base64url", `${CODE_PREFIX}***`],
    ["a body too short to hold a channel and a key", `${CODE_PREFIX}AAAA`],
  ])("refuses %s", (_what, code) => {
    expect(() => parseCode(code)).toThrow(LinkCodeError);
  });

  it("refuses a relay that is not a websocket", () => {
    for (const relay of ["https://relay.example/ws", "javascript:alert(1)", "relay.example"]) {
      expect(() => newPairing(relay)).toThrow(LinkCodeError);
    }
  });

  it("refuses a code cut short", () => {
    const code = formatCode(newPairing(RELAY));
    // Cut inside the key: what is left names a relay of no length, or no relay at all.
    expect(() => parseCode(code.slice(0, CODE_PREFIX.length + 40))).toThrow(LinkCodeError);
  });
});

describe("the channel's topic", () => {
  it("is the channel's own, off the drawings' topics", () => {
    const pairing = newPairing(RELAY);
    const topic = linkTopic(pairing);
    expect(topic).toMatch(/^ai\/[0-9a-f]{32}\/rpc$/);
    expect(linkPattern(pairing)).toBe(topic.replace(/rpc$/, "*"));
    expect(topic.startsWith("boards/")).toBe(false);
  });
});
