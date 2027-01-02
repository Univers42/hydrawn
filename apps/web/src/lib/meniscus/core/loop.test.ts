import { afterEach, expect, it, vi } from "vitest";
import { Registry } from "./container.ts";

// Ported from meniscus@3a23ac0, tests/loop.test.ts.

vi.mock("../optics/portal.ts", () => ({ attach: () => ({ dataset: {} }), detach: vi.fn() }));
vi.mock("./adapt.ts", () => ({
  preferences: () => () => ({ snap: false, ground: "glass" }),
  setTone: vi.fn(),
}));

afterEach(() => vi.unstubAllGlobals());

it("requests frames only for moving springs and sleeps again within one second", async () => {
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
  let height = 50;
  const host = {
    dataset: {},
    style: { setProperty: vi.fn() },
    getBoundingClientRect: () => ({ x: 0, y: 0, width: 300, height }),
  } as unknown as HTMLElement;
  const registry = new Registry();
  const render = vi.fn();
  const stop = registry.mount({ render, mount: vi.fn(), dispose: vi.fn() }, "test");
  registry.register(host, { id: "a" });
  await Promise.resolve();
  expect(frames).toHaveLength(0);
  height = 320;
  registry.refresh();
  await Promise.resolve();
  expect(frames).toHaveLength(1);
  const now = performance.now();
  for (let i = 1; i <= 60; i++) frames.shift()?.(now + (i * 1000) / 60);
  expect(frames).toHaveLength(0);
  expect(render.mock.lastCall?.[0]).toMatchObject({ moving: false, surfaces: [{ height }] });
  stop();
});
