import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { fieldDone, fieldEntered, fieldSpoke, pressedAway } from "./focusHandback.ts";

/**
 * Which fields the panel's Enter and Escape are for, and what each does to one. The keys
 * reaching the board is `e2e/keysAfterPanelField.spec.ts`'s to show; this is the deciding.
 */

// The root a field in no shadow root is in; every field here is in one of its own.
beforeAll(() => {
  vi.stubGlobal("document", { activeElement: null, querySelector: () => null });
});
afterAll(() => {
  vi.unstubAllGlobals();
});

interface Where {
  type?: string;
  tagName?: string;
  /** What `closest` finds: the panel, a tablet's popover, a picker with keys of its own. */
  inside?: readonly string[];
  value?: string;
}

const PANEL = ".draw-panel";
const DIALOG = '[role="dialog"]';
const OWN_KEYS = "[data-own-keys]";

function field(where: Where = {}) {
  const { type = "number", tagName = "INPUT", inside = [PANEL], value = "3" } = where;
  const said: string[] = [];
  const root = {
    nodeType: 11,
    host: {},
    activeElement: null,
    querySelector: (selector: string) =>
      selector.includes('role="application"') ? { focus: () => said.push("board") } : null,
  };
  const node = {
    tagName,
    type,
    value,
    blur: () => said.push("left"),
    closest: (selector: string) => (inside.includes(selector) ? {} : null),
    getRootNode: () => root,
    dispatchEvent: (event: Event) => said.push(`${event.type} ${node.value}`),
  };
  return { node: node as unknown as HTMLInputElement, said };
}

function press(key: string, target: HTMLInputElement, isComposing = false) {
  const kept: string[] = [];
  const done = fieldDone({
    key,
    target,
    isComposing,
    preventDefault: () => kept.push("prevented"),
    stopPropagation: () => kept.push("stopped"),
  });
  return { done, kept };
}

describe("Enter and Escape in a field of the panel", () => {
  it("leave it for the board, and are heard by nobody else", () => {
    for (const key of ["Enter", "Escape"]) {
      const { node, said } = field();
      fieldEntered(node);
      expect(press(key, node)).toEqual({ done: true, kept: ["prevented", "stopped"] });
      expect(said, key).toEqual(["left", "board"]);
    }
  });

  it("are the field's on a tablet, whose rows are inside a dialog", () => {
    expect(press("Enter", field({ inside: [PANEL, DIALOG] }).node).done).toBe(true);
  });

  it("are not taken from anything else", () => {
    const others: [string, Where][] = [
      ["a picker that has keys of its own", { inside: [PANEL, DIALOG, OWN_KEYS] }],
      ["a field outside the panel", { inside: [] }],
      ["a slider", { type: "range" }],
      ["a box to tick", { type: "checkbox" }],
      ["a script's sentence", { tagName: "TEXTAREA" }],
      ["a button", { tagName: "BUTTON" }],
    ];
    for (const [what, where] of others) {
      const { node, said } = field(where);
      expect(press("Enter", node), what).toEqual({ done: false, kept: [] });
      expect(said, what).toEqual([]);
    }
    expect(press("5", field().node).done, "a digit is typing").toBe(false);
    expect(press("Enter", field().node, true).done, "a word being composed").toBe(false);
  });
});

describe("Escape", () => {
  it("puts back what the field had, and tells its row only what the row was told", () => {
    const only = (events: readonly string[]) => {
      const { node, said } = field({ value: "3" });
      fieldEntered(node);
      node.value = "9";
      for (const type of events) fieldSpoke({ type, target: node });
      press("Escape", node);
      expect(node.value).toBe("3");
      return said;
    };
    expect(only([])).toEqual(["left", "board"]);
    expect(only(["input"])).toEqual(["input 3", "left", "board"]);
    expect(only(["input", "change"])).toEqual(["input 3", "change 3", "left", "board"]);
  });

  it("puts back the value of the last time she entered it", () => {
    const { node } = field({ value: "3" });
    fieldEntered(node);
    node.value = "4";
    press("Enter", node);
    fieldEntered(node);
    node.value = "5";
    press("Escape", node);
    expect(node.value).toBe("4");
  });

  it("says nothing of a field nobody typed in", () => {
    const { node, said } = field();
    fieldEntered(node);
    press("Escape", node);
    expect(said).toEqual(["left", "board"]);
  });
});

describe("a press somewhere else", () => {
  const on = (inside: readonly string[]) => field({ tagName: "BUTTON", inside }).node;
  const heard = (type: string, target: EventTarget, typing = field()) => {
    pressedAway({ type, target }, { activeElement: typing.node });
    return typing.said;
  };

  it("takes the value as it lands on the board, and as it is clicked in the panel", () => {
    expect(heard("pointerdown", on([]))).toEqual(["left", "board"]);
    expect(heard("click", on([])), "once").toEqual([]);
    expect(heard("pointerdown", on([PANEL])), "not before the button is let go").toEqual([]);
    expect(heard("click", on([PANEL]))).toEqual(["left", "board"]);
  });

  it("is not one on the field itself, nor one while nothing is typed in the panel", () => {
    const itself = field();
    expect(heard("click", itself.node, itself), "its own arrows").toEqual([]);
    expect(heard("pointerdown", on([]), field({ inside: [PANEL, OWN_KEYS] }))).toEqual([]);
    expect(() =>
      pressedAway({ type: "click", target: null }, { activeElement: null }),
    ).not.toThrow();
  });
});
