import { describe, expect, it, vi } from "vitest";
import { feature, troubleWith } from "./feature.ts";

const AT = "https://example.test/_app/immutable/chunks/hR.js";
const CHROMIUM = `Failed to fetch dynamically imported module: ${AT}`;
const SAFARI = `'text/html' is not a valid JavaScript MIME type for module script '${AT}'.`;
const FIREFOX = `error loading dynamically imported module: ${AT}`;
const missed = (said = CHROMIUM) => new TypeError(said);
const host = { startAiHost: () => "started" };
const nowhere = () => Promise.reject(missed());

describe("a feature fetched when it is asked for", () => {
  it("is fetched once, for everybody who asks meanwhile and after", async () => {
    const load = vi.fn(() => Promise.resolve(host));
    const ask = feature(load, "startAiHost", nowhere);
    expect(await Promise.all([ask(), ask()])).toEqual([host, host]);
    expect(await ask()).toBe(host);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("is asked for again after a failure, whatever the failure", async () => {
    for (const error of [missed(SAFARI), missed(FIREFOX), new Error("broken")]) {
      const load = vi.fn(() => Promise.resolve(host)).mockRejectedValueOnce(error);
      const ask = feature(load, "startAiHost", nowhere);
      await expect(ask()).rejects.toBe(error);
      expect(await ask()).toBe(host);
      expect(load).toHaveBeenCalledTimes(2);
    }
  });

  // Chromium answers a second import() of an address with the miss it kept of the first, and
  // so does WebKit for a file that was fetched ahead, as the built app's are.
  it("is asked for under another address where the browser keeps the miss of the first", async () => {
    for (const said of [CHROMIUM, SAFARI]) {
      let there = false;
      const addresses: string[] = [];
      const ask = feature(
        (): Promise<typeof host> => Promise.reject(missed(said)),
        "startAiHost",
        (address) => {
          addresses.push(address);
          return there ? Promise.resolve(host) : Promise.reject(missed("another"));
        },
      );
      await expect(ask(), "the first miss is the one thrown").rejects.toThrow(said);
      there = true;
      expect(await ask()).toBe(host);
      expect(new Set(addresses).size, "an address is no use twice").toBe(2);
      for (const address of addresses) expect(address).toMatch(/^https:.*\/hR\.js\?again=\d+$/);
    }
  });

  it("keeps what an address already asks for", async () => {
    const again = vi.fn((_address: string) => Promise.resolve(host));
    await feature(() => Promise.reject(missed(`${CHROMIUM}?v=1f`)), "startAiHost", again)();
    expect(again.mock.calls[0]![0]).toMatch(/hR\.js\?v=1f&again=\d+$/);
  });

  // A bundler gives a shared chunk's exports names of its own, and the import() it compiled
  // knows them where an address does not.
  it("is not taken from a file that has it under another name", async () => {
    const ask = feature(nowhere as () => Promise<typeof host>, "startAiHost", () =>
      Promise.resolve({ bB: host }),
    );
    await expect(ask()).rejects.toThrow(CHROMIUM);
  });
});

describe("what is said of a feature that did not come", () => {
  const world = (language: string, fetch = () => Promise.resolve({})) => ({
    navigator: { onLine: true, language },
    location: { href: "https://example.test/boards/abc" },
    fetch,
  });

  it("is that there is a new version, with a button to load it, in the browser's language", async () => {
    for (const said of [CHROMIUM, SAFARI, FIREFOX]) {
      expect(await troubleWith(missed(said), world("en-GB"))).toEqual({
        said: "A new version of the app is out. Reload the page to use this.",
        reload: "Reload",
      });
    }
    expect(await troubleWith(missed(), world("fr-FR"))).toEqual({
      said: "Une nouvelle version de l'application est sortie. Rechargez la page pour utiliser cette fonction.",
      reload: "Recharger",
    });
  });

  it("is the error's own words for anything else, and no button", async () => {
    expect(await troubleWith(new Error("Parse error on line 2"), world("fr"))).toEqual({
      said: "Parse error on line 2",
      reload: null,
    });
    expect(await troubleWith("no", world("en"))).toEqual({ said: "no", reload: null });
  });

  // The browsers have one sentence for a file that is gone and for a network that is.
  it("is nothing of a new version while the site does not answer", async () => {
    const dead = world("en", () => Promise.reject(new TypeError("Load failed")));
    expect(await troubleWith(missed(), dead)).toEqual({ said: CHROMIUM, reload: null });
    const offline = { ...world("en"), navigator: { onLine: false, language: "en" } };
    expect(await troubleWith(missed(), offline)).toEqual({ said: CHROMIUM, reload: null });
  });
});
