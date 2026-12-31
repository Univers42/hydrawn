import type { SceneBox } from "@osionos/draw-engine/types";
import { describe, expect, it } from "vitest";
import { NONE_TURNED, cardToTurnBack, isTurned, turnOne, turners } from "./sceneBacks.ts";

const box = (id: string, more: Partial<SceneBox> = {}): SceneBox => ({
  id,
  name: id,
  step: 1,
  layer: 0,
  x: 0,
  y: 0,
  width: 320,
  height: 200,
  nameWidth: 30,
  visible: true,
  ...more,
});
const everywhere = () => true;

describe("one card", () => {
  it("is turned over, and back, and no other with it", () => {
    const over = turnOne(NONE_TURNED, "a");
    expect(isTurned(over, "a")).toBe(true);
    expect(isTurned(over, "b")).toBe(false);
    expect(isTurned(turnOne(over, "a"), "a")).toBe(false);
    expect(isTurned(NONE_TURNED, "a"), "what was handed in is left alone").toBe(false);
  });
});

describe("the button beside a name", () => {
  it("is on what is on the screen and wide enough for it, a finger's being wider", () => {
    const boxes = [box("wide"), box("narrow", { width: 60 }), box("off", { visible: false })];
    expect(turners(boxes, "mouse").map((each) => each.id)).toEqual(["wide", "narrow"]);
    expect(turners(boxes, "touch").map((each) => each.id)).toEqual(["wide"]);
    expect(turners([box("sliver", { width: 40 })], "mouse")).toEqual([]);
  });
});

describe("the card Escape turns back", () => {
  const turned = turnOne(turnOne(NONE_TURNED, "a"), "b");

  it("is the one selected, and nothing while something else is", () => {
    expect(cardToTurnBack(turned, ["a"], everywhere)).toBe("a");
    expect(cardToTurnBack(turned, ["drawing"], everywhere)).toBeNull();
    expect(cardToTurnBack(turned, ["a", "b"], everywhere)).toBeNull();
  });

  it("is the last she turned with nothing selected, of those still on the board", () => {
    expect(cardToTurnBack(turned, [], everywhere)).toBe("b");
    expect(cardToTurnBack(turned, [], (id) => id !== "b")).toBe("a");
    expect(cardToTurnBack(NONE_TURNED, [], everywhere)).toBeNull();
  });
});
