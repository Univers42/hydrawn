import { describe, expect, it, vi } from "vitest";
import { ScenePlayer, scenesToPlay, type PlayerScene, type PlayerState } from "./scenePlayer.ts";

const SCENES: PlayerScene[] = [
  { frameId: "one", drawMs: 1000, holdMs: 500, transition: "fly" },
  { frameId: "two", drawMs: 400, holdMs: 200, transition: "cut" },
  { frameId: "three", drawMs: 0, holdMs: 300, transition: "fly" },
];

/**
 * `atOnce`: the camera is there inside `goTo`, as it is for a cut, for reduced motion and
 * for a scene with no place on the board.
 */
function setup(options: { atOnce?: boolean } = {}) {
  let now = 0;
  const frames = new Map<number, () => void>();
  let handle = 0;
  // All three, as the engine is given them: a player that drops the show's clock on the
  // way is a red test here, where the type alone would let it through.
  const shown: Array<[frameId: string, tMs: number, showMs: number | undefined]> = [];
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
    goTo: (index, cut, land) => {
      moves.push({ index, cut, land });
      if (options.atOnce) land();
    },
    show: (...said) => shown.push([said[0], said[1], said[2]]),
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
    /** Time passes and no frame has run yet: the flight's own frame comes first. */
    wait: (ms: number) => void (now += ms),
    pending: () => frames.size,
  };
}

describe("ScenePlayer", () => {
  it("empties a scene before the camera gets there, then draws it from the start", () => {
    const { player, shown, moves, last, land, tick } = setup();
    player.play(SCENES);
    expect(last()).toEqual({ status: "playing", index: 0 });
    expect(shown, "nothing of the scene is there when the camera arrives").toEqual([["one", 0, 0]]);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ index: 0, cut: false });

    // The scene's clock does not run during the flight: a long flight eats none of the
    // drawing. The show's does: what moves is moving under the camera.
    tick(2000);
    tick(3000);
    expect(shown).toEqual([
      ["one", 0, 0],
      ["one", 0, 2000],
      ["one", 0, 5000],
    ]);

    land();
    tick(250);
    expect(shown.at(-1)).toEqual(["one", 250, 5250]);
    tick(250);
    expect(shown.at(-1)).toEqual(["one", 500, 5500]);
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
    expect(shown.at(-1)).toEqual(["two", 0, 1501]);
    expect(last()).toEqual({ status: "playing", index: 1 });

    land();
    tick(600);
    // Two gives way by cutting.
    expect(moves.at(-1)).toMatchObject({ index: 2, cut: true });
  });

  it("keeps one clock for the whole show: it starts at Play and at no scene after", () => {
    const { player, shown, land, tick } = setup();
    player.play(SCENES);
    tick(400);
    land();
    tick(1500);
    // The first scene is over. The second starts at its own 0, and the show does not.
    expect(shown.at(-1)).toEqual(["two", 0, 1900]);
    tick(700);
    expect(shown.at(-1), "flying: the scene waits and the show goes on").toEqual(["two", 0, 2600]);
    land();
    tick(100);
    expect(shown.at(-1)).toEqual(["two", 100, 2700]);
    tick(500);
    expect(shown.at(-1), "into the third, by a cut").toEqual(["three", 0, 3200]);

    // Played again: a new show, from nothing.
    player.play(SCENES, 1);
    expect(shown.at(-1)).toEqual(["two", 0, 0]);
    tick(50);
    expect(shown.at(-1)).toEqual(["two", 0, 50]);
  });

  it("runs one loop and never a second: a frame asks for one frame, landed or flying", () => {
    const { player, shown, land, tick, pending } = setup();
    player.play(SCENES);
    expect(pending(), "armed at once, for the flight").toBe(1);
    tick(100);
    expect(pending()).toBe(1);
    land();
    expect(pending(), "the landing arms nothing more").toBe(1);
    const before = shown.length;
    tick(100);
    tick(100);
    expect(shown.length - before, "one frame, one picture").toBe(2);
    expect(pending()).toBe(1);
    // Into the next scene and its flight.
    tick(1400);
    expect(pending()).toBe(1);
    tick(100);
    expect(pending()).toBe(1);
  });

  it("runs one loop when the camera is there at once, as for a cut or reduced motion", () => {
    const { player, shown, tick, pending } = setup({ atOnce: true });
    player.play(SCENES);
    expect(pending()).toBe(1);
    tick(100);
    expect(shown, "landed inside goTo: the scene's clock is running already").toEqual([
      ["one", 0, 0],
      ["one", 100, 100],
    ]);
    expect(pending()).toBe(1);
    tick(1400);
    expect(shown.at(-1)).toEqual(["two", 0, 1500]);
    expect(pending()).toBe(1);
    tick(100);
    expect(shown.at(-1)).toEqual(["two", 100, 1600]);
    expect(shown, "and never two pictures for one frame").toHaveLength(4);
  });

  it("gives the show the time up to the landing, and the scene the time from it", () => {
    const { player, shown, land, tick, wait } = setup();
    player.play(SCENES);
    tick(100);
    // The flight's frame comes before the player's in the same frame: it lands at 116,
    // and only then does the player look at the clock.
    wait(16);
    land();
    tick(0);
    expect(shown.at(-1), "the 16 ms are the show's, and none of the scene's").toEqual([
      "one",
      0,
      116,
    ]);
    tick(16);
    expect(shown.at(-1)).toEqual(["one", 16, 132]);
  });

  it("ends on the last scene with its last moment still shown, and says so once", () => {
    const { player, shown, clear, states, last, land, tick, pending } = setup();
    player.play(SCENES, 2);
    tick(1000);
    land();
    tick(290);
    // The frame that finds the hold over comes 30 ms late: what stays is the moment the
    // hold ran out, not the moment somebody noticed.
    tick(40);
    expect(last()).toEqual({ status: "ended", index: 2 });
    expect(shown.at(-1), "the last moment, exactly").toEqual(["three", 300, 1300]);
    expect(clear, "an arm that rose is still up: nothing is put back").not.toHaveBeenCalled();
    expect(pending(), "and nothing ticks").toBe(0);
    expect(states.filter((state) => state.status === "ended")).toHaveLength(1);

    const before = shown.length;
    tick(5000);
    player.resume();
    player.pause();
    tick(5000);
    expect(shown, "ended is not paused: it stays as it is").toHaveLength(before);
    expect(last().status).toBe("ended");
  });

  it("leaves an ended show by stop, which is what puts the board back", () => {
    const { player, clear, last, land, tick, pending } = setup();
    player.play(SCENES, 2);
    land();
    tick(300);
    expect(last().status).toBe("ended");
    player.stop();
    expect(clear).toHaveBeenCalledOnce();
    expect(last()).toEqual({ status: "idle", index: 2 });
    expect(pending()).toBe(0);
    player.stop();
    expect(clear, "idle already: nothing to leave").toHaveBeenCalledOnce();
  });

  it("plays again from an ended show, on a new clock", () => {
    const { player, shown, clear, last, land, tick } = setup();
    player.play(SCENES, 2);
    land();
    tick(300);
    player.play(SCENES, 2);
    expect(last()).toEqual({ status: "playing", index: 2 });
    expect(shown.at(-1)).toEqual(["three", 0, 0]);
    land();
    tick(100);
    expect(shown.at(-1)).toEqual(["three", 100, 100]);
    expect(clear).not.toHaveBeenCalled();
  });

  it("pauses both clocks where they are and resumes from there, not from where time went", () => {
    const { player, shown, last, land, tick, pending } = setup();
    player.play(SCENES);
    tick(200);
    land();
    tick(300);
    player.pause();
    expect(last()).toEqual({ status: "paused", index: 0 });
    expect(pending()).toBe(0);

    tick(10_000);
    expect(shown.at(-1)).toEqual(["one", 300, 500]);

    player.resume();
    expect(last().status).toBe("playing");
    tick(100);
    expect(shown.at(-1), "ten seconds paused are in neither clock").toEqual(["one", 400, 600]);

    player.toggle();
    expect(last().status).toBe("paused");
    player.toggle();
    expect(last().status).toBe("playing");
    expect(pending()).toBe(1);
  });

  it("pauses during a flight too: the show stands still, and goes on when resumed", () => {
    const { player, shown, land, tick, pending } = setup();
    player.play(SCENES);
    tick(100);
    player.pause();
    expect(pending()).toBe(0);
    tick(10_000);
    expect(shown.at(-1)).toEqual(["one", 0, 100]);

    player.resume();
    expect(pending(), "still flying, and the loop is back").toBe(1);
    tick(50);
    expect(shown.at(-1)).toEqual(["one", 0, 150]);
    land();
    tick(50);
    expect(shown.at(-1)).toEqual(["one", 50, 200]);
  });

  it("starts nothing when the camera lands while paused, and draws the scene from its start when resumed", () => {
    const { player, shown, land, tick, pending } = setup();
    player.play(SCENES);
    tick(100);
    player.pause();
    // The flight is the camera's: it finishes, paused or not.
    tick(700);
    land();
    expect(pending()).toBe(0);
    tick(10_000);
    expect(shown.at(-1)).toEqual(["one", 0, 100]);

    player.resume();
    expect(pending()).toBe(1);
    tick(60);
    expect(shown.at(-1)).toEqual(["one", 60, 160]);
  });

  it("lands when told the camera is there, for a flight that was cut short", () => {
    const { player, shown, moves, tick, pending } = setup();
    player.play(SCENES);
    tick(100);
    // The flight was cancelled and the camera put on the slide: nobody calls `landed`.
    player.arrive();
    tick(50);
    expect(shown.at(-1)).toEqual(["one", 50, 150]);
    expect(pending()).toBe(1);

    // Told again, and the cancelled flight's own landing turning up late: neither starts
    // the scene over.
    player.arrive();
    moves[0]!.land();
    tick(50);
    expect(shown.at(-1)).toEqual(["one", 100, 200]);
    expect(pending()).toBe(1);
  });

  it("has nowhere to arrive when it is not on its way", () => {
    const { player, shown, land, tick, pending } = setup();
    player.arrive();
    expect(shown).toEqual([]);

    player.play(SCENES, 2);
    land();
    tick(300);
    player.arrive();
    expect(pending(), "ended").toBe(0);

    player.play(SCENES);
    player.stop();
    player.arrive();
    tick(100);
    expect(pending(), "stopped").toBe(0);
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

  it("stops during a flight: the loop that was showing it is gone", () => {
    const { player, shown, clear, tick, pending } = setup();
    player.play(SCENES);
    tick(100);
    const before = shown.length;
    player.stop();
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
    expect(shown).toEqual([["one", 0, 0]]);

    player.play(SCENES, 1);
    stale();
    tick(100);
    expect(shown.at(-1), "the old flight's landing started nothing").toEqual(["two", 0, 100]);
  });

  it("steps aside for a write and goes on from the moment it was at", () => {
    const { player, shown, states, clear, land, tick, pending } = setup();
    player.play([SCENES[0]!]);
    land();
    tick(300);
    expect(shown.at(-1)).toEqual(["one", 300, 300]);
    const said = states.length;
    const order: string[] = [];
    clear.mockImplementation(() => order.push("clear"));
    player.aside(() => order.push("write"));
    // The board as it is for the write, and the same moment of the show after it.
    expect(order).toEqual(["clear", "write"]);
    expect(shown.at(-1)).toEqual(["one", 300, 300]);
    expect(states, "nothing is said: it never stopped").toHaveLength(said);
    expect(pending(), "the one loop, still").toBe(1);
    tick(100);
    expect(shown.at(-1)).toEqual(["one", 400, 400]);
  });

  it("holds a scene again, from the start of its hold, when it is written to while held", () => {
    const { player, shown, last, land, tick } = setup();
    player.play([SCENES[0]!]);
    land();
    tick(1400);
    expect(shown.at(-1)).toEqual(["one", 1400, 1400]);
    player.aside(() => {});
    // Drawn, and with all of its 500 ms ahead of it again; the show's clock is not put
    // back, so what loops goes on from where it was.
    expect(shown.at(-1)).toEqual(["one", 1000, 1400]);
    tick(450);
    expect(shown.at(-1)).toEqual(["one", 1450, 1850]);
    expect(last().status).toBe("playing");
    player.aside(() => {});
    tick(450);
    expect(last().status, "one pick after another keeps it up").toBe("playing");
    tick(100);
    expect(last().status).toBe("ended");
  });

  it("plays an ended scene's hold again when it is written to, and only writes when idle", () => {
    const { player, shown, clear, last, land, tick, pending } = setup();
    const write = vi.fn();
    player.aside(write);
    expect(write).toHaveBeenCalledOnce();
    expect(clear, "nothing was playing: nothing to step aside").not.toHaveBeenCalled();
    expect(shown).toHaveLength(0);

    player.play([SCENES[0]!]);
    land();
    tick(2000);
    expect(last().status).toBe("ended");
    expect(pending()).toBe(0);
    player.aside(write);
    expect(last().status).toBe("playing");
    expect(shown.at(-1)![1]).toBe(1000);
    tick(200);
    expect(shown.at(-1)![1]).toBe(1200);
  });

  it("puts the show back when the write throws", () => {
    const { player, shown, land, tick } = setup();
    player.play([SCENES[0]!]);
    land();
    tick(300);
    expect(() =>
      player.aside(() => {
        throw new Error("refused");
      }),
    ).toThrow("refused");
    expect(shown.at(-1)).toEqual(["one", 300, 300]);
  });

  it("has nothing to play with no scenes, and says idle", () => {
    const { player, moves, last, pending } = setup();
    player.play([]);
    expect(moves).toEqual([]);
    expect(last()).toEqual({ status: "idle", index: 0 });
    expect(pending()).toBe(0);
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
