import { describe, expect, it, vi } from "vitest";
import { HELD_BACK_RETRY_MS, HeldBackBytes } from "./heldBack.ts";

/** A store that answers when the test says, and timers the test turns. */
function setup(answers: ("ok" | "fail")[] = []) {
  const log: string[] = [];
  const waiting: { ms: number; run: () => void }[] = [];
  let pending: { resolve: () => void; reject: (error: Error) => void } | null = null;
  const held = new HeldBackBytes({
    store: () => {
      log.push("store");
      const answer = answers.shift();
      if (answer === "ok") return Promise.resolve();
      if (answer === "fail") return Promise.reject(new Error("offline"));
      return new Promise<void>((resolve, reject) => {
        pending = { resolve, reject };
      });
    },
    announce: () => log.push("announce"),
    later: (ms, run) => {
      const timer = { ms, run };
      waiting.push(timer);
      return timer;
    },
    cancel: (timer) => {
      const at = waiting.indexOf(timer as (typeof waiting)[number]);
      if (at >= 0) waiting.splice(at, 1);
    },
  });
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
  return {
    held,
    log,
    waiting,
    settle,
    land: async (ok = true) => {
      const answer = pending;
      pending = null;
      if (ok) answer?.resolve();
      else answer?.reject(new Error("offline"));
      await settle();
    },
  };
}

describe("HeldBackBytes: bytes no frame carries reach the room by the stored copy", () => {
  it("stores first, and tells the room only once the copy has them", async () => {
    const { held, log, land } = setup();
    held.note();
    expect(log).toEqual(["store"]);
    await land();
    expect(log, "told before the copy had them, the room reads a copy without").toEqual([
      "store",
      "announce",
    ]);
  });

  it("makes one round of several notes, and one more for what came during it", async () => {
    const { held, log, land } = setup();
    held.note();
    held.note();
    held.note();
    expect(log).toEqual(["store"]);
    await land();
    expect(log).toEqual(["store", "announce", "store"]);
    await land();
    expect(log).toEqual(["store", "announce", "store", "announce"]);
    held.note();
    expect(log.at(-1)).toBe("store");
  });

  it("tries again later when the copy could not be written, and never announces a failure", async () => {
    const { held, log, waiting, settle } = setup(["fail", "fail", "ok"]);
    held.note();
    await settle();
    expect(log).toEqual(["store"]);
    expect(waiting.map((timer) => timer.ms)).toEqual([HELD_BACK_RETRY_MS[0]]);
    waiting.shift()!.run();
    await settle();
    expect(waiting.map((timer) => timer.ms)).toEqual([HELD_BACK_RETRY_MS[1]]);
    waiting.shift()!.run();
    await settle();
    expect(log).toEqual(["store", "store", "store", "announce"]);
    expect(waiting).toEqual([]);
  });

  it("starts again from its shortest wait once a write has landed", async () => {
    const { held, waiting, settle } = setup(["fail", "fail", "ok", "fail"]);
    held.note();
    await settle();
    waiting.shift()!.run();
    await settle();
    waiting.shift()!.run();
    await settle();
    // Landed: the next bytes that fail are not the third failure in a row.
    held.note();
    await settle();
    expect(waiting.map((timer) => timer.ms)).toEqual([HELD_BACK_RETRY_MS[0]]);
  });

  it("waits no longer than its longest wait between tries", async () => {
    const { held, waiting, settle } = setup(Array.from({ length: 12 }, () => "fail" as const));
    held.note();
    const waits: number[] = [];
    for (let round = 0; round < 8; round++) {
      await settle();
      waits.push(waiting[0]!.ms);
      waiting.shift()!.run();
    }
    expect(waits.slice(0, HELD_BACK_RETRY_MS.length)).toEqual([...HELD_BACK_RETRY_MS]);
    expect(Math.max(...waits)).toBe(HELD_BACK_RETRY_MS.at(-1));
  });

  it("stops with the page: nothing is stored or told after", async () => {
    const { held, log, waiting, land, settle } = setup();
    held.note();
    held.dispose();
    await land();
    expect(log).toEqual(["store"]);
    held.note();
    await settle();
    expect(log).toEqual(["store"]);
    expect(waiting).toEqual([]);
    expect(vi.isFakeTimers()).toBe(false);
  });
});
