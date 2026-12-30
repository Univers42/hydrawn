import { describe, expect, it, vi } from "vitest";
import type { PlayerScene } from "../draw-chrome/scenePlayer.ts";
import {
  filmFlights,
  filmLengthMs,
  filmPlaces,
  planFilm,
  renderFilm,
  type RenderDeps,
  type Shot,
} from "./videoExport.ts";

const scene = (
  frameId: string,
  ms: number,
  transition: PlayerScene["transition"] = "cut",
): PlayerScene => ({ frameId, drawMs: 0, holdMs: ms, transition });

const SCENES: PlayerScene[] = [
  { frameId: "one", drawMs: 200, holdMs: 100, transition: "fly" },
  { frameId: "two", drawMs: 100, holdMs: 100, transition: "cut" },
  { frameId: "three", drawMs: 0, holdMs: 100, transition: "fly" },
];

/** Where each scene is meant to begin, in milliseconds. */
function planned(scenes: readonly PlayerScene[], flightMs: number): number[] {
  let at = 0;
  return scenes.map((each, index) => {
    if (scenes[index - 1]?.transition === "fly") at += flightMs;
    const began = at;
    at += each.drawMs + each.holdMs;
    return began;
  });
}

describe("filmPlaces", () => {
  it("places each scene after the glide into it", () => {
    expect(filmPlaces(SCENES, () => 400)).toEqual([
      { frameId: "one", flyMs: 0, startMs: 0, lengthMs: 300 },
      { frameId: "two", flyMs: 400, startMs: 700, lengthMs: 200 },
      { frameId: "three", flyMs: 0, startMs: 900, lengthMs: 100 },
    ]);
    expect(filmPlaces([], () => 400)).toEqual([]);
  });

  it("ends the last scene where the film's length and its pictures end", () => {
    const long = Array.from({ length: 40 }, (_, index) =>
      scene(`s${index}`, 400 + ((index * 517) % 900), index % 3 === 0 ? "fly" : "cut"),
    );
    const flightMs = (_from: number, to: number): number => 730 + to;
    const last = filmPlaces(long, flightMs).at(-1)!;
    const end = last.startMs + last.lengthMs;
    // At a picture a millisecond nothing is rounded away.
    expect(filmLengthMs(long, 1000, flightMs)).toBe(end);
    expect(planFilm(long, 1000, flightMs).shots.length).toBe(end);
  });
});

describe("planFilm", () => {
  // 10 pictures a second: one every 100 ms.
  const { shots, spans } = planFilm(SCENES, 10, () => 400);

  it("gives each scene its drawing and its hold, a picture apart", () => {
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
      ...["scene:0", "scene:0", "scene:0"],
      // One flies: the 400 ms of the flight are four pictures.
      ...["fly:1", "fly:1", "fly:1", "fly:1"],
      ...["scene:1", "scene:1"],
      // Two cuts: three is simply there.
      "scene:2",
    ]);
    expect(spans).toEqual([
      { from: 0, to: 3 },
      { from: 7, to: 9 },
      { from: 9, to: 10 },
    ]);
  });

  it("puts a flight's pictures along it by the clock, the last short of its end", () => {
    const way = shots.filter((shot): shot is Extract<Shot, { kind: "fly" }> => shot.kind === "fly");
    expect(way.map((shot) => shot.at)).toEqual([0, 0.25, 0.5, 0.75]);
  });

  it("begins every one of 36 scenes on the picture nearest its time, the last as the first", () => {
    // Lengths off the picture grid, and two flights: what put a film's last cut 213 ms late.
    const scenes = Array.from({ length: 36 }, (_, index) =>
      scene(
        `s${index}`,
        2_013 + ((index * 517) % 1_300),
        index === 7 || index === 20 ? "fly" : "cut",
      ),
    );
    const flight = 733.4;
    const starts = planned(scenes, flight);
    const whole = starts.at(-1)! + scenes.at(-1)!.holdMs;
    for (const fps of [24, 25, 30, 60]) {
      const plan = planFilm(scenes, fps, () => flight);
      const off = plan.spans.map(({ from }, index) => (from * 1000) / fps - starts[index]!);
      expect(
        Math.max(...off.map(Math.abs)),
        `${fps}: the furthest a cut is off`,
      ).toBeLessThanOrEqual(500 / fps + 1e-6);
      expect(Math.abs((plan.shots.length * 1000) / fps - whole)).toBeLessThanOrEqual(
        500 / fps + 1e-6,
      );
      // Nothing is lost or said twice: the spans and the flights are all of the pictures.
      const flying = plan.shots.filter((shot) => shot.kind === "fly").length;
      expect(plan.spans.reduce((sum, { from, to }) => sum + to - from, flying)).toBe(
        plan.shots.length,
      );
    }
  });

  it("counts a scene's clock from its first picture, so a step has as many pictures in each", () => {
    // A scene that begins between two pictures: 40 ms a picture, and a cut at 130 ms.
    const { shots: all, spans: at } = planFilm([scene("a", 130), scene("b", 400)], 25, () => 0);
    expect(at[1]).toEqual({ from: 3, to: 13 });
    const times = all.slice(3).map((shot) => (shot.kind === "scene" ? shot.tMs : Number.NaN));
    // Two pictures to a step of 80 ms: 0 0 1 1 2 2…, never three of one.
    expect(times.map((ms) => Math.floor(ms / 80 + 1e-6))).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });

  it("opens on the first scene, and is never without a picture", () => {
    expect(shots[0]).toEqual({ kind: "scene", index: 0, tMs: 0 });
    const blank = planFilm([scene("x", 0, "fly")], 30, () => 0);
    expect(blank).toEqual({
      shots: [{ kind: "scene", index: 0, tMs: 0 }],
      spans: [{ from: 0, to: 1 }],
    });
    expect(planFilm([], 30, () => 0)).toEqual({ shots: [], spans: [] });
  });
});

function setup(
  scenes: readonly PlayerScene[],
  options: {
    cancelAfter?: number;
    /** How many times each scene says it is not ready before it says it is. */
    notReady?: Record<string, number>;
    cancelWhen?: () => boolean;
  } = {},
) {
  const log: string[] = [];
  const progress: number[] = [];
  let taken = 0;
  // Scenes side by side, 1000 apart, each fitted at scale 1.
  const wayTo = filmFlights((index) => ({ x: -index * 1000, y: 0, scale: 1 }), {
    width: 800,
    height: 600,
  });
  const plan = planFilm(scenes, 10, (_from, to) => wayTo(to).durationMs);
  const deps: RenderDeps = {
    wayTo,
    showScene: (index, tMs, showMs) =>
      void log.push(`show ${scenes[index]!.frameId} ${Math.round(tMs)} @${showMs}`),
    showFlight: (index, at, camera, showMs) =>
      void log.push(
        `fly ${scenes[index]!.frameId} ${at.toFixed(3)} ${Math.round(camera.x)} @${showMs}`,
      ),
    take: vi.fn(async ({ index, cut }) => {
      taken += 1;
      log.push(`take ${index}${cut ? " cut" : ""}`);
    }),
    ready: (index) => {
      const id = scenes[index]!.frameId;
      const waits = options.notReady?.[id] ?? 0;
      if (waits <= 0) return true;
      options.notReady![id] = waits - 1;
      log.push(`not ready ${id}`);
      return false;
    },
    rest: async (waiting) => {
      if (waiting) log.push("wait");
    },
    onProgress: (fraction) => void progress.push(fraction),
    cancelled: () =>
      (options.cancelAfter !== undefined && taken >= options.cancelAfter) ||
      (options.cancelWhen?.() ?? false),
  };
  return { render: () => renderFilm(plan, 10, deps), deps, log, progress };
}

describe("renderFilm", () => {
  const TWO = [scene("one", 200), scene("two", 100, "fly")];

  it("shows a picture and takes it before anything else happens — every one, in order", async () => {
    const { render, log } = setup(TWO);
    expect(await render()).toBe(true);
    expect(log).toEqual([
      "show one 0 @0",
      "take 0 cut",
      "show one 100 @100",
      "take 1",
      // A new scene starts at its own 0; the show's clock is the picture's time in the video.
      "show two 0 @200",
      "take 2 cut",
    ]);
  });

  it("moves the camera along the way, eased, and the show's clock with it", async () => {
    const { render, log } = setup([scene("one", 100, "fly"), scene("two", 100)]);
    await render();
    const way = log.filter((line) => line.startsWith("fly"));
    expect(way.length).toBeGreaterThan(3);
    const at = way.map((line) => Number(line.split(" ")[2]));
    expect(at, "it only ever goes forward").toEqual([...at].sort((a, b) => a - b));
    expect(at.at(-1)).toBeLessThan(1);
    // As the played one does, it sets off and lands gently: a picture in and a picture from
    // the end it has gone far less than a picture's share of the way.
    const share = 1 / way.length;
    expect(at[1], "a picture after it set off").toBeLessThan(share * 0.3);
    expect(1 - at.at(-1)!, "a picture before it lands").toBeLessThan(share * 0.3);
    const clocks = log.filter((line) => /@/.test(line)).map((line) => Number(line.split("@")[1]));
    expect(clocks, "it never starts again").toEqual(clocks.map((_, index) => index * 100));
    expect(log.at(-2)).toMatch(/^show two 0 @/);
  });

  it("shows the same pictures the second time through: a GIF is rendered twice", async () => {
    const { render, log } = setup([scene("one", 200, "fly"), scene("two", 200, "fly")]);
    await render();
    const first = [...log];
    log.length = 0;
    await render();
    expect(log).toEqual(first);
    expect(first.length).toBeGreaterThan(8);
  });

  it("neither shows a scene nor takes a picture of it until it can be shown whole", async () => {
    // Scene two's pictures take two asks to decode.
    const { render, log } = setup(TWO, { notReady: { two: 2 } });
    expect(await render()).toBe(true);
    expect(log.slice(log.indexOf("take 1") + 1)).toEqual([
      ...["not ready two", "wait", "not ready two", "wait"],
      // The wait is nobody's time: the video is as long as its plan, picture for picture.
      ...["show two 0 @200", "take 2 cut"],
    ]);
  });

  it("can be cancelled while it waits for a scene", async () => {
    let asked = 0;
    const { render, deps, log } = setup(TWO, {
      notReady: { one: 1000 },
      cancelWhen: () => asked >= 3,
    });
    const ready = deps.ready;
    deps.ready = (index) => {
      asked += 1;
      return ready(index);
    };
    expect(await render()).toBe(false);
    expect(log.filter((line) => line.startsWith("show"))).toEqual([]);
  });

  it("reports how far it is, ending at the whole", async () => {
    const { render, progress } = setup(TWO);
    await render();
    expect(progress).toEqual([1 / 3, 2 / 3, 1]);
  });

  it("stops when cancelled, and says it is not whole", async () => {
    const { render, deps } = setup(TWO, { cancelAfter: 1 });
    expect(await render()).toBe(false);
    expect(deps.take).toHaveBeenCalledOnce();
  });

  it("lets a failure to take a picture through", async () => {
    const { render, deps } = setup(TWO);
    deps.take = async () => {
      throw new Error("the encoder gave up");
    };
    await expect(render()).rejects.toThrow("the encoder gave up");
  });
});
