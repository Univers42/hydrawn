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

  it("moves nothing when the engine does not take it", () => {
    const board = engine(false);
    expect(
      addInSight(board, JSON.stringify(file), { x: 0, y: 0 }, () => expect.fail("measured")),
    ).toBe(false);
    expect(board.calls).toHaveLength(1);
  });
});
