import { formatCode, newPairing } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import { backendFor, pairedBackend } from "../src/backend.ts";

/** A runtime with a socket that never opens: enough to make a link, not to use one. */
const runtime = {
  open: () => ({
    send() {},
    close() {},
    onopen: null,
    onmessage: null,
    onclose: null,
    onerror: null,
  }),
  timers: { now: () => 0, set: () => 0, clear() {} },
  hasSocket: true,
};

describe("the bridge's way to a board", () => {
  it("says how to get a pairing code when it was started without one", async () => {
    for (const code of [undefined, "", "   "]) {
      const result = await backendFor(code, runtime).backend.call("get_board", {});
      expect(!result.ok && result.error).toMatch(/pairing code/i);
      expect(!result.ok && result.error).toContain("Connect your AI");
    }
  });

  it("says the code is wrong when it is, without echoing it", async () => {
    const result = await backendFor("hydrawn1-not-a-real-code", runtime).backend.call("x", {});
    expect(!result.ok && result.error).toMatch(/pairing code/i);
    expect(!result.ok && result.error).not.toContain("not-a-real-code");
  });

  it("says Node is too old when there is no WebSocket to use", async () => {
    const code = formatCode(newPairing("wss://relay.example/ws"));
    const result = await backendFor(code, { ...runtime, hasSocket: false }).backend.call("x", {});
    expect(!result.ok && result.error).toMatch(/Node(\.js)? 22/);
  });

  it("makes a link for a good code, and names the client once it knows it", () => {
    const code = formatCode(newPairing("wss://relay.example/ws"));
    const made = backendFor(code, runtime);
    expect(made.link).not.toBeNull();
    made.named("Claude Code");
    expect(made.who.client).toBe("Claude Code");
    expect(made.who.inst).toMatch(/^[A-Za-z0-9_-]{16,}$/);
  });
});

describe("a bridge whose code is saved on the machine", () => {
  /** A runtime that counts the sockets it was asked to open. */
  function counting() {
    let opened = 0;
    return {
      runtime: {
        ...runtime,
        open: () => {
          opened += 1;
          return runtime.open();
        },
      },
      opened: () => opened,
    };
  }

  it("answers with how to pair until there is a code, then uses it with no restart", async () => {
    // The file `pair` writes: nothing in it yet.
    const file: { code?: string } = {};
    const { runtime: watched, opened } = counting();
    const made = pairedBackend(() => file.code, watched);
    made.named("Claude Code");
    made.start();
    const before = await made.backend.call("get_board", {});
    expect(!before.ok && before.error).toMatch(/Pair this computer/);
    expect(made.link).toBeNull();
    expect(opened()).toBe(0);

    // The person runs `pair` in a terminal while the client, and so this bridge, is up.
    file.code = formatCode(newPairing("wss://relay.example/ws"));
    void made.backend.call("get_board", {});
    expect(made.link).not.toBeNull();
    expect(made.who.client, "the client's name is kept").toBe("Claude Code");
    expect(opened(), "and it went looking for the board at once").toBe(1);
  });

  it("drops the link made with the old code when the board is given a new one", async () => {
    let saved: string | undefined = formatCode(newPairing("wss://relay.example/ws"));
    const { runtime: watched, opened } = counting();
    const made = pairedBackend(() => saved, watched);
    made.named("Cursor");
    made.start();
    const first = made.link;
    const inst = made.who.inst;
    expect(first).not.toBeNull();
    expect(opened()).toBe(1);

    saved = formatCode(newPairing("wss://relay.example/ws"));
    void made.backend.call("get_board", {});
    expect(made.link).not.toBe(first);
    expect(opened()).toBe(2);
    // The same program to the board's owner, asking again with the new code.
    expect(made.who.inst).toBe(inst);

    // And a call with nothing changed makes nothing new.
    void made.backend.call("get_board", {});
    expect(opened()).toBe(2);
  });

  it("tells whoever gave a bad code outright to change what they gave, not to pair", async () => {
    const { runtime: watched } = counting();
    // Saved by `pair`: pairing again is what mends it.
    const saved = pairedBackend(() => "nonsense", watched);
    const from_file = await saved.backend.call("get_board", {});
    expect(!from_file.ok && from_file.error).toMatch(/Pair this computer/);
    // On the command line or in HYDRAWN_LINK: `pair` writes a file this bridge never reads.
    const given = pairedBackend(() => "nonsense", watched, "given");
    const from_config = await given.backend.call("get_board", {});
    expect(!from_config.ok && from_config.error).toMatch(/HYDRAWN_LINK/);
    expect(!from_config.ok && from_config.error).toMatch(/restart/);
    expect(!from_config.ok && from_config.error).not.toMatch(/there is nothing to restart/);
  });

  it("looks for nothing before the client has said who it is", () => {
    const saved = formatCode(newPairing("wss://relay.example/ws"));
    const { runtime: watched, opened } = counting();
    const made = pairedBackend(() => saved, watched);
    expect(opened()).toBe(0);
    made.start();
    expect(opened()).toBe(1);
    made.stop();
  });
});
