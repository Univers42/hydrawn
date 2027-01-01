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

/** A rename sends the title, and a save after it says nothing of the name or of a rev. */
describe("the Docker build's rename", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is the title alone, and the save after it is the same save as ever", async () => {
    const sent: { method: string; url: string; body: unknown; ifMatch: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({
        method: String(init.method),
        url,
        body: JSON.parse(String(init.body)),
        ifMatch: new Headers(init.headers).get("if-match"),
      });
      return new Response("{}", { headers: { "content-type": "application/json" } });
    });
    await serverStore.rename!("abcdef", "Blue boats");
    await serverStore.patchElements("abcdef", { elements: [], order: ["a"] });
    expect(sent).toEqual([
      {
        method: "PATCH",
        url: "/v1/boards/abcdef",
        body: { title: "Blue boats" },
        ifMatch: null,
      },
      {
        method: "PATCH",
        url: "/v1/boards/abcdef/elements",
        body: { elements: [], order: ["a"], format: FORMAT },
        ifMatch: null,
      },
    ]);
  });

  it("outlives the page it is given on, and a list asked for after it is read after it", async () => {
    const sent: { what: string; keepalive: boolean }[] = [];
    let answer = (_: Response): void => undefined;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      sent.push({ what: `${init.method ?? "GET"} ${url}`, keepalive: init.keepalive === true });
      return new Promise<Response>((resolve) => (answer = resolve));
    });
    const refused = serverStore.rename!("abcdef", "Blue boats").catch(() => "refused");
    const listed = serverStore.list(24);
    await new Promise((done) => setTimeout(done));
    expect(sent).toEqual([{ what: "PATCH /v1/boards/abcdef", keepalive: true }]);

    answer(new Response("", { status: 500 }));
    expect(await refused).toBe("refused");
    await vi.waitFor(() => expect(sent.at(-1)?.what).toBe("GET /v1/boards?limit=24"));
    answer(new Response('{"boards":[],"nextCursor":null}'));
    expect(await listed).toEqual({ boards: [], nextCursor: null });
  });
});
