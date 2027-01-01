/**
 * The pairing code, kept on the person's own machine and nowhere else.
 *
 * The code is a key: whoever holds it can read and draw on the board it pairs with. It
 * used to be given to the bridge on its command line, which is to say written into the AI
 * client's settings — `claude mcp add … <code>`, a block in `mcp.json`. Those files are
 * synced between machines, pasted into bug reports, and for some clients checked into a
 * repository beside the code they configure. A key does not belong in any of them.
 *
 * So it is saved once, to a file only its owner can read, and the client is told nothing
 * but how to start the bridge: the same line for everyone, with no secret in it. A new
 * code is one `pair` away, with no client to reconfigure.
 *
 * The file system is handed in, so all of this is tested without touching a disk.
 */
import { LinkCodeError, parseCode } from "@hydrawn/ai-link";

/** As much of a file system as a saved code needs. */
export interface Files {
  /** The file's text, or null when there is none to read. */
  read(path: string): string | null;
  /** Writes `text`, readable by its owner alone. */
  write(path: string, text: string): void;
  /** Makes the folder, and any above it, for its owner alone. */
  makeDir(path: string): void;
  /** Removes the file. Whether there was one; throws when there is one it cannot remove. */
  remove(path: string): boolean;
  /** Puts `from` in `to`'s place in one step: a reader sees the old file or the new. */
  rename(from: string, to: string): void;
}

/** Where this machine keeps things: what `process` knows of it. */
export interface Machine {
  platform: string;
  home: string;
  env: Record<string, string | undefined>;
}

const FOLDER = "hydrawn";
const FILE = "link";

/**
 * Where the code is kept: with the person's other settings, as each system has them.
 * `%APPDATA%` on Windows, `$XDG_CONFIG_HOME` where it is set, `~/.config` otherwise —
 * macOS included, where a command-line tool's settings are looked for there too.
 */
export function linkFolder(machine: Machine): string {
  const windows = machine.platform === "win32";
  const separator = windows ? "\\" : "/";
  const root = windows
    ? machine.env.APPDATA?.trim() || `${machine.home}\\AppData\\Roaming`
    : machine.env.XDG_CONFIG_HOME?.trim() || `${machine.home}/.config`;
  let end = root.length;
  while (end > 0 && (root[end - 1] === "/" || root[end - 1] === "\\")) end -= 1;
  return `${root.slice(0, end)}${separator}${FOLDER}`;
}

export function linkFile(machine: Machine): string {
  return `${linkFolder(machine)}${machine.platform === "win32" ? "\\" : "/"}${FILE}`;
}

export type Saved = { ok: true; path: string } | { ok: false; why: string };

/**
 * Saves `code` as this machine's pairing. Refuses one that is not a pairing code, so a
 * mistyped paste is found now, by the person at the terminal, and not later by an AI
 * that can only report that nobody answered.
 */
export function saveCode(files: Files, machine: Machine, code: string | undefined): Saved {
  const given = code?.trim() ?? "";
  if (!given) {
    return { ok: false, why: "No pairing code was given: `pair <code>`." };
  }
  try {
    parseCode(given);
  } catch (error) {
    if (error instanceof LinkCodeError) {
      return { ok: false, why: "That is not a pairing code. Copy the command again." };
    }
    throw error;
  }
  const path = linkFile(machine);
  // Written beside the file and moved over it. Written over it, a write that failed
  // part-way had already emptied the code that was there, and a bridge reading at that
  // moment — it reads before every call — found none and dropped a link that worked.
  const beside = `${path}.new`;
  try {
    files.makeDir(linkFolder(machine));
    files.write(beside, `${given}\n`);
    files.rename(beside, path);
  } catch (error) {
    try {
      files.remove(beside);
    } catch {
      // Nothing more to do about a half-written file that will not go.
    }
    const why = error instanceof Error ? error.message : "it could not be written";
    return { ok: false, why: `The code could not be saved to ${path}: ${why}` };
  }
  return { ok: true, path };
}

/** The saved code, or undefined when none is saved or it cannot be read. */
export function savedCode(files: Files, machine: Machine): string | undefined {
  try {
    const text = files.read(linkFile(machine))?.trim();
    return text ? text : undefined;
  } catch {
    return undefined;
  }
}

/** Forgets the saved code. Whether there was one to forget. */
export type Forgotten = { ok: true; had: boolean } | { ok: false; why: string };

export function forgetCode(files: Files, machine: Machine): Forgotten {
  const path = linkFile(machine);
  try {
    return { ok: true, had: files.remove(path) };
  } catch (error) {
    // Not "there was none": the code is still there, and still pairs this computer.
    const why = error instanceof Error ? error.message : "it could not be removed";
    return { ok: false, why: `The code in ${path} could not be removed: ${why}` };
  }
}
