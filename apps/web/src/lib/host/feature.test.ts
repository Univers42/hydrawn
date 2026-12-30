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

  // Each such copy is the whole parser again, evaluated and kept for the life of the page.
  it("is asked for under another address no more once a copy came under other names", async () => {
    const again = vi.fn(() => Promise.resolve({ bB: host }));
    const load = vi.fn(nowhere as () => Promise<typeof host>);
    const ask = feature(load, "startAiHost", again);
    for (let press = 0; press < 3; press += 1) await expect(ask()).rejects.toThrow(CHROMIUM);
    expect(again).toHaveBeenCalledTimes(1);
    expect(load, "its own address is, each time").toHaveBeenCalledTimes(3);
  });
});

describe("what is said of a feature that did not come", () => {
  const answers = (type: string, status = 200) =>
    vi.fn((_address: string, _how: object) =>
      Promise.resolve({ status, headers: { get: () => type } }),
    );
  const world = (language: string, fetch = answers("text/html; charset=utf-8")) => ({
    navigator: { onLine: true, language },
    location: { href: "https://example.test/boards/abc" },
    fetch,
  });
  const COULD_NOT = "This part could not load. Reload the page to use it.";

  it("is that there is a new version where the file is gone, in the browser's language", async () => {
    for (const said of [CHROMIUM, SAFARI, FIREFOX]) {
      const site = world("en-GB");
      expect(await troubleWith(missed(said), true, site)).toEqual({
        said: "A new version of the app is out. Reload the page to use this.",
        missed: true,
        reload: "Reload",
      });
      expect(site.fetch.mock.calls, "the file itself is what is asked for").toEqual([
        [AT, expect.objectContaining({ method: "HEAD" })],
      ]);
    }
    // A host that has no page to give in a file's place.
    expect(
      (await troubleWith(missed(), true, world("en", answers("text/plain", 404)))).said,
    ).toContain("A new version");
    expect(await troubleWith(missed(), true, world("fr-FR"))).toEqual({
      said: "Une nouvelle version de l'application est sortie. Rechargez la page pour utiliser cette fonction.",
      missed: true,
      reload: "Recharger",
    });
  });

  // Chromium keeps a miss as long as the page lives, one made by a network that dropped too.
  it("is nothing of a new version where the file is there: that a reload is needed, and no more", async () => {
    const there = answers("text/javascript");
    expect(await troubleWith(missed(), true, world("en", there))).toEqual({
      said: COULD_NOT,
      missed: true,
      reload: "Reload",
    });
    expect((await troubleWith(missed(), true, world("fr", there))).said).toBe(
      "Cette partie n'a pas pu se charger. Rechargez la page pour l'utiliser.",
    );
    // Safari's other sentence, which names no file: the site is asked for its page.
    const site = world("en");
    expect((await troubleWith(missed("Importing a module script failed."), true, site)).said).toBe(
      COULD_NOT,
    );
    expect(site.fetch.mock.calls[0]![0]).toBe(site.location.href);
  });

  // A board in somebody else's page (`mountBoard`): the page is theirs to load again, with
  // what else is on it, and the app that has a new version is not one they know.
  it("offers no reload, and speaks of no app, in a page that is not ours", async () => {
    expect(await troubleWith(missed(), false, world("en"))).toEqual({
      said: COULD_NOT,
      missed: true,
      reload: null,
    });
  });

  it("is the error's own words for anything else, and no button", async () => {
    expect(await troubleWith(new Error("Parse error on line 2"), true, world("fr"))).toEqual({
      said: "Parse error on line 2",
      missed: false,
      reload: null,
    });
    expect(await troubleWith("no", true, world("en"))).toEqual({
      said: "no",
      missed: false,
      reload: null,
    });
  });

  // The browsers have one sentence for a file that is gone and for a network that is.
  it("is its own words too while the site does not answer", async () => {
    const own = { said: CHROMIUM, missed: false, reload: null };
    const dead = world(
      "en",
      vi.fn(() => Promise.reject(new TypeError("Load failed"))),
    );
    expect(await troubleWith(missed(), true, dead)).toEqual(own);
    const offline = { ...world("en"), navigator: { onLine: false, language: "en" } };
    expect(await troubleWith(missed(), true, offline)).toEqual(own);
  });
});
