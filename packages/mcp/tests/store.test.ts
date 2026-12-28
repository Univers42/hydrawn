import { formatCode, newPairing } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import {
  forgetCode,
  linkFile,
  linkFolder,
  saveCode,
  savedCode,
  type Files,
  type Machine,
} from "../src/store.ts";

const CODE = formatCode(newPairing("wss://relay.example/ws"));

const mac: Machine = { platform: "darwin", home: "/Users/ada", env: {} };
const linux: Machine = { platform: "linux", home: "/home/ada", env: {} };
const windows: Machine = {
  platform: "win32",
  home: "C:\\Users\\ada",
  env: { APPDATA: "C:\\Users\\ada\\AppData\\Roaming" },
};

/** A disk in memory, and everything that was done to it. */
function disk(): Files & { files: Map<string, string>; dirs: string[] } {
  const files = new Map<string, string>();
  const dirs: string[] = [];
  return {
    files,
    dirs,
    read: (path) => files.get(path) ?? null,
    write: (path, text) => void files.set(path, text),
    makeDir: (path) => void dirs.push(path),
    remove: (path) => files.delete(path),
  };
}

describe("where the pairing code is kept", () => {
  it("is with the person's own settings, as each system has them", () => {
    expect(linkFile(mac)).toBe("/Users/ada/.config/hydrawn/link");
    expect(linkFile(linux)).toBe("/home/ada/.config/hydrawn/link");
    expect(linkFile(windows)).toBe("C:\\Users\\ada\\AppData\\Roaming\\hydrawn\\link");
  });

  it("follows XDG_CONFIG_HOME where it is set, and APPDATA's absence", () => {
    expect(linkFolder({ ...linux, env: { XDG_CONFIG_HOME: "/data/conf/" } })).toBe(
      "/data/conf/hydrawn",
    );
    expect(linkFolder({ ...linux, env: { XDG_CONFIG_HOME: "  " } })).toBe(
      "/home/ada/.config/hydrawn",
    );
    expect(linkFolder({ ...windows, env: {} })).toBe("C:\\Users\\ada\\AppData\\Roaming\\hydrawn");
  });
});

describe("pairing a computer", () => {
  it("saves the code where it will be looked for, in a folder made for it", () => {
    const files = disk();
    expect(saveCode(files, mac, `  ${CODE}\n`)).toEqual({
      ok: true,
      path: "/Users/ada/.config/hydrawn/link",
    });
    expect(files.dirs).toEqual(["/Users/ada/.config/hydrawn"]);
    expect(savedCode(files, mac)).toBe(CODE);
  });

  it("replaces the code that was there", () => {
    const files = disk();
    const next = formatCode(newPairing("wss://relay.example/ws"));
    saveCode(files, mac, CODE);
    saveCode(files, mac, next);
    expect(savedCode(files, mac)).toBe(next);
  });

  it.each([
    ["nothing", undefined],
    ["a blank", "   "],
    ["what is not a code", "hydrawn1-not-a-real-code"],
    ["a command pasted whole", `node ~/.hydrawn-mcp.mjs pair ${CODE}`],
  ])("refuses %s, saves nothing, and does not repeat it back", (_what, code) => {
    const files = disk();
    const saved = saveCode(files, mac, code);
    expect(saved.ok).toBe(false);
    expect(files.files.size).toBe(0);
    if (!saved.ok && code?.trim()) expect(saved.why).not.toContain(code.trim());
  });

  it("says where it could not write, when it could not", () => {
    const files = disk();
    files.write = () => {
      throw new Error("EACCES: permission denied");
    };
    const saved = saveCode(files, linux, CODE);
    expect(!saved.ok && saved.why).toContain("/home/ada/.config/hydrawn/link");
    expect(!saved.ok && saved.why).toContain("EACCES");
    expect(!saved.ok && saved.why).not.toContain(CODE);
  });
});

describe("the saved code", () => {
  it("is nothing when none was saved, the file is empty, or it cannot be read", () => {
    const files = disk();
    expect(savedCode(files, mac)).toBeUndefined();
    files.files.set(linkFile(mac), "\n");
    expect(savedCode(files, mac)).toBeUndefined();
    files.read = () => {
      throw new Error("EIO");
    };
    expect(savedCode(files, mac)).toBeUndefined();
  });

  it("is forgotten when asked, and says whether there was one", () => {
    const files = disk();
    expect(forgetCode(files, mac)).toEqual({ ok: true, had: false });
    saveCode(files, mac, CODE);
    expect(forgetCode(files, mac)).toEqual({ ok: true, had: true });
    expect(savedCode(files, mac)).toBeUndefined();
  });

  it("says so when it could not be forgotten, and not that there was none", () => {
    // A folder that cannot be written to: the code is still there, still readable.
    const files = disk();
    saveCode(files, mac, CODE);
    files.remove = () => {
      throw new Error("EACCES: permission denied");
    };
    const forgot = forgetCode(files, mac);
    expect(forgot.ok).toBe(false);
    expect(!forgot.ok && forgot.why).toMatch(/could not be removed.*EACCES/);
    expect(savedCode(files, mac)).toBe(CODE);
  });
});
