import { describe, expect, it } from "vitest";
import { newPairing, linkPattern, type Pairing } from "../src/code.ts";
import type { ToolResult } from "../src/frames.ts";
import { BridgeLink, PageLink, type PageState } from "../src/link.ts";
import { LINK_PROTO } from "../src/tools.ts";
import { Clock, Wire, pass, settled, until } from "./wire.ts";

const RELAY = "wss://relay.example/ws";
const text = (value: string): ToolResult => ({
  ok: true,
  content: [{ type: "text", text: value }],
});

interface Ends {
  wire: Wire;
  clock: Clock;
  pairing: Pairing;
  page: PageLink;
  /** Every state the page has been in, oldest first. */
  states: PageState[];
  /** Every call the page ran. */
  ran: { tool: string; args: unknown }[];
  bridge(inst?: string, proto?: number): BridgeLink;
}

function ends(run: (tool: string, args: unknown) => ToolResult = () => text("done")): Ends {
  const wire = new Wire();
  const clock = new Clock();
  const pairing = newPairing(RELAY);
  const states: PageState[] = [];
  const ran: { tool: string; args: unknown }[] = [];
  const page = new PageLink({
    pairing,
    open: wire.open,
    timers: clock,
    run: async (tool, args) => {
      ran.push({ tool, args });
      return run(tool, args);
    },
    onState: (state) => states.push(state),
  });
  const bridge = (inst = "inst-1", proto = LINK_PROTO): BridgeLink =>
    new BridgeLink({
      pairing,
      who: { inst, client: "Test Client", proto },
      open: wire.open,
      timers: clock,
    });
  return { wire, clock, pairing, page, states, ran, bridge };
}

const last = (states: PageState[]): PageState | undefined => states.at(-1);

/** A page with its link on and a bridge its owner has allowed. */
async function connected(run?: (tool: string, args: unknown) => ToolResult) {
  const all = ends(run);
  all.page.start();
  const bridge = all.bridge();
  bridge.start();
  await until("the page to ask", () => last(all.states)?.status === "asking");
  all.page.allow();
  await until("the link to be up", () => last(all.states)?.status === "connected");
  return { ...all, link: bridge };
}

describe("a call", () => {
  it("reaches the page, and its result comes back", async () => {
    const { link, ran } = await connected((tool) => text(`ran ${tool}`));
    const result = await link.call("get_board", { limit: 5 });
    expect(result).toEqual(text("ran get_board"));
    expect(ran).toEqual([{ tool: "get_board", args: { limit: 5 } }]);
  });

  it("arrives whole when its result is a picture", async () => {
    const picture: ToolResult = {
      ok: true,
      content: [{ type: "image", mime: "image/png", data: "A".repeat(400_000) }],
    };
    const { link } = await connected(() => picture);
    expect(await link.call("screenshot", {})).toEqual(picture);
  });

  it("runs one at a time, in the order asked", async () => {
    const order: string[] = [];
    const { link } = await connected((tool) => {
      order.push(tool);
      return text(tool);
    });
    const results = await Promise.all([link.call("a", {}), link.call("b", {}), link.call("c", {})]);
    expect(order).toEqual(["a", "b", "c"]);
    expect(results.map((r) => (r.ok ? r.content[0] : null))).toEqual([
      { type: "text", text: "a" },
      { type: "text", text: "b" },
      { type: "text", text: "c" },
    ]);
  });

  it("comes back as a refusal when the page's tool throws, and the link carries on", async () => {
    let calls = 0;
    const { link } = await connected(() => {
      calls += 1;
      if (calls === 1) throw new Error("boom");
      return text("fine");
    });
    const first = await link.call("x", {});
    expect(first.ok).toBe(false);
    expect(await link.call("x", {})).toEqual(text("fine"));
  });
});

describe("the owner's say", () => {
  it("is asked for before anything runs, naming who asks", async () => {
    const all = ends();
    all.page.start();
    const link = all.bridge();
    link.start();
    await until("the page to ask", () => last(all.states)?.status === "asking");
    expect(last(all.states)).toEqual({ status: "asking", client: "Test Client" });

    const pending = link.call("add_elements", { elements: [] });
    await settled(all.wire);
    expect(all.ran, "nothing runs while the page is still asking").toEqual([]);

    all.page.allow();
    expect(await pending).toEqual(text("done"));
    expect(last(all.states)).toEqual({ status: "connected", client: "Test Client" });
  });

  it("refuses, and the bridge says so at once", async () => {
    const all = ends();
    all.page.start();
    const link = all.bridge();
    link.start();
    await until("the page to ask", () => last(all.states)?.status === "asking");
    const pending = link.call("add_elements", {});
    all.page.deny();
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toMatch(/declined|refused/i);
    expect(all.ran).toEqual([]);
    expect(last(all.states)?.status).toBe("waiting");
  });

  it("is not asked again for a bridge that comes back", async () => {
    const { link, states, page, wire, clock } = await connected();
    link.stop();
    await until("the page to see it go", () => last(states)?.status === "waiting");
    const asked = states.filter((s) => s.status === "asking").length;

    // The page answers one question a second (`READY_EVERY_MS`).
    await pass(wire, clock, 2_000);
    link.start();
    expect(await link.call("get_board", {})).toEqual(text("done"));
    expect(states.filter((s) => s.status === "asking")).toHaveLength(asked);
    page.stop();
    await settled(wire);
  });

  it("is asked again for another bridge", async () => {
    const all = await connected();
    await pass(all.wire, all.clock, 2_000);
    const other = all.bridge("inst-2");
    other.start();
    await until("the page to ask again", () => last(all.states)?.status === "asking");
    const pending = other.call("get_board", {});
    await settled(all.wire);
    expect(all.ran).toEqual([]);
    all.page.allow();
    expect(await pending).toEqual(text("done"));
  });

  it("is forgotten when the link is turned off", async () => {
    const { link, page, states, wire, clock } = await connected();
    page.stop();
    await settled(wire);
    page.start();
    await pass(wire, clock, 2_000);
    const pending = link.call("get_board", {});
    await until("the page to ask again", () => last(states)?.status === "asking");
    page.deny();
    expect((await pending).ok).toBe(false);
  });
});

describe("with nobody at the other end", () => {
  it("a call fails soon, and says what to do", async () => {
    const all = ends();
    const link = all.bridge();
    link.start();
    const pending = link.call("get_board", {});
    await pass(all.wire, all.clock, 20_000);
    const result = await pending;
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error).toContain("Connect your AI");
  });

  it("a call still waiting for the owner gives up, and says so", async () => {
    const all = ends();
    all.page.start();
    const link = all.bridge();
    link.start();
    await until("the page to ask", () => last(all.states)?.status === "asking");
    const pending = link.call("get_board", {});
    await pass(all.wire, all.clock, 60_000);
    const result = await pending;
    expect(!result.ok && result.error).toMatch(/Allow/);
    expect(all.ran).toEqual([]);
  });

  it("a call the page never answers gives up", async () => {
    const all = ends();
    const never = new Promise<ToolResult>(() => {});
    const page = new PageLink({
      pairing: all.pairing,
      open: all.wire.open,
      timers: all.clock,
      run: () => never,
      onState: (state) => all.states.push(state),
    });
    page.start();
    const link = all.bridge();
    link.start();
    await until("the page to ask", () => last(all.states)?.status === "asking");
    page.allow();
    const pending = link.call("screenshot", {});
    await pass(all.wire, all.clock, 120_000);
    expect((await pending).ok).toBe(false);
  });
});

describe("an older bridge", () => {
  it("is told to fetch the current one, and runs nothing", async () => {
    const all = ends();
    all.page.start();
    const link = all.bridge("inst-old", LINK_PROTO - 1);
    link.start();
    const result = await link.call("get_board", {});
    expect(!result.ok && result.error).toMatch(/download/i);
    expect(all.ran).toEqual([]);
    expect(all.states.some((s) => s.status === "asking")).toBe(false);
  });
});

describe("a stranger on the relay", () => {
  it("can replay and invent frames, and nothing runs twice", async () => {
    const { link, ran, wire, pairing } = await connected();
    const stranger = wire.stranger();
    await settled(wire);
    expect(await link.call("add_elements", { n: 1 })).toEqual(text("done"));

    const topic = linkPattern(pairing).replace("*", "rpc");
    const seen = wire.published.filter((entry) => entry.frame.topic === topic);
    expect(seen.length).toBeGreaterThan(3);
    for (const { frame } of seen) stranger.send(JSON.stringify(frame));
    stranger.send(
      JSON.stringify({ type: "PUBLISH", topic, event_type: "rpc", payload: { v: 1, k: "data" } }),
    );
    await settled(wire);

    expect(ran).toHaveLength(1);
    // And the link is none the worse for it.
    expect(await link.call("get_board", {})).toEqual(text("done"));
    expect(ran).toHaveLength(2);
  });

  it("sees a topic and sealed text, and nothing of the call", async () => {
    const { link, wire } = await connected((_tool, args) => text(JSON.stringify(args)));
    await link.call("add_elements", { secret: "the-drawing-itself" });
    const all = JSON.stringify(wire.published);
    expect(all).not.toContain("the-drawing-itself");
    expect(all).not.toContain("add_elements");
    expect(all).not.toContain("Test Client");
  });
});

describe("the relay's time", () => {
  it("is not spent on an idle bridge: it lets go, and comes back for the next call", async () => {
    const { link, wire, clock, states } = await connected();
    expect(await link.call("get_board", {})).toEqual(text("done"));
    const before = wire.live.length;

    await pass(wire, clock, 6 * 60_000);
    await until("the bridge to let go", () => wire.live.length === before - 1);
    await until("the page to see it go", () => last(states)?.status === "waiting");

    expect(await link.call("get_board", {})).toEqual(text("done"));
    expect(last(states)?.status).toBe("connected");
  });

  it("survives the socket dropping", async () => {
    const { link, wire, clock } = await connected();
    for (const socket of wire.live) wire.drop(socket);
    await pass(wire, clock, 20_000);
    expect(await link.call("get_board", {})).toEqual(text("done"));
  });
});
