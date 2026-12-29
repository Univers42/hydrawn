import { describe, expect, it, vi } from "vitest";
import { holdScreenOn, type ScreenDeps, type WakeLockLike } from "./wakeLock.ts";

function rig(options: { refuse?: boolean; none?: boolean } = {}) {
  let visible = true;
  let changed: (() => void) | null = null;
  const released = vi.fn(async () => undefined);
  const request = vi.fn(async (_type: "screen") => {
    if (options.refuse) throw new Error("NotAllowedError");
    return { release: released };
  });
  const wakeLock: WakeLockLike | undefined = options.none ? undefined : { request };
  const deps: ScreenDeps = {
    wakeLock,
    visible: () => visible,
    onVisibility: (run) => {
      changed = run;
      return () => (changed = null);
    },
  };
  return {
    deps,
    request,
    released,
    listening: () => changed !== null,
    show: (now: boolean) => {
      visible = now;
      changed?.();
    },
  };
}

/** Lets every promise already queued run. */
const settle = () => new Promise((done) => setTimeout(done, 0));

describe("holdScreenOn", () => {
  it("asks for the screen once, and lets it go when the export is over", async () => {
    const { deps, request, released, listening } = rig();
    const letGo = holdScreenOn(deps);
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith("screen");
    expect(released).not.toHaveBeenCalled();
    await letGo();
    expect(released).toHaveBeenCalledTimes(1);
    expect(listening(), "and no longer listens for the tab").toBe(false);
  });

  it("asks again when the tab comes back: the browser drops the lock when it is hidden", async () => {
    const { deps, request, released, show } = rig();
    const letGo = holdScreenOn(deps);
    await settle();
    show(false);
    await settle();
    expect(request, "nothing to ask for while hidden").toHaveBeenCalledTimes(1);
    show(true);
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    await letGo();
    // Only the lock still held is let go: the first was the browser's to drop.
    expect(released).toHaveBeenCalledTimes(1);
    show(true);
    await settle();
    expect(request, "over: nothing asks again").toHaveBeenCalledTimes(2);
  });

  it("does not ask twice for one lock when the tab flickers", async () => {
    const { deps, request, show } = rig();
    const letGo = holdScreenOn(deps);
    show(true);
    show(true);
    await settle();
    expect(request).toHaveBeenCalledTimes(1);
    await letGo();
  });

  it("goes on without a lock where the browser has none, or refuses", async () => {
    const none = rig({ none: true });
    await expect(holdScreenOn(none.deps)()).resolves.toBeUndefined();

    const refused = rig({ refuse: true });
    const letGo = holdScreenOn(refused.deps);
    await settle();
    expect(refused.request).toHaveBeenCalledTimes(1);
    await expect(letGo()).resolves.toBeUndefined();
    expect(refused.released).not.toHaveBeenCalled();
  });

  it("lets go of a lock that arrives after the export is over", async () => {
    const { deps, released } = rig();
    const letGo = holdScreenOn(deps);
    // Over before the browser has answered.
    await letGo();
    await settle();
    expect(released).toHaveBeenCalledTimes(1);
  });
});
