import { describe, expect, it } from "vitest";
import { linkPattern, linkTopic, newPairing } from "../src/code.ts";
import { PING, RelayChannel, type ChannelState } from "../src/socket.ts";
import { Clock, Wire, settled } from "./wire.ts";

function channel() {
  const wire = new Wire();
  const clock = new Clock();
  const pairing = newPairing("wss://relay.example/ws");
  const states: ChannelState[] = [];
  const payloads: unknown[] = [];
  let gone = 0;
  const link = new RelayChannel({
    pairing,
    open: wire.open,
    timers: clock,
    onPayload: (payload) => payloads.push(payload),
    onState: (state) => states.push(state),
    onGone: () => {
      gone += 1;
    },
  });
  return { wire, clock, pairing, states, payloads, link, gone: () => gone };
}

const frames = (sent: string[]): Record<string, unknown>[] =>
  sent.map((frame) => JSON.parse(frame) as Record<string, unknown>);

describe("the channel on the relay", () => {
  it("subscribes to its own topic, and nothing else", async () => {
    const { wire, link, pairing, states } = channel();
    link.connect();
    await settled(wire);
    expect(states).toEqual(["connecting", "ready"]);
    const sent = frames(wire.sockets[0]!.sent);
    expect(sent.map((f) => f.type)).toEqual(["AUTH", "SUBSCRIBE"]);
    expect(sent[1]).toMatchObject({ topic: linkPattern(pairing) });
  });

  it("publishes to its topic, and hears what is published there — its own included", async () => {
    const { wire, link, pairing, payloads } = channel();
    link.connect();
    await settled(wire);
    expect(link.publish({ hello: 1 })).toBe(true);
    await settled(wire);
    expect(frames(wire.sockets[0]!.sent).at(-1)).toMatchObject({
      type: "PUBLISH",
      topic: linkTopic(pairing),
      payload: { hello: 1 },
    });
    // The relay hands a publish back to its publisher: reading it is the session's to refuse.
    expect(payloads).toEqual([{ hello: 1 }]);
  });

  it("does not publish before it is ready", () => {
    const { link } = channel();
    expect(link.publish({})).toBe(false);
    link.connect();
    expect(link.publish({})).toBe(false);
  });

  it("pings with the bytes the relay answers without waking", async () => {
    // `setWebSocketAutoResponse` matches the request exactly (`packages/relay/src/worker.ts`).
    expect(PING).toBe('{"type":"PING"}');
    const { wire, link, clock } = channel();
    link.connect();
    await settled(wire);
    clock.advance(31_000);
    expect(wire.sockets[0]!.sent.at(-1)).toBe(PING);
  });

  it("opens another socket when the one it had goes quiet", async () => {
    const { wire, link, clock, states } = channel();
    link.connect();
    await settled(wire);
    // The relay stops answering: nothing is delivered from here on.
    wire.sockets[0]!.onmessage = null;
    clock.advance(31_000);
    await settled(wire);
    clock.advance(31_000);
    await settled(wire);
    clock.advance(1_000);
    await settled(wire);
    expect(wire.sockets.length).toBeGreaterThan(1);
    expect(states.at(-1)).toBe("ready");
  });

  it("comes back after a drop, and not after it was closed", async () => {
    const { wire, link, clock, states } = channel();
    link.connect();
    await settled(wire);
    wire.drop(wire.sockets[0]!);
    await settled(wire);
    expect(states.at(-1)).toBe("connecting");
    clock.advance(1_000);
    await settled(wire);
    expect(states.at(-1)).toBe("ready");

    link.close();
    await settled(wire);
    clock.advance(60_000);
    await settled(wire);
    expect(states.at(-1)).toBe("closed");
    expect(wire.live).toHaveLength(0);
  });

  it("says when another socket on the channel has gone", async () => {
    const { wire, link, pairing, gone } = channel();
    link.connect();
    await settled(wire);
    const other = wire.stranger();
    other.send(JSON.stringify({ type: "SUBSCRIBE", sub_id: "ai", topic: linkPattern(pairing) }));
    await settled(wire);
    wire.drop(other);
    await settled(wire);
    expect(gone()).toBe(1);
  });
});
