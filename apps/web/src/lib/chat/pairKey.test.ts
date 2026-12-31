import { createDecipheriv, createECDH, hkdfSync } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { base64UrlToBytes, bytesToBase64Url } from "../realtime/roomCrypto.ts";
import {
  cleanPrivateBody,
  cleanPublicKey,
  makePageKeys,
  pairCode,
  pairKeyWith,
  type PageKeys,
  type Room,
} from "./pairKey.ts";

/** What seals a private message, checked against Node's own crypto and by its attackers. */

const room: Room = { slug: "board-1", secret: new Uint8Array(32).fill(7) };
const text = new TextEncoder();
const hex = (value: string): Buffer => Buffer.from(value, "hex");
const publicOf = (x: string, y: string): string =>
  bytesToBase64Url(Buffer.concat([Buffer.of(4), hex(x), hex(y)]));

async function page(id: string): Promise<{ id: string; keys: PageKeys }> {
  const keys = await makePageKeys();
  if (!keys) throw new Error("this machine has no WebCrypto");
  return { id, keys };
}

async function pair(
  me: { id: string; keys: PageKeys },
  peer: { id: string; keys: PageKeys },
  where = room,
) {
  const key = await pairKeyWith(me, { id: peer.id, publicKey: peer.keys.publicKey }, where);
  if (!key) throw new Error("no pair key");
  return key;
}

/**
 * NIST CAVP, "ECC CDH Primitive", P-256, COUNT = 0: `d`/`Q` are the party under test, `V`
 * the other one, `Z` what the two share.
 */
const V = publicOf(
  "700c48f77f56584c5cc632ca65640db91b6bacce3a4df6b42ce7cc838833d287",
  "db71e509e3fd9b060ddb20ba5c51dcc5948d46fbf640dfe0441782cab85fa4ac",
);
const D = "7d7dc5f71eb29ddaf80d6214632eeae03d9058af1fb6d22ed80badb62bc1a534";
const Q = publicOf(
  "ead218590119e8876b29146ff89ca61770c4edbbf97d38ce385ed281d8a6b230",
  "28af61281fd35e2fa7002523acc85a429cb06ee6648325389f59edfce1405141",
);
const Z = "46fc62106420ff012e54a434fbdd2d25ccc5852060561e68040dd7778997bd7b";

async function vectorPage(): Promise<PageKeys> {
  const point = base64UrlToBytes(Q);
  const privateKey = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      d: bytesToBase64Url(hex(D)),
      x: bytesToBase64Url(point.slice(1, 33)),
      y: bytesToBase64Url(point.slice(33)),
    },
    { name: "ECDH", namedCurve: "P-256" },
    false,
    ["deriveBits"],
  );
  return { subtle: crypto.subtle, privateKey, publicKey: Q };
}

describe("the key two pages share", () => {
  it("is HKDF of the published ECDH secret, bound to both pages and the room", async () => {
    // The vector itself, by the other implementation.
    const node = createECDH("prime256v1");
    node.setPrivateKey(hex(D));
    expect(node.computeSecret(base64UrlToBytes(V)).toString("hex")).toBe(Z);

    const key = await pairKeyWith(
      { id: "user_ann", keys: await vectorPage() },
      { id: "user_bea", publicKey: V },
      room,
    );
    const body = await key!.seal("The budget is 300.");

    // V sorts before Q, so Bea is the first of the two and Ann the second (side 1).
    expect(V < Q).toBe(true);
    const info = JSON.stringify([
      "hydrawn-chat-pair-v1",
      "board-1",
      ["user_bea", V],
      ["user_ann", Q],
    ]);
    const derived = Buffer.from(hkdfSync("sha256", hex(Z), room.secret, text.encode(info), 32));
    const nonce = hex("010000000000000000000000");
    const sealed = Buffer.from(base64UrlToBytes(body.ct));
    const decipher = createDecipheriv("aes-256-gcm", derived, nonce);
    decipher.setAAD(text.encode(JSON.stringify(["hydrawn-chat-pair-v1", "user_ann", "user_bea"])));
    decipher.setAuthTag(sealed.subarray(-16));
    const opened = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
    expect(opened.toString()).toBe("The budget is 300.");
    expect(body).toMatchObject({ v: 1, to: "user_bea", n: 0 });
  });

  it("opens on the other side, both ways", async () => {
    const [ann, bea] = [await page("user_ann"), await page("user_bea")];
    const [hers, theirs] = [await pair(ann, bea), await pair(bea, ann)];
    expect(await theirs.open(await hers.seal("Hello"))).toBe("Hello");
    expect(await hers.open(await theirs.seal("Hé 👋"))).toBe("Hé 👋");
  });

  it("is of this room: the same two pages in another room, or another secret, share another", async () => {
    const [ann, bea] = [await page("user_ann"), await page("user_bea")];
    const body = await (await pair(ann, bea)).seal("Hello");
    expect(await (await pair(bea, ann, { ...room, slug: "board-2" })).open(body)).toBeNull();
    const secret = new Uint8Array(32).fill(8);
    expect(await (await pair(bea, ann, { ...room, secret })).open(body)).toBeNull();
  });

  it("is not shared by two ids that announce one public key", async () => {
    // Cam repeats Bea's public key as her own. Were the ids not in the key, Ann's two
    // conversations would be one key counted twice from zero: one nonce, two messages.
    const [ann, bea] = [await page("user_ann"), await page("user_bea")];
    const toBea = await pair(ann, bea);
    const toCam = await pair(ann, { id: "user_cam", keys: bea.keys });
    const [one, two] = [await toBea.seal("Same words"), await toCam.seal("Same words")];
    expect(one.n).toBe(two.n);
    expect(one.ct).not.toBe(two.ct);
    // And not because the ids are authenticated beside it: the ciphertext itself differs.
    expect(one.ct.slice(0, 13)).not.toBe(two.ct.slice(0, 13));
  });

  it("cannot be opened by a third member, who holds the room's secret and all that was sent", async () => {
    const [ann, bea, cam] = [
      await page("user_ann"),
      await page("user_bea"),
      await page("user_cam"),
    ];
    const body = await (await pair(ann, bea)).seal("Only for Bea");
    // Her own key with each of the two, under her id and under theirs.
    expect(await (await pair(cam, ann)).open(body)).toBeNull();
    expect(await (await pair({ ...cam, id: "user_bea" }, ann)).open(body)).toBeNull();
    expect(await (await pair({ ...cam, id: "user_ann" }, bea)).open(body)).toBeNull();
    expect(JSON.stringify(body)).not.toContain("Only for Bea");
  });

  it("refuses its own key handed back, a point off the curve, and an id that is not one", async () => {
    const ann = await page("user_ann");
    const bea = await page("user_bea");
    const off = base64UrlToBytes(bea.keys.publicKey);
    off[64]! ^= 1;
    const tries = [
      { id: "user_bea", publicKey: ann.keys.publicKey },
      { id: "user_bea", publicKey: bytesToBase64Url(off) },
      { id: 'user"]', publicKey: bea.keys.publicKey },
      { id: "user_ann", publicKey: bea.keys.publicKey },
    ];
    for (const peer of tries) expect(await pairKeyWith(ann, peer, room)).toBeNull();
  });
});

describe("a private message on its way", () => {
  it("never uses a nonce twice under one key, whichever of the two is writing", async () => {
    const encrypt = vi.spyOn(crypto.subtle, "encrypt");
    try {
      const [ann, bea] = [await page("user_ann"), await page("user_bea")];
      const [hers, theirs] = [await pair(ann, bea), await pair(bea, ann)];
      // Not awaited one by one: the count is taken before the sealing, not after it.
      await Promise.all(
        Array.from({ length: 200 }, (_, i) => (i % 2 ? hers : theirs).seal(`message ${i}`)),
      );
      const nonces = encrypt.mock.calls.map(([how]) =>
        Buffer.from((how as AesGcmParams).iv as ArrayBuffer).toString("hex"),
      );
      expect(nonces).toHaveLength(200);
      expect(new Set(nonces).size).toBe(200);
      expect(nonces.every((nonce) => nonce.length === 24)).toBe(true);
    } finally {
      encrypt.mockRestore();
    }
  });

  it("is dropped when a byte of it changed, and the conversation carries on", async () => {
    const [ann, bea] = [await page("user_ann"), await page("user_bea")];
    const [hers, theirs] = [await pair(ann, bea), await pair(bea, ann)];
    const body = await hers.seal("Pay 300");
    const bytes = base64UrlToBytes(body.ct);
    for (const at of [0, bytes.length - 1]) {
      const changed = bytes.slice();
      changed[at]! ^= 1;
      expect(await theirs.open({ ...body, ct: bytesToBase64Url(changed) })).toBeNull();
    }
    expect(await theirs.open({ ...body, n: body.n + 1 })).toBeNull();
    // The attempts cost the true one nothing.
    expect(await theirs.open(body)).toBe("Pay 300");
    expect(await theirs.open(await hers.seal("Next"))).toBe("Next");
  });

  it("is taken once, in whatever order it comes, and never back from where it went", async () => {
    const [ann, bea] = [await page("user_ann"), await page("user_bea")];
    const [hers, theirs] = [await pair(ann, bea), await pair(bea, ann)];
    const [one, two] = [await hers.seal("One"), await hers.seal("Two")];
    expect(await theirs.open(two)).toBe("Two");
    expect(await theirs.open(one)).toBe("One");
    expect(await theirs.open(one), "said again by someone who kept it").toBeNull();
    const twice = await hers.seal("Three");
    const both = await Promise.all([theirs.open(twice), theirs.open(twice)]);
    expect(both.filter((said) => said !== null)).toEqual(["Three"]);
    expect(await hers.open(await hers.seal("Mine")), "handed back as Bea's").toBeNull();
  });
});

it("cannot be read out of the page, once made", async () => {
  const ann = await page("a");
  const made: CryptoKey[] = [];
  const subtle = new Proxy(ann.keys.subtle, {
    get: (real, name) => {
      const own = (real[name as keyof SubtleCrypto] as (...args: unknown[]) => unknown).bind(real);
      if (name !== "deriveKey") return own;
      return async (...args: unknown[]) => {
        const key = (await own(...args)) as CryptoKey;
        made.push(key);
        return key;
      };
    },
  });
  await pair({ ...ann, keys: { ...ann.keys, subtle } }, await page("b"));
  expect(made).toHaveLength(1);
  expect(made[0]!.extractable).toBe(false);
  await expect(crypto.subtle.exportKey("raw", made[0]!)).rejects.toThrow();
});

describe("a page's own keys", () => {
  it("cannot be read out of the page, and are new for each", async () => {
    const [one, two] = [await page("a"), await page("b")];
    expect(one.keys.privateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("pkcs8", one.keys.privateKey)).rejects.toThrow();
    expect(one.keys.publicKey).not.toBe(two.keys.publicKey);
    expect(cleanPublicKey(one.keys.publicKey)).toBe(one.keys.publicKey);
  });

  it("are none where the browser offers no WebCrypto, or fails at it", async () => {
    expect(await makePageKeys(null)).toBeNull();
    const failing = { generateKey: () => Promise.reject(new Error("no")) };
    expect(await makePageKeys(failing as unknown as SubtleCrypto)).toBeNull();
  });
});

describe("what a peer sends", () => {
  it("is a public key only when it is an uncompressed point, in its one spelling", () => {
    expect(cleanPublicKey(Q)).toBe(Q);
    for (const junk of [undefined, null, 4, {}, "", "A", "A".repeat(87), `${Q}A`, `${Q}=`, "é"]) {
      expect(cleanPublicKey(junk), String(junk)).toBeNull();
    }
    // The last character holds four bits of padding: two spellings of one key would be two
    // keys to whoever compares them as text.
    const last = Q.slice(-1);
    const other = String.fromCharCode(last.charCodeAt(0) + 1);
    expect(cleanPublicKey(Q.slice(0, -1) + other)).toBe(Q);
  });

  it("is a private message only when every part of it is what it should be", () => {
    const good = { v: 1, to: "user_bea", n: 0, ct: "AAAA" };
    expect(cleanPrivateBody({ ...good, more: "dropped" })).toEqual(good);
    const junk = [
      null,
      "text",
      [],
      { ...good, v: 2 },
      { ...good, to: 3 },
      { ...good, to: "" },
      { ...good, n: -1 },
      { ...good, n: 1.5 },
      { ...good, n: 2 ** 53 },
      { ...good, n: "0" },
      { ...good, ct: "" },
      { ...good, ct: "not base64!" },
      { ...good, ct: "A".repeat(70_000) },
    ];
    for (const raw of junk)
      expect(cleanPrivateBody(raw), JSON.stringify(raw)?.slice(0, 60)).toBeNull();
  });
});

describe("the code two people compare", () => {
  it("is the same on both sides, six groups of four digits, and another for another key", async () => {
    const [ann, bea, eve] = [await page("a"), await page("b"), await page("c")];
    const code = await pairCode(ann.keys, bea.keys.publicKey);
    expect(code).toMatch(/^\d{4}( \d{4}){5}$/);
    expect(await pairCode(bea.keys, ann.keys.publicKey)).toBe(code);
    // Eve in the middle has a key with each of them: neither reads the code of the other.
    expect(await pairCode(ann.keys, eve.keys.publicKey)).not.toBe(code);
    expect(await pairCode(ann.keys, eve.keys.publicKey)).not.toBe(
      await pairCode(bea.keys, eve.keys.publicKey),
    );
  });

  it("does not change from one build to the next, or two people would read two codes", async () => {
    // Worked out by Node's pbkdf2Sync over the same two keys.
    expect(await pairCode(await vectorPage(), V)).toBe("9884 1477 2628 6878 4966 9134");
  });
});
