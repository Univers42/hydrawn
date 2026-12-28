/**
 * The words and commands of the "Connect your AI" dialog. What each AI client has to be
 * told is text a person copies and runs, so it is built here, where it can be tested,
 * and the dialog only shows it.
 */
import type { AiLinkState } from "../ai/aiLink.ts";

/** The entry's name, in the menu and at the head of its dialog. */
export const AI_CONNECT_LABEL = "Connect your AI";

/** Where the site serves the bridge (`packages/mcp`, built into `static/connect`). */
export const BRIDGE_PATH = "/connect/hydrawn-mcp.mjs";

/** Whose shell the commands are for. PowerShell's `~` and `curl` are not a Unix shell's. */
export type AiOs = "unix" | "windows";

export function osOf(platform: string): AiOs {
  return /^win/i.test(platform) ? "windows" : "unix";
}

const FILE = ".hydrawn-mcp.mjs";
/** The bridge's place in the home folder, as each shell spells it. */
const filePath = (os: AiOs): string => (os === "windows" ? `$HOME\\${FILE}` : `~/${FILE}`);

/** Fetches the bridge from this site into the person's home folder. Run once. */
export function downloadCommand(origin: string, os: AiOs): string {
  const curl = os === "windows" ? "curl.exe" : "curl";
  return `${curl} -fsSLo ${filePath(os)} ${origin}${BRIDGE_PATH}`;
}

export type AiClientId =
  "claude-code" | "codex" | "gemini" | "vscode" | "cursor" | "claude-desktop" | "other";

export const AI_CLIENTS: readonly { id: AiClientId; name: string }[] = [
  { id: "claude-code", name: "Claude Code" },
  { id: "codex", name: "Codex" },
  { id: "gemini", name: "Gemini CLI" },
  { id: "vscode", name: "VS Code" },
  { id: "cursor", name: "Cursor" },
  { id: "claude-desktop", name: "Claude Desktop" },
  { id: "other", name: "Another" },
];

export interface ClientSetup {
  /** A line for a terminal, or a block for a settings file. */
  kind: "command" | "json";
  text: string;
  /** For a block: where it goes. */
  where?: string;
}

/**
 * Starts the bridge from the home folder with no path written down: a settings file
 * expands no `~`, and nobody should have to type their own home folder into JSON. Node
 * finds it. Double quotes only, so the block also sits inside a shell's single quotes.
 */
const LOADER =
  'import(require("node:url").pathToFileURL(require("node:path").join(require("node:os").homedir(),".hydrawn-mcp.mjs")).href)';

/** A server entry for a settings file. The code goes in the environment, not a path. */
const entry = (code: string): Record<string, unknown> => ({
  command: "node",
  args: ["-e", LOADER],
  env: { HYDRAWN_LINK: code },
});

const block = (value: unknown): string => JSON.stringify(value, null, 2);

/** What one AI client has to be told. Always for the person's own account, never a project. */
export function clientSetup(id: AiClientId, code: string, os: AiOs): ClientSetup {
  const run = `node ${filePath(os)} ${code}`;
  switch (id) {
    case "claude-code":
      return { kind: "command", text: `claude mcp add --scope user hydrawn -- ${run}` };
    case "codex":
      return { kind: "command", text: `codex mcp add hydrawn -- ${run}` };
    case "gemini":
      return { kind: "command", text: `gemini mcp add --scope user hydrawn ${run}` };
    case "vscode":
      // One line in a Unix shell. PowerShell mangles the quotes inside it, so there the
      // same server goes in as a block.
      return os === "unix"
        ? {
            kind: "command",
            text: `code --add-mcp '${JSON.stringify({ name: "hydrawn", type: "stdio", ...entry(code) })}'`,
          }
        : {
            kind: "json",
            text: block({ servers: { hydrawn: { type: "stdio", ...entry(code) } } }),
            where: 'Run "MCP: Open User Configuration" from the Command Palette, and add this.',
          };
    case "cursor":
      return {
        kind: "json",
        text: block({ mcpServers: { hydrawn: entry(code) } }),
        where: "Cursor Settings → MCP → Add new global MCP server (the file ~/.cursor/mcp.json).",
      };
    case "claude-desktop":
      return {
        kind: "json",
        text: block({ mcpServers: { hydrawn: entry(code) } }),
        where:
          "Settings → Developer → Edit Config opens claude_desktop_config.json. Add this, then quit Claude and open it again.",
      };
    case "other":
      return {
        kind: "json",
        text: block({ mcpServers: { hydrawn: entry(code) } }),
        where:
          "Any client that can start a local MCP server (stdio) takes an entry like this one. A local model works too, through such a client.",
      };
  }
}

export type AiTone = "off" | "waiting" | "asking" | "live";

/** The link's state as the pill shows it. */
export function aiStatus(state: AiLinkState): { tone: AiTone; text: string } {
  switch (state.status) {
    case "off":
      return { tone: "off", text: "Off" };
    case "connecting":
      return { tone: "waiting", text: "Connecting…" };
    case "waiting":
      return { tone: "waiting", text: "Waiting for your AI…" };
    case "asking":
      return { tone: "asking", text: `${state.client} is asking to connect` };
    case "connected":
      return { tone: "live", text: `Connected: ${state.client}` };
  }
}

/**
 * What the header says of the link while the dialog is closed: nothing while it is off,
 * and otherwise that it is on — a link to an AI is never on without the board saying so.
 */
export function aiChip(state: AiLinkState): string | null {
  switch (state.status) {
    case "off":
      return null;
    case "connecting":
    case "waiting":
      return "AI link on";
    case "asking":
      return "An AI is asking to connect";
    case "connected":
      return `AI connected: ${state.client}`;
  }
}
