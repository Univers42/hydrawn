import { describe, expect, it } from "vitest";
import { addInSight } from "./addInSight.ts";

const file = { type: "osidraw", version: 1, elements: [{ id: "one", type: "rectangle" }] };

describe("a scene added to this drawing", () => {
  const engine = (takes: boolean) => {
    const calls: unknown[][] = [];
    return {
      calls,
      screenToWorld: (x: number, y: number) => ({ x: x * 2, y: y * 2 }),
      insertJson: (json: string, at?: { x: number; y: number }) => {
        calls.push(["insert", JSON.parse(json), at]);
        return takes;
      },
      zoomToFitSelectionInViewport: () => void calls.push(["fit"]),
    };
  };

  it("goes about the middle of the view, fitted once the panel it opens is measured", async () => {
    const board = engine(true);
    let opened = (): void => {};
    const panel = new Promise<void>((resolve) => (opened = resolve));
    const room = () => panel.then(() => void board.calls.push(["measure"]));
    expect(addInSight(board, JSON.stringify(file), { x: 400, y: 300 }, room)).toBe(true);
    await Promise.resolve();
    expect(board.calls, "not before").toEqual([["insert", file, { x: 800, y: 600 }]]);
    opened();
    await expect.poll(() => board.calls.slice(1)).toEqual([["measure"], ["fit"]]);
  });

  it("takes another way in when it is handed one, and lands and fits the same", async () => {
    const board = engine(true);
    const scenes: unknown[][] = [];
    const insert = (json: string, at: { x: number; y: number }): boolean => {
      scenes.push([JSON.parse(json), at]);
      return true;
    };
    const room = () => Promise.resolve().then(() => void board.calls.push(["measure"]));
    expect(addInSight(board, JSON.stringify(file), { x: 400, y: 300 }, room, insert)).toBe(true);
    expect(scenes, "through the way handed in").toEqual([[file, { x: 800, y: 600 }]]);
    await expect.poll(() => board.calls).toEqual([["measure"], ["fit"]]);
  });

  it("does not fit when that other way refuses it", () => {
    const board = engine(true);
    const room = () => expect.fail("measured");
    expect(addInSight(board, JSON.stringify(file), { x: 0, y: 0 }, room, () => false)).toBe(false);
    expect(board.calls).toHaveLength(0);
  });

  it("moves nothing when the engine does not take it", () => {
    const board = engine(false);
    expect(
      addInSight(board, JSON.stringify(file), { x: 0, y: 0 }, () => expect.fail("measured")),
    ).toBe(false);
    expect(board.calls).toHaveLength(1);
  });
});
