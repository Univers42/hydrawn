import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ASK_EVERY_MS,
  noteReload,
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

describe("Reload that brings the same build back", () => {
  const storage = () => {
    const kept = new Map<string, string>();
    return {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
    } as unknown as Storage;
  };

  it("is known by the tab, and is not once a newer build is what came", () => {
    const tab = storage();
    expect(reloadedInVain(tab, 1)).toBe(false);
    noteReload(tab, 1);
    expect(reloadedInVain(tab, 1)).toBe(true);
    expect(reloadedInVain(tab, 2)).toBe(false);
  });

  it("is not remembered where the browser keeps nothing", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    noteReload(blocked, 1);
    expect(reloadedInVain(blocked, 1)).toBe(false);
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
