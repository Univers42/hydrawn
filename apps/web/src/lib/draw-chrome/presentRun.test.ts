import { describe, expect, it } from "vitest";
import { presentRun, remoteFocus, remoteKey, type RemoteFocus } from "./presentRun.ts";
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
  const table: [RemoteFocus, string[], string][] = [
    ["box", ["0", "9", "Backspace", "Delete"], "type"],
    ["box", ["Enter"], "nothing"],
    ["box", ["Escape"], "close"],
    ["box", ["PageDown", "PageUp", "ArrowRight", "ArrowLeft", "Home", "End", "b", "w"], "show"],
    ["cardButton", ["Enter", " "], "press"],
    ["cardButton", ["Escape"], "close"],
    ["cardButton", ["PageDown", "PageUp", "ArrowDown", "Home", "End", "b", "W", "3"], "show"],
    ["card", ["Escape"], "close"],
    ["card", ["Enter", " ", "PageDown", "b"], "show"],
    ["barButton", ["Enter", " "], "press"],
    ["barButton", ["Escape", "PageDown", "ArrowRight", "b"], "show"],
    ["elsewhere", ["Enter", " ", "Escape", "PageDown", "3", "Backspace"], "show"],
  ];
  it.each(table)("in %s, %j: %s", (on, keys, does) => {
    for (const key of keys) expect(remoteKey(key, on), key).toBe(does);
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
