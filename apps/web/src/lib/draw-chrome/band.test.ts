import { describe, expect, it } from "vitest";
import type { VoiceFacts } from "@osionos/draw-engine/types";
import { filmPlaces } from "../export/videoExport.ts";
import { encodeEnv } from "../sound/envelope.ts";
import {
  MAX_SCALE,
  MIN_SCALE,
  bandBlocks,
  bandClock,
  bandKey,
  blockRoom,
  dropIndex,
  dropLineMs,
  edgePull,
  endRoom,
  filmAsIs,
  filmMs,
  fitScale,
  holdAsked,
  isAway,
  momentAt,
  msAt,
  nudged,
  openingScale,
  pulled,
  takesView,
  tickStep,
  wavePath,
  wheelAlong,
  xOf,
  zoomAbout,
  type BandBlock,
} from "./band.ts";
import { scenesToPlay, type PlayerScene } from "./scenePlayer.ts";

const scene = (
  frameId: string,
  drawMs: number,
  holdMs: number,
  transition: PlayerScene["transition"] = "cut",
): PlayerScene => ({ frameId, drawMs, holdMs, transition });

const NAMES = new Map([
  ["one", "Hello"],
  ["two", "Then"],
  ["three", "Bye"],
]);

/** One of 2 s that glides for a second into one of 1 s, which cuts to one of 3 s. */
const SCENES = [
  scene("one", 500, 1500, "fly"),
  scene("two", 400, 600),
  scene("three", 0, 3000, "fade"),
];

const voice = (frameId: string, more: Partial<VoiceFacts> = {}): VoiceFacts => ({
  frameId,
  id: `take-${frameId}`,
  ms: 1000,
  playedMs: 1000,
  hasSound: true,
  chars: 10,
  ...more,
});

function blocksOf(scenes: PlayerScene[], voices: VoiceFacts[] = []): BandBlock[] {
  return bandBlocks(
    scenes,
    filmPlaces(scenes, () => 1000),
    NAMES,
    voices,
  );
}
const BLOCKS = blocksOf(SCENES);

describe("the timeline's blocks", () => {
  it("come in play order, from a plan in stacking order", () => {
    // The engine lists its scenes as they are stacked; the path says when each is played.
    const plan = [SCENES[2]!, SCENES[0]!, SCENES[1]!];
    const slides = [{ frameId: "one" }, { frameId: "two" }, { frameId: "three" }];
    const blocks = blocksOf(scenesToPlay(slides, plan));
    expect(blocks.map(({ number, name }) => [number, name])).toEqual([
      [1, "Hello"],
      [2, "Then"],
      [3, "Bye"],
    ]);
    expect(blocks.map(({ startMs, lengthMs }) => [startMs, lengthMs])).toEqual([
      [0, 2000],
      [3000, 1000],
      [4000, 3000],
    ]);
  });

  it("shows a fade as the cut it is played as", () => {
    expect(BLOCKS.map((block) => block.glides)).toEqual([true, false, false]);
  });

  it("carries a voice as it is heard: its trimmed ends, or the take's own", () => {
    const env = encodeEnv(new Uint8Array(50).fill(200));
    const [one, two, three] = blocksOf(SCENES, [
      voice("one", { env, from: 200, to: 700, playedMs: 500 }),
      voice("two", { hasSound: false }),
    ]);
    expect(one!.voice).toEqual({ env, from: 200, to: 700, playedMs: 500, here: true });
    expect(two!.voice).toEqual({ env: "", from: 0, to: 1000, playedMs: 1000, here: false });
    expect(three!.voice).toBeNull();
  });
});

describe("a moment on the page, and back", () => {
  it("goes to pixels and back at every zoom", () => {
    for (const pxPerMs of [MIN_SCALE, 0.024, 0.08, MAX_SCALE]) {
      for (const ms of [0, 1, 7400, 28_000]) {
        expect(msAt(xOf(ms, { pxPerMs }), { pxPerMs })).toBeCloseTo(ms, 6);
      }
    }
    expect(xOf(1000, { pxPerMs: 0.05 })).toBe(50);
  });

  it("is in the scene under it; in a glide, the start of the scene flown to", () => {
    expect(momentAt(BLOCKS, 700)).toEqual({ frameId: "one", tMs: 700 });
    // Nearer the start of the next scene than its own, and still in it.
    expect(momentAt(BLOCKS, 1900)).toEqual({ frameId: "one", tMs: 1900 });
    // The glide runs from 2000 to 3000: nearer the scene before, and still the next one's.
    expect(momentAt(BLOCKS, 2100)).toEqual({ frameId: "two", tMs: 0 });
    expect(momentAt(BLOCKS, 3250.4)).toEqual({ frameId: "two", tMs: 250 });
    // A cut is one moment: the scene that begins there.
    expect(momentAt(BLOCKS, 4000)).toEqual({ frameId: "three", tMs: 0 });
  });

  it("stays in the film: before it the first moment, past the end the last", () => {
    expect(momentAt(BLOCKS, -50)).toEqual({ frameId: "one", tMs: 0 });
    expect(momentAt(BLOCKS, 90_000)).toEqual({ frameId: "three", tMs: 3000 });
    expect(momentAt([], 100)).toBeNull();
  });

  it("is a place in the film again, held to a scene that got shorter or is gone", () => {
    expect(filmMs(BLOCKS, { frameId: "two", tMs: 250 })).toBe(3250);
    expect(filmMs(BLOCKS, { frameId: "two", tMs: 9000 })).toBe(4000);
    expect(filmMs(BLOCKS, { frameId: "gone", tMs: 250 })).toBe(0);
    expect(filmMs(BLOCKS, null)).toBe(0);
  });

  it("steps back over a glide instead of standing at its far end", () => {
    const back = (moment: { frameId: string; tMs: number }) => nudged(BLOCKS, moment, -100);
    expect(back({ frameId: "two", tMs: 250 })).toEqual({ frameId: "two", tMs: 150 });
    expect(back({ frameId: "two", tMs: 0 })).toEqual({ frameId: "one", tMs: 2000 });
    expect(back({ frameId: "one", tMs: 2000 })).toEqual({ frameId: "one", tMs: 1900 });
    expect(back({ frameId: "three", tMs: 0 })).toEqual({ frameId: "two", tMs: 900 });
    expect(back({ frameId: "one", tMs: 0 })).toEqual({ frameId: "one", tMs: 0 });
    expect(nudged(BLOCKS, { frameId: "one", tMs: 1950 }, 100)).toEqual({ frameId: "two", tMs: 0 });
  });
});

describe("the timeline's zoom", () => {
  it("keeps the moment under the anchor still", () => {
    const view = { pxPerMs: 0.05 };
    const at = msAt(300 + 200, view);
    const closer = zoomAbout(view, 300, 200, 1.5);
    expect(closer.view.pxPerMs).toBeCloseTo(0.075);
    expect(xOf(at, closer.view) - closer.scrollLeft).toBeCloseTo(200);
    const further = zoomAbout(closer.view, closer.scrollLeft, 200, 1 / 1.5);
    expect(further.scrollLeft).toBeCloseTo(300);
  });

  it("never scrolls before the film, nor zooms past its ends", () => {
    expect(zoomAbout({ pxPerMs: 0.05 }, 0, 200, 1 / 1.5).scrollLeft).toBe(0);
    expect(zoomAbout({ pxPerMs: 0.39 }, 0, 0, 1.5).view.pxPerMs).toBe(MAX_SCALE);
    expect(zoomAbout({ pxPerMs: 0.005 }, 0, 0, 0.1).view.pxPerMs).toBe(MIN_SCALE);
  });

  it("opens between its bounds, where Fit shows the whole film", () => {
    // Ten minutes in 1200 px is 2 px a second; three seconds is 400.
    expect(openingScale(600_000, 1200)).toBe(0.024);
    expect(openingScale(3000, 1200)).toBe(0.08);
    expect(openingScale(24_000, 1200)).toBeCloseTo(0.05);
    expect(fitScale(120_000, 1200)).toBeCloseTo(0.01);
    expect(fitScale(600_000, 1200)).toBe(MIN_SCALE);
    expect(fitScale(0, 1200)).toBe(MAX_SCALE);
  });

  it("marks the ruler no closer than can be read, and not without end", () => {
    expect(tickStep(0.08, 20_000)).toBe(1000);
    expect(tickStep(0.4, 20_000)).toBe(200);
    expect(tickStep(MIN_SCALE, 600_000)).toBe(30_000);
    expect(3_600_000 / tickStep(MAX_SCALE, 3_600_000)).toBeLessThanOrEqual(300);
  });

  it("gives a block its words and its handles only where they fit", () => {
    const all = { number: true, words: true, handles: true, sliver: false };
    expect(blockRoom(72)).toEqual(all);
    expect(blockRoom(71)).toMatchObject({ ...all, words: false });
    expect(blockRoom(39)).toMatchObject({ ...all, words: false, handles: false });
    // An end as wide as a finger would be all there is of a narrow block.
    expect(blockRoom(99, 1, true)).toMatchObject({ ...all, handles: false });
    expect(blockRoom(100, 1, true)).toEqual(all);
  });

  it("leaves a number out rather than cut it: half of 13 reads as 1", () => {
    expect(blockRoom(20, 1).number).toBe(true);
    expect(blockRoom(20, 13).number).toBe(false);
    expect(blockRoom(28, 13).number).toBe(true);
    expect(blockRoom(28, 100).number).toBe(false);
  });
});

describe("a block dropped", () => {
  it("on itself, or in its own half, stays", () => {
    expect(dropIndex(BLOCKS, 1, 3500)).toBe(1);
    expect(dropIndex(BLOCKS, 1, 3010)).toBe(1);
    expect(dropIndex(BLOCKS, 1, 3990)).toBe(1);
    expect(dropIndex(BLOCKS, 0, 1990)).toBe(0);
    // Over the next one, and not yet past its middle.
    expect(dropIndex(BLOCKS, 0, 3400)).toBe(0);
  });

  it("past the middle of another takes its place", () => {
    expect(dropIndex(BLOCKS, 0, 3600)).toBe(1);
    expect(dropIndex(BLOCKS, 0, 90_000)).toBe(2);
    expect(dropIndex(BLOCKS, 2, 900)).toBe(0);
    expect(dropIndex(BLOCKS, 2, 1100)).toBe(1);
  });

  it("is shown where it will land, and nowhere when it stays", () => {
    expect(dropLineMs(BLOCKS, 0, 0)).toBeNull();
    expect(dropLineMs(BLOCKS, 0, 1)).toBe(4000);
    expect(dropLineMs(BLOCKS, 2, 0)).toBe(0);
    expect(dropLineMs(BLOCKS, 2, 1)).toBe(3000);
  });
});

describe("an end dragged", () => {
  it("asks for what is left after the drawing", () => {
    expect(holdAsked(500, 2100.6)).toBe(1601);
  });

  it("into the drawing asks for a hold of 0, never less", () => {
    // The engine's hold is unsigned: a negative one is a patch it refuses whole.
    expect(holdAsked(500, 200)).toBe(0);
    expect(holdAsked(500, -900)).toBe(0);
  });
});

describe("the wave under a block", () => {
  /** A take of a second: the first half loud, the second a quarter as loud. */
  const env = encodeEnv(Uint8Array.from({ length: 50 }, (_, at) => (at < 25 ? 200 : 50)));
  const heights = (path: string): number[] =>
    [...path.matchAll(/M[\d.]+ ([\d.]+)V([\d.]+)/g)].map(([, top, foot]) => +foot! - +top!);

  it("is the take's loudness across the width it is heard over", () => {
    const drawn = heights(wavePath({ env, from: 0, to: 1000 }, 60, 40));
    expect(drawn).toHaveLength(20);
    expect(drawn[0]).toBeGreaterThan(drawn.at(-1)! * 3);
  });

  it("draws only what is heard of a trimmed voice", () => {
    const loud = heights(wavePath({ env, from: 0, to: 500 }, 60, 40));
    expect(Math.min(...loud), "none of the quiet half").toBe(Math.max(...loud));
    const both = heights(wavePath({ env, from: 400, to: 600 }, 60, 40));
    expect(Math.min(...both)).toBeLessThan(Math.max(...both));
  });

  it("is a flat line for silence, and nothing for a voice with no curve", () => {
    const silent = encodeEnv(new Uint8Array(50));
    expect(new Set(heights(wavePath({ env: silent, from: 0, to: 1000 }, 60, 40)))).toEqual(
      new Set([1]),
    );
    expect(wavePath({ env: "", from: 0, to: 1000 }, 60, 40)).toBe("");
    expect(wavePath({ env, from: 0, to: 1000 }, 1, 40)).toBe("");
  });

  it("has no more bars than can be drawn at once, however far in she zooms", () => {
    const long = encodeEnv(new Uint8Array(3000).fill(90));
    expect(heights(wavePath({ env: long, from: 0, to: 60_000 }, 24_000, 40))).toHaveLength(400);
  });
});

describe("a drag near the timeline's edge", () => {
  it("pulls it along, faster the nearer, and not in the middle", () => {
    expect(edgePull(500, 1000)).toBe(0);
    expect(edgePull(32, 1000)).toBe(0);
    expect(edgePull(16, 1000)).toBeLessThan(0);
    expect(edgePull(-40, 1000)).toBeLessThan(edgePull(16, 1000));
    expect(edgePull(984, 1000)).toBe(-edgePull(16, 1000));
    expect(edgePull(5000, 1000), "no faster however far out").toBe(edgePull(1032, 1000));
  });
});

describe("the timeline's clock", () => {
  it("is minutes, seconds and tenths", () => {
    expect(bandClock(0)).toBe("0:00.0");
    expect(bandClock(7449)).toBe("0:07.4");
    expect(bandClock(59_960)).toBe("1:00.0");
    expect(bandClock(125_300)).toBe("2:05.3");
  });
});

describe("the timeline's keys", () => {
  const key = (name: string, held: Partial<Record<string, boolean>> = {}) => ({
    key: name,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    repeat: false,
    ...held,
  });

  it("move the mark by a tenth, a second, a scene, and to either end", () => {
    const on = (name: string, held = {}) => bandKey(key(name, held), "mark");
    expect(on("ArrowLeft")).toEqual({ act: "nudge", byMs: -100 });
    expect(on("ArrowRight")).toEqual({ act: "nudge", byMs: 100 });
    expect(on("ArrowRight", { shiftKey: true })).toEqual({ act: "nudge", byMs: 1000 });
    expect(on("ArrowRight", { repeat: true }), "held, it runs").toEqual({
      act: "nudge",
      byMs: 100,
    });
    expect(on("Home")).toEqual({ act: "look", to: "start" });
    expect(on("End")).toEqual({ act: "look", to: "end" });
    expect(on("PageUp")).toEqual({ act: "look", to: "before" });
    expect(on("PageDown")).toEqual({ act: "look", to: "after" });
    expect(on("Enter")).toBeNull();
    expect(on("ArrowLeft", { altKey: true })).toBeNull();
  });

  it("walk, pick, move and stretch the blocks", () => {
    const on = (name: string, held = {}) => bandKey(key(name, held), "block");
    expect(on("ArrowLeft")).toEqual({ act: "go", to: "before" });
    expect(on("ArrowRight")).toEqual({ act: "go", to: "after" });
    expect(on("Home")).toEqual({ act: "go", to: "first" });
    expect(on("End")).toEqual({ act: "go", to: "last" });
    expect(on("Enter")).toEqual({ act: "pick" });
    expect(on(" ")).toEqual({ act: "pick" });
    expect(on("ArrowLeft", { altKey: true })).toEqual({ act: "move", by: -1 });
    expect(on("ArrowRight", { altKey: true })).toEqual({ act: "move", by: 1 });
    expect(on("ArrowLeft", { shiftKey: true })).toEqual({ act: "length", byMs: -500 });
    expect(on("ArrowRight", { shiftKey: true })).toEqual({ act: "length", byMs: 500 });
    expect(on("ArrowRight", { shiftKey: true, altKey: true })).toBeNull();
    expect(on("PageUp")).toBeNull();
    expect(on("s")).toBeNull();
  });

  it("write once a press: a key held down is taken and does no more", () => {
    for (const held of [{ altKey: true }, { shiftKey: true }]) {
      expect(bandKey(key("ArrowLeft", { ...held, repeat: true }), "block")).toEqual({
        act: "nothing",
      });
    }
  });

  it("leave with Escape from anywhere in it, and never take Tab or a Ctrl/Cmd chord", () => {
    for (const on of ["mark", "block", "other"] as const) {
      expect(bandKey(key("Escape"), on)).toEqual({ act: "leave" });
      expect(bandKey(key("Tab"), on)).toBeNull();
      for (const name of ["ArrowLeft", "Home", "Escape", " ", "z"]) {
        expect(bandKey(key(name, { ctrlKey: true }), on)).toBeNull();
        expect(bandKey(key(name, { metaKey: true }), on)).toBeNull();
      }
    }
    expect(bandKey(key("ArrowLeft"), "other")).toBeNull();
  });
});

describe("a scene too short to be drawn", () => {
  it("is a sliver, and one drawn as wide as it lasts is not", () => {
    expect(blockRoom(0).sliver).toBe(true);
    expect(blockRoom(13.9).sliver).toBe(true);
    expect(blockRoom(14).sliver).toBe(false);
  });
});

describe("the film pulled along under a dragged end", () => {
  // From 100 to 300 px of the film.
  const room = endRoom({ startMs: 1000, lengthMs: 2000 }, { pxPerMs: 0.1 });

  it("stops while the scene is still in sight, at either edge", () => {
    expect(room).toEqual({ least: 100, most: 268 });
    let [on, back] = [0, 500];
    for (let frame = 0; frame < 200; frame += 1) {
      on = pulled(on, 16, room);
      back = pulled(back, -16, room);
    }
    expect([on, back]).toEqual([268, 100]);
  });

  it("never moves the film against the pull", () => {
    expect(pulled(400, 16, room), "past it already").toBe(400);
    expect(pulled(40, -16, room), "its start in sight already").toBe(40);
  });

  it("has a place for a scene of no length", () => {
    expect(endRoom({ startMs: 1000, lengthMs: 0 }, { pxPerMs: 0.1 })).toEqual({
      least: 100,
      most: 100,
    });
  });
});

describe("a hand that leaves the timeline", () => {
  it("has left it well over or under it, and not beside its edge", () => {
    const strip = { top: 650, bottom: 790 };
    for (const y of [700, 650, 610, 800]) expect(isAway(y, strip), String(y)).toBe(false);
    for (const y of [600, 300, 840]) expect(isAway(y, strip), String(y)).toBe(true);
  });
});

describe("a wheel over the timeline", () => {
  const turn = (deltaX: number, deltaY: number, deltaMode = 0, shiftKey = false) =>
    wheelAlong({ deltaX, deltaY, deltaMode, shiftKey }, 1000);

  it("up and down goes along the film, in what the wheel counts in", () => {
    expect(turn(0, 120)).toBe(120);
    expect(turn(0, -3, 1)).toBe(-48);
    expect(turn(0, 1, 2)).toBe(1000);
  });

  it("sideways is the browser's own", () => {
    expect(turn(50, 10)).toBe(0);
    expect(turn(0, 120, 0, true)).toBe(0);
  });
});

describe("what was said of the film", () => {
  it("holds until a scene moves, lasts otherwise or gives way otherwise", () => {
    const was = filmAsIs(BLOCKS);
    expect(filmAsIs(blocksOf(SCENES, [voice("one")])), "a voice arrived").toBe(was);
    expect(filmAsIs(blocksOf([SCENES[1]!, SCENES[0]!, SCENES[2]!]))).not.toBe(was);
    expect(filmAsIs(blocksOf([...SCENES.slice(0, 2), scene("three", 0, 3500)]))).not.toBe(was);
    expect(filmAsIs(blocksOf([SCENES[0]!, scene("two", 400, 600, "fly"), SCENES[2]!]))).not.toBe(
      was,
    );
  });
});

describe("the view, as the mark goes from scene to scene", () => {
  const picked = { shown: undefined, selected: "one", brought: null };

  it("goes to another scene once, and leaves the one in hand as it is", () => {
    expect(takesView("one", picked)).toBe(false);
    expect(takesView("two", picked)).toBe(true);
    expect(takesView("two", { ...picked, shown: "two", brought: "two" })).toBe(false);
  });

  it("comes back to the one in hand when a look had taken it away", () => {
    expect(takesView("one", { shown: "three", selected: "one", brought: "three" })).toBe(true);
    expect(takesView("one", { ...picked, brought: "three" }), "and let go between").toBe(true);
  });

  it("comes back to the one shown when the scene keys had gone to another", () => {
    expect(takesView("two", { shown: "two", selected: "one", brought: "one" })).toBe(true);
    expect(takesView("two", { shown: "two", selected: "two", brought: "one" })).toBe(true);
  });

  it("stays where the scene keys went", () => {
    expect(takesView("one", { ...picked, brought: "one" })).toBe(false);
  });
});
