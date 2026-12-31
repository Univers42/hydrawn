import { describe, expect, it } from "vitest";
import {
  nextStop,
  presentRun,
  remoteFocus,
  remoteKey,
  type RemoteCardUp,
  type RemoteFocus,
} from "./presentRun.ts";
import { presentKeyAction, type PresentAction } from "./presentation.ts";

describe("presentRun", () => {
  // What `onPresentKeydown` did with each action before it was moved here, line by line.
  const table: [PresentAction | null, "black" | "white" | null, unknown][] = [
    ["exit", null, { do: "exit" }],
    ["exit", "black", { do: "exit" }],
    ["black", null, { do: "blank", to: "black" }],
    ["black", "black", { do: "blank", to: null }],
    ["black", "white", { do: "blank", to: "black" }],
    ["white", null, { do: "blank", to: "white" }],
    ["white", "white", { do: "blank", to: null }],
    ["white", "black", { do: "blank", to: "white" }],
    ["next", null, { do: "step", step: "next" }],
    ["prev", null, { do: "step", step: "prev" }],
    ["home", null, { do: "step", step: "home" }],
    ["end", null, { do: "step", step: "end" }],
    ["next", "black", { do: "blank", to: null }],
    ["prev", "white", { do: "blank", to: null }],
    ["home", "black", { do: "blank", to: null }],
    ["end", "black", { do: "blank", to: null }],
    ["pause", null, { do: "pause" }],
    ["pause", "black", { do: "blank", to: null }],
    [{ goto: 4 }, null, { do: "goto", index: 4 }],
    [{ goto: 0 }, null, { do: "goto", index: 0 }],
    [{ goto: 4 }, "black", { do: "blank", to: null }],
    [null, null, null],
    [null, "black", null],
  ];
  it.each(table)("%o on a screen blanked %s", (action, blank, does) => {
    expect(presentRun(action, blank)).toEqual(does);
  });

  it("a clicker's keys still step", () => {
    expect(presentRun(presentKeyAction("PageDown"), null)).toEqual({ do: "step", step: "next" });
  });
});

describe("a key while the remote's card may be up", () => {
  const steps = ["PageDown", "PageUp", "ArrowRight", "ArrowLeft", "Home", "End", "b", "W"];
  const table: [RemoteCardUp, RemoteFocus, string[], string][] = [
    // The number is being typed.
    ["number", "box", ["0", "9", "Backspace", "Delete"], "type"],
    ["number", "box", ["Enter", " "], "nothing"],
    // The number was the right one, and Enter was pressed after it out of habit.
    ["number", "card", ["Enter", " "], "nothing"],
    ["number", "cardButton", ["Enter", " "], "press"],
    ["number", "barButton", ["Enter", " "], "press"],
    ["number", "elsewhere", ["Enter", " "], "show"],
    // Wherever the focus is, a digit is for the box: never a slide to go to.
    ["number", "elsewhere", ["0", "4", "9", "Backspace"], "box"],
    ["number", "card", ["4", "Backspace"], "box"],
    ["number", "cardButton", ["4"], "box"],
    ["number", "barButton", ["4"], "box"],
    // A card with no box: a digit is the show's.
    ["other", "cardButton", ["Enter", " "], "press"],
    ["other", "cardButton", ["3"], "show"],
    ["other", "card", ["Enter", " "], "show"],
    ["other", "elsewhere", ["Enter", " ", "3"], "show"],
    ["other", "barButton", ["Enter", " "], "press"],
    [null, "barButton", ["Enter", " "], "press"],
    [null, "barButton", ["Escape", "3"], "show"],
    [null, "elsewhere", ["Enter", " ", "Escape", "3", "Backspace"], "show"],
  ];
  it.each(table)("card %s, focus in %s, %j: %s", (card, on, keys, does) => {
    for (const key of keys) expect(remoteKey(key, on, card), key).toBe(does);
  });

  const everywhere: RemoteFocus[] = ["box", "cardButton", "card", "barButton", "elsewhere"];
  it.each(everywhere)("Escape closes the card first, and a clicker works: in %s", (on) => {
    for (const card of ["number", "other"] as const) {
      expect(remoteKey("Escape", on, card)).toBe("close");
      for (const key of steps) expect(remoteKey(key, on, card), key).toBe("show");
    }
  });

  it("Tab goes round the card and the bar, and from anywhere else into the card", () => {
    // Five stops, the card's from the third on.
    expect(nextStop(5, 2, 2, false)).toBe(3);
    expect(nextStop(5, 2, 4, false)).toBe(0);
    expect(nextStop(5, 2, 0, true)).toBe(4);
    expect(nextStop(5, 2, 3, true)).toBe(2);
    expect(nextStop(5, 2, -1, false)).toBe(2);
    expect(nextStop(5, 2, -1, true)).toBe(4);
  });

  it("knows where the focus is", () => {
    const target = (tagName: string, ...inside: string[]): Element =>
      ({
        tagName,
        closest: (selector: string) => (inside.some((each) => selector.includes(each)) ? {} : null),
      }) as unknown as Element;
    expect(remoteFocus(target("INPUT", "data-remote-card"))).toBe("box");
    expect(remoteFocus(target("BUTTON", "data-remote-card"))).toBe("cardButton");
    expect(remoteFocus(target("DIV", "data-remote-card"))).toBe("card");
    expect(remoteFocus(target("BUTTON", "data-remote-open"))).toBe("barButton");
    expect(remoteFocus(target("BUTTON"))).toBe("elsewhere");
    expect(remoteFocus(null)).toBe("elsewhere");
  });
});
