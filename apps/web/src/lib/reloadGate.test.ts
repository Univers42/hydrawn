import { FORMAT } from "@drawnosaurus/contract";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ASK_EVERY_MS,
  HEAR_EVERY_MS,
  noteReload,
  peerAhead,
  ReloadGate,
  reloadedInVain,
  siteFormat,
  type GatePage,
} from "./reloadGate.ts";

/** A page the test shows, hides and comes back to, and a site whose number it sets. */
function page() {
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible" as DocumentVisibilityState,
  });
  return {
    page: { window, document } as unknown as GatePage,
    focus: () => window.dispatchEvent(new Event("focus")),
    online: () => window.dispatchEvent(new Event("online")),
    show: (state: DocumentVisibilityState) => {
      document.visibilityState = state;
      document.dispatchEvent(new Event("visibilitychange"));
    },
  };
}

function gateAt(own: number, site: number | null) {
  const answer = { site, asked: 0 };
  const gate = new ReloadGate({
    own,
    ask: () => {
      answer.asked += 1;
      return Promise.resolve(answer.site);
    },
  });
  let told = 0;
  gate.onBehind(() => (told += 1));
  return { gate, answer, told: () => told };
}

describe("a tab and the site's number", () => {
  it("is behind only when the site's is higher", async () => {
    for (const [own, site, behind] of [
      [2, 3, true],
      [2, 2, false],
      // The site went back a release: this tab is not the old one.
      [2, 1, false],
      [2, null, false],
    ] as const) {
      const { gate, told } = gateAt(own, site);
      await gate.check();
      expect([gate.behind, told()], `own ${own}, site ${site}`).toEqual([behind, behind ? 1 : 0]);
    }
  });

  it("is told once, stays behind, and asks no more", async () => {
    const { gate, answer, told } = gateAt(1, 2);
    await gate.check();
    gate.close();
    answer.site = 1;
    await gate.check();
    expect(gate.behind).toBe(true);
    expect(told()).toBe(1);
    expect(answer.asked).toBe(1);
  });

  it("tells a board opened after it was found out", () => {
    const { gate } = gateAt(1, 1);
    gate.close();
    let told = 0;
    gate.onBehind(() => (told += 1));
    expect(told).toBe(1);
  });

  it("tells nobody who has left", () => {
    const { gate } = gateAt(1, 1);
    let told = 0;
    const leave = gate.onBehind(() => (told += 1));
    leave();
    gate.close();
    expect(told).toBe(0);
  });
});

describe("when a tab asks", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("asks as the person comes back, once for the two events that say so", async () => {
    const { gate, answer } = gateAt(1, 1);
    const seen = page();
    const stop = gate.watch(seen.page);
    seen.show("visible");
    seen.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(answer.asked).toBe(1);
    seen.focus();
    await vi.advanceTimersByTimeAsync(0);
    expect(answer.asked).toBe(2);
    // A tablet woken before its Wi-Fi had no answer the first time.
    seen.online();
    await vi.advanceTimersByTimeAsync(0);
    expect(answer.asked).toBe(3);
    stop();
  });

  it("asks every five minutes while it can be seen, and not while it cannot", async () => {
    expect(ASK_EVERY_MS).toBe(300_000);
    const { gate, answer } = gateAt(1, 1);
    const seen = page();
    const stop = gate.watch(seen.page);
    await vi.advanceTimersByTimeAsync(ASK_EVERY_MS - 1);
    expect(answer.asked).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(answer.asked).toBe(1);
    seen.show("hidden");
    await vi.advanceTimersByTimeAsync(3 * ASK_EVERY_MS);
    expect(answer.asked).toBe(1);
    seen.show("visible");
    await vi.advanceTimersByTimeAsync(0);
    expect(answer.asked).toBe(2);

    stop();
    seen.focus();
    seen.online();
    await vi.advanceTimersByTimeAsync(2 * ASK_EVERY_MS);
    expect(answer.asked, "asked after the page was left").toBe(2);
  });
});

/**
 * Someone in the room is on a higher number: a word, and not the site's. A build that is not
 * out yet joins a room too, and a tab stopped for it could not be reloaded out of it.
 */
describe("a peer's newer build", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("stops this tab when the site serves a newer one too", async () => {
    const { gate, told } = gateAt(2, 3);
    expect(await gate.hear()).toBe(false);
    expect([gate.behind, told()]).toEqual([true, 1]);
  });

  it("does not stop it when the site serves this one, or one before it", async () => {
    for (const site of [2, 1]) {
      const { gate, answer, told } = gateAt(2, site);
      expect(await gate.hear(), `site ${site}`).toBe(true);
      expect([gate.behind, told(), answer.asked], `site ${site}`).toEqual([false, 0, 1]);
    }
  });

  it("changes nothing while the site does not answer, and is asked about again", async () => {
    const { gate, answer, told } = gateAt(2, null);
    expect(await gate.hear(), "nobody said this tab is current").toBe(false);
    expect([gate.behind, told()]).toEqual([false, 0]);
    await vi.advanceTimersByTimeAsync(HEAR_EVERY_MS);
    answer.site = 3;
    await gate.hear();
    expect([gate.behind, answer.asked]).toEqual([true, 2]);
  });

  it("has the site asked once in thirty seconds, however much they say", async () => {
    expect(HEAR_EVERY_MS).toBe(30_000);
    const { gate, answer } = gateAt(2, 2);
    for (let said = 0; said < 5; said += 1) expect(await gate.hear()).toBe(true);
    await vi.advanceTimersByTimeAsync(HEAR_EVERY_MS - 1);
    // A second board of the tab, opened meanwhile, still learns that the tab is current.
    expect(await gate.hear()).toBe(true);
    expect(answer.asked).toBe(1);
    // The version they are on has come out since.
    answer.site = 3;
    await vi.advanceTimersByTimeAsync(1);
    expect(await gate.hear()).toBe(false);
    expect([gate.behind, answer.asked]).toEqual([true, 2]);
  });

  it("does not hold back the asking there is without them", async () => {
    const { gate, answer } = gateAt(2, 2);
    await gate.hear();
    await gate.check();
    expect(answer.asked).toBe(2);
  });

  it("is no word against the API's, which comes while the site is asked", async () => {
    const { gate } = gateAt(2, 2);
    const heard = gate.hear();
    gate.close();
    expect(await heard).toBe(false);
    expect(await gate.hear()).toBe(false);
  });

  it("is no longer vouched for by the site's last answer once the API has refused", async () => {
    const { gate, answer } = gateAt(2, 2);
    expect(await gate.hear()).toBe(true);
    gate.close();
    // Within the thirty seconds that answer would otherwise stand.
    expect(await gate.hear()).toBe(false);
    expect(answer.asked).toBe(1);
  });
});

describe("what the person is told of a peer's newer build", () => {
  it("is said once, and only when the site has said this tab is current", async () => {
    let current = false;
    let told = 0;
    const heard = peerAhead(
      () => Promise.resolve(current),
      () => (told += 1),
    );
    heard();
    await Promise.resolve();
    expect(told, "behind, or no answer").toBe(0);
    current = true;
    heard();
    heard();
    await Promise.resolve();
    heard();
    await Promise.resolve();
    expect(told).toBe(1);
  });

  it("is said on a board that has no site to ask", () => {
    let told = 0;
    const heard = peerAhead(undefined, () => (told += 1));
    heard();
    heard();
    expect(told).toBe(1);
  });
});

describe("Reload that brings the same build back", () => {
  const storage = () => {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    } as unknown as Storage;
  };

  it("is forgotten once the site says this build is the one it serves", async () => {
    for (const [site, inVain] of [
      [2, false],
      [1, false],
      // Still spreading, or no answer: the new version is still not here.
      [3, true],
      [null, true],
    ] as const) {
      const tab = storage();
      noteReload(tab, 2);
      const gate = new ReloadGate({ own: 2, ask: () => Promise.resolve(site), storage: tab });
      await gate.check();
      expect(reloadedInVain(tab, 2), `site ${site}`).toBe(inVain);
    }
  });

  /**
   * A build that is not out yet has saved the board, and the API refuses this one's saves:
   * the site serves this very build, so Reload brings it back however often it is pressed.
   */
  it("is remembered while the API is what stops the tab, though the site serves this build", async () => {
    const tab = storage();
    const opened = () => new ReloadGate({ own: 2, ask: () => Promise.resolve(2), storage: tab });
    const first = opened();
    first.close();
    expect(reloadedInVain(tab, 2), "Reload was not pressed yet").toBe(false);
    noteReload(tab, 2);
    for (let reload = 1; reload <= 2; reload += 1) {
      const gate = opened();
      expect(await gate.hear(), "she goes on until a save is refused").toBe(true);
      gate.close();
      expect(reloadedInVain(tab, 2), `reload ${reload}`).toBe(true);
      noteReload(tab, 2);
    }
  });

  it("is forgotten, whoever stopped the tab, once the site has the newer build", async () => {
    const tab = storage();
    const at = (site: number) =>
      new ReloadGate({ own: 2, ask: () => Promise.resolve(site), storage: tab });
    at(2).close();
    noteReload(tab, 2);
    await at(3).check();
    expect(reloadedInVain(tab, 2), "it is there: Reload brings it").toBe(false);
    // The one that comes back is still the old one: a release spreading, as any other.
    noteReload(tab, 2);
    await at(3).check();
    expect(reloadedInVain(tab, 2)).toBe(true);
    // And the API's refusal is over with: the site alone is the judge again.
    await at(2).check();
    expect(reloadedInVain(tab, 2)).toBe(false);
  });

  it("is not forgotten by an answer that comes after the tab has stopped", async () => {
    const tab = storage();
    let answer: (site: number) => void = () => {};
    const gate = new ReloadGate({
      own: 2,
      ask: () => new Promise((resolve) => (answer = resolve)),
      storage: tab,
    });
    const asked = gate.check();
    gate.close();
    noteReload(tab, 2);
    answer(2);
    expect(await asked).toBe(false);
    expect(reloadedInVain(tab, 2)).toBe(true);
  });

  it("is noted and forgotten in the tab's own storage, when nobody names another", async () => {
    const tab = storage();
    vi.stubGlobal("sessionStorage", tab);
    try {
      noteReload();
      expect(reloadedInVain()).toBe(true);
      // As the route makes it (`routes/boards/[slug]/+page.svelte`).
      await new ReloadGate({ ask: () => Promise.resolve(FORMAT) }).check();
      expect(reloadedInVain()).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("is known by the tab, and is not once a newer build is what came", () => {
    const tab = storage();
    expect(reloadedInVain(tab, 1)).toBe(false);
    noteReload(tab, 1);
    expect(reloadedInVain(tab, 1)).toBe(true);
    expect(reloadedInVain(tab, 2)).toBe(false);
  });

  it("is not remembered where the browser keeps nothing", async () => {
    const refuse = () => {
      throw new Error("blocked");
    };
    const blocked = { getItem: refuse, setItem: refuse, removeItem: refuse } as unknown as Storage;
    noteReload(blocked, 1);
    expect(reloadedInVain(blocked, 1)).toBe(false);
    const gate = new ReloadGate({ own: 1, ask: () => Promise.resolve(1), storage: blocked });
    expect(await gate.check(), "the answer is the site's all the same").toBe(true);
    expect(reloadedInVain(null, 1)).toBe(false);
  });
});

describe("the site's answer", () => {
  const answered = (body: string, init?: ResponseInit) =>
    siteFormat("/format.json", () => Promise.resolve(new Response(body, init)));

  it("is the number, asked past the browser's cache", async () => {
    let asked: unknown[] = [];
    const format = await siteFormat("/format.json", (input, init) => {
      asked = [input, init?.cache];
      return Promise.resolve(new Response('{"format":4}'));
    });
    expect(format).toBe(4);
    expect(asked).toEqual(["/format.json", "no-store"]);
  });

  it("is none when the file is not there, whatever stands in its place", async () => {
    // The public site answers an address it does not have with the app's page and a 200.
    expect(await answered("<!doctype html><title>Hydrawn</title>")).toBeNull();
    expect(await answered('{"format":4}', { status: 503 })).toBeNull();
    for (const body of ["null", "{}", '{"format":"4"}', '{"format":4.5}', "[]", ""]) {
      expect(await answered(body), body).toBeNull();
    }
    expect(await siteFormat("/format.json", () => Promise.reject(new TypeError("offline")))).toBe(
      null,
    );
  });

  it("is none after ten seconds, and the next question is asked afresh", async () => {
    vi.useFakeTimers();
    let asked = 0;
    const hung: typeof fetch = (_input, init) => {
      asked += 1;
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      });
    };
    const gate = new ReloadGate({ own: 1, ask: () => siteFormat("/format.json", hung) });
    const first = gate.check();
    void gate.check();
    expect(asked, "one question at a time").toBe(1);
    await vi.advanceTimersByTimeAsync(10_000);
    await first;
    void gate.check();
    expect(asked).toBe(2);
    vi.useRealTimers();
  });
});
