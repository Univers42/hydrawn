import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FakeElement, installDom, real } from "../testing/fakeDom.ts";
import { attach, detach, origin, region } from "./portal.ts";

/**
 * This copy's own: one optical layer a root, where upstream has one for the page. A field
 * is then placed from its layer's corner, is compared with the fields of its own layer
 * only, and a layer goes when its last field does.
 */

let body: FakeElement;
beforeEach(() => {
  ({ body } = installDom());
});
afterEach(() => vi.unstubAllGlobals());

const field = (name: string, root?: FakeElement) =>
  attach(name, root && real(root)) as unknown as FakeElement;
const backdrop = (of: FakeElement) => of.style.getPropertyValue("--mg-backdrop");
const box = (x: number) => ({ x, y: 0, width: 100, height: 40 });

describe("a field with no root", () => {
  it("is in one layer on the body, fixed over the viewport", () => {
    const a = field("a");
    const b = field("b");
    expect(body.children).toHaveLength(1);
    const layer = body.firstElementChild;
    expect(layer?.children).toEqual([a, b]);
    expect(layer?.style.position).toBe("fixed");
    expect(layer?.style.getPropertyValue("z-index")).toBe("var(--meniscus-layer,10)");
    expect(layer?.style.getPropertyValue("pointer-events")).toBe("none");
    expect(a.dataset.meniscusField).toBe("a");
  });

  it("is placed from the viewport's corner, without its layer being measured", () => {
    const a = field("a");
    const layer = body.children[0];
    if (!layer) throw new Error("no layer");
    layer.rect = { x: 30, y: 40, width: 800, height: 600 };
    expect(origin(real(a))).toEqual({ x: 0, y: 0 });
    expect(layer.measured).toBe(0);
  });
});

describe("a field with a root", () => {
  it("is in a layer of that root, absolute inside it, and the body has none", () => {
    const root = new FakeElement();
    const a = field("a", root);
    const b = field("b", root);
    expect(body.children).toHaveLength(0);
    expect(root.children).toHaveLength(1);
    const layer = root.firstElementChild;
    expect(layer?.children).toEqual([a, b]);
    expect(layer?.style.position).toBe("absolute");
    expect(layer?.style.getPropertyValue("z-index")).toBe("var(--meniscus-layer,10)");
  });

  it("has a layer to each root", () => {
    const one = new FakeElement();
    const other = new FakeElement();
    const a = field("a", one);
    const b = field("b", other);
    expect(one.firstElementChild?.children).toEqual([a]);
    expect(other.firstElementChild?.children).toEqual([b]);
    expect(one.firstElementChild).not.toBe(other.firstElementChild);
  });

  it("is placed from where its layer's corner is on the viewport", () => {
    const root = new FakeElement();
    const a = field("a", root);
    const layer = root.children[0];
    if (!layer) throw new Error("no layer");
    layer.rect = { x: 120, y: 64, width: 800, height: 600 };
    expect(origin(real(a))).toEqual({ x: 120, y: 64 });
    // Moved, as when the root is scrolled or the window is resized: asked again.
    layer.rect = { x: 120, y: -16, width: 800, height: 600 };
    expect(origin(real(a))).toEqual({ x: 120, y: -16 });
  });
});

describe("two fields that overlap", () => {
  it("share one backdrop in the same layer: only the first reads it", () => {
    const root = new FakeElement();
    const a = field("a", root);
    const b = field("b", root);
    region(real(a), box(0));
    region(real(b), box(50));
    expect(backdrop(a)).toBe("var(--mg-filter)");
    expect(backdrop(b)).toBe("none");
  });

  it("each read their own backdrop in the layers of two roots", () => {
    const a = field("a", new FakeElement());
    const b = field("b", new FakeElement());
    region(real(a), box(0));
    region(real(b), box(50));
    expect(backdrop(a)).toBe("var(--mg-filter)");
    expect(backdrop(b)).toBe("var(--mg-filter)");
  });
});

describe("a field taken away", () => {
  it("leaves its layer to the fields still in it, and the first of them the backdrop", () => {
    const root = new FakeElement();
    const a = field("a", root);
    const b = field("b", root);
    region(real(a), box(0));
    region(real(b), box(50));
    detach(real(a));
    expect(root.children).toHaveLength(1);
    expect(root.firstElementChild?.children).toEqual([b]);
    expect(backdrop(b)).toBe("var(--mg-filter)");
  });

  it("takes its layer with it when it was the last, and only its own", () => {
    const one = new FakeElement();
    const other = new FakeElement();
    const a = field("a", one);
    field("b", other);
    detach(real(a));
    expect(one.children).toHaveLength(0);
    expect(other.children).toHaveLength(1);
  });

  it("leaves the root free for a new layer, which the next field is in", () => {
    const root = new FakeElement();
    detach(real(field("a", root)));
    const again = field("a", root);
    expect(root.children).toHaveLength(1);
    expect(root.firstElementChild?.children).toEqual([again]);
  });

  it("no longer counts against the fields that come after it", () => {
    const root = new FakeElement();
    const a = field("a", root);
    const b = field("b", root);
    const c = field("c", root);
    region(real(a), box(0));
    region(real(b), box(300));
    region(real(c), box(50));
    expect(backdrop(c)).toBe("none");
    detach(real(a));
    expect(backdrop(b)).toBe("var(--mg-filter)");
    expect(backdrop(c)).toBe("var(--mg-filter)");
  });
});
