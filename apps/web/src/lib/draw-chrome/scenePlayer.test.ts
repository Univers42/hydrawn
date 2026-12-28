import { describe, expect, it, vi } from "vitest";
import { ScenePlayer, scenesToPlay, type PlayerScene, type PlayerState } from "./scenePlayer.ts";

const SCENES: PlayerScene[] = [
  { frameId: "one", drawMs: 1000, holdMs: 500, transition: "fly" },
  { frameId: "two", drawMs: 400, holdMs: 200, transition: "cut" },
  { frameId: "three", drawMs: 0, holdMs: 300, transition: "fly" },
];

function setup() {
  let now = 0;
  const frames = new Map<number, () => void>();
  let handle = 0;
  const shown: Array<[string, number]> = [];
  const moves: Array<{ index: number; cut: boolean; land: () => void }> = [];
  const states: PlayerState[] = [];
  const clear = vi.fn();
  const player = new ScenePlayer({
    now: () => now,
    raf: (run) => {
      frames.set(++handle, run);
      return handle;
    },
    caf: (id) => void frames.delete(id),
    goTo: (index, cut, land) => moves.push({ index, cut, land }),
    show: (frameId, tMs) => shown.push([frameId, tMs]),
    clear,
    onChange: (state) => states.push(state),
  });
  return {
    player,
    shown,
    moves,
    states,
    clear,
    last: () => states.at(-1)!,
    /** The camera arrives at the scene it was last sent to. */
    land: () => moves.at(-1)!.land(),
    /** Time passes, and the frame the player asked for runs. */
    tick: (ms: number) => {
      now += ms;
      const due = [...frames.values()];
      frames.clear();
      due.forEach((run) => run());
    },
    pending: () => frames.size,
  };
}

describe("ScenePlayer", () => {
  it("empties a scene before the camera gets there, then draws it from the start", () => {
    const { player, shown, moves, last, land, tick } = setup();
    player.play(SCENES);
    expect(last()).toEqual({ status: "playing", index: 0 });
    expect(shown, "nothing of the scene is there when the camera arrives").toEqual([["one", 0]]);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ index: 0, cut: false });

    // The clock does not run during the flight: a long flight eats none of the drawing.
    tick(5000);
    expect(shown).toHaveLength(1);

    land();
    tick(250);
    expect(shown.at(-1)).toEqual(["one", 250]);
    tick(250);
    expect(shown.at(-1)).toEqual(["one", 500]);
  });

  it("holds the finished scene, then goes to the next the way the scene says", () => {
    const { player, shown, moves, last, land, tick } = setup();
    player.play(SCENES);
    land();
    tick(1000);
    expect(last().index, "drawn, and holding").toBe(0);
    tick(499);
    expect(moves).toHaveLength(1);
    tick(2);
    // One gives way by flying; the next scene is emptied before the flight.
    expect(moves.at(-1)).toMatchObject({ index: 1, cut: false });
    expect(shown.at(-1)).toEqual(["two", 0]);
    expect(last()).toEqual({ status: "playing", index: 1 });

    land();
    tick(600);
    // Two gives way by cutting.
    expect(moves.at(-1)).toMatchObject({ index: 2, cut: true });
  });

  it("ends on the last scene, drawn as it is, and says so once", () => {
    const { player, clear, states, last, land, tick, pending } = setup();
    player.play(SCENES, 2);
    land();
    tick(300);
    expect(last()).toEqual({ status: "ended", index: 2 });
    expect(clear, "the board is the board again").toHaveBeenCalledOnce();
    expect(pending()).toBe(0);
    expect(states.filter((state) => state.status === "ended")).toHaveLength(1);
  });

  it("pauses where it is and resumes from there, not from where the clock went", () => {
    const { player, shown, last, land, tick, pending } = setup();
    player.play(SCENES);
    land();
    tick(300);
    player.pause();
    expect(last()).toEqual({ status: "paused", index: 0 });
    expect(pending()).toBe(0);

    tick(10_000);
    expect(shown.at(-1)).toEqual(["one", 300]);

    player.resume();
    expect(last().status).toBe("playing");
    tick(100);
    expect(shown.at(-1)).toEqual(["one", 400]);

    player.toggle();
    expect(last().status).toBe("paused");
    player.toggle();
    expect(last().status).toBe("playing");
  });

  it("stops at once: nothing more is drawn, and the board is the board again", () => {
    const { player, shown, clear, last, land, tick, pending } = setup();
    player.play(SCENES);
    land();
    tick(100);
    const before = shown.length;
    player.stop();
    expect(last()).toEqual({ status: "idle", index: 0 });
    expect(clear).toHaveBeenCalledOnce();
    expect(pending()).toBe(0);
    tick(1000);
    expect(shown).toHaveLength(before);
  });

  it("ignores a landing that comes after it was stopped or sent elsewhere", () => {
    const { player, shown, moves, tick } = setup();
    player.play(SCENES);
    const stale = moves[0]!.land;
    player.stop();
    stale();
    tick(100);
    expect(shown).toEqual([["one", 0]]);

    player.play(SCENES, 1);
    stale();
    tick(100);
    expect(shown.at(-1), "the old flight's landing started nothing").toEqual(["two", 0]);
  });

  it("has nothing to play with no scenes, and says idle", () => {
    const { player, moves, last } = setup();
    player.play([]);
    expect(moves).toEqual([]);
    expect(last()).toEqual({ status: "idle", index: 0 });
  });
});

describe("scenesToPlay", () => {
  const plan = [
    { frameId: "b", drawMs: 10, holdMs: 20, transition: "cut" as const },
    { frameId: "a", drawMs: 30, holdMs: 40, transition: "fly" as const },
  ];

  it("is the slides in their order, each with what the engine says it takes", () => {
    const slides = [{ frameId: "a" }, { frameId: "b" }];
    expect(scenesToPlay(slides, plan).map((scene) => scene.frameId)).toEqual(["a", "b"]);
    expect(scenesToPlay(slides, plan)[0]).toEqual(plan[1]);
  });

  it("leaves out a slide that is no frame, and a frame the engine has no plan for", () => {
    expect(scenesToPlay([{ frameId: null }], plan)).toEqual([]);
    expect(scenesToPlay([{ frameId: "gone" }, { frameId: "a" }], plan)).toEqual([plan[1]]);
  });
});
