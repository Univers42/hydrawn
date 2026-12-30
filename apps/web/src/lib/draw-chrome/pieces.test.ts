import { describe, expect, it } from "vitest";
import { MAX_WAIT_MS } from "@drawnosaurus/contract";
import type { PieceBegun } from "@osionos/draw-engine/types";
import { PIECE_WORDS_EN, PIECE_WORDS_FR, pauseSeconds, pieceSays, readPause } from "./pieces.ts";

const begun: PieceBegun = {
  scene: "s",
  piece: 8,
  first: false,
  kept: false,
  steps: false,
  wait: null,
};

describe("what a press of Next piece says", () => {
  it("names the piece, and the pause when there is one", () => {
    expect(pieceSays(begun).text).toBe("Piece 8");
    expect(pieceSays({ ...begun, wait: 1000 }).text).toBe("Piece 8, after a pause");
    expect(pieceSays(begun, PIECE_WORDS_FR).text).toBe("Morceau 8");
  });

  it("says on the first press what it has just made of the scene", () => {
    const first = { ...begun, piece: 2, first: true };
    // That it comes together now, and the way back.
    expect(pieceSays(first).text).toMatch(/^Everything drawn so far is piece 1.*together.*Undo/);
    expect(pieceSays(first, PIECE_WORDS_FR).text).toMatch(/morceau 1.*ensemble.*Annulez/);
    // The pause is not lost behind it.
    expect(pieceSays({ ...first, wait: 1000 }).text).toMatch(/piece 1.*Piece 2, after a pause$/);
  });

  it("says of a scene she had animated that it stays as it is, and offers nothing over that", () => {
    const kept = { ...begun, piece: 5, first: true, kept: true };
    expect(pieceSays(kept).text).toMatch(/keeps its order and the way it comes in\. Piece 5\.$/);
    expect(pieceSays(kept, PIECE_WORDS_FR).text).toMatch(/garde son ordre.*Morceau 5\.$/);
    expect(pieceSays(kept).offer).toBeNull();
  });

  it("offers to play the scene in steps once, as it is cut, and never one that does", () => {
    expect(pieceSays({ ...begun, piece: 2, first: true }).offer).toBe("s");
    // Pressed in an empty scene: no other press of it is the first.
    expect(pieceSays({ ...begun, piece: 1 }).offer).toBe("s");
    expect(pieceSays(begun).offer).toBeNull();
    expect(pieceSays({ ...begun, piece: 2, first: true, steps: true }).offer).toBeNull();
  });

  it("says why when there is no piece to begin", () => {
    // And how there comes to be a scene.
    const none = pieceSays({ none: "no-scene" });
    expect(none.text).toMatch(/^Draw in a scene first\..*Frame tool/);
    expect(none.offer).toBeNull();
    expect(pieceSays({ none: "at-once" }).text).toMatch(/there at once/);
  });
});

describe("a pause", () => {
  it("is typed in seconds, with a point or a comma, and held to what the engine keeps", () => {
    expect(readPause("1.5")).toBe(1500);
    expect(readPause("0,25")).toBe(250);
    expect(readPause("0")).toBe(0);
    expect(readPause("-3")).toBe(0);
    expect(readPause("99999")).toBe(MAX_WAIT_MS);
    expect(readPause("")).toBeNull();
    expect(readPause("soon")).toBeNull();
    expect(pauseSeconds(1500)).toBe(1.5);
    expect(pauseSeconds(null)).toBe(0);
  });
});

describe("the words", () => {
  it("give every button and sentence in both languages, no two buttons alike", () => {
    for (const words of [PIECE_WORDS_EN, PIECE_WORDS_FR]) {
      const buttons = [words.next, words.nextAfterPause, words.inSteps, words.forget];
      expect(new Set(buttons).size).toBe(buttons.length);
      expect(words.which(7)).toContain("7");
    }
    expect(PIECE_WORDS_EN.pause(1.5)).toBe("Pause before it — 1.5 s");
    expect(PIECE_WORDS_FR.pause(1.5)).toBe("Pause avant — 1,5 s");
  });
});
