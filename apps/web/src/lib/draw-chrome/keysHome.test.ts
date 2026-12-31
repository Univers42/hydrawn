import { describe, expect, it } from "vitest";
import { keepsTheKeys, type Asked } from "./keysHome.ts";

/** An element as the question asks it: its tag, and what it is inside of. */
const thing = (tagName: string, more: { type?: string; inside?: string } = {}): Asked =>
  ({
    tagName,
    type: more.type,
    closest: (selector: string) =>
      more.inside !== undefined && selector.includes(more.inside) ? {} : null,
  }) as unknown as Asked;

describe("keepsTheKeys, once a press is over", () => {
  it("gives the board its keys back after a slider, a tick box and a button", () => {
    expect(keepsTheKeys(thing("INPUT", { type: "range" }))).toBe(false);
    expect(keepsTheKeys(thing("INPUT", { type: "checkbox" }))).toBe(false);
    expect(keepsTheKeys(thing("BUTTON"))).toBe(false);
  });

  it("leaves them with a text, a list, a page in the board and what is open over it", () => {
    expect(keepsTheKeys(thing("TEXTAREA"))).toBe(true);
    expect(keepsTheKeys(thing("INPUT", { type: "text" }))).toBe(true);
    expect(keepsTheKeys(thing("INPUT", { type: "number" }))).toBe(true);
    expect(keepsTheKeys(thing("SELECT"))).toBe(true);
    expect(keepsTheKeys(thing("IFRAME"))).toBe(true);
    expect(keepsTheKeys(thing("BUTTON", { inside: '[role="menu"]' }))).toBe(true);
    expect(keepsTheKeys(thing("BUTTON", { inside: '[role="alertdialog"]' }))).toBe(true);
    expect(keepsTheKeys(thing("INPUT", { type: "range", inside: "[popover]" }))).toBe(true);
  });
});
