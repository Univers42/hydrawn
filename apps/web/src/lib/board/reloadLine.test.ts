import { describe, expect, it } from "vitest";
import type { AutosaveStatus } from "../autosave/autosaver.ts";
import { reloadLine } from "./reloadLine.ts";

describe("what a stopped tab says of the last things done in it", () => {
  const line = (status: AutosaveStatus, keeping = false, unkeptRecording = false) =>
    reloadLine({ status, keeping, unkeptRecording });

  it("is nothing once all of it is kept", () => {
    expect(line("idle")).toBeNull();
  });

  it("is that it is being saved, while Reload waits for it", () => {
    for (const status of ["idle", "pending", "saving"] as const) {
      expect(line(status, true), status).toBe("saving");
    }
  });

  it("is that it is not saved yet, from the first failure until it lands", () => {
    expect(line("error", true)).toBe("retrying");
    expect(line("error")).toBe("retrying");
    // The next attempt under way.
    expect(line("saving")).toBe("retrying");
  });

  it("is that it could not be saved, when the answer was final", () => {
    for (const status of ["refused", "too-large"] as const) {
      expect(line(status), status).toBe("notSaved");
    }
  });

  it("is the same for what never got as far as the save", () => {
    const lost = (status: AutosaveStatus) =>
      reloadLine({ status, keeping: false, unkeptRecording: false, lost: true });
    expect(lost("idle")).toBe("notSaved");
    expect(lost("error")).toBe("notSaved");
  });

  it("is the recording first, which only she can save", () => {
    expect(line("refused", false, true)).toBe("recordingNotKept");
  });
});
