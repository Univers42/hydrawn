import { describe, expect, it } from "vitest";
import type { VoiceFacts } from "@osionos/draw-engine/types";
import { trimEnds, voiceFor, voicesWeight } from "./voiceHost.ts";

const voice = (frameId: string, chars: number): VoiceFacts => ({
  frameId,
  id: `take-${frameId}`,
  ms: 4000,
  playedMs: 4000,
  hasSound: chars > 0,
  chars,
});

describe("the voices a panel is handed", () => {
  it("finds a scene's voice, and none for a silent scene", () => {
    const voices = [voice("one", 400), voice("two", 800)];
    expect(voiceFor(voices, "two")?.id).toBe("take-two");
    expect(voiceFor(voices, "three")).toBeNull();
  });

  it("weighs them as they are stored: three quarters of their base64", () => {
    expect(voicesWeight([voice("one", 400), voice("two", 800), voice("away", 0)])).toBe(900);
    expect(voicesWeight([])).toBe(0);
  });
});

describe("trimEnds", () => {
  it("keeps the two ends inside the take and apart, and says nothing of an end left alone", () => {
    expect(trimEnds(0, 4000, 4000)).toEqual({ from: null, to: null });
    expect(trimEnds(300, 3500, 4000)).toEqual({ from: 300, to: 3500 });
    expect(trimEnds(-50, 9000, 4000)).toEqual({ from: null, to: null });
    // Dragged past each other: the start stays, the end keeps its distance.
    expect(trimEnds(3000, 2000, 4000)).toEqual({ from: 3000, to: 3100 });
    expect(trimEnds(3990, 4000, 4000)).toEqual({ from: 3900, to: null });
    expect(trimEnds(10.4, 99.6, 50)).toEqual({ from: null, to: null });
  });
});
