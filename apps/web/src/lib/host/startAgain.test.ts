import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import {
  MISSING_FILE,
  isMissingFile,
  reloadAfresh,
  reloadIfAnswered,
  saidOf,
  siteAnswers,
  startAgainIfMissing,
} from "./startAgain.ts";

/** What each browser throws when it is handed a page where it asked for a module. */
const SAID = {
  safari:
    "'text/html' is not a valid JavaScript MIME type for module script 'https://example.test/_app/immutable/nodes/0.AQBW9PpW.js'.",
  safariOffline: "Importing a module script failed.",
  chromium:
    "Failed to fetch dynamically imported module: https://example.test/_app/immutable/nodes/2.Dx1.js",
  firefox:
    "error loading dynamically imported module: https://example.test/_app/immutable/nodes/2.Dx1.js",
  // Vite's, for the stylesheet of a page it fetches ahead of the page's module.
  stylesheet: "Unable to preload CSS for /_app/immutable/assets/5.B1x.css",
};

const ARRIVING = "A new version is arriving. One moment…";
const missing = (going = false, status = 500) => ({
  error: new TypeError(SAID.safari),
  status,
  going,
});

describe("a file of the app that is not there yet", () => {
  it("is known in every browser's own words", () => {
    for (const [browser, message] of Object.entries(SAID)) {
      expect(isMissingFile(new TypeError(message)), browser).toBe(true);
      expect(isMissingFile(message), `${browser}, as a string`).toBe(true);
    }
  });

  it("is not what a page of ours throws, nor nothing at all", () => {
    for (const other of [
      new Error("Not Found"),
      new Error("already mutably borrowed"),
      new TypeError("undefined is not an object (evaluating 'a.b')"),
      undefined,
      null,
      { message: SAID.chromium },
    ]) {
      expect(isMissingFile(other)).toBe(false);
    }
  });

  // "module" alone matched all three, and each was looked for six times as a new version.
  it("is not an address with the word in it, nor a fault of ours in a file that is there", () => {
    for (const other of [
      // SvelteKit's, for an address that is no page of the app.
      "Not found: /modules/42",
      // Firefox and Chromium, for a file that imports a name its chunk does not export.
      "The requested module 'https://example.test/_app/immutable/chunks/Ds.js' doesn't provide an export named: 'nope'",
      "The requested module '../chunks/Ds.js' does not provide an export named 'nope'",
    ]) {
      expect(isMissingFile(new Error(other)), other).toBe(false);
    }
  });

  it("is read by the page's own lines in the same words", () => {
    const page = readFileSync(new URL("../../app.html", import.meta.url), "utf8");
    expect(page).toContain(`/${MISSING_FILE.source}/${MISSING_FILE.flags}`);
  });
});

describe("looking for it again", () => {
  it("is asked of the page for a missing file, and only for that", async () => {
    const world = { hydrawnStartAgain: vi.fn(() => ARRIVING) };
    expect(
      await startAgainIfMissing({ error: new Error("broken"), status: 500, going: true }, world),
    ).toBeNull();
    expect(world.hydrawnStartAgain).not.toHaveBeenCalled();
    expect(await startAgainIfMissing(missing(), world)).toBe(ARRIVING);
    expect(world.hydrawnStartAgain).toHaveBeenCalledTimes(1);
  });

  // A link the pointer rests on is fetched ahead: only a page nobody is looking at yet, or
  // one that was asked for, is worth a reload.
  it("says whether the page was asked to go anywhere, which the page decides on", async () => {
    const world = { hydrawnStartAgain: vi.fn((anyway: boolean) => (anyway ? ARRIVING : "")) };
    expect(await startAgainIfMissing(missing(false), world)).toBeNull();
    expect(world.hydrawnStartAgain).toHaveBeenLastCalledWith(false);
    expect(await startAgainIfMissing(missing(true), world)).toBe(ARRIVING);
    expect(world.hydrawnStartAgain).toHaveBeenLastCalledWith(true);
  });

  it("is not asked for an address that is no page, whatever the error says", async () => {
    const world = { hydrawnStartAgain: vi.fn(() => ARRIVING) };
    expect(await startAgainIfMissing(missing(true, 404), world)).toBeNull();
    expect(world.hydrawnStartAgain).not.toHaveBeenCalled();
  });

  it("is not asked with no network: a reload would take the page away", async () => {
    const world = { hydrawnStartAgain: vi.fn(() => ARRIVING), navigator: { onLine: false } };
    expect(await startAgainIfMissing(missing(true), world)).toBeNull();
    expect(world.hydrawnStartAgain).not.toHaveBeenCalled();
    expect(
      await startAgainIfMissing(missing(true), { ...world, navigator: { onLine: true } }),
    ).toBe(ARRIVING);
  });

  // A Wi-Fi with nothing behind it is "online" to the browser.
  it("is not asked of a page that is up when the site does not answer for the page either", async () => {
    const location = { href: "https://example.test/boards/abc#key" };
    const dead = {
      hydrawnStartAgain: vi.fn(() => ARRIVING),
      location,
      fetch: vi.fn(() => Promise.reject(new TypeError("Load failed"))),
    };
    expect(await startAgainIfMissing(missing(true), dead)).toBeNull();
    expect(dead.fetch).toHaveBeenCalledWith(location.href, { method: "HEAD", cache: "no-store" });
    expect(dead.hydrawnStartAgain).not.toHaveBeenCalled();

    const there = { ...dead, fetch: vi.fn(() => Promise.resolve({})) };
    expect(await startAgainIfMissing(missing(true), there)).toBe(ARRIVING);
    // The first page of a load has nothing to lose, and is not made to wait for an answer.
    expect(await startAgainIfMissing(missing(false), dead)).toBe(ARRIVING);
    expect(dead.fetch).toHaveBeenCalledTimes(1);
  });

  it("says no where the page cannot look again", async () => {
    expect(await startAgainIfMissing(missing(), {})).toBeNull();
    expect(await startAgainIfMissing(missing(), undefined)).toBeNull();
    expect(await startAgainIfMissing(missing(), { hydrawnStartAgain: () => "" })).toBeNull();
  });
});

describe("Reload, where a part of the app was missed", () => {
  // A plain reload hands WebKit the page it was given in the file's place.
  it("asks for the files afresh where the page can, and reloads where it cannot", () => {
    const world = { hydrawnReload: vi.fn(), location: { href: "", reload: vi.fn() } };
    reloadAfresh(world);
    expect(world.hydrawnReload).toHaveBeenCalledTimes(1);
    expect(world.location.reload).not.toHaveBeenCalled();
    // The board in a host's page (`mountBoard`), whose page is not `app.html`.
    reloadAfresh({ location: world.location });
    expect(world.location.reload).toHaveBeenCalledTimes(1);
  });

  it("leaves the page, and says it did, when the site does not answer", async () => {
    const page = { hydrawnReload: vi.fn(), location: { href: "https://example.test/gallery" } };
    const dead = { ...page, fetch: () => Promise.reject(new TypeError("Load failed")) };
    expect(await reloadIfAnswered(dead)).toBe(false);
    expect(page.hydrawnReload).not.toHaveBeenCalled();
    expect(await reloadIfAnswered({ ...page, fetch: () => Promise.resolve({}) })).toBe(true);
    expect(page.hydrawnReload).toHaveBeenCalledTimes(1);
  });

  // A request on a dead network can hang for minutes, and somebody has pressed a button.
  it("takes an answer that is ten seconds late for none", async () => {
    vi.useFakeTimers();
    try {
      const location = { href: "https://example.test/" };
      const answer = siteAnswers({ location, fetch: () => new Promise(() => {}) });
      await vi.advanceTimersByTimeAsync(10_000);
      expect(await answer).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("what a page that threw says", () => {
  it("is the sentence shown while it looks again, and that is no error to log", async () => {
    const log = vi.fn();
    expect(await saidOf(missing(true), { hydrawnStartAgain: () => ARRIVING }, log)).toEqual({
      message: ARRIVING,
    });
    expect(log).not.toHaveBeenCalled();
  });

  const COULD_NOT_OPEN = "This page could not open.";

  it("is in French in a French browser", async () => {
    const thrown = { error: new Error("already mutably borrowed"), status: 500, going: true };
    expect(await saidOf(thrown, { navigator: { language: "fr-CA" } }, vi.fn())).toEqual({
      message: "Cette page n'a pas pu s'ouvrir.",
    });
  });

  it("is that it could not open for anything else, and the error is logged", async () => {
    const log = vi.fn();
    const error = new Error("already mutably borrowed");
    const world = { hydrawnStartAgain: () => ARRIVING };
    expect(await saidOf({ error, status: 500, going: true }, world, log)).toEqual({
      message: COULD_NOT_OPEN,
    });
    expect(log).toHaveBeenCalledWith(error);
    // A missing file the page did not look for again is one too.
    expect(await saidOf(missing(false), { hydrawnStartAgain: () => "" }, log)).toEqual({
      message: COULD_NOT_OPEN,
    });
    expect(log).toHaveBeenCalledTimes(2);
  });
});
