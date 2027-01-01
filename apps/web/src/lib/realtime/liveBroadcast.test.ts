import { describe, expect, it } from "vitest";
import {
  FRAME_BLOB_CHARS,
  LiveSceneBroadcaster,
  ROOM_PATCH_BYTES,
  remotePatchToSceneEvent,
  roomFrames,
} from "./liveBroadcast.ts";
import type { ScenePatch, StampedElement } from "../autosave/sceneDiff.ts";
import { migrateLegacyStickyGroups } from "../notes/stickyNotes.ts";
import { importRoomKey, seal } from "./roomCrypto.ts";

const el = (id: string, version = 1, patch: Partial<StampedElement> = {}): StampedElement => ({
  id,
  version,
  versionNonce: version * 10,
  updated: version,
  isDeleted: false,
  ...patch,
});

describe("LiveSceneBroadcaster", () => {
  it("broadcasts creates from a delta", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([]);
    const patch = broadcaster.ingest(
      JSON.stringify({ type: "osidraw-delta", updated: [el("a")], removed: [] }),
      100,
      () => 1,
    );
    expect(patch?.elements.map((e) => e.id)).toEqual(["a"]);
  });

  it("synthesises a tombstone when the engine reports a soft-delete id", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("a", 3), el("b")]);
    const patch = broadcaster.ingest(
      JSON.stringify({ type: "osidraw-delta", updated: [], removed: ["a"] }),
      500,
      () => 777,
    );
    expect(patch?.elements).toEqual([
      expect.objectContaining({
        id: "a",
        isDeleted: true,
        version: 4,
        versionNonce: 777,
        updated: 500,
      }),
    ]);
  });

  it("does not re-broadcast a patch after adoptRemote", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("a")]);
    broadcaster.adoptRemote({
      elements: [{ ...el("a", 2), x: 10 } as StampedElement],
    });
    expect(
      broadcaster.ingest(
        JSON.stringify({
          type: "osidraw",
          version: 1,
          elements: [{ ...el("a", 2), x: 10 }],
        }),
        200,
        () => 1,
      ),
    ).toBeNull();
  });

  it("sends an explicit order when z-order changes without stamp moves", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("a"), el("b")]);
    const patch = broadcaster.ingest(
      JSON.stringify({ type: "osidraw", version: 1, elements: [el("b"), el("a")] }),
      100,
      () => 1,
    );
    expect(patch?.order).toEqual(["b", "a"]);
  });

  it("sends the order a delta carries when the stack moved", () => {
    // A shape drawn into a frame goes directly below it, and the engine's delta says so.
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("c1"), el("f"), el("x")]);
    const patch = broadcaster.ingest(
      JSON.stringify({
        type: "osidraw-delta",
        updated: [el("n")],
        removed: [],
        order: ["c1", "n", "f", "x"],
      }),
      100,
      () => 1,
    );
    expect(patch?.elements.map((e) => e.id)).toEqual(["n"]);
    expect(patch?.order).toEqual(["c1", "n", "f", "x"]);
  });
});

describe("changes made while the socket is down", () => {
  it("are kept, and go out together once they can", () => {
    // Observed but not taken, as the page does while disconnected. They used to be
    // marked as sent the moment they were diffed, and the send was dropped.
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("a")]);
    broadcaster.observe(
      JSON.stringify({ type: "osidraw-delta", updated: [el("a", 2)], removed: [] }),
    );
    broadcaster.observe(JSON.stringify({ type: "osidraw-delta", updated: [el("b")], removed: [] }));
    broadcaster.observe(JSON.stringify({ type: "osidraw-delta", updated: [], removed: ["a"] }));

    const patch = broadcaster.takePatch(900, () => 5);

    // In any order: where a new element lands is decided by the order the server keeps,
    // not by its place in the patch.
    expect(patch?.elements.map((e) => [e.id, e.isDeleted]).sort()).toEqual([
      ["a", true],
      ["b", false],
    ]);
    expect(
      broadcaster.takePatch(901, () => 6),
      "and only once",
    ).toBeNull();
  });
});

describe("a migrated page's live seeding (DrawSurface:~950, +page.svelte:134)", () => {
  // The smallest legacy group `migrateLegacyStickyGroups` recognises: a shadow, the pad
  // and a free date text, no label — same shape a real note dropped on board load, minus
  // what these tests do not need.
  const now = new Date(2026, 8, 25).getTime();
  const legacyGroup = (): StampedElement[] =>
    [
      {
        id: "shadow",
        type: "rectangle",
        groupIds: ["g"],
        backgroundColor: "#000000",
        strokeColor: "transparent",
        opacity: 16,
      },
      { id: "note", type: "rectangle", groupIds: ["g"], backgroundColor: "#a5d8ff", height: 220 },
      { id: "date", type: "text", groupIds: ["g"], text: "24 Sep 2026" },
    ].map((piece) => ({ ...el(piece.id, 3), ...piece }));

  it("BUG this fixes: seeding from the migrated scene alone tells a stale peer we lack the shadow", () => {
    // What DrawSurface did before the fix: `liveBroadcast.reset(scene.toArray())` where
    // `scene` only ever held `migrated.elements` — the tombstones never reached it.
    const migrated = migrateLegacyStickyGroups(legacyGroup(), now, () => 1);
    const migratedPage = new LiveSceneBroadcaster();
    migratedPage.reset(migrated.elements);

    // A peer tab that still holds the legacy group live, at its original stamp.
    const stalePeer = new LiveSceneBroadcaster();
    stalePeer.reset(legacyGroup());

    const lacking = stalePeer.missing(migratedPage.inventory()!).map((element) => element.id);
    expect(lacking.sort()).toEqual(["date", "shadow"]);
  });

  it("the fix: seeding from the scene plus the migration's tombstones stops the resurrection", () => {
    // +page.svelte:134 — `new Scene([...elements, ...migrated.removed])` — so
    // `scene.toArray()` carries the tombstones DrawSurface seeds both the engine and
    // the broadcaster from.
    const migrated = migrateLegacyStickyGroups(legacyGroup(), now, () => 1);
    const migratedPage = new LiveSceneBroadcaster();
    migratedPage.reset([...migrated.elements, ...migrated.removed]);

    const inventory = migratedPage.inventory()!;
    expect(inventory.shadow).toBeDefined();
    expect(inventory.date).toBeDefined();

    const stalePeer = new LiveSceneBroadcaster();
    stalePeer.reset(legacyGroup());

    const lacking = stalePeer.missing(inventory).map((element) => element.id);
    expect(lacking).not.toContain("shadow");
    expect(lacking).not.toContain("date");
  });
});

describe("remotePatchToSceneEvent", () => {
  it("turns tombstones into a host delta the page applyDelta understands", () => {
    const event = JSON.parse(
      remotePatchToSceneEvent({
        elements: [el("keep", 2), { ...el("gone", 3), isDeleted: true }],
      }),
    );
    expect(event).toEqual({
      type: "osidraw-delta",
      updated: [el("keep", 2)],
      removed: ["gone"],
    });
  });
});

describe("LiveSceneBroadcaster and pictures", () => {
  const PNG = "data:image/png;base64,AAAA";
  const photo = (version: number, patch: Record<string, unknown> = {}) =>
    ({ ...el("photo", version), type: "image", dataUrl: PNG, ...patch }) as StampedElement;
  const delta = (updated: StampedElement[], removed: string[] = []) =>
    JSON.stringify({ type: "osidraw-delta", updated, removed });

  it("sends the room a picture once, and every later edit of the image without it", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([]);
    const first = broadcaster.ingest(delta([photo(1)]), 1, () => 1);
    expect((first?.elements[0] as { dataUrl?: string }).dataUrl).toBe(PNG);

    const moved = broadcaster.ingest(delta([photo(2, { x: 40 })]), 2, () => 1);
    expect(moved?.elements[0]).not.toHaveProperty("dataUrl");
    expect(moved?.elements[0]).toMatchObject({ id: "photo", version: 2, x: 40 });
  });

  it("gives a peer's image that came without its picture the one here", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([photo(1)]);
    const theirs = { ...el("photo", 2), type: "image" } as StampedElement;
    expect(broadcaster.withPictures([theirs])).toEqual([{ ...theirs, dataUrl: PNG }]);
  });
});

describe("LiveSceneBroadcaster bringing a newcomer up to date", () => {
  it("lists what it has, with whether each image has its picture", () => {
    const broadcaster = new LiveSceneBroadcaster();
    const bare = { ...el("bare", 2), type: "image" } as StampedElement;
    const pictured = { ...el("pic", 3), type: "image", dataUrl: "data:x" } as StampedElement;
    broadcaster.reset([el("a", 4), bare, pictured]);
    expect(broadcaster.inventory()).toEqual({
      a: [4, 40],
      bare: [2, 20, 0],
      pic: [3, 30, 1],
    });
  });

  it("sends what they have not got, or have older, or have without its picture", () => {
    const broadcaster = new LiveSceneBroadcaster();
    const pictured = { ...el("pic", 3), type: "image", dataUrl: "data:x" } as StampedElement;
    broadcaster.reset([el("new"), el("newer", 5), el("same", 2), el("theirs", 1), pictured]);
    const missing = broadcaster.missing({
      newer: [4, 99],
      same: [2, 20],
      theirs: [7, 70],
      pic: [3, 30, 0],
    });
    expect(missing.map((element) => element.id).sort()).toEqual(["new", "newer", "pic"]);
  });

  it("tells them of a deletion only when they have the element", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("gone"), el("never")]);
    broadcaster.ingest(
      JSON.stringify({ type: "osidraw-delta", updated: [], removed: ["gone", "never"] }),
      9,
      () => 3,
    );
    const missing = broadcaster.missing({ gone: [1, 10] });
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({ id: "gone", isDeleted: true, version: 2 });
  });

  it("counts what was edited here as known once it is sent", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("a")]);
    broadcaster.observe(
      JSON.stringify({ type: "osidraw-delta", updated: [el("a", 2)], removed: [] }),
    );
    broadcaster.takePatch(1, () => 1);
    expect(broadcaster.inventory()).toEqual({ a: [2, 20] });
  });
});

describe("LiveSceneBroadcaster and a scene's sound", () => {
  const SOUND = "data:audio/webm;base64,AAAA";
  const narrated = (version: number, take: string, patch: Record<string, unknown> = {}) =>
    ({
      ...el("scene", version),
      type: "frame",
      scene: { voice: { id: take, ms: 4200 } },
      ...patch,
    }) as StampedElement;
  const delta = (updated: StampedElement[]) =>
    JSON.stringify({ type: "osidraw-delta", updated, removed: [] });

  it("sends the room a short sound once, and every later edit of the scene without it", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([]);
    const first = broadcaster.ingest(delta([narrated(1, "t1", { sound: SOUND })]), 1, () => 1);
    expect((first?.elements[0] as { sound?: string }).sound).toBe(SOUND);
    expect(broadcaster.takeHeldBack(), "it fitted a frame: nothing to fetch").toBe(false);

    const renamed = broadcaster.ingest(
      delta([narrated(2, "t1", { sound: SOUND, name: "Opening" })]),
      2,
      () => 1,
    );
    expect(renamed?.elements[0]).not.toHaveProperty("sound");
    expect(renamed?.elements[0]).toMatchObject({ id: "scene", version: 2, name: "Opening" });
  });

  it("gives a peer's scene that came without its sound the one here, for the same take only", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([narrated(1, "t1", { sound: SOUND })]);
    expect(broadcaster.withPictures([narrated(2, "t1")])).toEqual([
      narrated(2, "t1", { sound: SOUND }),
    ]);
    expect(broadcaster.withPictures([narrated(2, "t2")])).toEqual([narrated(2, "t2")]);
  });

  it("lists a narrated scene with whether its sound is here", () => {
    const broadcaster = new LiveSceneBroadcaster();
    const waiting = { ...narrated(2, "t1"), id: "waiting" } as StampedElement;
    const silent = { ...el("silent", 1), type: "frame" } as StampedElement;
    broadcaster.reset([narrated(3, "t1", { sound: SOUND }), waiting, silent]);
    expect(broadcaster.inventory()).toEqual({
      scene: [3, 30, 1],
      waiting: [2, 20, 0],
      silent: [1, 10],
    });
    // Someone who has the scene and not its sound is sent it.
    expect(
      broadcaster.missing({ scene: [3, 30, 0], waiting: [2, 20, 0], silent: [1, 10] }),
    ).toEqual([narrated(3, "t1", { sound: SOUND })]);
  });
});

describe("big bytes over a frame's worth never ride the live link", () => {
  // The relay drops a publish over 65,536 bytes, unanswered: a picture or a voice over
  // that was dropped whole, and the sender went on believing the room had it.
  const big = (kind: string, chars: number) => `data:${kind};base64,${"A".repeat(chars)}`;
  const photo = (version: number, dataUrl: string, patch: Record<string, unknown> = {}) =>
    ({ ...el("photo", version), type: "image", dataUrl, ...patch }) as StampedElement;
  const delta = (updated: StampedElement[]) =>
    JSON.stringify({ type: "osidraw-delta", updated, removed: [] });

  it("sends the element without them, and says they were held back", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([]);
    const picture = big("image/png", FRAME_BLOB_CHARS + 1);
    const first = broadcaster.ingest(delta([photo(1, picture)]), 1, () => 1);
    expect(first?.elements).toEqual([{ ...el("photo", 1), type: "image" }]);
    expect(broadcaster.takeHeldBack()).toBe(true);
    expect(broadcaster.takeHeldBack(), "said once").toBe(false);
  });

  it("holds them back once: a later edit of the element is not another fetch", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([]);
    const picture = big("image/png", FRAME_BLOB_CHARS + 1);
    broadcaster.ingest(delta([photo(1, picture)]), 1, () => 1);
    broadcaster.takeHeldBack();
    const moved = broadcaster.ingest(delta([photo(2, picture, { x: 40 })]), 2, () => 1);
    expect(moved?.elements[0]).not.toHaveProperty("dataUrl");
    expect(broadcaster.takeHeldBack()).toBe(false);
  });

  it("holds back a long voice, and sends a retake again", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([]);
    const scene = (version: number, take: string, sound: string) =>
      ({
        ...el("scene", version),
        type: "frame",
        scene: { voice: { id: take, ms: 9000 } },
        sound,
      }) as StampedElement;
    const first = broadcaster.ingest(
      delta([scene(1, "t1", big("audio/webm", 60_000))]),
      1,
      () => 1,
    );
    expect(first?.elements[0]).not.toHaveProperty("sound");
    expect(first?.elements[0]).toMatchObject({ scene: { voice: { id: "t1" } } });
    expect(broadcaster.takeHeldBack()).toBe(true);
    const again = broadcaster.ingest(
      delta([scene(2, "t2", big("audio/webm", 70_000))]),
      2,
      () => 1,
    );
    expect(again?.elements[0]).not.toHaveProperty("sound");
    expect(broadcaster.takeHeldBack(), "a new take is new bytes for the room to fetch").toBe(true);
  });

  it("does not answer a newcomer with bytes that would not arrive", () => {
    const broadcaster = new LiveSceneBroadcaster();
    const picture = big("image/png", FRAME_BLOB_CHARS + 1);
    broadcaster.reset([photo(3, picture), el("shape", 1)]);
    // They have the image at this very stamp, without its picture: nothing a frame can
    // bring them. They have not got the shape.
    expect(broadcaster.missing({ photo: [3, 30, 0] })).toEqual([el("shape", 1)]);
    expect(broadcaster.takeHeldBack(), "the copy has it; they are told to read it").toBe(true);
    // An older image is still sent, without the bytes.
    expect(broadcaster.missing({ photo: [2, 20, 0], shape: [1, 10] })).toEqual([
      { ...el("photo", 3), type: "image" },
    ]);
  });
});

describe("roomFrames", () => {
  const wide = (id: string, chars: number) =>
    ({ ...el(id), text: "x".repeat(chars) }) as StampedElement;

  it("leaves a patch that fits one frame as it is", () => {
    const patch = { elements: [el("a"), el("b")], order: ["a", "b"] };
    expect(roomFrames(patch)).toEqual([patch]);
    expect(roomFrames({ elements: [], order: ["b", "a"] })).toEqual([
      { elements: [], order: ["b", "a"] },
    ]);
  });

  it("cuts a patch too big for a frame into frames that fit, in order, the order last", () => {
    const elements = [wide("a", 20_000), wide("b", 20_000), wide("c", 20_000), el("d")];
    const frames = roomFrames({ elements, order: ["a", "b", "c", "d"] });
    expect(frames.map((frame) => frame.elements.map((element) => element.id))).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(frames.map((frame) => frame.order)).toEqual([undefined, ["a", "b", "c", "d"]]);
    for (const frame of frames) {
      const bytes = new TextEncoder().encode(JSON.stringify(frame.elements)).length;
      expect(bytes).toBeLessThanOrEqual(ROOM_PATCH_BYTES);
    }
  });

  it("counts bytes, not characters: an accented text is two bytes a letter", () => {
    const accented = (id: string) => ({ ...el(id), text: "é".repeat(12_000) }) as StampedElement;
    const frames = roomFrames({ elements: [accented("a"), accented("b")] });
    expect(frames.map((frame) => frame.elements.map((element) => element.id))).toEqual([
      ["a"],
      ["b"],
    ]);
  });

  it("sends one element bigger than a frame alone, rather than hold everything back", () => {
    const frames = roomFrames({ elements: [el("a"), wide("huge", 80_000), el("b")] });
    expect(frames.map((frame) => frame.elements.map((element) => element.id))).toEqual([
      ["a"],
      ["huge"],
      ["b"],
    ]);
  });
});

/**
 * The relay drops a payload over this unanswered (`packages/relay/src/relay.ts` ›
 * `MAX_PAYLOAD_BYTES`), and a patch is taken for the room's as it is sent: what does not fit
 * is never sent again.
 */
const RELAY_PAYLOAD_BYTES = 65_536;

describe("a shape brought back on a big board", () => {
  const id = (n: number) => `el-${1_000_000_000 + n}-${2_000_000_000 - n}`;
  const board = Array.from({ length: 2_000 }, (_, n) => el(id(n)));
  const scene = (elements: StampedElement[]) =>
    JSON.stringify({ type: "osidraw", version: 1, elements });
  const delta = (change: { updated?: StampedElement[]; removed?: string[]; order?: string[] }) =>
    JSON.stringify({ type: "osidraw-delta", updated: [], removed: [], ...change });

  /** The most any frame of `patch` weighs as the relay is handed it. */
  async function heaviest(patch: ScenePatch<StampedElement>): Promise<number> {
    const key = await importRoomKey(new Uint8Array(32).fill(7));
    const sizes = roomFrames(patch).map(async (part) => {
      const message = { type: "patch", clientId: crypto.randomUUID(), format: 4, patch: part };
      const sealed = await seal(key, new TextEncoder().encode(JSON.stringify(message)));
      return JSON.stringify(sealed).length;
    });
    return Math.max(...(await Promise.all(sizes)));
  }

  it("reaches the room when it is drawn, undone and redone", async () => {
    const her = new LiveSceneBroadcaster();
    her.reset(board);
    const drawn = el(id(5_000));
    her.ingest(delta({ updated: [drawn] }));
    her.ingest(scene(board));
    const redone = { ...drawn, version: 3 };
    const patch = her.ingest(scene([...board, redone]))!;
    expect(patch.elements).toEqual([redone]);
    expect(await heaviest(patch)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
  });

  it("reaches it when it was sent to the front as well while the link was down", async () => {
    const her = new LiveSceneBroadcaster();
    her.reset(board);
    const [first, ...rest] = board as [StampedElement, ...StampedElement[]];
    her.ingest(delta({ removed: [first.id] }));
    const back = { ...first, version: 5 };
    her.observe(scene([back, ...rest]));
    her.observe(delta({ order: [...rest, back].map((element) => element.id) }));
    const patch = her.takePatch()!;
    expect(patch.elements).toEqual([back]);
    expect(await heaviest(patch)).toBeLessThanOrEqual(RELAY_PAYLOAD_BYTES);
  });
});

describe("what a client takes of a patch, or of a board read from the stored copy", () => {
  // The stored copy is read whenever someone's big bytes reach it. It is the board as it
  // was saved, which may be older than what is on this screen: an edit made here in the
  // last second is not in it yet, and must not be handed back to the page as it was.
  const PNG = "data:image/png;base64,AAAA";
  const SOUND = "data:audio/webm;base64,BBBB";
  const image = (version: number, patch: Record<string, unknown> = {}) =>
    ({ ...el("photo", version), type: "image", ...patch }) as StampedElement;
  const scene = (version: number, take: string, patch: Record<string, unknown> = {}) =>
    ({
      ...el("scene", version),
      type: "frame",
      scene: { voice: { id: take, ms: 4200 } },
      ...patch,
    }) as StampedElement;

  it("takes what it has not got and what is newer, and nothing that is older or the same", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([el("same", 2), el("mine", 6), el("theirs", 1)]);
    const stored = [el("same", 2), el("mine", 5), el("theirs", 3), el("new", 1)];
    expect(broadcaster.taken(stored).map((element) => element.id)).toEqual(["theirs", "new"]);
  });

  it("takes the big bytes its own copy lacks from an older or equal one, and nothing else of it", () => {
    const broadcaster = new LiveSceneBroadcaster();
    // Moved here since: the stored copy is the older edit, and has the picture.
    broadcaster.reset([image(5, { x: 640 }), scene(3, "t1", { name: "Opening" })]);
    const taken = broadcaster.taken([
      image(3, { x: 10, dataUrl: PNG }),
      scene(3, "t1", { name: "Opening", sound: SOUND }),
    ]);
    expect(taken).toEqual([
      image(5, { x: 640, dataUrl: PNG }),
      scene(3, "t1", { name: "Opening", sound: SOUND }),
    ]);
  });

  it("takes the plan its picture lacks from an older or equal copy, and nothing else of it", () => {
    const PLAN = "p1:AAAAQAABAAEAAADlAAIAmhkzM5mZMzM=";
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([image(5, { x: 640, dataUrl: PNG })]);
    // A peer leaves the picture off, the room having it; the stored copy has it.
    for (const picture of [{}, { dataUrl: PNG }]) {
      for (const version of [3, 5]) {
        expect(
          broadcaster.taken([image(version, { x: 10, drawPlan: PLAN, ...picture })]),
          `version ${version}`,
        ).toEqual([image(5, { x: 640, dataUrl: PNG, drawPlan: PLAN })]);
      }
    }
    expect(
      broadcaster.taken([image(3, { drawPlan: PLAN, dataUrl: `${PNG}AAAA` })]),
      "read off other bytes",
    ).toEqual([]);
    broadcaster.reset([image(5, { dataUrl: PNG, drawPlan: PLAN })]);
    expect(broadcaster.taken([image(3, { drawPlan: `${PLAN}` })]), "it has one").toEqual([]);
  });

  it("takes no sound of a take the scene no longer names", () => {
    const broadcaster = new LiveSceneBroadcaster();
    broadcaster.reset([scene(5, "t2")]);
    expect(broadcaster.taken([scene(3, "t1", { sound: SOUND })])).toEqual([]);
  });
});
