import { describe, expect, it } from "vitest";
import type { PlanRefusal, SvgShapes, TraceLines } from "@osionos/draw-engine/vectorize";
import {
  PLAN_MAX_SIDE,
  PLAN_SMALL_SIDE,
  PlanMaker,
  planSize,
  type PlanBoard,
  type PlanRead,
} from "./drawPlans.ts";

/**
 * The plan maker (`drawPlans.ts`): which pictures it reads, in what order, what it does
 * when the board is busy or a picture cannot be read, and when it says it is done. No
 * browser, no worker and no clock: the board, the reader and the timer are all handed in.
 */

const LINES = { aspect: 2 } as unknown as TraceLines;

/** A board that wants plans for `wanting`, and remembers what it was given. */
function board(wanting: string[], refuse: Record<string, PlanRefusal[]> = {}) {
  const given: Array<[string, "lines" | "scribble" | "own"]> = [];
  const asked: string[] = [];
  const fake: PlanBoard = {
    picturesWantingPlan: () => wanting.filter((id) => !given.some(([done]) => done === id)),
    pictureOf: (id) => (id === "gone" ? null : `data:image/png;base64,${id}`),
    setDrawPlan: (id, lines) => {
      asked.push(id);
      const refusal = refuse[id]?.shift();
      if (refusal) return refusal;
      given.push([id, lines ? "lines" : "scribble"]);
      return null;
    },
    setDrawPlanOfShapes: (id) => {
      asked.push(id);
      const refusal = refuse[id]?.shift();
      if (refusal) return refusal;
      given.push([id, "own"]);
      return null;
    },
  };
  return { fake, given, asked };
}

/** A timer the test runs by hand. */
function clock() {
  const waiting: Array<{ run: () => void; ms: number }> = [];
  return {
    waiting,
    later: (run: () => void, ms: number) => {
      const entry = { run, ms };
      waiting.push(entry);
      return () => {
        const at = waiting.indexOf(entry);
        if (at >= 0) waiting.splice(at, 1);
      };
    },
    /** Runs what is waiting, and what that leaves waiting, until nothing is. */
    async run(): Promise<void> {
      for (let turn = 0; turn < 50 && waiting.length > 0; turn += 1) {
        waiting.shift()!.run();
        // What a timer starts is a read, and a read is a promise or two.
        for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
      }
    },
  };
}

const reads =
  (seen: string[], kind: "lines" | "photograph" = "lines"): PlanRead =>
  (dataUrl) => {
    seen.push(dataUrl);
    return Promise.resolve({ kind, lines: LINES });
  };

describe("planSize", () => {
  it("brings a large picture down to the size the plan is read at, in its own shape", () => {
    expect(planSize(2048, 1024)).toEqual({ width: 1024, height: 512 });
    expect(planSize(1000, 4000)).toEqual({ width: 256, height: 1024 });
    expect(planSize(1024, 700)).toEqual({ width: 1024, height: 700 });
  });

  it("reads a small picture at twice its size, and never past the size a large one is read at", () => {
    // A line a pixel and a half wide thins to dashes; three wide, to a line.
    expect(planSize(480, 270)).toEqual({ width: 960, height: 540 });
    expect(planSize(64, 64)).toEqual({ width: 128, height: 128 });
    expect(planSize(700, 350)).toEqual({ width: 1024, height: 512 });
    // From the size its lines are wide enough at, it is read as it is.
    expect(PLAN_SMALL_SIDE).toBe(720);
    expect(planSize(720, 400)).toEqual({ width: 720, height: 400 });
    expect(planSize(900, 600)).toEqual({ width: 900, height: 600 });
  });

  it("is a picture of at least a pixel, whatever it is told", () => {
    expect(planSize(0, 0)).toEqual({ width: 1, height: 1 });
    expect(planSize(3000, 1)).toEqual({ width: 1024, height: 1 });
  });
});

describe("PlanMaker", () => {
  it("reads at the size the tracer was measured at", () => {
    expect(PLAN_MAX_SIDE).toBe(1024);
  });

  it("does nothing until it is nudged, then reads each waiting picture once, in order", async () => {
    const { fake, given } = board(["a", "b"]);
    const seen: string[] = [];
    const time = clock();
    const maker = new PlanMaker(fake, reads(seen), time.later);
    expect(time.waiting).toHaveLength(0);

    maker.nudge();
    maker.nudge();
    expect(time.waiting, "one look, however often the board changed").toHaveLength(1);
    expect(seen).toEqual([]);
    await time.run();
    expect(seen).toEqual(["data:image/png;base64,a", "data:image/png;base64,b"]);
    expect(given).toEqual([
      ["a", "lines"],
      ["b", "lines"],
    ]);
  });

  it("tells the board a photograph is one, so it is not read again", async () => {
    const { fake, given } = board(["photo"]);
    const seen: string[] = [];
    const time = clock();
    const maker = new PlanMaker(fake, reads(seen, "photograph"), time.later);
    maker.nudge();
    await time.run();
    expect(given).toEqual([["photo", "scribble"]]);
    maker.nudge();
    await time.run();
    expect(seen, "once").toHaveLength(1);
  });

  /** An SVG's own shapes the first time, and its traced lines once it is asked for those. */
  const readsAnSvg =
    (seen: boolean[]): PlanRead =>
    (_dataUrl, traced) => {
      seen.push(traced);
      return Promise.resolve(
        traced
          ? { kind: "lines", lines: LINES }
          : { kind: "own", shapes: { frame: [], shapes: [] } satisfies SvgShapes },
      );
    };

  it("hands an SVG's own shapes over as they are, and traces nothing", async () => {
    const { fake, given } = board(["svg"], { svg: ["busy"] });
    const seen: boolean[] = [];
    const time = clock();
    const maker = new PlanMaker(fake, readsAnSvg(seen), time.later);
    maker.nudge();
    await time.run();
    expect(given).toEqual([["svg", "own"]]);
    expect(seen, "read once, and not traced").toEqual([false]);
  });

  it("reads an SVG as pixels when its own shapes are no way to draw it, and only then", async () => {
    const refusals: PlanRefusal[] = ["not-drawn-by-its-shapes"];
    const { fake, given } = board(["svg", "png"], { svg: refusals });
    const seen: boolean[] = [];
    const time = clock();
    const maker = new PlanMaker(fake, readsAnSvg(seen), time.later);
    maker.nudge();
    await time.run();
    expect(given).toEqual([
      ["svg", "lines"],
      ["png", "own"],
    ]);
    expect(seen).toEqual([false, true, false]);
  });

  it("asks again later when the board is busy, without reading the picture twice", async () => {
    const { fake, given, asked } = board(["a"], { a: ["busy", "busy"] });
    const seen: string[] = [];
    const time = clock();
    const maker = new PlanMaker(fake, reads(seen), time.later);
    maker.nudge();
    await time.run();
    expect(asked, "refused twice, taken the third time").toEqual(["a", "a", "a"]);
    expect(seen, "read once").toHaveLength(1);
    expect(given).toEqual([["a", "lines"]]);
  });

  it("leaves alone a picture it could not read, and goes on to the next", async () => {
    const { fake, given } = board(["broken", "gone", "fine"], { fine: [] });
    const time = clock();
    const read: PlanRead = (dataUrl) =>
      dataUrl.endsWith("broken")
        ? Promise.reject(new Error("no decoder"))
        : Promise.resolve({ kind: "lines", lines: LINES });
    const maker = new PlanMaker(fake, read, time.later);
    maker.nudge();
    await time.run();
    expect(given).toEqual([["fine", "lines"]]);
    // And does not try the two it gave up on at every change of the board.
    maker.nudge();
    await time.run();
    expect(given).toHaveLength(1);
  });

  it("says it is settled only once nothing is waiting", async () => {
    const { fake, given } = board(["a", "b"]);
    const time = clock();
    const maker = new PlanMaker(fake, reads([]), time.later);
    let settled = false;
    const done = maker.settled().then(() => (settled = true));
    for (let tick = 0; tick < 10; tick += 1) await Promise.resolve();
    expect(settled, "two pictures are waiting").toBe(false);
    await time.run();
    await done;
    expect(settled).toBe(true);
    expect(given).toHaveLength(2);

    // With nothing waiting it is settled at once, and reads nothing.
    const idle = new PlanMaker(board([]).fake, reads([]), time.later);
    await idle.settled();
    expect(time.waiting).toHaveLength(0);
  });

  it("is settled, and not hung, when a picture can never be given its plan", async () => {
    const { fake } = board(["a"], { a: Array.from({ length: 200 }, () => "busy" as const) });
    const time = clock();
    const maker = new PlanMaker(fake, reads([]), time.later);
    let settled = false;
    const done = maker.settled().then(() => (settled = true));
    await time.run();
    await done;
    expect(settled, "it gave up asking").toBe(true);
  });

  it("reads nothing more once it is stopped", async () => {
    const { fake, given } = board(["a"]);
    const time = clock();
    const maker = new PlanMaker(fake, reads([]), time.later);
    maker.nudge();
    maker.stop();
    expect(time.waiting, "the look it had asked for is called off").toHaveLength(0);
    await time.run();
    expect(given).toEqual([]);
    maker.nudge();
    expect(time.waiting).toHaveLength(0);
  });
});
