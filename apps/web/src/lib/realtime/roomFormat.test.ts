import { describe, expect, it } from "vitest";
import { FORMAT, FORMAT_BEFORE_THE_GATE } from "@drawnosaurus/contract";
import { RealtimeChannel, type RealtimeMessage } from "./realtimeClient.ts";
import { generateRoomKeyBytes, importRoomKey } from "./roomCrypto.ts";

/**
 * Two builds of the app in one room.
 *
 * An older one drops the fields it does not know from what it is sent, and sends the
 * element back without them after its next move. So every frame that carries elements, and
 * every one that says who is here, says which format its sender writes: a tab takes no
 * elements from a build of another number, older or newer, and is told of either.
 */

type El = {
  id: string;
  version: number;
  versionNonce: number;
  updated: number;
  isDeleted: boolean;
};
type Message = RealtimeMessage<El>;

const el = (id: string): El => ({
  id,
  version: 2,
  versionNonce: 1,
  updated: 1,
  isDeleted: false,
});

/** A channel of the build that writes `format`, and everything it lets through. */
function channelAt(format: number) {
  const channel = new RealtimeChannel<El>("abc", null, format);
  const heard = {
    patches: [] as string[][],
    previews: 0,
    stored: [] as string[],
    newer: 0,
    older: 0,
  };
  channel.onRemotePatch((patch) => heard.patches.push(patch.elements.map(({ id }) => id)));
  channel.onPeerState((peers) => {
    heard.previews = peers.filter((peer) => peer.preview).length;
  });
  channel.onStored((from) => heard.stored.push(from));
  channel.onNewerPeer(() => (heard.newer += 1));
  channel.onOlderPeer(() => (heard.older += 1));
  return { channel, heard };
}

/** What someone at `format` says; `undefined` is a tab from before there was a number. */
const said = (message: Message, format: number | undefined): Message =>
  format === undefined ? message : ({ ...message, format } as Message);

const who = { clientId: "ana", name: "Ana", color: "#e03131" };

/** One of each frame that carries elements, or sends its hearer to read some. */
const frames = (to: string): Message[] => [
  { type: "patch", clientId: "ana", patch: { elements: [el("patched")] } },
  { type: "sync", clientId: "ana", to, elements: [el("synced")] },
  { type: "preview", clientId: "ana", elements: [el("moving")] },
  { type: "stored", clientId: "ana", to },
];

describe("what a peer's older build sends", () => {
  it.each([
    ["a lower number", 2],
    ["none", undefined],
  ])("is not applied when it carries %s", (_what, theirs) => {
    const { channel, heard } = channelAt(3);
    channel.handleMessage(said({ type: "join", ...who }, theirs));
    expect(heard.older, "nothing was refused yet").toBe(0);
    for (const frame of frames(channel.profile.clientId))
      channel.handleMessage(said(frame, theirs));
    // Each is told of, so that the page can say it: two people drawing apart in silence is
    // what the number is there to stop.
    expect(heard).toEqual({ patches: [], previews: 0, stored: [], newer: 0, older: 4 });
  });

  it("is not applied when the number is not a whole one", () => {
    const { channel, heard } = channelAt(2);
    for (const bad of ["9", Number.NaN, 1.5, null, {}]) {
      channel.handleMessage({ ...frames("x")[0]!, format: bad } as unknown as Message);
    }
    expect(heard).toMatchObject({ patches: [], newer: 0 });
  });

  it("still leaves the peer in the room: their cursor, their name, their chat", () => {
    const { channel } = channelAt(3);
    let names: string[] = [];
    const chat: unknown[] = [];
    channel.onPeers((peers) => (names = peers.map((peer) => peer.name)));
    channel.onChat((message) => chat.push(message));
    channel.handleMessage({ type: "cursor", ...who, x: 1, y: 2 });
    channel.handleMessage({ type: "chat", clientId: "ana", message: "hello" });
    expect(names).toEqual(["Ana"]);
    expect(chat).toEqual(["hello"]);
  });
});

/** The release that brought the number added no field: a tab from before it loses nothing. */
describe("what a tab from before there was a number sends", () => {
  it("is taken by a build at 1, and not by one at 2", () => {
    expect(FORMAT_BEFORE_THE_GATE).toBe(1);
    for (const [ours, taken] of [
      [1, true],
      [2, false],
    ] as const) {
      const { channel, heard } = channelAt(ours);
      channel.handleMessage(said({ type: "join", ...who }, undefined));
      for (const frame of frames(channel.profile.clientId)) channel.handleMessage(frame);
      expect(heard, `a build at ${ours}`).toEqual(
        taken
          ? { patches: [["patched"], ["synced"]], previews: 1, stored: ["ana"], newer: 0, older: 0 }
          : { patches: [], previews: 0, stored: [], newer: 0, older: 4 },
      );
    }
  });
});

describe("what a peer's build of the same format sends", () => {
  it("is applied", () => {
    const { channel, heard } = channelAt(3);
    for (const frame of frames(channel.profile.clientId)) channel.handleMessage(said(frame, 3));
    expect(heard).toEqual({
      patches: [["patched"], ["synced"]],
      previews: 1,
      stored: ["ana"],
      newer: 0,
      older: 0,
    });
  });
});

/** This build would strip what it does not know from it, and save it back that way. */
describe("what a peer's newer build sends", () => {
  it.each(frames("").map(({ type }, at) => [type, at] as const))(
    "is not taken: %s",
    (_type, at) => {
      const { channel, heard } = channelAt(3);
      channel.handleMessage(said(frames(channel.profile.clientId)[at]!, 4));
      expect(heard).toEqual({ patches: [], previews: 0, stored: [], newer: 1, older: 0 });
    },
  );

  it("still leaves the peer in the room: their name, and what they hold", () => {
    for (const hello of [
      { type: "join", ...who },
      { type: "presence", ...who, claims: { held: 5 } },
    ] as Message[]) {
      const { channel, heard } = channelAt(3);
      let names: string[] = [];
      let holds: unknown[] = [];
      let joined = 0;
      channel.onPeers((peers) => (names = peers.map((peer) => peer.name)));
      channel.onPeerState((peers) => (holds = peers.map((peer) => peer.claims)));
      channel.onJoin(() => (joined += 1));
      channel.handleMessage(said(hello, 4));
      expect(names, hello.type).toEqual(["Ana"]);
      // Held by them is held for us too, though what they do to it does not come here.
      expect(holds, hello.type).toEqual([hello.type === "presence" ? { held: 5 } : {}]);
      expect(joined, hello.type).toBe(hello.type === "join" ? 1 : 0);
      expect(heard.newer, hello.type).toBe(1);
    }
  });
});

describe("meeting a newer build", () => {
  const meetings: Message[] = [
    { type: "join", ...who },
    // The answer to our own join: whoever was here first never joins again.
    { type: "presence", ...who, claims: {} },
    { type: "patch", clientId: "ana", patch: { elements: [el("a")] } },
  ];
  it.each(meetings.map((message) => [message.type, message] as const))(
    "is told to the page, by their %s",
    (_type, message) => {
      const { channel, heard } = channelAt(3);
      channel.handleMessage(said(message, 3));
      expect(heard.newer, "the same build").toBe(0);
      channel.handleMessage(said(message, 4));
      expect(heard.newer).toBe(1);
    },
  );

  it("is not told of our own frames handed back", () => {
    const { channel, heard } = channelAt(3);
    channel.handleMessage(said({ type: "join", ...who, clientId: channel.profile.clientId }, 4));
    expect(heard.newer).toBe(0);
  });
});

describe("what this build says of itself", () => {
  const sent = async (message: Message, format?: number): Promise<Record<string, unknown>> => {
    const channel =
      format === undefined
        ? new RealtimeChannel<El>("abc")
        : new RealtimeChannel<El>("abc", null, format);
    return JSON.parse((await channel.encodeOutbound(message))!) as Record<string, unknown>;
  };

  it("puts its number on every frame another build judges", async () => {
    const all: Message[] = [
      { type: "join", ...who },
      { type: "presence", ...who, claims: {} },
      ...frames("ben"),
    ];
    for (const message of all)
      expect(await sent(message, 7), message.type).toMatchObject({ format: 7 });
    // Unasked, it is the build's own.
    expect(await sent({ type: "join", ...who })).toMatchObject({ format: FORMAT });
  });

  it("leaves a cursor's frame as it was: sixty a second, and nobody judges it", async () => {
    expect(await sent({ type: "cursor", ...who, x: 1, y: 2 })).not.toHaveProperty("format");
  });

  it("says it inside the seal, where the relay cannot read or change it", async () => {
    const key = await importRoomKey(generateRoomKeyBytes());
    const newer = new RealtimeChannel<El>("abc", key, 4);
    const older = new RealtimeChannel<El>("abc", key, 3);
    let met = 0;
    older.onNewerPeer(() => (met += 1));
    const wire = (await newer.encodeOutbound({ type: "join", ...who }))!;
    expect(wire).not.toContain("format");
    await older.receiveFrame(wire);
    expect(met).toBe(1);
  });
});
