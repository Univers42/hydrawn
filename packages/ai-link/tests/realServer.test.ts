import { describe, expect, it } from "vitest";
import { newPairing } from "../src/code.ts";
import type { ToolResult } from "../src/frames.ts";
import { BridgeLink, PageLink, type PageState } from "../src/link.ts";
import { systemSocket, systemTimers } from "../src/socket.ts";
import { LINK_PROTO } from "../src/tools.ts";
import { until } from "./wire.ts";

/*
 * The link through a server that is really there: both ends as they run in a browser and
 * a terminal, a real WebSocket each, to whatever `AI_LINK_RELAY` names.
 *
 * Every other test here plays the relay with `packages/relay`'s own state machine, which
 * is the public site's Worker. The Docker build's is another program — the engine's
 * `realtime` server, in Rust — and the two only *should* agree on the protocol. This is
 * the test that they do, for the link: the handshake, a call and its answer, a result too
 * large for one frame, and a second bridge taking over.
 *
 * It needs that server, so it runs only when it is named:
 *
 *     docker compose up -d realtime
 *     docker compose run --rm --no-deps -e AI_LINK_RELAY=ws://realtime:4000/ws tooling \
 *       pnpm --filter @hydrawn/ai-link exec vitest run tests/realServer.test.ts
 *
 * Unnamed it is skipped, and a skipped test is not a passed one: the run that proves the
 * Docker build's link is the one above (`docs/reference/ai-connect.md`).
 */
const RELAY = process.env.AI_LINK_RELAY;

const text = (value: string): ToolResult => ({
  ok: true,
  content: [{ type: "text", text: value }],
});

describe.skipIf(!RELAY)("the link through a real relay", () => {
  it("shakes hands, is allowed, and carries calls and their answers both ways", async () => {
    const pairing = newPairing(RELAY!);
    const states: PageState[] = [];
    const ran: { tool: string; args: unknown }[] = [];
    // Three hundred kilobytes: five frames of the relay's sixty-four.
    const large = "x".repeat(300_000);
    const page = new PageLink({
      pairing,
      open: systemSocket,
      timers: systemTimers,
      run: async (tool, args) => {
        ran.push({ tool, args });
        return tool === "screenshot" ? text(large) : text(`ran ${tool}`);
      },
      onState: (state) => states.push(state),
    });
    const bridge = new BridgeLink({
      pairing,
      who: { inst: "real-1", client: "Real Client", proto: LINK_PROTO },
      open: systemSocket,
      timers: systemTimers,
    });
    try {
      page.start();
      await until("the page to be waiting", () => states.at(-1)?.status === "waiting", 10_000);

      bridge.start();
      const first = bridge.call("get_board", { limit: 3 });
      await until("the page to ask its owner", () => states.at(-1)?.status === "asking", 10_000);
      expect(states.at(-1)).toMatchObject({ status: "asking", client: "Real Client" });
      expect(ran, "nothing runs before the owner says yes").toEqual([]);

      page.allow();
      expect(await first).toEqual(text("ran get_board"));
      expect(ran).toEqual([{ tool: "get_board", args: { limit: 3 } }]);
      expect(states.at(-1)).toMatchObject({ status: "connected", client: "Real Client" });

      // One too large for a frame comes back whole.
      const shot = await bridge.call("screenshot", {});
      expect(shot.ok && shot.content[0]?.type === "text" && shot.content[0].text.length).toBe(
        large.length,
      );

      // And another process with the same code takes the link over, once it is allowed.
      const second = new BridgeLink({
        pairing,
        who: { inst: "real-2", client: "Second Client", proto: LINK_PROTO },
        open: systemSocket,
        timers: systemTimers,
      });
      try {
        second.start();
        const again = second.call("add_elements", { elements: [] });
        await until("the page to ask again", () => states.at(-1)?.status === "asking", 10_000);
        page.allow();
        expect(await again).toEqual(text("ran add_elements"));
      } finally {
        second.stop();
      }
    } finally {
      bridge.stop();
      page.stop();
    }
  }, 60_000);
});
