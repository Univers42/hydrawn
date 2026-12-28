import { GUIDE, TOOLS, say, refusal, type ToolResult } from "@hydrawn/ai-link";
import { describe, expect, it } from "vitest";
import {
  persistWebToolsPreference,
  readWebToolsPreference,
  registerWebTools,
  toolManagerOf,
  webToolsSwitch,
  webTools,
  type ToolManagerLike,
  type WebTool,
} from "./webTools.ts";

/** A tool manager as the explainer describes it: a name once, and gone when aborted. */
function manager(refuse: (tool: WebTool) => boolean = () => false) {
  const registered = new Map<string, WebTool>();
  const like: ToolManagerLike = {
    registerTool(tool, options) {
      if (options?.signal?.aborted) return Promise.reject(new Error("aborted"));
      if (registered.has(tool.name) || refuse(tool)) {
        return Promise.reject(new DOMException("refused", "InvalidStateError"));
      }
      registered.set(tool.name, tool);
      options?.signal?.addEventListener("abort", () => registered.delete(tool.name));
      return Promise.resolve();
    },
  };
  return { like, registered };
}

const ran: [string, unknown][] = [];
const run = (tool: string, args: unknown): Promise<ToolResult> => {
  ran.push([tool, args]);
  return Promise.resolve(say(`ran ${tool}`));
};

describe("the board's tools as WebMCP takes them", () => {
  it("are the tools the bridge offers, every one, by the names WebMCP allows", () => {
    const tools = webTools(run);
    expect(tools.map((tool) => tool.name)).toEqual(TOOLS.map((tool) => tool.name));
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[A-Za-z0-9_.-]{1,128}$/);
      const told = tool.naturalLanguageProperties;
      expect(told.description.length).toBeGreaterThan(20);
      expect(told.inputSchema.type).toBe("object");
      expect(told.outputSchema.type).toBe("object");
      // Each is JSON all the way down: a schema the browser cannot serialise is a
      // registration it refuses.
      expect(JSON.parse(JSON.stringify(told))).toEqual(told);
    }
  });

  it("say which only read, and that what comes off a board is not to be trusted", () => {
    const hints = Object.fromEntries(
      webTools(run).map((tool) => [tool.name, tool.naturalLanguageProperties.annotations]),
    );
    expect(hints.get_board).toMatchObject({ effectHint: "none", outputTrustHint: "untrusted" });
    expect(hints.screenshot).toMatchObject({ effectHint: "none", outputTrustHint: "untrusted" });
    expect(hints.add_elements).toMatchObject({ effectHint: "modifies" });
    expect(hints.delete_elements).toMatchObject({ effectHint: "modifies" });
    // The guide is this project's own text, and no board's.
    expect(hints.read_guide).toMatchObject({ effectHint: "none", outputTrustHint: "trusted" });
  });

  it("answer the guide with no board, and everything else through the board's own runner", async () => {
    ran.length = 0;
    const tools = new Map(webTools(run).map((tool) => [tool.name, tool]));
    expect(await tools.get("read_guide")!.execute({})).toEqual({ text: GUIDE });
    expect(ran).toEqual([]);
    expect(await tools.get("get_board")!.execute({ limit: 5 })).toEqual({ text: "ran get_board" });
    expect(await tools.get("add_mermaid")!.execute(undefined)).toEqual({ text: "ran add_mermaid" });
    expect(ran).toEqual([
      ["get_board", { limit: 5 }],
      ["add_mermaid", {}],
    ]);
  });

  it("hand a picture back beside the words, and a refusal as an error with its reason", async () => {
    const shot: ToolResult = {
      ok: true,
      content: [
        { type: "image", mime: "image/png", data: "AAAA" },
        { type: "text", text: "The whole drawing, at 50% scale." },
      ],
    };
    const tools = (result: ToolResult) =>
      new Map(webTools(() => Promise.resolve(result)).map((tool) => [tool.name, tool]));
    expect(await tools(shot).get("screenshot")!.execute({})).toEqual({
      text: "The whole drawing, at 50% scale.",
      image: { mime: "image/png", data: "AAAA" },
    });
    await expect(
      tools(refusal("The board is busy.")).get("add_elements")!.execute({}),
    ).rejects.toThrow("The board is busy.");
  });
});

describe("offering them to the browser", () => {
  it("registers every tool, and takes them all back when told to", async () => {
    const { like, registered } = manager();
    const off = new AbortController();
    expect(await registerWebTools(like, run, off.signal)).toBe(TOOLS.length);
    expect([...registered.keys()]).toEqual(TOOLS.map((tool) => tool.name));
    off.abort();
    expect(registered.size).toBe(0);
  });

  it("leaves out a tool the browser refuses, and keeps the rest", async () => {
    const { like, registered } = manager((tool) => tool.name === "screenshot");
    const off = new AbortController();
    expect(await registerWebTools(like, run, off.signal)).toBe(TOOLS.length - 1);
    expect(registered.has("screenshot")).toBe(false);
    expect(registered.has("get_board")).toBe(true);
  });

  it("is not there to offer to where the browser has no tool manager", () => {
    expect(toolManagerOf(undefined)).toBeNull();
    expect(toolManagerOf({})).toBeNull();
    expect(toolManagerOf({ toolManager: null })).toBeNull();
    expect(toolManagerOf({ toolManager: { registerTool: "soon" } })).toBeNull();
    const { like } = manager();
    expect(toolManagerOf({ toolManager: like })).toBe(like);
  });
});

describe("the switch", () => {
  /** A runner that is ready when the test says so, as the board's is after its imports. */
  function slow() {
    type Run = typeof run;
    let ready: (runner: Run) => void = () => undefined;
    const prepared = new Promise<Run>((resolve) => (ready = resolve));
    return { prepare: () => prepared, ready: () => ready(run) };
  }

  it("offers the tools when on, and takes them back when off", async () => {
    const { like, registered } = manager();
    const tools = webToolsSwitch(like, () => Promise.resolve(run));
    await tools.set(true);
    expect(registered.size).toBe(TOOLS.length);
    await tools.set(false);
    expect(registered.size).toBe(0);
  });

  it("offers nothing when turned off before it was ready", async () => {
    const { like, registered } = manager();
    const board = slow();
    const tools = webToolsSwitch(like, board.prepare);
    const on = tools.set(true);
    const off = tools.set(false);
    board.ready();
    await Promise.all([on, off]);
    expect(registered.size, "off was the last word").toBe(0);
  });

  it("offers nothing once stopped, whatever was on its way", async () => {
    const { like, registered } = manager();
    const board = slow();
    const tools = webToolsSwitch(like, board.prepare);
    const on = tools.set(true);
    tools.stop();
    board.ready();
    await on;
    expect(registered.size).toBe(0);
    await tools.set(true);
    expect(registered.size, "and stopped is stopped").toBe(0);
  });

  it("is offered once when turned on twice", async () => {
    const { like, registered } = manager();
    const tools = webToolsSwitch(like, () => Promise.resolve(run));
    await Promise.all([tools.set(true), tools.set(true)]);
    expect(registered.size).toBe(TOOLS.length);
    tools.stop();
    expect(registered.size).toBe(0);
  });
});

describe("the choice to offer them", () => {
  it("is off until it is turned on, and kept", () => {
    const kept = new Map<string, string>();
    const storage = {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    };
    expect(readWebToolsPreference(storage)).toBe(false);
    persistWebToolsPreference(storage, true);
    expect(readWebToolsPreference(storage)).toBe(true);
    persistWebToolsPreference(storage, false);
    expect(readWebToolsPreference(storage)).toBe(false);
  });

  it("is off where there is nowhere to keep it, or it cannot be read", () => {
    expect(readWebToolsPreference(null)).toBe(false);
    expect(readWebToolsPreference(undefined)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(readWebToolsPreference(broken)).toBe(false);
    expect(() => persistWebToolsPreference(broken, true)).not.toThrow();
  });
});
