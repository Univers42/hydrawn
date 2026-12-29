import { describe, expect, it } from "vitest";
import { FILM_RATES } from "@osionos/draw-engine/types";
import type { FilmPlan } from "./videoExport.ts";
import { makeSound, sceneSound, soundSpans, SOUND_RATE, type FilmClip } from "./filmSound.ts";

/** A plan of scenes on these pictures, `count` in all. */
const plan = (spans: [number, number][], count: number): FilmPlan => ({
  shots: Array.from({ length: count }, () => ({ kind: "scene", index: 0, tMs: 0 })),
  spans: spans.map(([from, to]) => ({ from, to })),
});

const clip = (samples: number, more: Partial<FilmClip> = {}): FilmClip => ({
  channels: [Float32Array.from({ length: samples }, (_, i) => (i + 1) / 100_000)],
  fromMs: 0,
  toMs: (samples * 1000) / SOUND_RATE,
  gain: 1,
  ...more,
});

describe("soundSpans", () => {
  it("lays each voice from its scene's first picture to its last, and silence between", () => {
    // Scene 0 speaks, 1 does not, then a flight of five pictures, then 2.
    const spans = soundSpans(
      plan(
        [
          [0, 10],
          [10, 20],
          [25, 30],
        ],
        35,
      ),
      25,
      (index) => index !== 1,
    );
    expect(spans).toEqual([
      { index: 0, from: 0, to: 19_200 },
      { index: null, from: 19_200, to: 48_000 },
      { index: 2, from: 48_000, to: 57_600 },
      { index: null, from: 57_600, to: 67_200 },
    ]);
  });

  it("begins a voice on the sample its picture does, at every rate, however far in", () => {
    for (const fps of FILM_RATES) {
      const far = plan(
        [
          [0, 9_999],
          [9_999, 10_050],
        ],
        10_050,
      );
      const [, second] = soundSpans(far, fps, () => true);
      expect(second!.from, `${fps}`).toBe((9_999 * SOUND_RATE) / fps);
      expect(Number.isInteger(second!.from)).toBe(true);
    }
  });

  it("is one silence for a film nobody speaks in", () => {
    expect(
      soundSpans(
        plan(
          [
            [0, 10],
            [10, 30],
          ],
          30,
        ),
        30,
        () => false,
      ),
    ).toEqual([{ index: null, from: 0, to: 48_000 }]);
  });
});

describe("sceneSound", () => {
  it("is the part between the two ends, turned up, in both channels, then silence", () => {
    const voice = clip(480, { fromMs: 1, toMs: 5, gain: 2 });
    const [left, right] = sceneSound(voice, 400);
    expect(left).toHaveLength(400);
    expect(left![0]).toBeCloseTo((2 * 49) / 100_000, 9);
    expect(left![191], "the last sample before 5 ms").toBeCloseTo((2 * 240) / 100_000, 9);
    expect([...left!.subarray(192)].every((sample) => sample === 0)).toBe(true);
    expect(right).toEqual(left);
  });

  it("is cut where its scene ends, and never past what a file can say", () => {
    const loud = { ...clip(1_000), gain: 1e6 };
    const [left] = sceneSound(loud, 100);
    expect(left).toHaveLength(100);
    expect(Math.max(...left!)).toBe(1);
  });

  it("keeps two channels apart when there are two", () => {
    const stereo = clip(10);
    stereo.channels = [new Float32Array(10).fill(0.25), new Float32Array(10).fill(-0.5)];
    const [left, right] = sceneSound(stereo, 10);
    expect([left![3], right![3]]).toEqual([0.25, -0.5]);
  });
});

describe("makeSound", () => {
  it("hands the film's sound over in order with nothing missing, one voice decoded at a time", async () => {
    const spans = soundSpans(
      plan(
        [
          [0, 30],
          [30, 45],
          [45, 90],
        ],
        90,
      ),
      30,
      (index) => index !== 1,
    );
    let open = 0;
    let at = 0;
    const loud: number[] = [];
    const unheard = await makeSound(
      spans,
      async () => {
        open += 1;
        return clip(24_000);
      },
      (channels, from) => {
        expect(from, "a piece begins where the one before ended").toBe(at);
        at += channels[0]!.length;
        if (channels[0]!.some((sample) => sample !== 0)) loud.push(from);
      },
    );
    expect(at).toBe(3 * SOUND_RATE);
    expect(open).toBe(2);
    expect(unheard).toEqual([]);
    expect(loud).toEqual([0, 12_000, 72_000, 84_000]);
  });

  it("says which scenes could not be heard, and is as long without them", async () => {
    let length = 0;
    const unheard = await makeSound(
      soundSpans(
        plan(
          [
            [0, 30],
            [30, 60],
          ],
          60,
        ),
        30,
        () => true,
      ),
      async (index) => (index === 1 ? null : clip(100)),
      (channels) => void (length += channels[0]!.length),
    );
    expect(unheard).toEqual([1]);
    expect(length).toBe(2 * SOUND_RATE);
  });

  it("stops when it is cancelled", async () => {
    let pieces = 0;
    await makeSound(
      [{ index: null, from: 0, to: 480_000 }],
      async () => null,
      () => void (pieces += 1),
      () => pieces >= 2,
    );
    expect(pieces).toBe(2);
  });
});
