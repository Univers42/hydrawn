import { afterEach, describe, expect, it, vi } from "vitest";
import { World, settled, until } from "../../../test/remoteWorld.ts";
import { RemoteDesk, type DeskState } from "./remoteDesk.ts";

/** The card on the big screen, over the real host and the real relay. */
function desk({ shared = true, share = async (): Promise<unknown> => "" } = {}) {
  const world = new World();
  const now = { shared };
  let state: DeskState = { card: null, phone: null };
  const made = new RemoteDesk({
    shared: () => now.shared,
    shareLive: async () => {
      const link = await share();
      now.shared = true;
      return link;
    },
    view: () => ({ ...world.show, sinceMs: 0 }),
    run: (act) => {
      world.ran.push(act);
    },
    onState: (next) => (state = next),
    origin: "https://hydrawn.example",
    relay: "wss://relay.example/ws",
    open: world.wire.open,
    timers: world.clock,
  });
  const card = (): string | undefined => state.card?.at;
  /** Scans the code on the card, and types what the phone shows. */
  const pair = async () => {
    await until("the code", () => card() === "open");
    const open = state.card;
    if (open?.at !== "open") throw new Error("no code");
    const phone = world.scan(open.link);
    made.choose(await world.digits(phone));
    return phone;
  };
  return { world, desk: made, state: () => state, card, pair };
}

afterEach(() => vi.unstubAllGlobals());

describe("a drawing never shared", () => {
  it("is asked about first, and nothing is opened before the yes", async () => {
    const { world, desk: d, card } = desk({ shared: false });
    d.open();
    await settled(world.wire);
    expect(card()).toBe("share");
    expect(world.wire.sockets).toHaveLength(0);

    const sharing = d.share();
    expect(card()).toBe("sharing");
    await sharing;
    await until("the code", () => card() === "open");
    expect(world.wire.sockets).toHaveLength(1);
  });

  it("says so when it could not be shared, and tries again", async () => {
    let fail = true;
    const share = async () => {
      if (fail) throw new Error("no network");
    };
    const { desk: d, state, card } = desk({ shared: false, share });
    d.open();
    await d.share();
    expect(state().card).toEqual({ at: "share", failed: true });
    fail = false;
    await d.share();
    await until("the code", () => card() === "open");
  });

  it("closed while it is being shared, opens no code afterwards", async () => {
    let done = (): void => {};
    const share = () => new Promise<void>((resolve) => (done = resolve));
    const { world, desk: d, card } = desk({ shared: false, share });
    d.open();
    const sharing = d.share();
    d.close();
    done();
    await sharing;
    await settled(world.wire);
    expect(card()).toBeUndefined();
    expect(world.wire.sockets).toHaveLength(0);
  });

  it("goes straight to the code where the owner allows it", async () => {
    vi.stubGlobal("window", { __remoteNeedsSharing: false });
    const { desk: d, card } = desk({ shared: false });
    d.open();
    await until("the code", () => card() === "open");
    expect(card()).toBe("open");
  });
});

describe("the card", () => {
  it("shuts by itself a second after the phone is chosen", async () => {
    const { world, desk: d, state, card, pair } = desk();
    d.open();
    await pair();
    expect(state()).toEqual({ card: { at: "chosen" }, phone: "here" });
    await world.pass(1_500);
    expect(card()).toBeUndefined();
    expect(state().phone).toBe("here");
  });

  it("opened again with a phone, offers another one or none", async () => {
    const { world, desk: d, state, card, pair } = desk();
    d.open();
    await pair();
    await world.pass(1_500);
    d.open();
    expect(card()).toBe("connected");
    d.newCode();
    await until("the code", () => card() === "open");
    d.close();
    expect(state().phone).toBe("here");
    d.open();
    d.disconnect();
    expect(state()).toEqual({ card: null, phone: null });
  });

  it("goes with its show, and says what is left of the pairing after it", async () => {
    const { world, desk: d, state, card, pair } = desk();
    d.open();
    await pair();
    d.open();
    world.show = { ...world.show, show: "off" };
    d.changed();
    expect(state()).toEqual({ card: null, phone: "here" });
    d.open();
    expect(card()).toBe("after");
    await world.pass(125_000, 5_000);
    expect(state()).toEqual({ card: null, phone: null });
  });

  it("goes when the board is left, with every socket", async () => {
    const { world, desk: d, pair } = desk();
    d.open();
    await pair();
    d.dispose();
    await settled(world.wire);
    // The phone told that it is over closes its own.
    expect(world.open).toBe(0);
  });
});
