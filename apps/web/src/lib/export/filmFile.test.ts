import { describe, expect, it } from "vitest";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import { filmFile, filmLayout, type FilmMeasure } from "./filmFile.ts";
import { filmFlights, filmLengthMs, planFilm } from "./videoExport.ts";

const scene = (
  frameId: string,
  ms: number,
  transition: PlayerScene["transition"],
): PlayerScene => ({
  frameId,
  drawMs: 100,
  holdMs: ms - 100,
  transition,
});

const LEFT: Record<string, number> = { one: 0, two: 2500, three: 9000 };

/** A board of three scenes of 1600 by 900 side by side, as the engine measures it. */
const board: FilmMeasure = {
  filmFacts: () => ({ rate: 25 }),
  filmSize: (_shape, side, widest) => {
    const wide = Math.min((side * 16) / 9, widest ?? Infinity);
    return { width: wide, height: (wide * 9) / 16, barred: widest === undefined ? 0 : 1 };
  },
  filmFit: (frameId, width) => {
    const at = LEFT[frameId];
    return at === undefined ? null : { x: (-at * width) / 1600, y: 0, scale: width / 1600 };
  },
};

const PICKS = { shape: "scenes", side: 1080 } as const;
const FLYING = [scene("one", 1500, "fly"), scene("two", 1010, "fly"), scene("three", 700, "cut")];

describe("filmFile", () => {
  it("is as long as the film that is then made, the camera's flights in it", () => {
    const file = filmFile(board, FLYING, PICKS, "mp4")!;
    expect(file).toMatchObject({ width: 1920, height: 1080, rate: 25, barred: 0 });
    const wayTo = filmFlights((index) => board.filmFit(FLYING[index]!.frameId, 1920, 1080)!, file);
    const { shots } = planFilm(FLYING, 25, (_, to) => wayTo(to).durationMs);
    expect(file.lengthMs).toBe((shots.length * 1000) / 25);
    // The scenes alone come to 3.21 s: what she was told, whatever the camera did.
    expect(file.lengthMs, "two flights of a second or so").toBeGreaterThan(4500);
    const cutting = FLYING.map((each) => ({ ...each, transition: "cut" as const }));
    expect(filmFile(board, cutting, PICKS, "mp4")!.lengthMs).toBe(3200);
  });

  it("is a GIF's own size and rate for a GIF, whatever was picked for a video", () => {
    for (const side of [720, 1080]) {
      const gif = filmFile(board, FLYING, { ...PICKS, side }, "gif")!;
      expect(gif).toMatchObject({ width: 480, height: 270, rate: 10, barred: 1 });
      expect(gif.lengthMs % 100, "a whole number of its pictures").toBe(0);
    }
  });

  it("is nothing without a scene", () => {
    expect(filmFile(board, [], PICKS, "mp4")).toBeNull();
    expect(filmFile({ ...board, filmSize: () => null }, FLYING, PICKS, "mp4")).toBeNull();
  });
});

describe("filmLayout, which the timeline is drawn from", () => {
  it("is as long as the file, for a film that glides", () => {
    const layout = filmLayout(board, FLYING, PICKS)!;
    expect(layout.lengthMs).toBe(filmFile(board, FLYING, PICKS, "mp4")!.lengthMs);
    expect(layout.lengthMs, "the glides are in it").toBeGreaterThan(4500);
    expect(layout.places.map((place) => place.frameId)).toEqual(["one", "two", "three"]);
    expect(layout.places.map((place) => place.flyMs > 0)).toEqual([false, true, true]);
    const last = layout.places.at(-1)!;
    // The file is a whole number of pictures: the last scene ends within half of one.
    expect(Math.abs(last.startMs + last.lengthMs - layout.lengthMs)).toBeLessThanOrEqual(20);
  });

  it("is nothing without a scene", () => {
    expect(filmLayout(board, [], PICKS)).toBeNull();
    expect(filmLayout({ ...board, filmSize: () => null }, FLYING, PICKS)).toBeNull();
  });
});

describe("filmLengthMs", () => {
  it("is the plan's length for any scenes, at every rate", () => {
    const flightMs = (_from: number, to: number) => 730 + to * 41.7;
    for (const fps of [10, 24, 25, 30, 60]) {
      for (let count = 0; count < 12; count++) {
        const scenes = Array.from({ length: count }, (_, index) =>
          scene(`s${index}`, 5 + ((index * 517) % 900), index % 3 === 0 ? "fly" : "cut"),
        );
        const { shots } = planFilm(scenes, fps, flightMs);
        expect(filmLengthMs(scenes, fps, flightMs), `${count} at ${fps}`).toBe(
          (shots.length * 1000) / fps,
        );
      }
    }
  });
});

it("asks the first listed scene for its picture size", () => {
  let first: string | undefined;
  filmFile(
    {
      ...board,
      filmSize: (shape, side, widest, ofScene) => {
        first = ofScene;
        return board.filmSize(shape, side, widest);
      },
    },
    FLYING.slice(1),
    PICKS,
    "mp4",
  );
  expect(first).toBe("two");
});
