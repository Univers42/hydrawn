/**
 * The board's tools, offered to the browser's own agent over WebMCP.
 *
 * WebMCP (`window.toolManager`, https://webmachinelearning.github.io/webmcp/) lets a page
 * register functions that an agent built into the browser — or an extension's — can find
 * and call. For Hydrawn that is the same seven tools the bridge gives an AI in a terminal
 * (`@hydrawn/ai-link` › `TOOLS`), with no bridge, no relay and no pairing: the agent is
 * in the person's own browser, and the call never leaves it.
 *
 * Off until the person turns it on, like the link. Registering a tool tells whatever
 * agent the browser runs what is on the board whenever it asks, and that is the person's
 * to decide (`docs/reference/ai-connect.md`).
 *
 * **Written to the explainer as it stood on 2026-12-28, and proved against a stand-in for
 * it**: `registerTool({ name, naturalLanguageProperties, execute }, { signal })`. No
 * browser this project is tested in ships the interface, and it has changed shape before
 * (`navigator.modelContext.provideContext` was its first form). `toolManagerOf` answers
 * null wherever it is not there, and the switch is not offered.
 */
import { GUIDE, TOOLS, type ToolResult } from "@hydrawn/ai-link";

/** As much of a WebMCP tool as is registered here. */
export interface WebTool {
  name: string;
  naturalLanguageProperties: {
    title: string;
    description: string;
    inputSchema: Record<string, unknown>;
    outputSchema: Record<string, unknown>;
    annotations: {
      effectHint: "none" | "modifies";
      outputTrustHint: "trusted" | "untrusted";
      audienceHint: "user";
    };
  };
  execute(input: unknown): Promise<WebToolOutput>;
}

/** What a call answers: the tool's words, and its picture when it took one. */
export interface WebToolOutput {
  text: string;
  image?: { mime: string; data: string };
}

/** As much of `window.toolManager` as is used. */
export interface ToolManagerLike {
  registerTool(tool: WebTool, options?: { signal?: AbortSignal }): Promise<void>;
}

/** The page's tool manager, or null where the browser has none. */
export function toolManagerOf(win: unknown): ToolManagerLike | null {
  const manager = (win as { toolManager?: unknown } | null | undefined)?.toolManager;
  return typeof manager === "object" &&
    manager !== null &&
    typeof (manager as { registerTool?: unknown }).registerTool === "function"
    ? (manager as ToolManagerLike)
    : null;
}

const OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    text: { type: "string", description: "What the tool found or did." },
    image: {
      type: "object",
      description: "The picture screenshot took, when it took one.",
      properties: {
        mime: { type: "string" },
        data: { type: "string", description: "Base64." },
      },
      required: ["mime", "data"],
    },
  },
  required: ["text"],
};

/** A tool's answer as one JSON object; a refusal is thrown, which WebMCP reports as one. */
function output(result: ToolResult): WebToolOutput {
  if (!result.ok) throw new Error(result.error);
  const out: WebToolOutput = { text: "" };
  for (const part of result.content) {
    if (part.type === "text") out.text = out.text ? `${out.text}\n${part.text}` : part.text;
    else out.image = { mime: part.mime, data: part.data };
  }
  return out;
}

/** Runs one of the board's tools: the same function the link calls. */
export type RunTool = (tool: string, args: unknown) => Promise<ToolResult>;

/**
 * The tools as WebMCP takes them. `read_guide` is answered here, as the bridge answers it:
 * the guide is fixed text, and needs no board.
 *
 * What a tool reads off the board is marked untrusted: a drawing's text is whatever
 * someone typed or pasted into it, and an agent should not take orders from a sticky note.
 */
export function webTools(run: RunTool): WebTool[] {
  return TOOLS.map((tool) => ({
    name: tool.name,
    naturalLanguageProperties: {
      title: tool.title,
      description: tool.description,
      inputSchema: tool.inputSchema,
      outputSchema: OUTPUT_SCHEMA,
      annotations: {
        effectHint: tool.mutates ? "modifies" : "none",
        outputTrustHint: tool.local ? "trusted" : "untrusted",
        audienceHint: "user",
      },
    },
    execute: async (input) =>
      tool.local ? { text: GUIDE } : output(await run(tool.name, input ?? {})),
  }));
}

/**
 * Registers every tool with `manager`, to stay until `signal` aborts. Resolves to how
 * many the browser took: one it refuses — a name it does not like, a schema it cannot
 * read — is left out, and the others stand.
 */
export async function registerWebTools(
  manager: ToolManagerLike,
  run: RunTool,
  signal: AbortSignal,
): Promise<number> {
  const taken = await Promise.all(
    webTools(run).map((tool) =>
      manager.registerTool(tool, { signal }).then(
        () => true,
        () => false,
      ),
    ),
  );
  return taken.filter(Boolean).length;
}

/** The person's switch over [`registerWebTools`]. */
export interface WebToolsSwitch {
  /** Offers the tools, or takes them back. The last call is the one that stands. */
  set(on: boolean): Promise<void>;
  /** Takes them back for good: the page is going. */
  stop(): void;
}

/**
 * The switch, for a board that is not ready the moment it is thrown: `prepare` is the
 * wait for the board's runner (its imports, the AI's cursor).
 *
 * Whose turn it is is settled **before** that wait. Settled after it, a switch thrown on
 * and straight off again left the tools registered — "off" found nothing yet to take
 * back, and "on" then finished what it had started. So did a page closed while it waited.
 */
export function webToolsSwitch(
  manager: ToolManagerLike,
  prepare: () => Promise<RunTool>,
): WebToolsSwitch {
  let offered: AbortController | null = null;
  let stopped = false;
  const takeBack = (): void => {
    offered?.abort();
    offered = null;
  };
  return {
    async set(on) {
      takeBack();
      if (!on || stopped) return;
      const mine = new AbortController();
      offered = mine;
      const run = await prepare();
      if (mine.signal.aborted) return;
      await registerWebTools(manager, run, mine.signal);
    },
    stop() {
      stopped = true;
      takeBack();
    },
  };
}

export { persistWebToolsPreference, readWebToolsPreference } from "./webToolsPreference.ts";
