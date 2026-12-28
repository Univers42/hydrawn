import { describe, expect, it, vi } from "vitest";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import { planShots, renderVideo, type RenderDeps, type Shot } from "./videoExport.ts";

const SCENES: PlayerScene[] = [
  { frameId: "one", drawMs: 200, holdMs: 100, transition: "fly" },
  { frameId: "two", drawMs: 100, holdMs: 100, transition: "cut" },
  { frameId: "three", drawMs: 0, holdMs: 100, transition: "fly" },
];

describe("planShots", () => {
  // 10 frames a second: one shot every 100 ms.
  const shots = planShots(SCENES, 10, () => 400);

  it("gives each scene its drawing and its hold, a frame apart", () => {
    const of = (index: number) =>
      shots.filter(
        (shot): shot is Extract<Shot, { kind: "scene" }> =>
          shot.kind === "scene" && shot.index === index,
      );
    expect(of(0).map((shot) => shot.tMs)).toEqual([0, 100, 200]);
    expect(of(1).map((shot) => shot.tMs)).toEqual([0, 100]);
    expect(of(2).map((shot) => shot.tMs)).toEqual([0]);
  });

  it("flies into a scene when the one before gives way by flying, and cuts otherwise", () => {
    const kinds = shots.map((shot) => `${shot.kind}:${shot.index}`);
    expect(kinds).toEqual([
      "scene:0",
      "scene:0",
      "scene:0",
      // One flies: three shots on the way to two (a 400 ms flight, less its two ends).
      "fly:1",
      "fly:1",
      "fly:1",
      "scene:1",
      "scene:1",
      // Two cuts: three is simply there.
      "scene:2",
    ]);
  });

  it("puts a flight's shots strictly between its ends", () => {
    const way = shots.filter((shot): shot is Extract<Shot, { kind: "fly" }> => shot.kind === "fly");
    expect(way.map((shot) => shot.at)).toEqual([0.25, 0.5, 0.75]);
  });

  it("opens on the first scene, and gives a scene with no length one frame all the same", () => {
    expect(shots[0]).toEqual({ kind: "scene", index: 0, tMs: 0 });
    const blank: PlayerScene[] = [{ frameId: "x", drawMs: 0, holdMs: 0, transition: "fly" }];
    expect(planShots(blank, 30, () => 0)).toEqual([{ kind: "scene", index: 0, tMs: 0 }]);
    expect(planShots([], 30, () => 0)).toEqual([]);
  });
});

function setup(options: { cancelAfter?: number } = {}) {
  const log: string[] = [];
  const progress: number[] = [];
  let taken = 0;
  const deps: RenderDeps = {
    // Scenes side by side, 1000 apart, each fitted at scale 1.
    cameraFor: (index) => ({ x: -index * 1000, y: 0, scale: 1 }),
    viewport: () => ({ width: 800, height: 600 }),
    setCamera: (camera) => void log.push(`camera ${Math.round(camera.x)}`),
    show: (frameId, tMs) => void log.push(`show ${frameId} ${Math.round(tMs)}`),
    clear: vi.fn(() => void log.push("clear")),
    painted: async (moved) => void log.push(moved ? "painted after a move" : "painted"),
    take: async (timestampMs, durationMs) => {
      taken += 1;
      log.push(`take ${Math.round(timestampMs)}+${Math.round(durationMs)}`);
    },
    onProgress: (fraction) => void progress.push(fraction),
    cancelled: () => options.cancelAfter !== undefined && taken >= options.cancelAfter,
  };
  return { deps, log, progress };
}

describe("renderVideo", () => {
  const TWO: PlayerScene[] = [
    { frameId: "one", drawMs: 100, holdMs: 100, transition: "cut" },
    { frameId: "two", drawMs: 100, holdMs: 0, transition: "fly" },
  ];

  it("shows, waits for the paint, and only then takes — every frame, in order", async () => {
    const { deps, log } = setup();
    const result = await renderVideo(TWO, 10, deps);
    expect(log).toEqual([
      "camera 0",
      "show one 0",
      "painted after a move",
      "take 0+100",
      // The same scene, the same camera: it is not set again, and nothing has to settle.
      "show one 100",
      "painted",
      "take 100+100",
      "camera -1000",
      "show two 0",
      "painted after a move",
      "take 200+100",
      "clear",
    ]);
    expect(result).toEqual({ complete: true, frames: 3, durationMs: 300 });
  });

  it("empties the scene it is flying to, and moves the camera along the way", async () => {
    const flying: PlayerScene[] = [
      { frameId: "one", drawMs: 0, holdMs: 100, transition: "fly" },
      { frameId: "two", drawMs: 100, holdMs: 0, transition: "fly" },
    ];
    const { deps, log } = setup();
    await renderVideo(flying, 10, deps);
    // After the first scene's one frame, everything shown is scene two with nothing drawn.
    const shown = log.filter((line) => line.startsWith("show"));
    expect(shown[0]).toBe("show one 0");
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.slice(1).every((line) => line === "show two 0")).toBe(true);

    const xs = log
      .filter((line) => line.startsWith("camera"))
      .map((line) => Number(line.split(" ")[1]));
    expect(xs[0], "it starts on the first scene").toBe(0);
    expect(xs.at(-1), "and lands on the second, exactly").toBe(-1000);
    // The flight pulls back on the way, so the cameras between are not on a straight
    // line: only that there are some is asserted, and that each is its own.
    expect(new Set(xs).size).toBeGreaterThan(3);
  });

  it("reports how far it is, ending at the whole", async () => {
    const { deps, progress } = setup();
    await renderVideo(TWO, 10, deps);
    expect(progress).toEqual([1 / 3, 2 / 3, 1]);
  });

  it("stops when cancelled, says it is not complete, and leaves the board as it is", async () => {
    const { deps, log } = setup({ cancelAfter: 1 });
    const result = await renderVideo(TWO, 10, deps);
    expect(result).toEqual({ complete: false, frames: 1, durationMs: 100 });
    expect(log.at(-1)).toBe("clear");
    expect(log.filter((line) => line.startsWith("take"))).toHaveLength(1);
  });

  it("leaves the board as it is when taking a frame fails, and lets the failure through", async () => {
    const { deps } = setup();
    deps.take = async () => {
      throw new Error("the encoder gave up");
    };
    await expect(renderVideo(TWO, 10, deps)).rejects.toThrow("the encoder gave up");
    expect(deps.clear).toHaveBeenCalledOnce();
  });
});
