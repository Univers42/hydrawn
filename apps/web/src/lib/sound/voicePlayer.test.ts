import { describe, expect, it } from "vitest";
import { BLIP_MS, DRIFT_MS, VoicePlayer, type VoiceClip } from "./voicePlayer.ts";

function setup(clips: Record<string, Partial<VoiceClip>> = { one: {} }) {
  const log: string[] = [];
  let now = 0;
  const player = new VoicePlayer({
    clip: (frameId) => {
      const clip = clips[frameId];
      return clip ? { buffer: frameId, fromMs: 0, toMs: 4000, gain: 1, ...clip } : null;
    },
    start: (clip, offsetMs, forMs) => {
      log.push(
        `start ${String(clip.buffer)} ${offsetMs}${forMs === undefined ? "" : ` for ${forMs}`}`,
      );
      return { stop: () => log.push(`stop ${String(clip.buffer)}`) };
    },
    now: () => now,
  });
  /** One frame of a show: `ms` pass on the wall and the scene's clock reads `tMs`. */
  const frame = (frameId: string, tMs: number, ms = 16) => {
    now += ms;
    player.follow(frameId, tMs);
  };
  return { player, log, frame, wait: (ms: number) => (now += ms) };
}

describe("VoicePlayer: a scene's voice follows its scene's clock", () => {
  it("starts with the scene's clock, at the place the clock is, and is left alone while they agree", () => {
    const { log, frame } = setup();
    frame("one", 0);
    expect(log, "a scene is entered with its clock not yet running").toEqual([]);
    frame("one", 16);
    expect(log).toEqual(["start one 16"]);
    for (let t = 32; t <= 1600; t += 16) frame("one", t);
    expect(log, "started again while it was in time").toEqual(["start one 16"]);
  });

  it("is silent for the length of a flight, and starts when the scene's clock does", () => {
    const { log, frame } = setup();
    for (let i = 0; i < 30; i++) frame("one", 0);
    expect(log).toEqual([]);
    frame("one", 16);
    expect(log).toEqual(["start one 16"]);
  });

  it("stops when the clock stands and starts again from where the clock is", () => {
    const { player, log, frame, wait } = setup();
    frame("one", 0);
    frame("one", 16);
    frame("one", 500, 484);
    player.hold();
    expect(log).toEqual(["start one 16", "stop one"]);
    wait(5000);
    frame("one", 516);
    expect(log.at(-1)).toBe("start one 516");
    // Held on its last moment while the next scene's pictures decode.
    frame("one", 516);
    expect(log.at(-1)).toBe("stop one");
  });

  it("is started again where the clock is when the sound has drifted from it", () => {
    const { log, frame } = setup();
    frame("one", 0);
    frame("one", 16);
    // The page stalled: 400 ms on the wall, and the scene's clock moved 400 too. In time.
    frame("one", 416, 400);
    expect(log).toEqual(["start one 16"]);
    // The clock was held back by a slow frame the sound did not wait for.
    frame("one", 432, 16 + DRIFT_MS + 1);
    expect(log).toEqual(["start one 16", "stop one", "start one 432"]);
  });

  it("ends with its scene, and the next scene's begins with the next", () => {
    const { log, frame } = setup({ one: {}, two: {} });
    frame("one", 0);
    frame("one", 16);
    frame("two", 0);
    expect(log).toEqual(["start one 16", "stop one"]);
    frame("two", 20);
    expect(log.at(-1)).toBe("start two 20");
  });

  it("plays nothing past the end of the part that is heard, or for a scene with no voice", () => {
    const { log, frame } = setup({ one: { fromMs: 500, toMs: 1500 } });
    frame("one", 0);
    frame("one", 999, 999);
    expect(log).toEqual(["start one 999"]);
    frame("one", 1000, 1);
    frame("one", 1300, 300 + DRIFT_MS + 5);
    expect(log, "the take is 1000 ms between its ends").toEqual(["start one 999", "stop one"]);
    frame("silent", 0);
    frame("silent", 16);
    expect(log).toHaveLength(2);
  });

  it("says nothing while a take is recorded", () => {
    const { player, log, frame } = setup();
    player.muted = true;
    frame("one", 0);
    frame("one", 16);
    frame("one", 32);
    expect(log).toEqual([]);
  });

  it("gives a short piece of the voice at a moment looked at from the slider", () => {
    const { player, log } = setup();
    player.blip("one", 1200);
    expect(log).toEqual([`start one 1200 for ${BLIP_MS}`]);
    player.blip("one", 1300);
    expect(log).toEqual([
      `start one 1200 for ${BLIP_MS}`,
      "stop one",
      `start one 1300 for ${BLIP_MS}`,
    ]);
    player.stop();
    expect(log.at(-1)).toBe("stop one");
  });

  it("forgets the show when it is stopped: the next one starts from its own first moment", () => {
    const { player, log, frame } = setup();
    frame("one", 0);
    frame("one", 16);
    player.stop();
    frame("one", 16);
    expect(log, "a clock that has not moved since Play").toEqual(["start one 16", "stop one"]);
    frame("one", 32);
    expect(log.at(-1)).toBe("start one 32");
  });
});
