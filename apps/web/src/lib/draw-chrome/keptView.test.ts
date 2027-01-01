import { maxZoom, minZoom } from "@osionos/draw-engine/cameraMath";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CameraLike } from "./camera.ts";
import { forgetKeptView, KEEP_AFTER_MS, readKeptView, ViewKeeper } from "./keptView.ts";

const KEY = "drawnosaurus:view:one";

function storage(held: Record<string, string> = {}) {
  const kept = new Map(Object.entries(held));
  return {
    kept,
    getItem: vi.fn((key: string) => kept.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => void kept.set(key, value)),
    removeItem: vi.fn((key: string) => void kept.delete(key)),
  };
}

function refusing() {
  const refuse = () => {
    throw new DOMException("no storage here", "SecurityError");
  };
  return { getItem: refuse, setItem: refuse, removeItem: refuse };
}

/** An engine as far as its camera goes, at `camera`. */
function engineAt(camera: CameraLike = { x: 0, y: 0, scale: 1 }) {
  return {
    camera,
    get cameraTarget() {
      return this.camera;
    },
    panBy(dx: number, dy: number) {
      this.camera = { ...this.camera, x: this.camera.x + dx, y: this.camera.y + dy };
    },
    zoomAt(sx: number, sy: number, factor: number) {
      const { x, y, scale } = this.camera;
      this.camera = { x: sx - (sx - x) * factor, y: sy - (sy - y) * factor, scale: scale * factor };
    },
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("what was kept", () => {
  const read = (text: string) => readKeptView(storage({ [KEY]: text }), "one");

  it("is the drawing's own, whole", () => {
    const view = { x: -300.25, y: 12, scale: 0.733333 };
    const held = storage({ [KEY]: JSON.stringify(view) });
    expect(readKeptView(held, "one")).toEqual(view);
    expect(readKeptView(held, "two"), "another drawing's").toBeNull();
  });

  it.each([
    ["no JSON", "{x:1"],
    ["nothing", "null"],
    ["a number alone", "12"],
    ["an older shape", '{"scrollX":5,"scrollY":6,"zoom":{"value":2}}'],
    ["a place that is a text", '{"x":"5","y":6,"scale":1}'],
    ["x past every number", '{"x":1e999,"y":6,"scale":1}'],
    ["y past every number", '{"x":1,"y":-1e999,"scale":1}'],
    ["a zoom past every number", '{"x":1,"y":1,"scale":1e999}'],
    ["no zoom", '{"x":5,"y":6}'],
  ])("is not used when it is %s", (_, text) => {
    expect(read(text)).toBeNull();
  });

  it("is used to the engine's limits, and not past them", () => {
    const at = (scale: number) => read(JSON.stringify({ x: 1, y: 2, scale }));
    expect(at(minZoom())?.scale).toBe(minZoom());
    expect(at(maxZoom())?.scale).toBe(maxZoom());
    expect(at(minZoom() / 2)).toBeNull();
    expect(at(maxZoom() * 2)).toBeNull();
    expect(at(0)).toBeNull();
    expect(at(-1)).toBeNull();
  });

  it("is none where storage is missing or refuses", () => {
    expect(readKeptView(undefined, "one")).toBeNull();
    expect(readKeptView(refusing(), "one")).toBeNull();
  });

  it("goes with its drawing, and no other's", () => {
    const held = storage({ [KEY]: "1", "drawnosaurus:view:two": "2" });
    forgetKeptView(held, "one");
    expect([...held.kept.keys()]).toEqual(["drawnosaurus:view:two"]);
    expect(() => forgetKeptView(refusing(), "one")).not.toThrow();
  });
});

describe("the keeper", () => {
  const view = (x: number): CameraLike => ({ x, y: 2, scale: 1 });
  const keeper = (held: ReturnType<typeof storage>, heading: () => CameraLike | null = () => null) =>
    new ViewKeeper({ slug: "one", storage: held, heading }); // prettier-ignore

  it("writes nothing while she moves, and once when she has stopped", () => {
    const held = storage();
    const views = keeper(held);
    for (let frame = 1; frame <= 600; frame += 1) {
      views.moved(view(frame));
      vi.advanceTimersByTime(16);
    }
    expect(held.setItem, "ten seconds of a pan").not.toHaveBeenCalled();
    vi.advanceTimersByTime(KEEP_AFTER_MS);
    expect(held.setItem).toHaveBeenCalledOnce();
    expect(readKeptView(held, "one")).toEqual(view(600));
    vi.advanceTimersByTime(60_000);
    expect(held.setItem).toHaveBeenCalledOnce();
  });

  it("writes at once as the page goes, and only what was not written", () => {
    const held = storage();
    const views = keeper(held);
    views.write();
    expect(held.setItem, "nothing moved").not.toHaveBeenCalled();
    views.moved(view(5));
    views.write();
    expect(readKeptView(held, "one")).toEqual(view(5));
    views.write();
    vi.advanceTimersByTime(KEEP_AFTER_MS);
    expect(held.setItem).toHaveBeenCalledOnce();
  });

  it("writes the view a show will give back, and only when one was still to be written", () => {
    const held = storage();
    const views = keeper(held, () => view(900));
    views.write(view(3));
    expect(held.setItem, "nothing moved").not.toHaveBeenCalled();
    views.moved(view(5));
    views.write(view(3));
    expect(readKeptView(held, "one")).toEqual(view(3));
  });

  it("does not write again the view that is there", () => {
    const held = storage({ [KEY]: JSON.stringify(view(5)) });
    const views = keeper(held);
    views.moved(view(5));
    views.write();
    expect(held.setItem).not.toHaveBeenCalled();
  });

  it("keeps an eased move as its end, and the last she had when the camera is not hers", () => {
    const held = storage();
    let heading: CameraLike | null = view(900);
    const views = keeper(held, () => heading);
    views.moved(view(5));
    views.write();
    expect(readKeptView(held, "one"), "its end").toEqual(view(900));
    heading = null;
    views.moved(view(7));
    vi.advanceTimersByTime(KEEP_AFTER_MS);
    expect(readKeptView(held, "one"), "the last she had").toEqual(view(7));
  });

  it("asks the engine nothing once the board is going", () => {
    const held = storage();
    const views = keeper(held, () => {
      throw new Error("the engine is gone");
    });
    views.moved(view(5));
    views.leave();
    expect(readKeptView(held, "one")).toEqual(view(5));
  });

  it("puts it back exactly, and leaves the camera alone when there is none", () => {
    const kept = { x: -1234.5678, y: 87.3, scale: 0.733333 };
    const engine = engineAt();
    keeper(storage({ [KEY]: JSON.stringify(kept) })).restore(engine);
    expect(engine.camera).toEqual(kept);
    const fresh = engineAt();
    keeper(storage()).restore(fresh);
    expect(fresh.camera).toEqual({ x: 0, y: 0, scale: 1 });
  });

  it("goes on without a word where storage refuses", () => {
    const views = new ViewKeeper({ slug: "one", storage: refusing(), heading: () => null });
    views.moved(view(5));
    expect(() => vi.advanceTimersByTime(KEEP_AFTER_MS)).not.toThrow();
    expect(() => views.restore(engineAt())).not.toThrow();
  });
});
