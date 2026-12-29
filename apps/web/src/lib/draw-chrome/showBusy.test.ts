import { describe, expect, it } from "vitest";
import { showBusy, type ShowState } from "./showBusy.ts";

const REST: ShowState = {
  presenting: false,
  playingHere: false,
  exporting: false,
  recording: "idle",
};

describe("showBusy", () => {
  it("is false at rest, with a recorder that is idle or not there yet", () => {
    expect(showBusy(REST)).toBe(false);
    expect(showBusy({ ...REST, recording: null })).toBe(false);
  });

  it("is true while presenting, playing a scene where it stands, exporting or recording", () => {
    expect(showBusy({ ...REST, presenting: true })).toBe(true);
    expect(showBusy({ ...REST, playingHere: true })).toBe(true);
    expect(showBusy({ ...REST, exporting: true })).toBe(true);
    for (const recording of ["starting", "recording", "paused", "stopping"]) {
      expect(showBusy({ ...REST, recording }), recording).toBe(true);
    }
  });
});
