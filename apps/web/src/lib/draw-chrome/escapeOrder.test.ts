import { describe, expect, it } from "vitest";
import { escapeStep, type EscapeState } from "./escapeOrder.ts";

const NOTHING: EscapeState = {
  overlay: false,
  show: false,
  message: false,
  choice: false,
  home: false,
  card: false,
  selection: false,
  panel: false,
};

describe("escapeStep", () => {
  it("leaves one thing a press, the nearest first, until nothing is left", () => {
    const state: EscapeState = {
      overlay: true,
      show: true,
      message: true,
      choice: true,
      home: true,
      card: true,
      selection: true,
      panel: true,
    };
    const left: string[] = [];
    for (let step = escapeStep(state); step !== null; step = escapeStep(state)) {
      left.push(step);
      state[step] = false;
    }
    expect(left).toEqual([
      "overlay",
      "show",
      "message",
      "choice",
      "home",
      "card",
      "selection",
      "panel",
    ]);
  });

  it("goes to the board before it lets the selection go", () => {
    expect(escapeStep({ ...NOTHING, home: true, selection: true })).toBe("home");
  });

  it("turns a scene back before it lets go of it", () => {
    expect(escapeStep({ ...NOTHING, card: true, selection: true, panel: true })).toBe("card");
  });

  it("shuts the panel only when nothing is selected", () => {
    expect(escapeStep({ ...NOTHING, selection: true, panel: true })).toBe("selection");
    expect(escapeStep({ ...NOTHING, panel: true })).toBe("panel");
    expect(escapeStep(NOTHING)).toBeNull();
  });
});
