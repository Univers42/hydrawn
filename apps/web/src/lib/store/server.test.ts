import { afterEach, describe, expect, it, vi } from "vitest";
import { FORMAT } from "@drawnosaurus/contract";
import { serverStore } from "./server.ts";

/** The API refuses a save from a build older than the board's last, so each says which it is. */
describe("the Docker build's saves", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("carry this build's number, a changed part and a whole scene alike", async () => {
    const bodies: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      return new Response("{}", { headers: { "content-type": "application/json" } });
    });
    await serverStore.patchElements("abcdef", { elements: [], order: ["a"] });
    await serverStore.replace("abcdef", { type: "osidraw", version: 1, elements: [] }, 3);
    expect(FORMAT).toBeGreaterThan(0);
    expect(bodies).toEqual([
      { elements: [], order: ["a"], format: FORMAT },
      { type: "osidraw", version: 1, elements: [], format: FORMAT },
    ]);
  });
});
