import { formatCode, newPairing } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import { backendFor } from "../src/backend.ts";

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
