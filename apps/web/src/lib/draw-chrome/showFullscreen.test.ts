import { describe, expect, it } from "vitest";
import { showFullscreen, type FullscreenDeps } from "./showFullscreen.ts";

/**
 * A browser's fullscreen, answered by hand. As a real one does, it says yes at once to a
 * page that is already in fullscreen — a leave not yet finished included.
 */
function browser() {
  let full = false;
  const asks: { grant: () => void; refuse: () => void }[] = [];
  const exits: (() => void)[] = [];
  let asked = 0;
  let left = 0;
  const deps: FullscreenDeps = {
    full: () => full,
    request: () => {
      asked += 1;
      if (full) return Promise.resolve();
      return new Promise<void>((done, fail) => {
        asks.push({ grant: done, refuse: () => fail(new Error("refused")) });
      });
    },
    exit: () => {
      left += 1;
      return new Promise<void>((done) => exits.push(done));
    },
  };
  return {
    deps,
    asked: () => asked,
    left: () => left,
    /** The browser is in: the oldest ask is answered yes. */
    grant: () => {
      full = true;
      asks.shift()?.grant();
    },
    refuse: () => asks.shift()?.refuse(),
    /** The ask is answered, and the page is no more in fullscreen than before. */
    shrug: () => asks.shift()?.grant(),
    /** The browser is out: the oldest leave is finished. */
    gone: () => {
      full = false;
      exits.shift()?.();
    },
    /** The person left by themselves: Esc, which the page never sees. */
    escaped: () => {
      full = false;
    },
  };
}

/** Lets every promise already queued run. */
const settle = () => new Promise((done) => setTimeout(done, 0));

/** A show, which is on until it is ended. */
function show() {
  let on = true;
  return { still: () => on, end: () => (on = false) };
}

describe("showFullscreen", () => {
  it("a show given fullscreen is ended by its loss, and by nothing before", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    void screen.enter(show().still);
    await settle();
    expect(screen.lost(), "asked for, not yet given").toBe(false);
    page.grant();
    await settle();
    expect(screen.lost()).toBe(false);
    page.escaped();
    expect(screen.lost()).toBe(true);
  });

  it("a show refused fullscreen goes on in the window: there is none to lose", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    void screen.enter(show().still);
    await settle();
    page.refuse();
    await settle();
    expect(screen.lost()).toBe(false);
  });

  it("a browser with no fullscreen to give answers all the same: there is none to lose", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    void screen.enter(show().still);
    await settle();
    // A phone's Safari: the page has nothing to ask, and the ask settles at once.
    page.shrug();
    await settle();
    expect(screen.lost()).toBe(false);
  });

  it("the end of the show leaves fullscreen, and that is not a loss", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    const first = show();
    void screen.enter(first.still);
    await settle();
    page.grant();
    await settle();
    first.end();
    const over = screen.leave();
    expect(page.left()).toBe(1);
    page.gone();
    await over;
    expect(screen.lost()).toBe(false);
  });

  it("a show not in fullscreen has nothing to leave", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    await screen.leave();
    expect(page.left()).toBe(0);
  });

  it("a show begun while the last one's fullscreen is leaving waits for it, and gets its own", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    const first = show();
    void screen.enter(first.still);
    await settle();
    page.grant();
    await settle();
    first.end();
    void screen.leave();
    await settle();

    const second = show();
    void screen.enter(second.still);
    await settle();
    // Asked now, the browser would say yes to a fullscreen that is about to go.
    expect(page.asked(), "nothing is asked while the old one leaves").toBe(1);

    page.gone();
    await settle();
    expect(screen.lost(), "the old one going ends nothing").toBe(false);
    expect(page.asked(), "and then the show asks for its own").toBe(2);
    page.grant();
    await settle();
    expect(screen.lost()).toBe(false);
    page.escaped();
    expect(screen.lost(), "which is the show's: its loss ends it").toBe(true);
  });

  it("a show over before its fullscreen came gives the screen back", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    const first = show();
    void screen.enter(first.still);
    await settle();
    first.end();
    await screen.leave();
    expect(page.left(), "not in it yet: nothing to leave").toBe(0);

    page.grant();
    await settle();
    expect(page.left(), "it came for nobody").toBe(1);
    expect(screen.lost()).toBe(false);
  });

  it("a show over while the last one's fullscreen was leaving asks for nothing", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    const first = show();
    void screen.enter(first.still);
    await settle();
    page.grant();
    await settle();
    first.end();
    void screen.leave();

    const second = show();
    void screen.enter(second.still);
    await settle();
    second.end();
    page.gone();
    await settle();
    expect(page.asked()).toBe(1);
  });

  it("a fullscreen asked for by a show that is over is the next show's to keep", async () => {
    const page = browser();
    const screen = showFullscreen(page.deps);
    const first = show();
    void screen.enter(first.still);
    await settle();
    first.end();
    await screen.leave();

    const second = show();
    void screen.enter(second.still);
    await settle();
    // The browser answers both asks.
    page.grant();
    page.grant();
    await settle();
    expect(page.left(), "the first show's answer does not take it from the second").toBe(0);
    expect(screen.lost()).toBe(false);
    page.escaped();
    expect(screen.lost()).toBe(true);
  });
});
