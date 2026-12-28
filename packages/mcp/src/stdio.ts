/**
 * The MCP server an AI client talks to, as far as this bridge needs one: tools, and
 * nothing else. Written by hand rather than on an SDK so the bridge is one small file a
 * person can read before they run it.
 *
 * It answers both eras of the protocol (the specification's "dual-era" server,
 * `basic/versioning` in revision 2026-07-28):
 *
 * - a client that opens with `initialize` is served by the handshake revisions, up to
 *   2025-11-25;
 * - a client that sends its version in `_meta` on every request is served statelessly,
 *   and may ask `server/discover` first.
 *
 * Results carry the newer revision's fields (`resultType`, and `ttlMs`/`cacheScope` on
 * what may be cached) either way: an older client ignores what it does not know.
 */
import { TOOLS, toolNamed, type ToolResult } from "@hydrawn/ai-link";
import { GUIDE, INSTRUCTIONS } from "./guide.ts";

/** Where a tool call goes: the board, through the link. */
export interface Backend {
  call(tool: string, args: unknown): Promise<ToolResult>;
}

export interface ServerOptions {
  version: string;
  backend: Backend;
  /** The client has said what it is called. May be told more than once. */
  onClient?(name: string): void;
}

const MODERN = "2026-07-28";
/** The handshake revisions served, newest first. */
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"] as const;

const META_VERSION = "io.modelcontextprotocol/protocolVersion";
const META_CLIENT = "io.modelcontextprotocol/clientInfo";
const META_SERVER = "io.modelcontextprotocol/serverInfo";

/** The tool list changes only with the bridge itself, which is a file on a disk. */
const LIST_TTL_MS = 3_600_000;

type Json = Record<string, unknown>;

const record = (value: unknown): Json | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : null;

class RpcError extends Error {
  readonly code: number;
  readonly data: Json | undefined;

  constructor(code: number, message: string, data?: Json) {
    super(message);
    this.code = code;
    this.data = data;
  }
}

function listedTools(): Json[] {
  return TOOLS.map((tool) => ({
    name: tool.name,
    title: tool.title,
    description: tool.description,
    inputSchema: tool.inputSchema,
    annotations: {
      title: tool.title,
      readOnlyHint: !tool.mutates,
      // Only deleting takes something away; everything else adds, and all of it is one
      // Ctrl+Z for the person at the board.
      destructiveHint: tool.name === "delete_elements",
      // The board is the person's own, open in their browser: no wider world to reach.
      openWorldHint: false,
    },
  }));
}

/** A tool's answer as MCP has it. A refusal is a tool error the AI reads, not a failure. */
function toolResult(result: ToolResult): Json {
  if (!result.ok) {
    return { content: [{ type: "text", text: result.error }], isError: true };
  }
  return {
    content: result.content.map((item) =>
      item.type === "text"
        ? { type: "text", text: item.text }
        : { type: "image", data: item.data, mimeType: item.mime },
    ),
    isError: false,
  };
}

export function createServer(options: ServerOptions): {
  /** One message in, its answer out: null for a notification, an array for a batch. */
  handle(message: unknown): Promise<unknown>;
} {
  const serverInfo = { name: "hydrawn", title: "Hydrawn", version: options.version };
  const complete = (result: Json): Json => ({
    resultType: "complete",
    ...result,
    _meta: { [META_SERVER]: serverInfo },
  });

  const named = (info: unknown): void => {
    const name = record(info)?.name;
    if (typeof name === "string" && name.trim()) options.onClient?.(name.trim().slice(0, 80));
  };

  async function dispatch(method: string, params: Json): Promise<Json> {
    const meta = record(params._meta);
    const version = meta?.[META_VERSION];
    if (meta && version !== undefined) {
      if (version !== MODERN) {
        throw new RpcError(-32022, "Unsupported protocol version", {
          supported: [MODERN],
          requested: version,
        });
      }
      named(meta[META_CLIENT]);
    }
    switch (method) {
      case "initialize": {
        named(params.clientInfo);
        const asked = params.protocolVersion;
        const protocolVersion = LEGACY.find((known) => known === asked) ?? LEGACY[0];
        return {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo,
          instructions: INSTRUCTIONS,
        };
      }
      case "server/discover":
        return complete({
          supportedVersions: [MODERN],
          capabilities: { tools: {} },
          instructions: INSTRUCTIONS,
          ttlMs: LIST_TTL_MS,
          cacheScope: "public",
        });
      case "ping":
        return { resultType: "complete" };
      case "tools/list":
        return complete({ tools: listedTools(), ttlMs: LIST_TTL_MS, cacheScope: "public" });
      case "tools/call": {
        const name = params.name;
        const tool = typeof name === "string" ? toolNamed(name) : undefined;
        if (!tool) throw new RpcError(-32602, `Unknown tool: ${String(name)}`);
        if (tool.name === "read_guide") {
          return complete(toolResult({ ok: true, content: [{ type: "text", text: GUIDE }] }));
        }
        let result: ToolResult;
        try {
          result = await options.backend.call(tool.name, params.arguments ?? {});
        } catch (error) {
          const why = error instanceof Error ? error.message : String(error);
          result = { ok: false, error: `The bridge could not reach the board: ${why}` };
        }
        return complete(toolResult(result));
      }
      default:
        throw new RpcError(-32601, `Method not found: ${method}`);
    }
  }

  async function one(message: unknown): Promise<unknown> {
    const request = record(message);
    const id = request?.id;
    const answerable = typeof id === "string" || typeof id === "number";
    if (!request || typeof request.method !== "string") {
      return {
        jsonrpc: "2.0",
        id: answerable ? id : null,
        error: { code: -32600, message: "Invalid request" },
      };
    }
    // A notification is never answered, whatever it was.
    if (!answerable) return null;
    try {
      const result = await dispatch(request.method, record(request.params) ?? {});
      return { jsonrpc: "2.0", id, result };
    } catch (error) {
      if (error instanceof RpcError) {
        const { code, message, data } = error;
        return { jsonrpc: "2.0", id, error: data ? { code, message, data } : { code, message } };
      }
      return { jsonrpc: "2.0", id, error: { code: -32603, message: "Internal error" } };
    }
  }

  return {
    async handle(message) {
      if (!Array.isArray(message)) return one(message);
      const answers = (await Promise.all(message.map((item) => one(item)))).filter(
        (answer) => answer !== null,
      );
      return answers.length > 0 ? answers : null;
    },
  };
}

/**
 * Stdin as messages: one JSON value a line (the stdio transport's framing). Returns what
 * to feed each chunk to. A last line with no newline yet is kept until it has one.
 */
export function lineReader(
  onMessage: (message: unknown) => void,
  onBad: (line: string) => void = () => {},
): (chunk: string) => void {
  let kept = "";
  return (chunk) => {
    kept += chunk;
    for (;;) {
      const end = kept.indexOf("\n");
      if (end < 0) return;
      const line = kept.slice(0, end).trim();
      kept = kept.slice(end + 1);
      if (!line) continue;
      let message: unknown;
      try {
        message = JSON.parse(line);
      } catch {
        onBad(line);
        continue;
      }
      onMessage(message);
    }
  };
}
