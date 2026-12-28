import { TOOLS, refusal, type ToolResult } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import { GUIDE } from "@hydrawn/ai-link";
import { createServer, lineReader, type Backend } from "../src/stdio.ts";

const MODERN = "2026-07-28";
const META = {
  "io.modelcontextprotocol/protocolVersion": MODERN,
  "io.modelcontextprotocol/clientInfo": { name: "Modern Client", version: "9" },
  "io.modelcontextprotocol/clientCapabilities": {},
};

function server(answer: ToolResult = { ok: true, content: [{ type: "text", text: "ok" }] }) {
  const calls: { tool: string; args: unknown }[] = [];
  const clients: string[] = [];
  const backend: Backend = {
    call: async (tool, args) => {
      calls.push({ tool, args });
      return answer;
    },
  };
  const mcp = createServer({ version: "1.2.3", backend, onClient: (name) => clients.push(name) });
  const ask = async (method: string, params?: unknown, id: unknown = 1) =>
    (await mcp.handle({ jsonrpc: "2.0", id, method, ...(params ? { params } : {}) })) as {
      id: unknown;
      result?: Record<string, unknown>;
      error?: { code: number; message: string; data?: Record<string, unknown> };
    };
  return { mcp, ask, calls, clients };
}

describe("a client that opens with initialize", () => {
  it("is answered in the version it asked for, with what the server is and offers", async () => {
    const { ask, clients } = server();
    const { result } = await ask("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "Claude Code", version: "2.0" },
    });
    expect(result).toMatchObject({
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "hydrawn", version: "1.2.3" },
    });
    expect(String(result?.instructions)).toContain("read_guide");
    expect(clients).toEqual(["Claude Code"]);
  });

  it("is offered a version the server speaks when it asks for one it does not", async () => {
    const { ask } = server();
    const { result } = await ask("initialize", { protocolVersion: "1999-01-01", capabilities: {} });
    expect(result?.protocolVersion).toBe("2025-11-25");
  });

  it("gets no answer to a notification", async () => {
    const { mcp } = server();
    expect(await mcp.handle({ jsonrpc: "2.0", method: "notifications/initialized" })).toBeNull();
    expect(await mcp.handle({ jsonrpc: "2.0", method: "notifications/cancelled" })).toBeNull();
  });

  it("gets an empty answer to a ping", async () => {
    expect((await server().ask("ping")).result).toEqual({ resultType: "complete" });
  });
});

describe("a client of the stateless revision", () => {
  it("discovers the server without a handshake", async () => {
    const { ask, clients } = server();
    const { result } = await ask("server/discover", { _meta: META }, "discover-1");
    expect(result).toMatchObject({
      resultType: "complete",
      supportedVersions: [MODERN],
      capabilities: { tools: {} },
      _meta: { "io.modelcontextprotocol/serverInfo": { name: "hydrawn", version: "1.2.3" } },
      cacheScope: "public",
    });
    expect(typeof result?.ttlMs).toBe("number");
    expect(clients).toEqual(["Modern Client"]);
  });

  it("lists and calls with its version on every request", async () => {
    const { ask, calls } = server();
    const listed = await ask("tools/list", { _meta: META });
    expect(listed.result).toMatchObject({ resultType: "complete", cacheScope: "public" });
    const called = await ask("tools/call", { name: "get_board", arguments: {}, _meta: META });
    expect(called.result).toMatchObject({ resultType: "complete", isError: false });
    expect(calls).toHaveLength(1);
  });

  it("is told which versions there are when it names one there is not", async () => {
    const { ask, calls } = server();
    const meta = { ...META, "io.modelcontextprotocol/protocolVersion": "2031-01-01" };
    const { error } = await ask("tools/call", { name: "get_board", arguments: {}, _meta: meta });
    expect(error).toMatchObject({
      code: -32022,
      data: { supported: [MODERN], requested: "2031-01-01" },
    });
    expect(calls).toEqual([]);
  });
});

describe("the tools", () => {
  it("are listed with what the AI needs to call them, in one fixed order", async () => {
    const { ask } = server();
    const tools = (await ask("tools/list")).result?.tools as Record<string, unknown>[];
    expect(tools.map((tool) => tool.name)).toEqual(TOOLS.map((tool) => tool.name));
    for (const tool of tools) {
      expect(Object.keys(tool).sort()).toEqual(
        ["annotations", "description", "inputSchema", "name", "title"].sort(),
      );
      expect((tool.inputSchema as { type: string }).type).toBe("object");
    }
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool.annotations]));
    expect(byName.get_board).toMatchObject({ readOnlyHint: true });
    expect(byName.add_elements).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(byName.delete_elements).toMatchObject({ readOnlyHint: false, destructiveHint: true });
  });

  it("answer the guide from the bridge alone, with no board there", async () => {
    const { ask, calls } = server(refusal("no board"));
    const { result } = await ask("tools/call", { name: "read_guide", arguments: {} });
    expect(result).toMatchObject({ isError: false, content: [{ type: "text", text: GUIDE }] });
    expect(calls).toEqual([]);
  });

  it("pass a call to the board and bring back text and pictures as MCP has them", async () => {
    const { ask, calls } = server({
      ok: true,
      content: [
        { type: "text", text: "the board" },
        { type: "image", mime: "image/png", data: "AAAA" },
      ],
    });
    const { result } = await ask("tools/call", { name: "screenshot", arguments: { x: 1 } });
    expect(calls).toEqual([{ tool: "screenshot", args: { x: 1 } }]);
    expect(result).toMatchObject({
      isError: false,
      content: [
        { type: "text", text: "the board" },
        { type: "image", data: "AAAA", mimeType: "image/png" },
      ],
    });
  });

  it("bring a refusal back as a tool error the AI can read, not a protocol error", async () => {
    const { ask } = server(refusal("No Hydrawn board is listening."));
    const { result, error } = await ask("tools/call", { name: "get_board" });
    expect(error).toBeUndefined();
    expect(result).toMatchObject({
      isError: true,
      content: [{ type: "text", text: "No Hydrawn board is listening." }],
    });
  });

  it("refuse a tool there is not, without asking the board", async () => {
    const { ask, calls } = server();
    const { error } = await ask("tools/call", { name: "clear_board", arguments: {} });
    expect(error?.code).toBe(-32602);
    expect(calls).toEqual([]);
  });

  it("answer even when the board's end throws", async () => {
    const mcp = createServer({
      version: "1",
      backend: {
        call: async () => {
          throw new Error("socket fell over");
        },
      },
    });
    const out = (await mcp.handle({
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "get_board" },
    })) as { result: { isError: boolean } };
    expect(out.result.isError).toBe(true);
  });
});

describe("what is not a request it knows", () => {
  it("says so in JSON-RPC's own codes", async () => {
    const { ask, mcp } = server();
    expect((await ask("resources/list")).error?.code).toBe(-32601);
    expect(((await mcp.handle({ id: 3 })) as { error: { code: number } }).error.code).toBe(-32600);
    expect(((await mcp.handle("nonsense")) as { error: { code: number } }).error.code).toBe(-32600);
  });

  it("answers each request of a batch, and none of its notifications", async () => {
    const { mcp } = server();
    const out = (await mcp.handle([
      { jsonrpc: "2.0", id: 1, method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
    ])) as { id: number }[];
    expect(out.map((answer) => answer.id)).toEqual([1, 2]);
  });
});

describe("lines on stdin", () => {
  it("are one message each, however the chunks fall", () => {
    const seen: unknown[] = [];
    const read = lineReader((message) => seen.push(message));
    read('{"id":1}\n{"id"');
    read(":2}\n\n");
    read('{"id":3}');
    expect(seen).toEqual([{ id: 1 }, { id: 2 }]);
    read("\n");
    expect(seen).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });

  it("report a line that is not JSON, and carry on", () => {
    const seen: unknown[] = [];
    const bad: string[] = [];
    const read = lineReader(
      (message) => seen.push(message),
      (line) => bad.push(line),
    );
    read('not json\n{"id":1}\n');
    expect(bad).toEqual(["not json"]);
    expect(seen).toEqual([{ id: 1 }]);
  });
});
