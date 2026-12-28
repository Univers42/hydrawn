/**
 * What the two ends say to each other once a session is up: messages, cut into parts
 * (`chunks.ts`) and sealed (`session.ts`). Everything here arrives from the other end of
 * a network, so each reader takes `unknown` and gives back a message or nothing.
 */

/** One piece of a tool's answer. A picture is a PNG, base64. */
export type Content =
  { type: "text"; text: string } | { type: "image"; mime: "image/png"; data: string };

/** A tool's answer: what it found or did, or why it did nothing. */
export type ToolResult = { ok: true; content: Content[] } | { ok: false; error: string };

/**
 * Why the page is not serving a bridge: its owner is being asked, its owner said no, or
 * the bridge is older than the page and has to be fetched again.
 */
export type StateReason = "ask" | "denied" | "update";

export type BridgeMessage =
  /** The first frame of a session: it proves the bridge holds the session's keys. */
  { t: "open" } | { t: "call"; id: string; tool: string; args: unknown } | { t: "bye" };

export type PageMessage =
  | { t: "state"; allowed: boolean; reason?: StateReason }
  | { t: "result"; id: string; result: ToolResult }
  | { t: "bye" };

const MAX_ID_CHARS = 64;
const MAX_TOOL_CHARS = 64;

export const refusal = (error: string): ToolResult => ({ ok: false, error });
export const say = (text: string): ToolResult => ({ ok: true, content: [{ type: "text", text }] });

const record = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const name = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max;

export function readBridgeMessage(value: unknown): BridgeMessage | null {
  const msg = record(value);
  if (!msg) return null;
  if (msg.t === "open" || msg.t === "bye") return { t: msg.t };
  if (msg.t === "call" && name(msg.id, MAX_ID_CHARS) && name(msg.tool, MAX_TOOL_CHARS)) {
    return { t: "call", id: msg.id, tool: msg.tool, args: msg.args };
  }
  return null;
}

function readContent(value: unknown): Content | null {
  const item = record(value);
  if (!item) return null;
  if (item.type === "text" && typeof item.text === "string") {
    return { type: "text", text: item.text };
  }
  if (item.type === "image" && item.mime === "image/png" && typeof item.data === "string") {
    return { type: "image", mime: "image/png", data: item.data };
  }
  return null;
}

export function readToolResult(value: unknown): ToolResult | null {
  const result = record(value);
  if (!result) return null;
  if (result.ok === false && typeof result.error === "string") return refusal(result.error);
  if (result.ok !== true || !Array.isArray(result.content)) return null;
  const content: Content[] = [];
  for (const item of result.content) {
    const read = readContent(item);
    if (!read) return null;
    content.push(read);
  }
  return { ok: true, content };
}

const REASONS: readonly StateReason[] = ["ask", "denied", "update"];

export function readPageMessage(value: unknown): PageMessage | null {
  const msg = record(value);
  if (!msg) return null;
  if (msg.t === "bye") return { t: "bye" };
  if (msg.t === "state" && typeof msg.allowed === "boolean") {
    const reason = REASONS.find((known) => known === msg.reason);
    return reason
      ? { t: "state", allowed: msg.allowed, reason }
      : { t: "state", allowed: msg.allowed };
  }
  if (msg.t === "result" && name(msg.id, MAX_ID_CHARS)) {
    const result = readToolResult(msg.result);
    return result ? { t: "result", id: msg.id, result } : null;
  }
  return null;
}
