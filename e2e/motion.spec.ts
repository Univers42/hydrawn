import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures.ts";
import { openBoard, rectangleElement, type SceneElement } from "./board.ts";

/**
 * What moves, on the canvas (`docs/reference/motion.md`).
 *
 * The engine proves the maths (`ci_motion.rs`: every matrix at its quarter periods, the
 * joint that does not move, the crest that travels) and where a thing that is built is at a
 * moment (`ci_reveal.rs`). The panel's rows are `motionPanel.spec.ts`'s. Only the canvas
 * shows what a person sees, and none of the rest would notice a painter that never asked
 * the engine where anything was: every number right, and a still picture.
 *
 * Each moment is put on the board with `setPlayback`, the call the player makes once a
 * frame, so a moment is a picture and not a race against a clock (`drawnIn.spec.ts`).
 *
 * Two hold what only the painter does (`wasm/paint.rs`), and what no native test reaches:
 * a line whose shape its motion has changed is drawn from the points of that moment — its
 * colour with its ink — and what is built for one moment is kept in no cache.
 *
 * And the last two are the scratch entrance, which is nothing but a clip the painter sets
 * (`docs/reference/playback.md` › "Scratched out"), and the show's own clock, which is a
 * third argument the binding has to hand on (`docs/reference/motion.md` › "Two clocks").
 */

type Box = { x: number; y: number; width: number; height: number };

/**
 * The engine's `BOB_MS`, `SWING_MS` (`scene/motion.rs`) and `GROUP_BUILD_MS`
 * (`scene/playback.rs`). A moment worked out from a period is only as good as the period:
 * the built group's is checked against the engine's own plan, and a wrong period for the
 * other two would put both moments on the same picture and fail the test that reads them.
 */
const BOB_MS = 1400;
const SWING_MS = 900;
const WAVE_MS = 1800;
const GROUP_BUILD_MS = 1100;
/** The engine's `SCRATCH_MS` (`scene/playback.rs`), checked against its own plan below. */
const SCRATCH_MS = 700;

const SCENE = { x: 440, y: 190, width: 480, height: 360 };

const frame = (id: string, box: Box): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    ...box,
    type: "frame",
    name: id,
    pathStep: 0,
  }) as SceneElement;

/** A plain blue box in the scene: clean edges, so a pixel is the colour, the line or paper. */
const blue = (id: string, box: Box, more: Partial<SceneElement> = {}): SceneElement =>
  ({
    ...rectangleElement(id, box.x, box.y),
    ...box,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: "scene",
    ...more,
  }) as SceneElement;

function show(page: Page, at: number): Promise<void> {
  return page.evaluate(
    (t) =>
      (
        window.__drawEngine as unknown as { setPlayback(frame: string, t: number): void }
      ).setPlayback("scene", t),
    at,
  );
}

/** A moment of the scene at a moment of the **show**: the player's two clocks. */
function showAt(page: Page, at: number, showMs: number): Promise<void> {
  return page.evaluate(
    ([t, show]) =>
      (
        window.__drawEngine as unknown as {
          setPlayback(frame: string, t: number, showMs?: number): void;
        }
      ).setPlayback("scene", t!, show),
    [at, showMs] as const,
  );
}

const rest = (page: Page) =>
  page.evaluate(() =>
    (window.__drawEngine as unknown as { clearPlayback(): void }).clearPlayback(),
  );

const drawMs = (page: Page) => page.evaluate(() => window.__drawEngine!.scenePlan()[0]!.drawMs);

/** Two frames, so the picture asked for is the one read. */
const painted = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

/** The pixels of a region, one number each. */
async function picture(page: Page, region: Box): Promise<number[]> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    return Array.from(new Uint32Array(image.data.buffer));
  }, region);
}

/** How many pixels of two pictures of the same region are not the same. */
const differing = (one: number[], other: number[]) =>
  one.reduce((count, pixel, index) => count + (pixel === other[index] ? 0 : 1), 0);

/** How much of a region is the box's blue, 0 to 1. */
async function blueIn(page: Page, region: Box): Promise<number> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    const near = (value: number, want: number) => Math.abs(value - want) <= 6;
    let found = 0;
    for (let at = 0; at < image.data.length; at += 4) {
      if (
        near(image.data[at]!, 165) &&
        near(image.data[at + 1]!, 216) &&
        near(image.data[at + 2]!, 255)
      )
        found += 1;
    }
    return found / (image.data.length / 4);
  }, region);
}

/** What the pixels of a region are: the box's blue, dark ink, a tint of the blue, or paper. */
async function kinds(page: Page, region: Box) {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, width * ratio, height * ratio);
    const count = { blue: 0, tint: 0, dark: 0, other: 0, paper: 0, all: 0 };
    const near = (value: number, want: number) => Math.abs(value - want) <= 6;
    for (let at = 0; at < image.data.length; at += 4) {
      const [r, g, b, a] = [
        image.data[at]!,
        image.data[at + 1]!,
        image.data[at + 2]!,
        image.data[at + 3]!,
      ];
      count.all += 1;
      if (a < 16 || (r > 248 && g > 248 && b > 248)) count.paper += 1;
      else if (near(r, 165) && near(g, 216) && near(b, 255)) count.blue += 1;
      else if (r < 110 && g < 110 && b < 110) count.dark += 1;
      else if (b > r + 20 && b > 200) count.tint += 1;
      else count.other += 1;
    }
    return count;
  }, region);
}

/** The dark ink in a region: how many pixels of it, and where across the board its middle is. */
async function ink(page: Page, region: Box): Promise<{ count: number; x: number }> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const columns = Math.round(width * ratio);
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, columns, height * ratio);
    let count = 0;
    let sum = 0;
    for (let at = 0; at < image.data.length; at += 4) {
      const dark =
        image.data[at + 3]! > 128 &&
        image.data[at]! < 110 &&
        image.data[at + 1]! < 110 &&
        image.data[at + 2]! < 110;
      if (!dark) continue;
      count += 1;
      sum += (at / 4) % columns;
    }
    return { count, x: count === 0 ? Number.NaN : x + sum / count / ratio };
  }, region);
}

interface Seen {
  count: number;
  /** Its middle and its box across and down the board, in CSS pixels. */
  x: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The dark ink and the box's blue in a region, each apart: how much, its middle, its box. */
async function inkAndBlue(page: Page, region: Box): Promise<{ ink: Seen; blue: Seen }> {
  await painted(page);
  return page.evaluate(({ x, y, width, height }) => {
    const canvas = document.querySelector("canvas")!;
    const ratio = canvas.width / canvas.getBoundingClientRect().width;
    const columns = Math.round(width * ratio);
    const image = canvas
      .getContext("2d")!
      .getImageData(x * ratio, y * ratio, columns, height * ratio);
    const nothing = () => ({ count: 0, sum: 0, left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 });
    const [ink, blue] = [nothing(), nothing()];
    const near = (value: number, want: number) => Math.abs(value - want) <= 6;
    for (let at = 0; at < image.data.length; at += 4) {
      const [r, g, b] = [image.data[at]!, image.data[at + 1]!, image.data[at + 2]!];
      const dark = image.data[at + 3]! > 128 && r < 110 && g < 110 && b < 110;
      if (!dark && !(near(r, 165) && near(g, 216) && near(b, 255))) continue;
      const into = dark ? ink : blue;
      const across = x + ((at / 4) % columns) / ratio;
      const down = y + Math.floor(at / 4 / columns) / ratio;
      into.count += 1;
      into.sum += across;
      into.left = Math.min(into.left, across);
      into.right = Math.max(into.right, across);
      into.top = Math.min(into.top, down);
      into.bottom = Math.max(into.bottom, down);
    }
    const seen = ({ sum, ...rest }: ReturnType<typeof nothing>) => ({
      ...rest,
      x: rest.count === 0 ? Number.NaN : sum / rest.count,
    });
    return { ink: seen(ink), blue: seen(blue) };
  }, region);
}

interface Caches {
  pathCacheLen: number;
  pathCacheMisses: number;
  shapeCacheLen: number;
  shapeCacheMisses: number;
}

/** What the frames have cost: how many there were, what they painted, what they kept. */
interface Painted {
  frames: number;
  /** Frames that painted a kept layer again. */
  redraws: number;
  /** Elements painted, over all of the frames. */
  elements: number;
}

/**
 * What the painter has kept and how often it had to build what it did not have; and
 * beside it what its frames painted.
 */
const caches = (page: Page) =>
  page.evaluate(() => {
    const rendering = window.__drawEngine!.debugSnapshot().rendering as unknown as Caches &
      Painted & { elementsPaintedTotal: number };
    const kept: Caches = {
      pathCacheLen: rendering.pathCacheLen,
      pathCacheMisses: rendering.pathCacheMisses,
      shapeCacheLen: rendering.shapeCacheLen,
      shapeCacheMisses: rendering.shapeCacheMisses,
    };
    const painted: Painted = {
      frames: rendering.frames,
      redraws: rendering.redraws,
      elements: rendering.elementsPaintedTotal,
    };
    return { kept, painted };
  });

/** `count` moments of the scene from `from`, `step` ms apart, one a frame as the player does. */
function play(page: Page, from: number, count: number, step: number): Promise<void> {
  return page.evaluate(
    async ([t0, moments, dt]) => {
      const engine = window.__drawEngine as unknown as {
        setPlayback(frame: string, t: number): void;
      };
      const frame = () => new Promise((done) => requestAnimationFrame(() => done(null)));
      for (let moment = 0; moment < moments!; moment += 1) {
        engine.setPlayback("scene", t0! + moment * dt!);
        await frame();
      }
      await frame();
    },
    [from, count, step],
  );
}

/** A box with room round it for where a motion takes it, and clear of the scene's edge. */
const around = (box: Box, margin = 20): Box => ({
  x: box.x - margin,
  y: box.y - margin,
  width: box.width + margin * 2,
  height: box.height + margin * 2,
});

/** The inside of a box, clear of its line. */
const inside = (box: Box, margin = 10): Box => ({
  x: box.x + margin,
  y: box.y + margin,
  width: box.width - margin * 2,
  height: box.height - margin * 2,
});

test("in a held scene what was told to move is a different picture a moment later, what was not is the same one, and at rest nothing moves", async ({
  page,
}) => {
  const mover = { x: 490, y: 300, width: 140, height: 100 };
  const still = { x: 730, y: 300, width: 140, height: 100 };
  await openBoard(page, "motion", {
    scene: [
      frame("scene", SCENE),
      blue("mover", mover, { motion: [{ kind: "bob", amount: "big" }] }),
      blue("still", still),
    ],
  });
  // Long after both are drawn: a whole number of bobs in, and a quarter of one later —
  // where it rests, and as high as it goes.
  const [low, high] = [BOB_MS * 10, BOB_MS * 10.25];

  await show(page, low);
  const moverLow = await picture(page, around(mover));
  const stillLow = await picture(page, around(still));
  await show(page, high);
  const moverHigh = await picture(page, around(mover));
  const stillHigh = await picture(page, around(still));

  expect(differing(moverLow, moverHigh), "the one that bobs has moved").toBeGreaterThan(200);
  expect(differing(stillLow, stillHigh), "the one beside it has not").toBe(0);

  // The clock is the scene's, not the wall's: the same moment again is the same picture.
  await show(page, low);
  expect(differing(await picture(page, around(mover)), moverLow), "the same moment").toBe(0);

  // At rest nothing moves, however long it is watched, and it is where it was drawn —
  // which is where a bob begins.
  await show(page, high);
  await rest(page);
  const resting = await picture(page, around(mover));
  await page.waitForTimeout(BOB_MS / 4);
  expect(differing(await picture(page, around(mover)), resting), "at rest, later").toBe(0);
  expect(differing(resting, moverLow), "where it was drawn").toBe(0);
  expect(differing(resting, moverHigh), "and not where its motion had it").toBeGreaterThan(200);
});

test("a group that is built goes up piece by piece: its first is in place while its last is not there, and a piece rises into its place from below", async ({
  page,
}) => {
  // Bottom first: the order they are in is the order they go on.
  const bottom = { x: 560, y: 420, width: 240, height: 60 };
  const middle = { x: 590, y: 350, width: 180, height: 60 };
  const top = { x: 620, y: 280, width: 120, height: 60 };
  const grouped = { groupIds: ["stack"] } as Partial<SceneElement>;
  await openBoard(page, "motion", {
    scene: [
      frame("scene", SCENE),
      blue("bottom", bottom, { ...grouped, enter: { kind: "build" } }),
      blue("middle", middle, grouped),
      blue("top", top, grouped),
    ],
  });
  expect(await drawMs(page), "three pieces, one after another, in the group's time").toBe(
    GROUP_BUILD_MS,
  );
  const share = GROUP_BUILD_MS / 3;

  // Half-way: the first piece has arrived, the second is on its way, the third has not begun.
  await show(page, share * 1.5);
  expect(await blueIn(page, inside(bottom)), "the bottom piece is in its place").toBeGreaterThan(
    0.98,
  );
  expect(await blueIn(page, inside(top)), "and the top one is not there").toBe(0);

  // A third of the way through its own share, the second piece is below its place: the top
  // of where it will be is still paper, and there is blue under that.
  await show(page, share * 1.35);
  const upper = { x: middle.x + 20, y: middle.y + 4, width: middle.width - 40, height: 12 };
  const lower = { x: middle.x + 20, y: middle.y + 42, width: middle.width - 40, height: 14 };
  expect(await blueIn(page, upper), "not yet up to the top of its place").toBe(0);
  expect(await blueIn(page, lower), "and on its way there from below").toBeGreaterThan(0.5);

  // And at the end every piece is where it was drawn.
  await show(page, GROUP_BUILD_MS * 5);
  for (const piece of [bottom, middle, top]) {
    expect(await blueIn(page, inside(piece))).toBeGreaterThan(0.98);
  }
});

test("a stroke that swings turns about its first point: the joint stays where it is while the tip goes from one side to the other", async ({
  page,
}) => {
  // A line drawn straight down from its joint, a point every ten units: an arm at rest.
  const joint = { x: 680, y: 240 };
  const length = 200;
  const points = Array.from({ length: length / 10 + 1 }, (_, index) => [0, index * 10]);
  const arm = {
    ...rectangleElement("arm", joint.x, joint.y),
    type: "freedraw",
    width: 0,
    height: length,
    strokeWidth: 4,
    points,
    frameId: "scene",
    motion: [{ kind: "swing", amount: "big" }],
  } as unknown as SceneElement;
  await openBoard(page, "motion", { scene: [frame("scene", SCENE), arm] });

  // A band across the stroke just under its joint, and one across the whole scene most of
  // the way down it.
  const atJoint = { x: joint.x - 30, y: joint.y + 1, width: 60, height: 6 };
  const nearTip = {
    x: SCENE.x + 10,
    y: joint.y + length * 0.75,
    width: SCENE.width - 20,
    height: 6,
  };

  await rest(page);
  const hung = await ink(page, atJoint);
  expect(hung.count, "at rest the stroke is there").toBeGreaterThan(10);
  expect(Math.abs(hung.x - joint.x), "under its joint").toBeLessThan(2);

  // Long after it is drawn: a quarter of a swing in, and three quarters — as far as it
  // goes one way, then the other.
  const [one, other] = [SWING_MS * 10.25, SWING_MS * 10.75];
  await show(page, one);
  const jointOne = await ink(page, atJoint);
  const tipOne = await ink(page, nearTip);
  await show(page, other);
  const jointOther = await ink(page, atJoint);
  const tipOther = await ink(page, nearTip);

  for (const seen of [jointOne, jointOther]) {
    expect(seen.count, "the joint end is still under the joint").toBeGreaterThan(10);
    expect(Math.abs(seen.x - hung.x), "and has not moved").toBeLessThan(2);
  }
  expect(tipOne.count, "the far end is in the scene").toBeGreaterThan(5);
  expect(tipOther.count).toBeGreaterThan(5);
  expect(Math.abs(tipOne.x - tipOther.x), "and has swung across it").toBeGreaterThan(40);
  expect(
    (tipOne.x - joint.x) * (tipOther.x - joint.x),
    "to one side of the joint, then the other",
  ).toBeLessThan(0);
});

test("a coloured loop that swings takes its colour with it: at each end of the swing the colour is inside the line, and both have crossed over", async ({
  page,
}) => {
  // A leaf hanging from its joint: a closed stroke 80 wide and 200 tall, coloured in. It
  // bends as it swings, so its line is a new one at every moment — and its colour is laid
  // inside a line, so it has to be made from that moment's points too.
  const joint = { x: 680, y: 240 };
  const points = Array.from({ length: 49 }, (_, index) => {
    const angle = (2 * Math.PI * index) / 48;
    return [40 * Math.sin(angle), 100 - 100 * Math.cos(angle)];
  });
  const leaf = {
    ...rectangleElement("leaf", joint.x, joint.y),
    type: "freedraw",
    width: 80,
    height: 200,
    points,
    backgroundColor: "#a5d8ff",
    fillStyle: "solid",
    frameId: "scene",
    motion: [{ kind: "swing", amount: "big" }],
  } as unknown as SceneElement;
  await openBoard(page, "motion", { scene: [frame("scene", SCENE), leaf] });
  const region = inside(SCENE, 4);

  /** The colour is inside the line: the same middle, and a box a line's width inside the ink's. */
  const together = (seen: { ink: Seen; blue: Seen }, when: string) => {
    expect(seen.ink.count, `${when}: its line is there`).toBeGreaterThan(200);
    expect(seen.blue.count, `${when}: its colour is there`).toBeGreaterThan(2000);
    expect(Math.abs(seen.blue.x - seen.ink.x), `${when}: the colour's middle`).toBeLessThan(3);
    for (const edge of ["left", "right", "top", "bottom"] as const) {
      expect(
        Math.abs(seen.blue[edge] - seen.ink[edge]),
        `${when}: the colour's ${edge} edge against the line's`,
      ).toBeLessThan(5);
    }
  };

  await rest(page);
  const hung = await inkAndBlue(page, region);
  together(hung, "at rest");
  expect(Math.abs(hung.ink.x - joint.x), "at rest it hangs under its joint").toBeLessThan(3);

  // As far as it goes one way, then the other.
  await show(page, SWING_MS * 10.25);
  const one = await inkAndBlue(page, region);
  await show(page, SWING_MS * 10.75);
  const other = await inkAndBlue(page, region);
  together(one, "a quarter of a swing in");
  together(other, "three quarters in");

  // Not because nothing moved: line and colour are each well to one side, then the other.
  for (const [what, was] of [
    ["line", hung.ink.x],
    ["colour", hung.blue.x],
  ] as const) {
    const [first, second] = what === "line" ? [one.ink.x, other.ink.x] : [one.blue.x, other.blue.x];
    expect(Math.abs(first - was), `the ${what} has swung`).toBeGreaterThan(20);
    expect((first - was) * (second - was), `the ${what}, one side then the other`).toBeLessThan(0);
  }
});

test("what a motion reshapes is built for its moment and kept nowhere: a hundred moments of a waving line, a waving stroke and a waving coloured loop leave the painter's caches as they were", async ({
  page,
}) => {
  const run = (length: number): [number, number][] =>
    Array.from({ length: length / 10 + 1 }, (_, index) => [index * 10, 0]);
  const waving = (id: string, type: string, y: number, more: Record<string, unknown> = {}) =>
    ({
      ...rectangleElement(id, SCENE.x + 60, y),
      type,
      width: 360,
      height: 0,
      points: run(360),
      frameId: "scene",
      motion: [{ kind: "wave", amount: "big" }],
      ...more,
    }) as unknown as SceneElement;
  // A pond: a closed stroke with a colour, whose fill is a path like any shape's.
  const pond = Array.from({ length: 41 }, (_, index) => {
    const angle = (2 * Math.PI * index) / 40;
    return [150 + 150 * Math.cos(angle), 30 + 30 * Math.sin(angle)];
  });
  await openBoard(page, "motion", {
    scene: [
      frame("scene", SCENE),
      // Something that stands still, so there is a path that is rightly kept.
      blue("still", { x: 730, y: 220, width: 140, height: 60 }),
      waving("line", "line", 320),
      waving("stroke", "freedraw", 380),
      waving("pond", "freedraw", 430, {
        width: 300,
        height: 60,
        points: pond,
        backgroundColor: "#a5d8ff",
        fillStyle: "solid",
      }),
    ],
  });

  // Long after all of it is drawn, and painted once so that what is kept is kept already.
  const held = WAVE_MS * 10;
  await show(page, held);
  await painted(page);
  const before = await caches(page);
  const pictureBefore = await picture(page, inside(SCENE, 4));

  // 16.7 ms apart: no two of them the same wave. Half-way through, the board's small
  // picture is taken, as the autosaver takes it three seconds after a board is opened —
  // which on a slow machine is in the middle of this, and was what made this test fail
  // there (GitHub run 52471765196): an export draws every stroke at rest, on a canvas of
  // its own, and what it looks up is no frame's.
  await play(page, held + 16.7, 50, 16.7);
  await page.evaluate(() =>
    (
      window.__drawEngine as unknown as { exportThumbnail(): Promise<Blob | null> }
    ).exportThumbnail(),
  );
  await play(page, held + 16.7 * 51, 50, 16.7);
  const after = await caches(page);

  // Each moment is a frame, and each frame paints the three that wave — from the points
  // of that moment — over a kept picture of the box that stands still
  // (`docs/reference/rendering.md` › "While a show is on").
  const moments = after.painted.frames - before.painted.frames;
  expect(moments, "every one of them was painted").toBeGreaterThan(90);
  expect(
    after.painted.elements - before.painted.elements,
    "the three that wave at every moment, and never the box that stands still",
  ).toBe(3 * moments);
  expect(
    after.painted.redraws - before.painted.redraws,
    "what stands still is kept: no moment painted it again",
  ).toBe(0);
  expect(
    differing(await picture(page, inside(SCENE, 4)), pictureBefore),
    "and the picture is another one",
  ).toBeGreaterThan(200);
  expect(
    after.kept,
    "a path or a shape built for one moment was kept, or looked for in a cache",
  ).toEqual(before.kept);
});

test("a thing that is scratched out is whole where the scribble has been and paper where it has not, never a tint of itself, and a group is uncovered as one", async ({
  page,
}) => {
  const box = { x: 520, y: 260, width: 320, height: 220 };
  await openBoard(page, "motion", {
    scene: [frame("scene", SCENE), blue("box", box, { enter: { kind: "scratch" } })],
  });
  expect(await drawMs(page), "a scratch, whatever is scratched").toBe(SCRATCH_MS);

  // The scribble starts at the top left and ends at the bottom right, nine passes across.
  const corner = { width: 60, height: 40 };
  const first = { x: box.x + 14, y: box.y + 14, ...corner };
  const last = { x: box.x + box.width - 74, y: box.y + box.height - 54, ...corner };
  // The line, where it runs down the left side near the top and the right near the bottom.
  const lineFirst = { x: box.x - 6, y: box.y + 20, width: 12, height: 40 };
  const lineLast = { x: box.x + box.width - 6, y: box.y + box.height - 60, width: 12, height: 40 };

  // Before the scribble: covered, all of it. Not a ghost of the colour or of the line.
  await show(page, 0);
  const covered = await kinds(page, around(box, 10));
  expect(covered.paper, "covered: nothing but paper").toBe(covered.all);

  // Half-way: what has been crossed is there whole, line and colour alike, and what has
  // not is paper.
  await show(page, SCRATCH_MS * 0.5);
  const half = await kinds(page, inside(box, 14));
  expect(half.blue / half.all, "part of it is uncovered").toBeGreaterThan(0.25);
  expect(half.paper / half.all, "and part of it is still covered").toBeGreaterThan(0.25);
  expect(
    half.tint / half.all,
    "almost none of it is in between: the edge of a pass is a pixel wide",
  ).toBeLessThan(0.06);
  const uncovered = await kinds(page, first);
  expect(uncovered.blue / uncovered.all, "where the scribble began: full strength").toBeGreaterThan(
    0.98,
  );
  const still = await kinds(page, last);
  expect(still.paper, "where it has not been: paper").toBe(still.all);
  expect((await kinds(page, lineFirst)).dark, "the line is uncovered with it").toBeGreaterThan(20);
  expect((await kinds(page, lineLast)).dark, "and covered with it").toBe(0);

  // Earlier there is less of it and later more, and at no moment is any of it a tint.
  let before = 0;
  for (const share of [0.2, 0.35, 0.65, 0.8, 0.95]) {
    await show(page, SCRATCH_MS * share);
    const now = await kinds(page, inside(box, 14));
    expect(now.blue, `more uncovered at ${share}`).toBeGreaterThan(before);
    expect(now.tint / now.all, `a tint at ${share}`).toBeLessThan(0.06);
    before = now.blue;
  }

  // At the end all of it is there, and it is the drawing as it is at rest.
  await show(page, SCRATCH_MS * 3);
  const done = await kinds(page, inside(box, 14));
  expect(done.blue / done.all).toBeGreaterThan(0.98);
  expect((await kinds(page, lineLast)).dark).toBeGreaterThan(20);
  const played = await picture(page, around(box, 10));
  await rest(page);
  expect(differing(await picture(page, around(box, 10)), played), "as it is at rest").toBe(0);
});

test("a group that is scratched out is uncovered by one scribble across all of it, not one across each piece", async ({
  page,
}) => {
  // Side by side: one scribble across the two of them reaches the left one first.
  const left = { x: 470, y: 300, width: 180, height: 140 };
  const right = { x: 710, y: 300, width: 180, height: 140 };
  const grouped = { groupIds: ["card"] } as Partial<SceneElement>;
  await openBoard(page, "motion", {
    scene: [
      frame("scene", SCENE),
      blue("left", left, { ...grouped, enter: { kind: "scratch" } }),
      blue("right", right, grouped),
    ],
  });
  expect(await drawMs(page), "the two of them over the same moment").toBe(SCRATCH_MS);

  await show(page, SCRATCH_MS * 0.45);
  const [first, second] = [
    await kinds(page, inside(left, 14)),
    await kinds(page, inside(right, 14)),
  ];
  expect(first.blue / first.all, "the one the scribble reaches first").toBeGreaterThan(0.6);
  expect(second.blue / second.all, "the one it has hardly reached").toBeLessThan(0.2);

  await show(page, SCRATCH_MS * 3);
  for (const piece of [left, right]) {
    expect(await blueIn(page, inside(piece, 14))).toBeGreaterThan(0.98);
  }
});

test("the show's clock moves what loops: the same moment of a scene at another moment of the show is another picture, and the same two again are the same one", async ({
  page,
}) => {
  const mover = { x: 490, y: 300, width: 140, height: 100 };
  const still = { x: 730, y: 300, width: 140, height: 100 };
  await openBoard(page, "motion", {
    scene: [
      frame("scene", SCENE),
      blue("mover", mover, { motion: [{ kind: "bob", amount: "big" }] }),
      blue("still", still),
    ],
  });
  // One moment of the scene, long after both are drawn, at two moments of the show: a
  // whole number of bobs since Play, where a bob rests, and a quarter of one later.
  const moment = BOB_MS * 10;
  const [low, high] = [BOB_MS * 37, BOB_MS * 37.25];

  await showAt(page, moment, low);
  const moverLow = await picture(page, around(mover));
  const stillLow = await picture(page, around(still));
  await showAt(page, moment, high);
  const moverHigh = await picture(page, around(mover));
  const stillHigh = await picture(page, around(still));

  expect(
    differing(moverLow, moverHigh),
    "the same moment of the scene, later in the show: the bob has moved",
  ).toBeGreaterThan(200);
  expect(differing(stillLow, stillHigh), "and what does not move has not").toBe(0);

  // The same two clocks again are the same picture.
  await showAt(page, moment, low);
  expect(differing(await picture(page, around(mover)), moverLow), "the same two clocks").toBe(0);

  // It is the show's clock that says where a loop is: a quarter of a bob on by it is the
  // picture a quarter of a bob on by the scene's own, when the scene's is the only one.
  await show(page, BOB_MS * 10.25);
  expect(
    differing(await picture(page, around(mover)), moverHigh),
    "where the show's clock had it",
  ).toBe(0);
  // And with no clock of the show's, the scene's is the one, as it always was.
  await show(page, moment);
  expect(differing(await picture(page, around(mover)), moverLow), "the scene's own clock").toBe(0);
});
