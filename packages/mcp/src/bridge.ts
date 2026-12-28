/**
 * The Hydrawn bridge: `node hydrawn-mcp.mjs <pairing code>`.
 *
 * An MCP server on stdin and stdout for the AI client that started it, and the sealed link
 * to its owner's open board on the other side. Stdout carries protocol and nothing else;
 * anything for a person goes to stderr.
 */
import process from "node:process";
import { systemSocket, systemTimers } from "@hydrawn/ai-link";
import pkg from "../package.json" with { type: "json" };
import { backendFor } from "./backend.ts";
import { createServer, lineReader } from "./stdio.ts";

const HELP = `Hydrawn bridge ${pkg.version}

Connects an AI client that speaks MCP to a Hydrawn board open in your browser.

  node hydrawn-mcp.mjs <pairing code>

The pairing code, and the exact command for your AI client, are in Hydrawn's main
menu → "Connect your AI…". The code may be given as HYDRAWN_LINK in the environment
instead. This program is started by the AI client; there is nothing to run by hand.
`;

function main(): void {
  const args = process.argv.slice(2);
  if (args.includes("--version")) {
    process.stdout.write(`${pkg.version}\n`);
    return;
  }
  if (args.includes("--help") || args.includes("-h")) {
    process.stdout.write(HELP);
    return;
  }

  const code = args.find((arg) => !arg.startsWith("-")) ?? process.env.HYDRAWN_LINK;
  const made = backendFor(code, {
    open: systemSocket,
    timers: systemTimers,
    hasSocket: typeof WebSocket === "function",
  });
  const server = createServer({
    version: pkg.version,
    backend: made.backend,
    onClient: (name) => {
      made.named(name);
      // Now that the page can be told who is asking: see whether a board is there.
      made.link?.start();
    },
  });

  const write = (answer: unknown): void => {
    if (answer !== null && answer !== undefined)
      process.stdout.write(`${JSON.stringify(answer)}\n`);
  };
  const read = lineReader(
    (message) => {
      void server.handle(message).then(write, () => {});
    },
    () => write({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }),
  );

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => read(chunk));
  // The client closed its end: say goodbye to the board and go.
  process.stdin.on("end", () => {
    made.link?.stop();
    setTimeout(() => process.exit(0), 300);
  });
}

main();
