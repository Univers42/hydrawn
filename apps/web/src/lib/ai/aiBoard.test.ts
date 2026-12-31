import { describe, expect, it } from "vitest";
import { engineBoard, type BoardDeps, type BoardEngine } from "./aiBoard.ts";

const board = (deps: Partial<BoardDeps> = {}, engine: Partial<BoardEngine> = {}) =>
  engineBoard({
    engine: () =>
      ({ textEditLayout: () => null, gestureElements: () => [], ...engine }) as BoardEngine,
    viewSize: () => ({ width: 800, height: 600 }),
    gesturing: () => false,
    filming: () => false,
    beforeReveal: () => {},
    mermaidToElements: async () => [],
    ...deps,
  });

describe("whether a tool may change the board", () => {
  it("may, when nothing is in hand", () => {
    expect(board().busy()).toBe(false);
  });

  it.each([
    ["a press is under way", board({ gesturing: () => true })],
    ["a video is being made", board({ filming: () => true })],
    ["a text is open", board({}, { textEditLayout: () => ({}) })],
    ["the engine has a gesture in hand", board({}, { gestureElements: () => [{}] })],
  ])("may not while %s", (_why, busy) => {
    expect(busy.busy()).toBe(true);
  });
});
