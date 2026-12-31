import { describe, expect, it } from "vitest";
import { toBase64Url } from "@hydrawn/ai-link/transport";
import { channelId, codeLink, newKeys, pairKey, readCode } from "./remoteCode.ts";

const ORIGIN = "https://hydrawn-app.pages.dev";
const hashOf = (link: string): string => new URL(link).hash;

describe("the code", () => {
  it("is a link that comes back as the key it was made from", async () => {
    const { point } = await newKeys();
    const link = codeLink(ORIGIN, point);
    expect(link).toHaveLength(125);
    expect(readCode(hashOf(link))).toBe(point);
  });

  it("names no relay, and holds nothing but the public key", async () => {
    const { point } = await newKeys();
    const url = new URL(codeLink(ORIGIN, point));
    expect(url.search).toBe("");
    expect(url.pathname).toBe("/remote");
    expect(url.hash).toBe(`#k=${point}`);
  });

  it("is refused when it is missing, cut, too long, or spelled another way", async () => {
    const { point } = await newKeys();
    for (const hash of ["", "#", "#k=", `#k=${point.slice(0, -1)}`, `#k=${point}A`]) {
      expect(readCode(hash), hash).toBeNull();
    }
    expect(readCode(`#k=${point}&x=1`)).toBeNull();
    // The last character carries two bits that mean nothing: one key, one spelling.
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = alphabet.indexOf(point.at(-1)!);
    expect(readCode(`#k=${point.slice(0, -1)}${alphabet[last + 1]}`)).toBeNull();
  });
});

describe("the key of a pair", () => {
  it("is the same from both ends, and another phone's is another", async () => {
    const [screen, phone, other] = await Promise.all([newKeys(), newKeys(), newKeys()]);
    const ends = { screen: screen.point, phone: phone.point };
    const atScreen = await pairKey(screen.privateKey, phone.point, ends);
    const atPhone = await pairKey(phone.privateKey, screen.point, ends);
    expect(atPhone).toEqual(atScreen);
    expect(atScreen).toHaveLength(32);

    // Another phone with the same code, even naming the first one's ends.
    expect(await pairKey(other.privateKey, screen.point, ends)).not.toEqual(atScreen);
    const its = { screen: screen.point, phone: other.point };
    expect(await pairKey(other.privateKey, screen.point, its)).not.toEqual(atScreen);
  });

  it("refuses 64 bytes that are no point of the curve", async () => {
    const mine = await newKeys();
    const bad = toBase64Url(new Uint8Array(64).fill(4));
    await expect(
      pairKey(mine.privateKey, bad, { screen: mine.point, phone: bad }),
    ).rejects.toThrow();
  });

  it("the channel is worked out of the code, and another code's is another", async () => {
    const [a, b] = await Promise.all([newKeys(), newKeys()]);
    expect(await channelId(a.point)).toHaveLength(16);
    expect(await channelId(a.point)).toEqual(await channelId(a.point));
    expect(await channelId(a.point)).not.toEqual(await channelId(b.point));
  });
});
