import { describe, expect, it } from "vitest";
import { VIDEO_STEPS, currentStep, openStep, stepsOnOffer } from "./steps.ts";

/** The board tab as it is today: no Look and no Voice section yet. */
const TODAY = ["script", "scenes", "video", "chat"];

describe("the strip of steps", () => {
  it("is five steps, in the order a video is made", () => {
    expect(VIDEO_STEPS.map((step) => step.id)).toEqual([
      "script",
      "look",
      "pictures",
      "voice",
      "download",
    ]);
  });

  it("offers a step only when its section is drawn", () => {
    expect(stepsOnOffer(TODAY).map((step) => step.id)).toEqual(["script", "pictures", "download"]);
    // A browser that cannot record has no Video section, and so no Download step.
    expect(stepsOnOffer(["script", "scenes"]).map((step) => step.id)).toEqual([
      "script",
      "pictures",
    ]);
    // The day Look and Voice have a section, they are on the strip with nothing else done.
    expect(
      stepsOnOffer(["script", "look", "scenes", "voice", "video"]).map((step) => step.id),
    ).toEqual(["script", "look", "pictures", "voice", "download"]);
  });

  it("opens a step's section and folds the other steps'", () => {
    expect(openStep([], "pictures", TODAY)).toEqual(["script", "video"]);
    expect(openStep(["scenes", "video"], "download", TODAY)).toEqual(["script", "scenes"]);
    expect(openStep(["script", "scenes", "video"], "script", TODAY)).toEqual(["scenes", "video"]);
  });

  it("leaves a section that is no step's as she had it", () => {
    expect(openStep(["chat"], "script", TODAY)).toEqual(["chat", "scenes", "video"]);
    expect(openStep([], "script", TODAY)).not.toContain("chat");
    // And one of the selection tab's, folded there, stays folded.
    expect(openStep(["style", "chat"], "pictures", ["style", ...TODAY])).toEqual([
      "style",
      "chat",
      "script",
      "video",
    ]);
  });

  it("does nothing for a step that is not on offer", () => {
    expect(openStep(["chat"], "voice", TODAY)).toEqual(["chat"]);
    expect(openStep(["video"], "look", TODAY)).toEqual(["video"]);
  });

  it("says which step she is on, and none when the sections are as she folded them", () => {
    expect(currentStep(openStep([], "pictures", TODAY), TODAY)).toBe("pictures");
    expect(currentStep(openStep(["chat"], "download", TODAY), TODAY)).toBe("download");
    expect(currentStep([], TODAY), "everything open").toBeNull();
    expect(currentStep(["script", "scenes", "video"], TODAY), "everything folded").toBeNull();
    expect(currentStep(["chat"], TODAY)).toBeNull();
  });
});
