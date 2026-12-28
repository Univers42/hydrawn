import type { Page } from "@playwright/test";
import {
  BridgeLink,
  LINK_PROTO,
  parseCode,
  systemTimers,
  type SocketLike,
} from "../../packages/ai-link/src/index.ts";
import { createServer } from "../../packages/mcp/src/stdio.ts";
import { Relay, type Outbound } from "../../packages/relay/src/relay.ts";

/**
 * The other half of "Connect your AI", for a spec: the relay and an AI client's bridge.
 *
 * Neither is a stub of its own invention. The relay is the Worker's state machine
 * (`packages/relay/src/relay.ts`) — it hands every frame back to its sender and says
 * `gone` on a close, as the deployed one does — and the bridge is the code that ships in
 * `hydrawn-mcp.mjs`: its MCP server (`packages/mcp/src/stdio.ts`) over its sealed link
 * (`packages/ai-link`). Only the wires are the spec's: the page's socket is Playwright's
 * route, and the bridge's is a function call.
 */
export interface AiRelay {
  /** The page's sockets to the relay: every one it opened, and those still open. */
  pageSockets(): { opened: number; open: number };
  /** An AI client's bridge, set up with `code`. */
  bridge(code: string, client?: string): Bridge;
  /** Plays everything published so far again, from a stranger. Returns how many frames. */
  replayAll(): number;
}

export interface McpToolResult {
  isError: boolean;
  content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string })[];
}

export interface Bridge {
  /** A tool call as an MCP client makes it, through the bridge's own server. */
  call(tool: string, args?: unknown): Promise<McpToolResult>;
  stop(): void;
}

export async function aiRelay(page: Page): Promise<AiRelay> {
  const relay = new Relay();
  const ends = new Map<string, (frame: string) => void>();
  const published: string[] = [];
  let opened = 0;
  let open = 0;

  const deliver = (out: Outbound[]): void => {
    for (const { to, frame } of out) ends.get(to)?.(frame);
  };
  const receive = (id: string, frame: string): void => {
    if (frame.includes('"PUBLISH"')) published.push(frame);
    deliver(relay.receive(id, frame));
  };

  await page.routeWebSocket(/\/ws$/, (socket) => {
    const { id } = relay.open();
    opened += 1;
    open += 1;
    ends.set(id, (frame) => socket.send(frame));
    socket.onMessage((message) => {
      if (typeof message === "string") receive(id, message);
    });
    socket.onClose(() => {
      open -= 1;
      ends.delete(id);
      deliver(relay.close(id));
    });
  });

  /** A socket for the bridge: straight onto the same relay, a turn of the loop away. */
  const dial = (): SocketLike => {
    const { id } = relay.open();
    let closed = false;
    const socket: SocketLike = {
      onopen: null,
      onmessage: null,
      onclose: null,
      onerror: null,
      send(data) {
        setTimeout(() => {
          if (!closed) receive(id, data);
        }, 0);
      },
      close() {
        if (closed) return;
        closed = true;
        ends.delete(id);
        deliver(relay.close(id));
      },
    };
    ends.set(id, (frame) => setTimeout(() => socket.onmessage?.({ data: frame }), 0));
    setTimeout(() => socket.onopen?.(), 0);
    return socket;
  };

  return {
    pageSockets: () => ({ opened, open }),
    bridge(code, client = "Spec Client") {
      const link = new BridgeLink({
        pairing: parseCode(code),
        who: { inst: `spec-${Math.random().toString(36).slice(2)}`, client, proto: LINK_PROTO },
        open: dial,
        timers: systemTimers,
      });
      const mcp = createServer({
        version: "spec",
        backend: { call: (tool, args) => link.call(tool, args) },
      });
      let nextId = 1;
      return {
        async call(tool, args = {}) {
          const answer = (await mcp.handle({
            jsonrpc: "2.0",
            id: nextId++,
            method: "tools/call",
            params: { name: tool, arguments: args },
          })) as { result?: McpToolResult; error?: { message: string } };
          if (!answer.result) throw new Error(answer.error?.message ?? "no result");
          return answer.result;
        },
        stop: () => link.stop(),
      };
    },
    replayAll() {
      const stranger = relay.open().id;
      deliver(relay.receive(stranger, JSON.stringify({ type: "AUTH", token: "stranger" })));
      const frames = [...published];
      for (const frame of frames) deliver(relay.receive(stranger, frame));
      return frames.length;
    },
  };
}
