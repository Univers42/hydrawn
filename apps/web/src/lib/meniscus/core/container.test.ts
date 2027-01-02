import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { attach } from "../optics/portal.ts";
import { FakeElement, real } from "../testing/fakeDom.ts";
import { Registry } from "./container.ts";
import type { Frame } from "./types.ts";

/**
 * This copy's own: a registry hands its root to the optical layer, says in each frame what
 * tone the glass lies on, and measures on a scroll only when what scrolled holds a shape.
 * The frame loop itself is `loop.test.ts`'s.
 */
vi.mock("../optics/portal.ts", () => ({
  attach: vi.fn(() => ({ dataset: {} })),
  detach: vi.fn(),
}));
vi.mock("./adapt.ts", () => ({
  preferences: () => () => ({ snap: false, ground: "glass" }),
  setTone: vi.fn(),
}));

beforeEach(() => {
  vi.mocked(attach).mockClear();
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", new EventTarget());
});
afterEach(() => vi.unstubAllGlobals());

function mounted(root?: FakeElement) {
  const frames: Frame[] = [];
  const backend = {
    mount: vi.fn(),
    render: (frame: Frame) => {
      frames.push(frame);
    },
    dispose: vi.fn(),
  };
  const registry = new Registry();
  const stop = registry.mount(backend, "bar", root && real(root));
  return { registry, frames, stop };
}

/** A bar 300 by 50 at the top of the viewport, inside a panel that scrolls. */
function bar() {
  const panel = new FakeElement();
  const element = new FakeElement();
  element.rect = { x: 0, y: 0, width: 300, height: 50 };
  panel.append(element);
  return { panel, element };
}

/** The measuring a registration or a configuration asks for is done in a microtask. */
const settled = () => Promise.resolve();

/** A scroll as the window hears it while capturing: `target` is what scrolled. */
function scroll(target: EventTarget) {
  const event = new Event("scroll");
  Object.defineProperty(event, "target", { value: target });
  window.dispatchEvent(event);
}

describe("the root a registry is mounted in", () => {
  it("is the one its optical layer is attached to", () => {
    const root = new FakeElement();
    mounted(root).stop();
    expect(attach).toHaveBeenCalledExactlyOnceWith("bar", root);
  });

  it("is nobody's when none is given: the layer is the page's", () => {
    mounted().stop();
    expect(attach).toHaveBeenCalledExactlyOnceWith("bar", undefined);
  });
});

describe("the tone a registry is configured with", () => {
  it("is in every frame it renders, and is none until it is said", async () => {
    const { registry, frames, stop } = mounted();
    registry.register(real(bar().element), { id: "a" });
    await settled();
    expect(frames.at(-1)).toMatchObject({ surfaces: [{ id: "id:a" }] });
    expect(frames.at(-1)?.tone).toBeUndefined();
    registry.configure({ tone: "light" });
    await settled();
    expect(frames.at(-1)?.tone).toBe("light");
    registry.configure({ tone: "dark" });
    await settled();
    expect(frames.at(-1)?.tone).toBe("dark");
    stop();
  });
});

describe("a scroll", () => {
  it("of something that holds no shape measures nothing and renders nothing", async () => {
    const { registry, frames, stop } = mounted();
    const { element } = bar();
    registry.register(real(element), { id: "a" });
    await settled();
    const measured = element.measured;
    const rendered = frames.length;
    scroll(new FakeElement());
    expect(element.measured).toBe(measured);
    expect(frames).toHaveLength(rendered);
    stop();
  });

  it("of what holds a shape measures it, and the shape is where it now is at once", async () => {
    const { registry, frames, stop } = mounted();
    const { panel, element } = bar();
    registry.register(real(element), { id: "a" });
    await settled();
    const measured = element.measured;
    element.rect = { x: 0, y: -30, width: 300, height: 50 };
    scroll(panel);
    expect(element.measured).toBe(measured + 1);
    expect(frames.at(-1)).toMatchObject({ moving: false, surfaces: [{ id: "id:a", y: -30 }] });
    stop();
  });

  it("of the shape itself measures it", async () => {
    const { registry, stop } = mounted();
    const { element } = bar();
    registry.register(real(element), { id: "a" });
    await settled();
    const measured = element.measured;
    scroll(element);
    expect(element.measured).toBe(measured + 1);
    stop();
  });

  it("of the document, which is no element and holds them all, measures it", async () => {
    const { registry, stop } = mounted();
    const { element } = bar();
    registry.register(real(element), { id: "a" });
    await settled();
    const measured = element.measured;
    scroll(new EventTarget());
    expect(element.measured).toBe(measured + 1);
    stop();
  });
});

// Not a change of this copy's: the port reads the one element of a shape by a narrowing
// where upstream indexed it, and this holds what is clipped to what it was.
describe("what is inside a shape's element", () => {
  const clip = (of: FakeElement) => of.style.getPropertyValue("--mg-clip");

  it("is clipped to the glass when the shape is one element", async () => {
    const { registry, stop } = mounted();
    const { element } = bar();
    registry.register(real(element), { id: "a" });
    await settled();
    expect(clip(element)).toBe("inset(0px 0px 0px 0px round 25px)");
    stop();
  });

  it("is left alone when the shape is a union of several", async () => {
    const { registry, frames, stop } = mounted();
    const one = bar().element;
    const other = bar().element;
    other.rect = { x: 310, y: 0, width: 50, height: 50 };
    registry.register(real(one), { id: "a", union: "pair" });
    registry.register(real(other), { id: "b", union: "pair" });
    await settled();
    expect(frames.at(-1)).toMatchObject({ surfaces: [{ id: "union:pair", width: 360 }] });
    expect(clip(one)).toBe("");
    expect(clip(other)).toBe("");
    stop();
  });
});
