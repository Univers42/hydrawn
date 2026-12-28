/**
 * The Hydrawn bridge.
 *
 *     node hydrawn-mcp.mjs pair <pairing code>   once, by the person, in a terminal
 *     node hydrawn-mcp.mjs                       by the AI client, every time it starts
 *
 * An MCP server on stdin and stdout for the AI client that started it, and the sealed link
 * to its owner's open board on the other side. Stdout carries protocol and nothing else;
 * anything for a person goes to stderr.
 */
import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import process from "node:process";
import { systemSocket, systemTimers } from "@hydrawn/ai-link";
import pkg from "../package.json" with { type: "json" };
import { pairedBackend } from "./backend.ts";
import { createServer, lineReader } from "./stdio.ts";
import { forgetCode, linkFile, saveCode, savedCode, type Files, type Machine } from "./store.ts";

const HELP = `Hydrawn bridge ${pkg.version}

Connects an AI client that speaks MCP to a Hydrawn board open in your browser.

  node hydrawn-mcp.mjs pair <pairing code>   save this computer's pairing code
  node hydrawn-mcp.mjs unpair                forget it
  node hydrawn-mcp.mjs                       the MCP server an AI client starts

The pairing code, and the exact commands for your AI client, are in Hydrawn's main
menu → "Connect your AI…". Pair once, in a terminal; the AI client is then told only how
to start this program, with no code in its settings.

The code may also be given as HYDRAWN_LINK in the environment, or as the one argument.
`;

const machine: Machine = { platform: process.platform, home: homedir(), env: process.env };

/** The disk, with a saved code readable by its owner alone. */
const files: Files = {
  read(path) {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return null;
    }
  },
  write(path, text) {
    writeFileSync(path, text, { mode: 0o600 });
    // `mode` is only for a file that did not exist: one saved before keeps what it had.
    chmodSync(path, 0o600);
  },
  makeDir(path) {
    mkdirSync(path, { recursive: true, mode: 0o700 });
  },
  rename(from, to) {
    renameSync(from, to);
  },
  remove(path) {
    try {
      rmSync(path);
      return true;
    } catch (error) {
      // No such file is an answer; anything else is a file that is still there.
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  },
};

/** `pair` and `unpair`: for a person at a terminal, so they talk on stdout. */
function pairing(command: string, code: string | undefined): number {
  if (command === "unpair") {
    const forgot = forgetCode(files, machine);
    if (!forgot.ok) {
      process.stderr.write(`${forgot.why}\n`);
      return 1;
    }
    process.stdout.write(
      forgot.had
        ? "This computer's pairing code is forgotten.\n"
        : "There was no code to forget.\n",
    );
    return 0;
  }
  const saved = saveCode(files, machine, code);
  if (!saved.ok) {
    process.stderr.write(`${saved.why}\n`);
    return 1;
  }
  process.stdout.write(
    `Paired. The code is saved in ${saved.path}, readable by you alone.\n` +
      "Your AI client needs no restart: it is read again the next time it asks.\n",
  );
  return 0;
}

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
  const words = args.filter((arg) => !arg.startsWith("-"));
  if (words[0] === "pair" || words[0] === "unpair") {
    process.exitCode = pairing(words[0], words[1]);
    return;
  }
  if (words[0] === "where") {
    process.stdout.write(`${linkFile(machine)}\n`);
    return;
  }

  // Given outright it is fixed for the life of the process; saved, it is read each time.
  const given = words[0] ?? process.env.HYDRAWN_LINK;
  const made = pairedBackend(
    () => given ?? savedCode(files, machine),
    {
      open: systemSocket,
      timers: systemTimers,
      hasSocket: typeof WebSocket === "function",
    },
    given === undefined ? "saved" : "given",
  );
  const server = createServer({
    version: pkg.version,
    backend: made.backend,
    onClient: (name) => {
      made.named(name);
      // Now that the page can be told who is asking: see whether a board is there.
      made.start();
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
    made.stop();
    setTimeout(() => process.exit(0), 300);
  });
}

main();
