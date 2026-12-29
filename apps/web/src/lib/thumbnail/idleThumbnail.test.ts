import { describe, expect, it, vi } from "vitest";
import {
  BUSY_WAIT_MS,
  FALLBACK_STEP_MS,
  FALLBACK_WAIT_MS,
  IDLE_TIMEOUT_MS,
  MAX_STEP_MS,
  MIN_STEP_MS,
  browserIdle,
  idleThumbnail,
  type IdleThumbnailDeps,
} from "./idleThumbnail.ts";

const png = new Blob([new Uint8Array(8)], { type: "image/png" });

/** Idle moments and waits, run by hand: `idle(ms)` is the browser saying it has `ms`. */
function rig(overrides: Partial<IdleThumbnailDeps> = {}) {
  const idles: Array<(budgetMs: number) => void> = [];
  const waits: Array<{ ms: number; work: () => void }> = [];
  const budgets: number[] = [];
  let left = 3;
  const deps: IdleThumbnailDeps = {
    step: (budgetMs) => {
      budgets.push(budgetMs);
      left -= 1;
      return left > 0 ? null : Promise.resolve(png);
    },
    busy: () => false,
    idle: (work) => void idles.push(work),
    later: (ms, work) => void waits.push({ ms, work }),
    abandoned: () => false,
    ...overrides,
  };
  return {
    deps,
    budgets,
    waits,
    pendingIdles: () => idles.length,
    idle: (ms: number) => idles.shift()!(ms),
  };
}

describe("idleThumbnail", () => {
  it("takes one step each idle moment until the engine hands the picture over", async () => {
    const { deps, budgets, idle, pendingIdles } = rig();
    const made = idleThumbnail(deps);
    expect(budgets, "nothing is painted in the call that asked").toEqual([]);
    idle(8);
    idle(8);
    expect(pendingIdles()).toBe(1);
    idle(8);
    expect(pendingIdles(), "and no step after the last").toBe(0);
    expect(await made).toBe(png);
    expect(budgets).toEqual([8, 8, 8]);
  });

  it("paints for as long as the browser has, between a floor and a ceiling", () => {
    const { deps, budgets, idle } = rig();
    void idleThumbnail(deps);
    idle(49.9);
    idle(0);
    expect(budgets).toEqual([MAX_STEP_MS, MIN_STEP_MS]);
  });

  it("takes no step while a show, a recording or an export runs, and looks again later", async () => {
    let busy = true;
    const { deps, budgets, waits, idle, pendingIdles } = rig({ busy: () => busy });
    const made = idleThumbnail(deps);
    expect(pendingIdles(), "idle time is not even asked for").toBe(0);
    expect(waits.map((wait) => wait.ms)).toEqual([BUSY_WAIT_MS]);
    waits.shift()!.work();
    expect(waits.length, "still busy: another wait").toBe(1);
    busy = false;
    waits.shift()!.work();
    idle(8);
    // A show that begins between the asking and the idle moment stops the next step too.
    busy = true;
    idle(8);
    expect(budgets).toEqual([8]);
    busy = false;
    waits.shift()!.work();
    idle(8);
    idle(8);
    expect(await made).toBe(png);
  });

  it("stops when nobody wants the picture any more", async () => {
    let gone = false;
    const { deps, budgets, idle } = rig({ abandoned: () => gone });
    const made = idleThumbnail(deps);
    idle(8);
    gone = true;
    idle(8);
    expect(await made).toBeNull();
    expect(budgets).toEqual([8]);
  });

  it("rejects with what the engine threw", async () => {
    const { deps, idle } = rig({
      step: () => {
        throw new Error("no canvas");
      },
    });
    const made = idleThumbnail(deps);
    idle(8);
    await expect(made).rejects.toThrow("no canvas");
  });
});

describe("browserIdle", () => {
  it("asks the browser for idle time, with a limit on how long it may be put off", () => {
    const requestIdleCallback = vi.fn(
      (
        run: (deadline: { timeRemaining: () => number }) => void,
        _options?: { timeout: number },
      ) => {
        run({ timeRemaining: () => 17 });
        return 1;
      },
    );
    const work = vi.fn();
    browserIdle({ requestIdleCallback, setTimeout: vi.fn() })(work);
    expect(work).toHaveBeenCalledWith(17);
    expect(requestIdleCallback.mock.calls[0]![1]).toEqual({ timeout: IDLE_TIMEOUT_MS });
  });

  it("takes a short step every so often where the browser has no idle callback", () => {
    const setTimeout = vi.fn((run: () => void, _ms: number) => run());
    const work = vi.fn();
    browserIdle({ setTimeout })(work);
    expect(setTimeout.mock.calls[0]![1]).toBe(FALLBACK_WAIT_MS);
    expect(work).toHaveBeenCalledWith(FALLBACK_STEP_MS);
  });
});
