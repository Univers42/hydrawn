import { afterEach, describe, expect, it, vi } from "vitest";
import { RealtimeChannel, type RealtimeMessage } from "./realtimeClient.ts";
import { answersJoin, cursorInterval } from "./roomPacing.ts";

interface El {
  id: string;
  version: number;
  versionNonce: number;
  updated: number;
  isDeleted: boolean;
}

type Queued = Record<string, unknown>;

/** What the channel has said so far: with no socket, every frame waits in `pendingOutbound`. */
const queued = (channel: RealtimeChannel<El>): Queued[] =>
  (channel as unknown as { pendingOutbound: Queued[] }).pendingOutbound;

const cursorOf = (channel: RealtimeChannel<El>): Queued | undefined =>
  queued(channel).find((msg) => msg.type === "cursor");

/** A channel that knows `others` people, each met through their presence. */
function roomOf(others: number): RealtimeChannel<El> {
  const channel = new RealtimeChannel<El>("abc");
  for (let i = 0; i < others; i += 1) {
    channel.handleMessage({
      type: "presence",
      clientId: `peer_${i}`,
      name: `Peer ${i}`,
      color: "#e03131",
      claims: {},
    });
  }
  return channel;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("a crowded room", () => {
  it("sends the first cursor at once, and the latest of the rest when its turn comes", () => {
    vi.useFakeTimers();
    const channel = roomOf(20);
    const interval = cursorInterval(20);

    channel.sendCursor(1, 1);
    expect(cursorOf(channel)).toMatchObject({ x: 1, y: 1 });

    channel.sendCursor(2, 2);
    channel.sendCursor(3, 3);
    expect(cursorOf(channel), "nothing more goes out inside the interval").toMatchObject({ x: 1 });

    vi.advanceTimersByTime(interval - 1);
    expect(cursorOf(channel)).toMatchObject({ x: 1 });
    vi.advanceTimersByTime(1);
    expect(cursorOf(channel), "the latest position, not the first that waited").toMatchObject({
      x: 3,
      y: 3,
    });
    channel.disconnect();
  });

  it("does not pace a small room's cursors, nor anyone's laser", () => {
    vi.useFakeTimers();
    const small = roomOf(3);
    small.sendCursor(1, 1);
    small.sendCursor(2, 2);
    expect(cursorOf(small)).toMatchObject({ x: 2 });

    const crowded = roomOf(50);
    crowded.sendCursor(1, 1);
    crowded.sendCursor(2, 2, "laser", true);
    expect(cursorOf(crowded)).toMatchObject({ x: 2, tool: "laser", down: true });
    small.disconnect();
    crowded.disconnect();
  });

  it("answers the joins of one moment with one presence, a moment later", () => {
    vi.useFakeTimers();
    const channel = roomOf(40);
    const presence = vi.spyOn(channel as unknown as { sendPresence(): void }, "sendPresence");
    vi.spyOn(Math, "random").mockReturnValue(0.5);

    channel.handleMessage({ type: "join", clientId: "ana", name: "Ana", color: "#e03131" });
    channel.handleMessage({ type: "join", clientId: "bo", name: "Bo", color: "#1971c2" });
    expect(presence, "not at the same instant as everyone else").not.toHaveBeenCalled();

    vi.advanceTimersByTime(3_000);
    expect(presence, "one answer for both").toHaveBeenCalledTimes(1);
    channel.disconnect();
  });

  it("answers a join at once in a small room", () => {
    const channel = roomOf(2);
    const presence = vi.spyOn(channel as unknown as { sendPresence(): void }, "sendPresence");
    channel.handleMessage({ type: "join", clientId: "ana", name: "Ana", color: "#e03131" });
    expect(presence).toHaveBeenCalledTimes(1);
    channel.disconnect();
  });

  it("brings a newcomer up to date only when it is one of the few whose turn it is", () => {
    const channel = roomOf(60);
    channel.setSceneSync({ inventory: () => ({}), missing: () => [] });
    const others = Array.from({ length: 60 }, (_, i) => `peer_${i}`);
    const told: [string, boolean][] = [];
    channel.onJoin((clientId, answers) => told.push([clientId, answers]));

    let synced = 0;
    for (let i = 0; i < 200; i += 1) {
      const newcomer = `newcomer_${i}`;
      const expected = answersJoin(channel.profile.clientId, newcomer, others);
      const before = queued(channel).filter((msg) => msg.type === "sync").length;
      channel.handleMessage({
        type: "join",
        clientId: newcomer,
        name: "New",
        color: "#e03131",
        have: {},
      });
      const sent = queued(channel).filter((msg) => msg.type === "sync").length > before;
      // The queue is trimmed as it grows, so a sync may fall off its front: only "sent
      // when it should not have been" can be read from it.
      if (!expected) expect(sent, `no sync for ${newcomer}`).toBe(false);
      if (expected) synced += 1;
      expect(told.at(-1)).toEqual([newcomer, expected]);
      channel.handleMessage({ type: "leave", clientId: newcomer });
    }
    expect(synced, "a few of two hundred joins, not all of them").toBeLessThan(40);
    channel.disconnect();
  });

  it("tells the page of many cursor moves once", () => {
    vi.useFakeTimers();
    const channel = roomOf(30);
    let calls = 0;
    channel.onPeers(() => (calls += 1));
    calls = 0;

    for (let i = 0; i < 10; i += 1) {
      channel.handleMessage({
        type: "cursor",
        clientId: `peer_${i}`,
        name: `Peer ${i}`,
        color: "#e03131",
        x: i,
        y: i,
      });
    }
    expect(calls).toBe(0);
    vi.advanceTimersByTime(20);
    expect(calls).toBe(1);
    channel.disconnect();
  });
});

describe("a chosen name, colour and cursor", () => {
  it("is announced at once, and carried by every cursor from then on", () => {
    const channel = new RealtimeChannel<El>("abc");
    channel.setProfile({ name: "  Ada  Lovelace ", color: "#C2255C", shape: "rocket" });

    expect(channel.profile).toMatchObject({
      name: "Ada Lovelace",
      color: "#c2255c",
      shape: "rocket",
      chosen: true,
    });
    expect(queued(channel).find((msg) => msg.type === "presence")).toMatchObject({
      name: "Ada Lovelace",
      color: "#c2255c",
      shape: "rocket",
    });
    channel.sendCursor(1, 2);
    expect(cursorOf(channel)).toMatchObject({ name: "Ada Lovelace", shape: "rocket" });
    channel.disconnect();
  });

  it("puts no shape on the wire for the arrow, so an unchosen profile's frames are unchanged", async () => {
    const channel = new RealtimeChannel<El>("abc");
    channel.sendCursor(1, 2);
    channel.setClaims({});
    // What is held is said once the caller is done.
    await Promise.resolve();
    expect(cursorOf(channel)).not.toHaveProperty("shape");
    expect(queued(channel).find((msg) => msg.type === "presence")).not.toHaveProperty("shape");
    channel.disconnect();
  });

  it("draws a peer with what they chose, and never with what cannot be drawn safely", () => {
    const channel = new RealtimeChannel<El>("abc");
    let peers: { name: string; color: string; shape?: string }[] = [];
    channel.onPeers((list) => (peers = list));

    channel.handleMessage({
      type: "cursor",
      clientId: "ana",
      name: "Ana",
      color: "#2f9e44",
      shape: "paw",
      x: 1,
      y: 1,
    });
    expect(peers[0]).toMatchObject({ name: "Ana", color: "#2f9e44", shape: "paw" });

    channel.handleMessage({
      type: "presence",
      clientId: "mal",
      name: "x".repeat(500),
      color: "red; background: url(//evil)",
      shape: "__proto__",
      claims: {},
    } as unknown as RealtimeMessage<El>);
    const mal = peers.find((peer) => peer.name.startsWith("x"))!;
    expect(Array.from(mal.name).length).toBeLessThanOrEqual(24);
    expect(mal.color).toBe("#1971c2");
    expect(mal.shape).toBe("arrow");
    channel.disconnect();
  });
});
