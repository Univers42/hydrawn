import { afterEach, describe, expect, it, vi } from "vitest";
import { FORMAT } from "@drawnosaurus/contract";
import type { StampedElement } from "../autosave/sceneDiff.ts";
import { syncSlice, type ChatMessage } from "../chat/chat.ts";
import { MAX_INVENTORY, LiveSceneBroadcaster } from "./liveBroadcast.ts";
import { asFarAsFits, frameBytes, jsonBytes, RELAY_PAYLOAD_BYTES } from "./frameFit.ts";
import { RealtimeChannel, type Peer } from "./realtimeClient.ts";
import { importRoomKey, open, seal, type RoomKey, type SealedEnvelope } from "./roomCrypto.ts";

/**
 * The relay drops a publish over 65,536 bytes and says nothing. So nothing the channel sends
 * is over it, whatever it is handed: each kind that can grow with the board is handed too much
 * here, in a sealed room, and weighed as the relay weighs it.
 */

interface Said {
  type: string;
  [key: string]: unknown;
}

const el = (id: string, chars = 0): StampedElement =>
  ({
    id,
    version: 1,
    versionNonce: 1,
    updated: 1,
    isDeleted: false,
    ...(chars > 0 ? { text: "x".repeat(chars) } : {}),
  }) as StampedElement;

const ids = (count: number): string[] =>
  Array.from({ length: count }, (_, i) => `shape-${1_000_000_000 + i}`);

describe("what one frame carries", () => {
  it("is exactly what seals to the relay's limit", async () => {
    const key = await importRoomKey(new Uint8Array(32).fill(7));
    const sealed = async (bytes: number): Promise<number> =>
      JSON.stringify(await seal(key, new Uint8Array(bytes))).length;
    expect(await sealed(frameBytes(true))).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(await sealed(frameBytes(true) + 1)).toBeGreaterThan(RELAY_PAYLOAD_BYTES);
    expect(frameBytes(false), "a room with no key sends its JSON as it is").toBe(
      RELAY_PAYLOAD_BYTES,
    );
  });

  it("counts bytes, and takes from the first on until they are spent, reading no further", () => {
    expect(jsonBytes("é")).toBe(4);
    let read = 0;
    function* many(): Generator<string> {
      for (;;) {
        read += 1;
        yield "x".repeat(8);
      }
    }
    // Ten bytes each, and a comma.
    expect(asFarAsFits(many(), 35)).toHaveLength(3);
    expect(read).toBe(4);
  });

  it("passes over one thing too large for any frame, rather than stop at it", () => {
    expect(asFarAsFits(["a", "x".repeat(200), "b"], 100)).toEqual(["a", "b"]);
  });
});

describe("a board larger than a frame", () => {
  let key: RoomKey;

  /** A channel in a sealed room, and what it has put on the wire, as the relay is handed it. */
  async function room(): Promise<{
    channel: RealtimeChannel<StampedElement>;
    wires: string[];
    /** One connection: its first, or one more after a drop. */
    subscribe: () => void;
    said: () => Promise<Said[]>;
  }> {
    key = await importRoomKey(new Uint8Array(32).fill(7));
    const wires: string[] = [];
    vi.stubGlobal("WebSocket", { OPEN: 1 });
    const channel = new RealtimeChannel<StampedElement>("abc", key);
    Object.assign(channel as unknown as Record<string, unknown>, {
      ws: {
        readyState: 1,
        bufferedAmount: 0,
        send: (frame: string) =>
          wires.push(JSON.stringify((JSON.parse(frame) as { payload: unknown }).payload)),
      },
      sessionReady: true,
    });
    const hear = channel as unknown as { onServerFrame(raw: string): Promise<void> };
    return {
      channel,
      wires,
      subscribe: () =>
        void hear.onServerFrame(JSON.stringify({ type: "SUBSCRIBED", sub_id: "live", seq: 0 })),
      said: async () => {
        for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setTimeout(resolve, 0));
        return Promise.all(
          wires.map(async (wire) => {
            const plain = await open(key, JSON.parse(wire) as SealedEnvelope);
            return JSON.parse(new TextDecoder().decode(plain!)) as Said;
          }),
        );
      },
    };
  }

  const heaviest = (wires: string[]): number =>
    Math.max(0, ...wires.map((wire) => Buffer.byteLength(wire)));

  const inventory = Object.fromEntries(ids(1_900).map((id) => [id, [3, 1_200_000_000]]));

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("still says who joined, without the list of what they have", async () => {
    const { channel, wires, subscribe, said } = await room();
    channel.setSceneSync({ inventory: () => inventory, missing: () => [] });
    subscribe();
    const messages = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(messages.map(({ type }) => type)).toEqual(["join", "presence"]);
    expect(messages[0]).not.toHaveProperty("have");
  });

  it("makes no list of what it has above the size that could fit", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset(ids(MAX_INVENTORY).map((id) => el(id)));
    expect(Object.keys(broadcaster.inventory() ?? {})).toHaveLength(MAX_INVENTORY);
    broadcaster.reset(ids(MAX_INVENTORY + 1).map((id) => el(id)));
    expect(broadcaster.inventory()).toBeNull();
  });

  it("joins with the list of what it has whenever a frame carries it, short ids included", async () => {
    const { channel, wires, subscribe, said } = await room();
    const broadcaster = new LiveSceneBroadcaster<StampedElement>();
    broadcaster.reset(Array.from({ length: 2_200 }, (_, i) => el(`e${i}`)));
    channel.setSceneSync({ inventory: () => broadcaster.inventory(), missing: () => [] });
    subscribe();
    const [join] = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(Object.keys(join!.have ?? {})).toHaveLength(2_200);
  });

  it("answers a join with as much as one frame carries, and reads no more of the board", async () => {
    const { channel, wires, said } = await room();
    const board = ids(1_900).map((id) => el(id, 300));
    const broadcaster = new LiveSceneBroadcaster<StampedElement>();
    broadcaster.reset(board);
    channel.setSceneSync({
      inventory: () => broadcaster.inventory(),
      missing: (have, bytes) => broadcaster.missing(have, bytes),
    });
    let joined = false;
    channel.onJoin(() => (joined = true));
    channel.handleMessage({
      type: "join",
      clientId: "ana",
      name: "Ana",
      color: "#e03131",
      have: {},
      format: FORMAT,
    });
    expect(joined).toBe(true);
    const sync = (await said()).find(({ type }) => type === "sync")!;
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    const sent = sync.elements as StampedElement[];
    expect(sent.length).toBeGreaterThan(100);
    expect(sent).toEqual(board.slice(0, sent.length));
    expect(sync).not.toHaveProperty("have");
  });

  it("ends a preview that has outgrown a frame, once, and shows no more of it", async () => {
    const { channel, wires, said } = await room();
    channel.sendPreview([el("a")]);
    const many = ids(3_000).map((id) => el(id));
    channel.sendPreview(many);
    channel.sendPreview(many);
    channel.sendPreviewEnd();
    const messages = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(messages.map(({ type }) => type)).toEqual(["preview", "preview-end"]);
  });

  it("says part of a hold too long for a frame, which lets go of nothing said before", async () => {
    const { channel, wires, said } = await room();
    const claims = Object.fromEntries(ids(3_000).map((id, i) => [id, 1_767_225_600_000 + i]));
    channel.setClaims(claims);
    const [presence] = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    const part = presence!.claims as Record<string, number>;
    expect(Object.keys(part).length).toBeGreaterThan(1_000);
    expect(claims).toMatchObject(part);
    expect(presence!.partial).toBe(true);

    const other = new RealtimeChannel<StampedElement>("abc");
    let peers: Peer<StampedElement>[] = [];
    other.onPeerState((list) => (peers = list));
    const from = { type: "presence", clientId: "ana", name: "Ana", color: "#e03131" } as const;
    other.handleMessage({ ...from, claims: { a: 1 }, format: FORMAT });
    other.handleMessage({ ...from, claims: { b: 2 }, partial: true, format: FORMAT });
    expect(peers[0]!.claims).toEqual({ a: 1, b: 2 });
    other.handleMessage({ ...from, claims: { b: 2 }, format: FORMAT });
    expect(peers[0]!.claims, "all of it again").toEqual({ b: 2 });
  });

  it("sends a newcomer as much of the chat as one frame carries", async () => {
    const { channel, wires, said } = await room();
    const history = Array.from({ length: 100 }, (_, i) => ({
      id: `message-${i}`,
      text: "é".repeat(900),
    })) as unknown as ChatMessage[];
    channel.sendChatSync("ana", syncSlice(history));
    const [sync] = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect((sync!.messages as unknown[]).length).toBeGreaterThan(10);
  });

  it("keeps back what no frame carries, counts it, warns once, and leaves it to the copy", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { channel, wires, said } = await room();
    let owed = 0;
    channel.onOwedToCopy(() => (owed += 1));
    channel.sendPatch({ elements: [el("a"), el("huge", 80_000), el("b")] });
    channel.sendChatSync("ana", ["x".repeat(80_000)]);
    const messages = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(
      messages.map(({ patch }) => (patch as { elements: StampedElement[] }).elements[0]!.id),
    ).toEqual(["a", "b"]);
    expect(channel.notCarried).toBe(2);
    expect(warned).toHaveBeenCalledTimes(1);
    expect(owed, "the element, and not the chat").toBe(1);
  });

  it("back from a drop without its list, leaves what it did to the copy; on arriving, not", async () => {
    const { channel, subscribe, said } = await room();
    let owed = 0;
    channel.onOwedToCopy(() => (owed += 1));
    channel.setSceneSync({ inventory: () => null, missing: () => [] });
    subscribe();
    expect(owed).toBe(0);
    subscribe();
    expect(owed).toBe(1);
    channel.setSceneSync({ inventory: () => ({}), missing: () => [] });
    subscribe();
    expect(owed, "the answer to the list brings the room what it lacks").toBe(1);
    await said();
  });

  /** The elements and the order of each patch that reached the relay, as `said` gives them. */
  const patches = (messages: Said[]) =>
    messages.map(({ patch }) => {
      const { elements, order } = patch as { elements: StampedElement[]; order?: string[] };
      return { ids: elements.map(({ id }) => id), order: order?.length };
    });

  it("sends a small board's order beside what moved, as one frame", async () => {
    const { channel, said } = await room();
    channel.sendPatch({ elements: [el("a")], order: ids(100) });
    expect(patches(await said())).toEqual([{ ids: ["a"], order: 100 }]);
  });

  it("sends the order in a frame of its own when it does not fit beside the elements", async () => {
    const { channel, wires, said } = await room();
    channel.sendPatch({ elements: [el("a", 40_000)], order: ids(1_000) });
    channel.sendPatch({ elements: [el("b", 30_000), el("c", 30_000)], order: ids(1_000) });
    const messages = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(patches(messages)).toEqual([
      { ids: ["a"], order: undefined },
      { ids: [], order: 1_000 },
      { ids: ["b"], order: undefined },
      { ids: ["c"], order: undefined },
      { ids: [], order: 1_000 },
    ]);
    expect(channel.notCarried).toBe(0);
  });

  it("leaves out an order no frame carries, and what moved still arrives", async () => {
    const warned = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { channel, wires, said } = await room();
    let owed = 0;
    channel.onOwedToCopy(() => (owed += 1));
    channel.sendPatch({ elements: [el("a")], order: ids(5_000) });
    channel.sendPatch({ elements: [], order: ids(5_000) });
    const messages = await said();
    expect(heaviest(wires)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
    expect(patches(messages)).toEqual([{ ids: ["a"], order: undefined }]);
    expect(channel.notCarried, "both orders are counted").toBe(2);
    expect(warned).toHaveBeenCalledTimes(1);
    expect(owed, "everything else went").toBe(0);
  });
});
