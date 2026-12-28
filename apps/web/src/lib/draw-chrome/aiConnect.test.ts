import { readFileSync } from "node:fs";
import { TOOLS } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import { GUIDE_PATH } from "../ai/prompt.ts";
import { AI_LABEL } from "./menu.ts";
import {
  AI_CLIENTS,
  AI_CONNECT_LABEL,
  BRIDGE_PATH,
  aiChip,
  aiConnectOffered,
  aiStatus,
  clientSetup,
  downloadCommand,
  pairCommand,
  osOf,
} from "./aiConnect.ts";

const ORIGIN = "https://hydrawn.example";
const CODE = "hydrawn1-AAAABBBBCCCC";

describe("the bridge's download", () => {
  it("is one line that fetches the site's own file into the home folder", () => {
    expect(downloadCommand(ORIGIN, "unix")).toBe(
      `curl -fsSLo ~/.hydrawn-mcp.mjs ${ORIGIN}${BRIDGE_PATH}`,
    );
  });

  it("is PowerShell's on Windows, where `~` and `curl` are other things", () => {
    const line = downloadCommand(ORIGIN, "windows");
    expect(line).toContain("curl.exe");
    expect(line).toContain("$HOME\\.hydrawn-mcp.mjs");
    expect(line).toContain(`${ORIGIN}${BRIDGE_PATH}`);
  });

  it("is told apart by the platform the browser names", () => {
    expect(osOf("Win32")).toBe("windows");
    expect(osOf("MacIntel")).toBe("unix");
    expect(osOf("Linux x86_64")).toBe("unix");
    expect(osOf("")).toBe("unix");
  });
});

describe("each client's setup", () => {
  it("covers the clients the dialog offers, each once", () => {
    const ids = AI_CLIENTS.map((client) => client.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([
      "claude-code",
      "codex",
      "gemini",
      "vscode",
      "cursor",
      "claude-desktop",
      "other",
    ]);
  });

  it.each(AI_CLIENTS.map((client) => client.id))(
    "%s is told how to start the bridge, and nothing secret or of a project",
    (id) => {
      for (const os of ["unix", "windows"] as const) {
        const setup = clientSetup(id, os);
        expect(setup.text).toContain(".hydrawn-mcp.mjs");
        // The code is this browser's key. A client's settings are synced, shared and, for
        // some clients, committed: it is saved on the machine instead (`pairCommand`).
        expect(setup.text).not.toContain("hydrawn1-");
        expect(setup.text).not.toContain("HYDRAWN_LINK");
        // User scope: a project-scoped server is written into a file people commit.
        expect(setup.text).not.toMatch(/--scope (project|local)/);
      }
    },
  );

  it("is a command for the clients that have one", () => {
    expect(clientSetup("claude-code", "unix")).toEqual({
      kind: "command",
      text: "claude mcp add --scope user hydrawn -- node ~/.hydrawn-mcp.mjs",
    });
    expect(clientSetup("codex", "unix").text).toBe(
      "codex mcp add hydrawn -- node ~/.hydrawn-mcp.mjs",
    );
    expect(clientSetup("gemini", "unix").text).toBe(
      "gemini mcp add --scope user hydrawn node ~/.hydrawn-mcp.mjs",
    );
    expect(clientSetup("claude-code", "windows").text).toContain("$HOME\\.hydrawn-mcp.mjs");
  });

  it("is JSON that parses, with no path to edit, for the clients configured by a file", () => {
    for (const id of ["cursor", "claude-desktop", "other"] as const) {
      const setup = clientSetup(id, "unix");
      expect(setup.kind).toBe("json");
      const parsed = JSON.parse(setup.text) as {
        mcpServers: { hydrawn: { command: string; args: string[]; env?: unknown } };
      };
      const server = parsed.mcpServers.hydrawn;
      expect(server.command).toBe("node");
      // The file is found from the home folder by Node itself: a config file expands no `~`.
      expect(server.args.join(" ")).toContain("homedir()");
      expect(server.env, "nothing in the environment either").toBeUndefined();
      expect(setup.where).toBeTruthy();
    }
  });

  it("gives VS Code its one-line form", () => {
    const setup = clientSetup("vscode", "unix");
    expect(setup.kind).toBe("command");
    expect(setup.text.startsWith("code --add-mcp ")).toBe(true);
    const json = JSON.parse(setup.text.slice("code --add-mcp '".length, -1)) as { name: string };
    expect(json.name).toBe("hydrawn");
  });
});

describe("where it is offered", () => {
  it("is wherever a board can be shared and the page can seal what it sends", () => {
    expect(aiConnectOffered({ collaboration: true, canSeal: true })).toBe(true);
    // A framed board has no link of its own.
    expect(aiConnectOffered({ collaboration: false, canSeal: true })).toBe(false);
    // Plain http on the local network: no WebCrypto, so nothing to seal a link with.
    expect(aiConnectOffered({ collaboration: true, canSeal: false })).toBe(false);
  });
});

describe("pairing this computer", () => {
  it("is one line that hands the bridge the code, to keep on the machine", () => {
    expect(pairCommand(CODE, "unix")).toBe(`node ~/.hydrawn-mcp.mjs pair ${CODE}`);
    expect(pairCommand(CODE, "windows")).toBe(`node $HOME\\.hydrawn-mcp.mjs pair ${CODE}`);
  });
});

describe("what the link's state reads as", () => {
  it("has words for every state, and names who is asking or connected", () => {
    expect(aiStatus({ status: "off" })).toEqual({ tone: "off", text: "Off" });
    expect(aiStatus({ status: "connecting" }).text).toMatch(/Connecting/);
    expect(aiStatus({ status: "waiting" })).toEqual({
      tone: "waiting",
      text: "Waiting for your AI…",
    });
    expect(aiStatus({ status: "asking", client: "Claude Code" }).text).toContain("Claude Code");
    expect(aiStatus({ status: "connected", client: "Codex" })).toEqual({
      tone: "live",
      text: "Connected: Codex",
    });
  });
});

describe("what the header says of the link", () => {
  it("is nothing while it is off, and says so whenever it is on", () => {
    expect(aiChip({ status: "off" })).toBeNull();
    for (const state of [{ status: "connecting" }, { status: "waiting" }] as const) {
      expect(aiChip(state)).toBe("AI link on");
    }
    expect(aiChip({ status: "asking", client: "X" })).toMatch(/asking/);
    expect(aiChip({ status: "connected", client: "Claude Code" })).toBe(
      "AI connected: Claude Code",
    );
  });
});

describe("llms.txt, what the site tells an AI that fetches it", () => {
  const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
  const llms = (): string => read("../../../static/llms.txt");

  it("points at the bridge and the guide where the site serves them", () => {
    expect(llms()).toContain(BRIDGE_PATH);
    expect(llms()).toContain(GUIDE_PATH);
    // Both are files the site ships: a link to nothing teaches an AI to trust nothing.
    expect(read(`../../../static${GUIDE_PATH}`).length).toBeGreaterThan(0);
  });

  it("names every tool the bridge offers, so the list cannot fall behind it", () => {
    for (const tool of TOOLS) expect(llms(), tool.name).toContain(`\`${tool.name}\``);
  });

  it("names the menu entries a person is told to open, as the app spells them", () => {
    expect(llms()).toContain(AI_CONNECT_LABEL);
    expect(llms()).toContain(AI_LABEL.replace("…", ""));
  });

  it("holds nothing the public build's check refuses", () => {
    // `scripts/check-public-build.sh` fails a build with the API's board paths in any file.
    expect(llms()).not.toContain("/v1/boards");
  });
});

describe("the entry's name", () => {
  it("is written once, and used by the menu and the dialog", () => {
    // As `VECTORIZE_LABEL` is held (`menu.test.ts`): two spellings of one entry drift.
    const read = (file: string): string => readFileSync(new URL(file, import.meta.url), "utf8");
    for (const file of ["./DrawMainMenu.svelte", "./DrawAiConnectModal.svelte"]) {
      const source = read(file);
      expect(source, file).toContain("AI_CONNECT_LABEL");
      expect(source, file).not.toContain(AI_CONNECT_LABEL);
    }
  });
});
