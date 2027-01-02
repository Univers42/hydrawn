/**
 * The little of a DOM the optical layer touches, for its unit tests.
 *
 * The web's unit tests run in node (`vite.config.ts`, `environment: "node"`), where there
 * is no document, and each test says what stands in for one (`vi.stubGlobal`). What
 * meniscus asks of an element is small: where it is, what it holds, its `dataset` and a
 * few style properties. That is all this is, and nothing here lays anything out: an
 * element is wherever its test puts it (`rect`).
 *
 * Nothing in the app imports this.
 */
import { vi } from "vitest";

/** `#rrggbb` or `#rrggbbaa` as the four bytes a canvas reads back. */
function channels(colour: string): Uint8ClampedArray {
  const hex = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(colour);
  if (!hex) throw new Error(`the fake canvas reads hex colours only, not "${colour}"`);
  const [, rgb = "", alpha = "ff"] = hex;
  const byte = (at: number, from: string) => Number.parseInt(from.slice(at, at + 2), 16);
  return new Uint8ClampedArray([byte(0, rgb), byte(2, rgb), byte(4, rgb), byte(0, alpha)]);
}

/** A 2D context that reads back the colour it was last filled with, and keeps what is put. */
export class FakePen {
  readonly canvas: FakeElement;
  fillStyle = "#000000";
  readonly put: unknown[] = [];

  constructor(canvas: FakeElement) {
    this.canvas = canvas;
  }

  clearRect(): void {}
  fillRect(): void {}

  getImageData(): { data: Uint8ClampedArray } {
    return { data: channels(this.fillStyle) };
  }

  putImageData(image: unknown): void {
    this.put.push(image);
  }
}

/** An element's inline style: the properties meniscus sets by name, and the rest by key. */
export class FakeStyle {
  position = "";
  left = "";
  top = "";
  width = "";
  height = "";
  background = "";
  maskImage = "";
  private text = "";
  private readonly declared = new Map<string, string>();

  get cssText(): string {
    return this.text;
  }

  /** As a browser does: what a declaration names is then read from the property too. */
  set cssText(text: string) {
    this.text = text;
    for (const declaration of text.split(";")) {
      const colon = declaration.indexOf(":");
      if (colon < 0) continue;
      const name = declaration.slice(0, colon).trim();
      const value = declaration.slice(colon + 1).trim();
      if (name === "position") this.position = value;
      else this.declared.set(name, value);
    }
  }

  setProperty(name: string, value: string): void {
    this.declared.set(name, value);
  }

  getPropertyValue(name: string): string {
    return this.declared.get(name) ?? "";
  }

  removeProperty(name: string): void {
    this.declared.delete(name);
  }
}

export class FakeElement extends EventTarget {
  readonly tagName: string;
  readonly dataset: Record<string, string> = {};
  readonly style = new FakeStyle();
  readonly children: FakeElement[] = [];
  parentElement: FakeElement | null = null;
  hidden = false;
  ariaHidden: string | null = null;
  /** A canvas's own size, which is not its box. */
  width = 0;
  height = 0;
  /** Where the element is on the viewport. A test moves it by assigning. */
  rect = { x: 0, y: 0, width: 0, height: 0 };
  /** How many times it was asked where it is. */
  measured = 0;
  /** What a canvas draws with, or null for a browser that gives no 2D context. */
  pen: FakePen | null = new FakePen(this);

  constructor(tagName = "div") {
    super();
    this.tagName = tagName.toUpperCase();
  }

  append(...nodes: FakeElement[]): void {
    for (const node of nodes) {
      node.remove();
      node.parentElement = this;
      this.children.push(node);
    }
  }

  remove(): void {
    const siblings = this.parentElement?.children;
    if (siblings) siblings.splice(siblings.indexOf(this), 1);
    this.parentElement = null;
  }

  replaceChildren(...nodes: FakeElement[]): void {
    for (const child of [...this.children]) child.remove();
    this.append(...nodes);
  }

  get firstElementChild(): FakeElement | null {
    return this.children[0] ?? null;
  }

  get childElementCount(): number {
    return this.children.length;
  }

  contains(other: unknown): boolean {
    for (let node = other; node instanceof FakeElement; node = node.parentElement) {
      if (node === this) return true;
    }
    return false;
  }

  matches(): boolean {
    return false;
  }

  getBoundingClientRect(): { x: number; y: number; width: number; height: number } {
    this.measured += 1;
    return { ...this.rect };
  }

  getContext(kind: string): FakePen | null {
    return kind === "2d" ? this.pen : null;
  }
}

/** What `new ImageData(w, h)` gives: transparent black, four bytes a pixel. */
export class FakeImageData {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
}

/** A fake where the code under test expects the real thing. */
export const real = (element: FakeElement) => element as unknown as HTMLElement;

/**
 * Stands the fakes in for the globals meniscus reads, until `vi.unstubAllGlobals()`.
 * The body is a new one each time, so one test's layer is never another's.
 */
export function installDom(): { body: FakeElement } {
  const body = new FakeElement("body");
  vi.stubGlobal("HTMLElement", FakeElement);
  vi.stubGlobal("Element", FakeElement);
  vi.stubGlobal("ImageData", FakeImageData);
  vi.stubGlobal("document", { body, createElement: (tag: string) => new FakeElement(tag) });
  return { body };
}
