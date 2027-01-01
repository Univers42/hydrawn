import { createHash, randomBytes } from "node:crypto";
import { gunzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handle } from "@drawnosaurus/store/handlers";
import { EXPIRY_MS, PART_BYTES } from "@drawnosaurus/store/limits";
import { memoryStore } from "@drawnosaurus/store/memory";
import type { StampedElement } from "../autosave/sceneDiff.ts";

const { ApiClientError } = await import("../api/client.ts");
const { importRoomKey, openBytes } = await import("../realtime/roomCrypto.ts");
const { classifyShared, StoredCopy } = await import("./storedCopy.ts");

interface Shape extends StampedElement {
  type: string;
  text?: string;
  dataUrl?: string;
  sound?: string;
  name?: string;
  scene?: { voice?: { id: string; ms: number } };
}

const SLUG = "sharedsharedsharedshared12";

const shape = (id: string, version = 1, more: Partial<Shape> = {}): Shape => ({
  id,
  type: "rectangle",
  version,
  versionNonce: version * 10,
  updated: version,
  isDeleted: false,
  ...more,
});

/** A picture as the app holds one: a base64 `data:` URL of `bytes` random bytes. */
const picture = (bytes: number): string =>
  `data:image/png;base64,${randomBytes(bytes).toString("base64")}`;

const image = (id: string, dataUrl: string, version = 1): Shape =>
  shape(id, version, { type: "image", dataUrl });

/** A voice as the app holds one: a base64 `data:audio` URL of `bytes` random bytes. */
const voice = (bytes: number): string =>
  `data:audio/webm;base64,${randomBytes(bytes).toString("base64")}`;

/** A frame narrated with take `take`, with or without the take's sound on it. */
const scene = (id: string, take: string, sound: string | undefined, version = 1): Shape =>
  shape(id, version, {
    type: "frame",
    scene: { voice: { id: take, ms: 4200 } },
    ...(sound === undefined ? {} : { sound }),
  });

const secret = () => new Uint8Array(randomBytes(32));

interface Sent {
  method: string;
  path: string;
  headers: Headers;
  body: Buffer;
  keepalive: boolean;
}

/**
 * The store's own handlers over its in-memory database, standing in for the network: every
 * request the copy makes is answered as the Pages Function would answer it, and recorded.
 * `before` runs ahead of each request and may answer it instead, or fail it as a dropped
 * connection does.
 */
function network(db = memoryStore()) {
  const sent: Sent[] = [];
  let now = Date.now();
  let before: ((request: Sent) => Promise<Response | undefined> | Response | undefined) | null =
    null;
  const fetch = async (input: string, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(input, "https://hydrawn.test");
    const body = init.body ? Buffer.from(init.body as Uint8Array) : Buffer.alloc(0);
    const request: Sent = {
      method: init.method ?? "GET",
      path: url.pathname,
      headers: new Headers(init.headers),
      body,
      keepalive: init.keepalive === true,
    };
    sent.push(request);
    const instead = await before?.(request);
    if (instead) return instead;
    return handle(
      new Request(url, {
        method: request.method,
        headers: request.headers,
        body: body.byteLength > 0 ? body : null,
      }),
      db,
      now,
    );
  };
  return {
    db,
    fetch,
    sent,
    intercept: (next: typeof before) => {
      before = next;
    },
    later: (ms: number) => {
      now += ms;
    },
  };
}

const copyOf = (net: ReturnType<typeof network>, raw: Uint8Array) =>
  new StoredCopy<Shape>({ slug: SLUG, secret: raw, fetch: net.fetch });

const ids = (elements: readonly { id: string }[]) => elements.map((element) => element.id).sort();

/**
 * All that a page can still do once its last event handler has returned: promises already
 * settled, and nothing that comes back from another thread or the network.
 */
async function lastMoment(): Promise<void> {
  for (let i = 0; i < 1_000; i++) await null;
}

/** What a rejection was, as the page's `classify` sees it. */
async function failure(promise: Promise<unknown>): Promise<InstanceType<typeof ApiClientError>> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(ApiClientError);
    return error as InstanceType<typeof ApiClientError>;
  }
  throw new Error("expected a rejection");
}

/** The scene as the store holds it, opened with the drawing's secret and still JSON text. */
async function copyText(net: ReturnType<typeof network>, raw: Uint8Array): Promise<string> {
  const read = async (path: string) => net.fetch(`/store/v1/drawings/${SLUG}${path}`);
  const first = await read("");
  const parts = [Buffer.from(await first.arrayBuffer())];
  for (let n = 1; n < Number(first.headers.get("x-parts") ?? 1); n++) {
    parts.push(Buffer.from(await (await read(`/parts/${n}`)).arrayBuffer()));
  }
  const opened = await openBytes(await importRoomKey(raw), new Uint8Array(Buffer.concat(parts)));
  return gunzipSync(opened!).toString();
}

/**
 * A page whose clock goes on with the work a save does and with nothing else: a tenth of a
 * millisecond for each shape written out, and one for every 64 KB encoded and compressed.
 * `breaths` are what it did between one rest and the next.
 */
function slowPage(net: ReturnType<typeof network>, raw: Uint8Array) {
  let clock = 0;
  let rested = 0;
  const breaths: number[] = [];
  const encode = TextEncoder.prototype.encode;
  vi.spyOn(TextEncoder.prototype, "encode").mockImplementation(function (this: TextEncoder, text) {
    const bytes = encode.call(this, text);
    clock += bytes.byteLength / 65_536;
    return bytes;
  });
  /** Frozen, so a save that writes on a shape it was given throws. */
  const costly = (element: Shape): Shape =>
    Object.freeze(
      Object.defineProperty({ ...element }, "toJSON", {
        value(this: Shape) {
          clock += 0.1;
          return { ...this };
        },
      }),
    );
  let onRest: (nth: number) => void = () => undefined;
  const copy = new StoredCopy<Shape>({
    slug: SLUG,
    secret: raw,
    fetch: net.fetch,
    now: () => clock,
    breathe: async () => {
      breaths.push(clock - rested);
      rested = clock;
      onRest(breaths.length);
    },
  });
  return {
    copy,
    costly,
    breaths,
    /** What was done since the last rest, the save being over. */
    last: () => clock - rested,
    onRest: (next: typeof onRest) => {
      onRest = next;
    },
  };
}

describe("StoredCopy", () => {
  it("is nothing for a drawing never saved online", async () => {
    expect(await copyOf(network(), secret()).read()).toBeNull();
  });

  it("is read back whole by anyone else holding the link", async () => {
    const net = network();
    const raw = secret();
    await copyOf(net, raw).save({ elements: [shape("a"), shape("b", 2, { text: "hello" })] });

    const read = await copyOf(net, raw).read();

    expect(read?.elements).toEqual([shape("a"), shape("b", 2, { text: "hello" })]);
    expect(read?.rev).toBe(1);
  });

  it("brings two interleaved writers to the same drawing", async () => {
    // Both read rev 1, then both write: the second write is a 409, read again, merged by
    // the contract's rule, written again. Each keeps the other's edit and the newer stamp.
    const net = network();
    const raw = secret();
    await copyOf(net, raw).save({ elements: [shape("shared", 1)] });
    const ana = copyOf(net, raw);
    const ben = copyOf(net, raw);
    await ana.read();
    await ben.read();

    await ana.save({ elements: [shape("ana"), shape("shared", 2)] });
    await ben.save({ elements: [shape("ben"), shape("shared", 3)] });
    await ana.save({ elements: [shape("ana", 2)] });

    const seen = [await copyOf(net, raw).read(), await ana.read(), await ben.read()];
    for (const read of seen) {
      expect(ids(read!.elements)).toEqual(["ana", "ben", "shared"]);
      expect(read!.elements.find((element) => element.id === "shared")?.version).toBe(3);
      expect(read!.elements.find((element) => element.id === "ana")?.version).toBe(2);
    }
    // The first write, Ana's, Ben's twice and Ana's twice: each of theirs met the other's.
    expect(net.sent.filter((request) => request.method === "PUT")).toHaveLength(6);
  });

  it("sends a picture once, however often its image is saved", async () => {
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    const photo = picture(2000);

    await copy.save({ elements: [image("img", photo, 1)] });
    // Moved, twice: the image changes, its picture does not.
    await copy.save({ elements: [image("img", photo, 2)] });
    await copy.save({ elements: [{ ...image("img", photo, 3), dataUrl: undefined }] });
    // Pasted: another image, the same picture.
    await copy.save({ elements: [image("pasted", photo)] });

    const pictures = net.sent.filter((request) => request.path.includes("/pictures/"));
    expect(pictures.map((request) => request.method)).toEqual(["PUT"]);
    const read = await copyOf(net, raw).read();
    expect(read?.elements).toEqual([image("img", photo, 3), image("pasted", photo)]);
  });

  it("sends a scene's voice once, however often the scene is renamed, and reads it back", async () => {
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    const sound = voice(3000);

    await copy.save({ elements: [scene("s", "t1", sound, 1)] });
    // Renamed, twice: the scene changes, its sound does not.
    await copy.save({ elements: [{ ...scene("s", "t1", sound, 2), name: "Opening" }] });
    await copy.save({ elements: [{ ...scene("s", "t1", undefined, 3), name: "The opening" }] });

    const sounds = net.sent.filter((request) => request.path.includes("/pictures/"));
    expect(
      sounds.map((request) => request.method),
      "the sound crossed once",
    ).toEqual(["PUT"]);
    // The scene itself never carries it: every write of it is small.
    const scenes = net.sent.filter(
      (request) => request.method === "PUT" && !request.path.includes("/pictures/"),
    );
    expect(scenes.length).toBe(3);
    for (const write of scenes) expect(write.body.byteLength).toBeLessThan(1000);

    const read = await copyOf(net, raw).read();
    expect(read?.elements).toEqual([{ ...scene("s", "t1", sound, 3), name: "The opening" }]);
  });

  it("stores a retake as a new sound, and no longer hands out the take before it", async () => {
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    const first = voice(2000);
    const second = voice(2500);
    await copy.save({ elements: [scene("s", "t1", first, 1)] });
    await copy.save({ elements: [scene("s", "t2", second, 2)] });
    expect((await copyOf(net, raw).read())?.elements).toEqual([scene("s", "t2", second, 2)]);

    // A retake whose bytes never reached the copy: the scene comes back naming it, with
    // no sound — never with the first take's.
    await copy.save({ elements: [scene("s", "t3", undefined, 3)] });
    expect((await copyOf(net, raw).read())?.elements).toEqual([scene("s", "t3", undefined, 3)]);
  });

  it("gives a scene whose voice was taken away no sound back", async () => {
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    await copy.save({ elements: [scene("s", "t1", voice(2000), 1)] });
    const silent = shape("s", 2, { type: "frame" });
    await copy.save({ elements: [silent] });
    expect((await copyOf(net, raw).read())?.elements).toEqual([silent]);
    // Another browser, which read the copy while it was narrated, saves a rename of it.
    expect((await copy.read())?.elements).toEqual([silent]);
  });

  it("keeps a board's pictures and voices side by side", async () => {
    const net = network();
    const raw = secret();
    const photo = picture(1500);
    const sound = voice(1500);
    await copyOf(net, raw).save({
      elements: [image("img", photo), scene("s", "t1", sound, 1)],
    });
    const read = await copyOf(net, raw).read();
    expect(read?.elements).toEqual([image("img", photo), scene("s", "t1", sound, 1)]);
  });

  it("takes a picture another browser already sent as stored, and sends it no further", async () => {
    // One picture, the same name from both: the second upload is the store's write-once
    // 409, which means the copy is there.
    const net = network();
    const raw = secret();
    const photo = picture(PART_BYTES + 1000);
    await copyOf(net, raw).save({ elements: [image("mine", photo)] });

    const other = copyOf(net, raw);
    await other.save({ elements: [image("theirs", photo)] });

    const read = await copyOf(net, raw).read();
    expect(read?.elements.map((element) => element.dataUrl)).toEqual([photo, photo]);
  });

  it("sends a picture sealed again under a new upload id, after an attempt that failed", async () => {
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    const photo = picture(2 * PART_BYTES + 5000);
    let parts = 0;
    net.intercept((request) => {
      // The link drops after the first part of the first attempt.
      if (request.path.includes("/uploads/") && ++parts === 2) throw new TypeError("offline");
      return undefined;
    });

    expect((await failure(copy.save({ elements: [image("img", photo)] }))).status).toBe(503);
    net.intercept(null);
    await copy.save({ elements: [image("img", photo)] });

    const uploads = net.sent
      .filter((request) => request.path.includes("/uploads/"))
      .map((request) => /\/uploads\/([^/]+)\//.exec(request.path)?.[1]);
    expect(new Set(uploads).size).toBe(2);
    expect((await copyOf(net, raw).read())?.elements[0]?.dataUrl).toBe(photo);
  });

  it("sends nothing the store could read: no text, no element id, no plain picture name", async () => {
    const net = network();
    const raw = secret();
    const marker = "MARKER_PLAINTEXT_CAT";
    const photo = picture(3000);
    const bytes = Buffer.from(photo.slice(photo.indexOf(",") + 1), "base64");

    await copyOf(net, raw).save({
      elements: [shape("elementidmarker", 1, { text: marker }), image("imageidmarker", photo)],
    });

    const hashes = [
      createHash("sha256").update(bytes).digest("hex"),
      createHash("sha256").update(photo).digest("hex"),
    ];
    for (const request of net.sent) {
      const wire = `${request.path} ${[...request.headers.values()].join(" ")}`;
      for (const plain of [marker, "elementidmarker", "imageidmarker"]) {
        expect(wire).not.toContain(plain);
        expect(request.body.includes(Buffer.from(plain))).toBe(false);
      }
      for (const hash of hashes) expect(wire).not.toContain(hash.slice(0, 16));
      expect(request.body.includes(bytes.subarray(0, 64))).toBe(false);
    }
    // And a picture's name says nothing of the picture without the secret.
    const named = net.sent.find((request) => request.path.includes("/pictures/"))!.path;
    const other = network();
    await copyOf(other, secret()).save({ elements: [image("imageidmarker", photo)] });
    expect(other.sent.find((request) => request.path.includes("/pictures/"))!.path).not.toBe(named);
  });

  it("sends a scene larger than one part staged, then made current by one commit", async () => {
    const net = network();
    const raw = secret();
    // Random text compresses little: the sealed scene is over one part and under two.
    const big = shape("big", 1, { text: randomBytes(1.5 * PART_BYTES).toString("base64") });

    await copyOf(net, raw).save({ elements: [big] });

    const writes = net.sent.filter((request) => request.method !== "GET");
    const route = (path: string) =>
      path.replace(SLUG, ":id").replace(/\/staged\/[a-z0-9]+/, "/staged/:sid");
    expect(writes.map((request) => `${request.method} ${route(request.path)}`)).toEqual([
      "PUT /store/v1/drawings/:id/staged/:sid/parts/0",
      "PUT /store/v1/drawings/:id/staged/:sid/parts/1",
      "POST /store/v1/drawings/:id/staged/:sid",
    ]);
    expect((await copyOf(net, raw).read())?.elements).toEqual([big]);
  });

  it("reads again from the start when a later part belongs to a newer write", async () => {
    const net = network();
    const raw = secret();
    const writer = copyOf(net, raw);
    const text = () => randomBytes(1.5 * PART_BYTES).toString("base64");
    await writer.save({ elements: [shape("big", 1, { text: text() })] });
    const newer = shape("big", 2, { text: text() });
    let interleaved = false;
    net.intercept(async (request) => {
      // Between the reader's part 0 and part 1, the writer replaces the scene.
      if (!interleaved && request.method === "GET" && request.path.endsWith("/parts/1")) {
        interleaved = true;
        net.intercept(null);
        await writer.save({ elements: [newer] });
      }
      return undefined;
    });

    const read = await copyOf(net, raw).read();

    expect(interleaved).toBe(true);
    expect(read?.elements).toEqual([newer]);
    expect(read?.rev).toBe(2);
  });

  /** What the store answered each scene read with, and how many bytes of it. */
  function answers(net: ReturnType<typeof network>) {
    const reads: { path: string; status: number; bytes: number }[] = [];
    return {
      reads,
      fetch: async (input: string, init: RequestInit = {}): Promise<Response> => {
        const answer = await net.fetch(input, init);
        if ((init.method ?? "GET") === "GET") {
          const { byteLength: bytes } = await answer.clone().arrayBuffer();
          reads.push({
            path: new URL(input, "https://x.test").pathname,
            status: answer.status,
            bytes,
          });
        }
        return answer;
      },
    };
  }

  const bigText = () => randomBytes(1.5 * PART_BYTES).toString("base64");

  it("reads no body of a copy that has not moved, and still answers all of it", async () => {
    const net = network();
    const raw = secret();
    const big = shape("big", 1, { text: bigText() });
    await copyOf(net, raw).save({ elements: [big, shape("a")] });
    const { reads, fetch } = answers(net);
    const reader = new StoredCopy<Shape>({ slug: SLUG, secret: raw, fetch });
    const first = await reader.read();
    reads.length = 0;

    const second = await reader.read();

    expect(second).toEqual(first);
    expect(reads.reduce((sum, { bytes }) => sum + bytes, 0)).toBe(0);
    expect(reads.map(({ status }) => status)).toEqual([304]);

    // And the one after somebody else's save is read whole.
    await copyOf(net, raw).save({ elements: [shape("b")] });
    expect(ids((await reader.read())!.elements)).toEqual(["a", "b", "big"]);
  });

  it("takes no body from a store that does not know the question, when its revision is the same", async () => {
    // A site's functions one deploy behind, or a proxy that drops the header: a 200 with
    // the revision this page has. Its body is not read, nor its other parts asked for.
    const net = network();
    const raw = secret();
    await copyOf(net, raw).save({ elements: [shape("big", 1, { text: bigText() })] });
    let cancelled = 0;
    const reader = new StoredCopy<Shape>({
      slug: SLUG,
      secret: raw,
      fetch: async (input, init = {}) => {
        const headers = new Headers(init.headers);
        headers.delete("if-none-match");
        const answer = await net.fetch(input, { ...init, headers });
        const cancel = answer.body?.cancel.bind(answer.body);
        if (answer.body && cancel) {
          answer.body.cancel = async (why) => {
            cancelled += 1;
            await cancel(why);
          };
        }
        return answer;
      },
    });
    const first = await reader.read();
    net.sent.length = 0;

    expect(await reader.read()).toEqual(first);
    expect(net.sent.map(({ path }) => path)).toEqual([`/store/v1/drawings/${SLUG}`]);
    expect(cancelled).toBe(1);
  });

  it("seals a large copy once when somebody else's save landed first", async () => {
    const net = network();
    const raw = secret();
    const ana = copyOf(net, raw);
    await ana.save({ elements: [shape("big", 1, { text: bigText() })] });
    await copyOf(net, raw).save({ elements: [shape("ben")] });
    net.sent.length = 0;

    await ana.save({ elements: [shape("ana")] });

    const writes = net.sent.filter(({ method }) => method !== "GET");
    expect(writes.filter(({ method }) => method === "PUT")).toHaveLength(2);
    const asked = net.sent.findIndex(({ method }) => method === "GET");
    const staged = net.sent.findIndex(({ method }) => method === "PUT");
    expect(asked, "it asked before it staged").toBeLessThan(staged);
    expect(ids((await ana.read())!.elements)).toEqual(["ana", "ben", "big"]);
    expect(ids((await copyOf(net, raw).read())!.elements)).toEqual(["ana", "ben", "big"]);
  });

  it("asks nothing before a small copy's save, nor while the page is leaving", async () => {
    const net = network();
    const small = copyOf(net, secret());
    await small.save({ elements: [shape("a")] });
    net.sent.length = 0;
    await small.save({ elements: [shape("b")] });
    expect(net.sent.map(({ method }) => method)).toEqual(["PUT"]);

    const other = network();
    const big = copyOf(other, secret());
    await big.save({ elements: [shape("big", 1, { text: bigText() })] });
    other.sent.length = 0;
    big.leaving = true;
    await big.save({ elements: [shape("c")] });
    expect(other.sent.filter(({ method }) => method === "GET")).toEqual([]);
  });

  it("writes a large copy back whole when the store let it go a year unwritten", async () => {
    // The question before the save is answered 404. What this page knows of the copy is
    // then all there is of it, and a save of the patch alone would be the whole drawing.
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    await copy.save({ elements: [shape("big", 1, { text: bigText() })] });
    net.later(EXPIRY_MS + 1);

    await copy.save({ elements: [shape("new")] });

    expect(ids((await copyOf(net, raw).read())!.elements)).toEqual(["big", "new"]);
  });

  it("reads again on a conflict at most five times, then gives up for a later retry", async () => {
    const net = network();
    const copy = copyOf(net, secret());
    await copy.save({ elements: [shape("a")] });
    // Someone else's write always lands first.
    net.intercept((request) =>
      request.method === "PUT"
        ? Response.json(
            { error: { code: "conflict", message: "moved on" } },
            { status: 409, headers: { etag: '"1"' } },
          )
        : undefined,
    );

    const refused = await failure(copy.save({ elements: [shape("b")] }));

    expect(refused.status).toBe(503);
    expect(classifyShared(refused)).toBe("retry");
    expect(net.sent.filter((request) => request.method === "PUT")).toHaveLength(1 + 5);
  });

  it("revives a copy a year unwritten that nobody swept: a 404, then a 409, is read again", async () => {
    // The store answers a drawing past its expiry with a 404 at once, but only a write
    // sweeps it: creating it again is a 409 on the old rev (the store review's M2).
    const net = network();
    const raw = secret();
    await copyOf(net, raw).save({ elements: [shape("old")] });
    net.later(EXPIRY_MS + 1);

    const copy = copyOf(net, raw);
    expect(await copy.read()).toBeNull();
    await copy.save({ elements: [shape("new")] });

    expect(ids((await copyOf(net, raw).read())!.elements)).toEqual(["new"]);
  });

  describe("a large board's save", () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    /** Some 1 KB each, as the shapes of a real board are: 3 MB, 48 of the 64 KB. */
    const many = (count = 3_000): Shape[] =>
      Array.from({ length: count }, (_, i) => shape(`s${i}`, 1, { text: `${i} `.repeat(200) }));

    it("does no more between two rests than the page has to spare in a frame", async () => {
      const net = network();
      const raw = secret();
      const { copy, costly, breaths, last } = slowPage(net, raw);

      await copy.save({ elements: many().map(costly) });

      // Four milliseconds, and the block that was being made when they were over.
      expect(Math.max(...breaths, last())).toBeLessThan(16);
      // And not a rest for each block either: 300 ms of shapes alone.
      expect(breaths.length).toBeLessThanOrEqual(90);
      expect((await copyOf(net, raw).read())?.elements).toEqual(many());
    });

    it("rests by the time that went by, whatever a shape takes: a small board never", async () => {
      const { copy, costly, breaths } = slowPage(network(), secret());
      await copy.save({ elements: many(10).map(costly) });
      expect(breaths).toEqual([]);
    });

    it.each(["the page is leaving", "the tab is hidden"])(
      "rests no more once %s, and is written whole",
      async (why) => {
        const net = network();
        const raw = secret();
        const { copy, costly, breaths, onRest } = slowPage(net, raw);
        onRest((nth) => {
          if (nth !== 3) return;
          if (why === "the page is leaving") copy.leaving = true;
          else vi.stubGlobal("document", { hidden: true });
        });

        await copy.save({ elements: many().map(costly) });

        expect(breaths).toHaveLength(3);
        expect((await copyOf(net, raw).read())?.elements).toEqual(many());
      },
    );

    it("never rests in a tab that was hidden before it began", async () => {
      vi.stubGlobal("document", { hidden: true });
      const { copy, costly, breaths } = slowPage(network(), secret());
      await copy.save({ elements: many().map(costly) });
      expect(breaths).toEqual([]);
    });
  });

  it.each<[string, Shape[]]>([
    ["no shape at all", []],
    ["one shape", [shape("a")]],
    ["a shape larger than a block", [shape("a"), shape("b", 1, { text: "b".repeat(300_000) })]],
    ["tombstones", [shape("a", 2, { isDeleted: true }), shape("b"), shape("c", 1)]],
    [
      "what JSON escapes, and characters of four bytes, across blocks",
      Array.from({ length: 400 }, (_, i) =>
        shape(`s${i}`, 1, { text: `"],"pictures":{}}\n\u2028\ud800 ${"\u{1f58d}é[".repeat(i)}` }),
      ),
    ],
    ["pictures and sounds", [image("i", picture(50)), shape("a"), scene("f", "take1", voice(50))]],
  ])("writes %s as the JSON of the whole, byte for byte", async (_, elements) => {
    const net = network();
    const raw = secret();
    await copyOf(net, raw).save({ elements });

    const text = await copyText(net, raw);
    const { pictures, sounds } = JSON.parse(text) as { pictures: object; sounds?: object };
    const bare = elements.map(({ dataUrl: _picture, sound: _sound, ...rest }) => rest);
    expect(text).toBe(
      JSON.stringify({
        type: "hydrawn-copy",
        version: 1,
        elements: bare,
        pictures,
        ...(sounds ? { sounds } : {}),
      }),
    );
    expect(Object.keys(pictures)).toEqual(elements.some(({ dataUrl }) => dataUrl) ? ["i"] : []);
    expect(Object.keys(sounds ?? {})).toEqual(elements.some(({ sound }) => sound) ? ["f"] : []);
  });

  it("says a drawing too large for its online copy is too large, as the Docker build does", async () => {
    const net = network();
    const copy = copyOf(net, secret());
    const photos = [1, 2, 3].map((n) => image(`p${n}`, picture(4 * 1024 * 1024 - 100)));

    const refused = await failure(copy.save({ elements: photos }));

    expect(refused.status).toBe(413);
    expect(classifyShared(refused)).toBe("too-large");
  });

  it("says a scene over the store's most parts is too large, without sending it", async () => {
    const net = network();
    const huge = shape("huge", 1, { text: randomBytes(11 * PART_BYTES).toString("base64") });

    const refused = await failure(copyOf(net, secret()).save({ elements: [huge] }));

    expect(refused.status).toBe(413);
    expect(net.sent.filter((request) => request.method !== "GET")).toEqual([]);
  });

  it("says a link that cannot write this drawing cannot, and does not retry it", async () => {
    const net = network();
    await copyOf(net, secret()).save({ elements: [shape("a")] });
    // The same drawing, another secret: its token is not the one the first write proved.
    const stranger = copyOf(net, secret());
    net.intercept((request) =>
      // It cannot read the copy either; let it think there is none, to reach the write.
      request.method === "GET" ? new Response(null, { status: 404 }) : undefined,
    );

    const refused = await failure(stranger.save({ elements: [shape("b")] }));

    expect(refused.status).toBe(403);
    expect(classifyShared(refused)).toBe("refused");
  });

  it("says the copy is unavailable when the store is down or the network is", async () => {
    const net = network();
    const copy = copyOf(net, secret());
    net.intercept(() =>
      Response.json({ error: { code: "store_unavailable", message: "spent" } }, { status: 503 }),
    );
    const down = await failure(copy.save({ elements: [shape("a")] }));
    net.intercept(() => {
      throw new TypeError("Failed to fetch");
    });
    const offline = await failure(copy.save({ elements: [shape("a")] }));
    const unreadable = await failure(copy.read());

    for (const error of [down, offline, unreadable]) {
      expect(error.status).toBe(503);
      expect(classifyShared(error)).toBe("retry");
    }
  });

  it("asks for keepalive while the page is leaving, for a request of 64 KB or less only", async () => {
    const net = network();
    const copy = copyOf(net, secret());
    copy.leaving = true;

    await copy.save({ elements: [shape("small")] });
    await copy.save({ elements: [image("img", picture(100 * 1024))] });

    const writes = net.sent.filter((request) => request.method === "PUT");
    expect(
      writes.map((request) => [request.body.byteLength <= 64 * 1024, request.keepalive]),
    ).toEqual([
      [true, true],
      [false, false],
      [true, true],
    ]);
    copy.leaving = false;
    await copy.save({ elements: [shape("small", 2)] });
    expect(net.sent.at(-1)?.keepalive).toBe(false);
  });

  // The browser's compressor and cipher answer from another thread, and a page that is
  // reloaded can be gone before they do: the write was then never made.
  it.each([
    { who: "who saved the copy before", first: "save" },
    { who: "who has only read it", first: "read" },
  ] as const)("is sent before a leaving page is gone, by someone $who", async ({ first }) => {
    const net = network();
    const raw = secret();
    await copyOf(net, raw).save({ elements: [shape("a")] });
    const copy = copyOf(net, raw);
    if (first === "read") await copy.read();
    else await copy.save({ elements: [shape("a", 2)] });
    const before = net.sent.length;

    copy.leaving = true;
    const saving = copy.save({ elements: [shape("b")] });
    await lastMoment();

    expect(net.sent.slice(before).map(({ method, keepalive }) => [method, keepalive])).toEqual([
      ["PUT", true],
    ]);
    await saving;
    expect(ids((await copyOf(net, raw).read())?.elements ?? [])).toEqual(["a", "b"]);
  });

  // As it is while it fits the 64 KB a leaving page may send, and compressed from there on.
  it.each([
    { json: 65_485, body: 65_536 },
    { json: 65_486, body: undefined },
  ])("leaves a page with $json bytes of drawing in one request", async ({ json, body }) => {
    const net = network();
    const raw = secret();
    const copy = copyOf(net, raw);
    copy.leaving = true;
    const drawing = (text: string) => [shape("a", 1, { text })];
    const around = { type: "hydrawn-copy", version: 1, elements: drawing(""), pictures: {} };
    const elements = drawing("x".repeat(json - JSON.stringify(around).length));

    await copy.save({ elements });

    const write = net.sent.at(-1);
    if (body === undefined) expect(write?.body.byteLength).toBeLessThan(1_000);
    else expect(write?.body.byteLength).toBe(body);
    expect([write?.method, write?.keepalive]).toEqual(["PUT", true]);
    expect((await copyOf(net, raw).read())?.elements).toEqual(elements);
  });
});
