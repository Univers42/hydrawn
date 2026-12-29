import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { osidrawFileSchema } from "@drawnosaurus/contract";
import { OTHER_BEAT, TRAIL_OPTIONS, trailChoice } from "../draw-chrome/animateRows.ts";
import { STORIES } from "./index.ts";

const staticDir = fileURLToPath(new URL("../../../static/stories/", import.meta.url));

describe("stories", () => {
  it("each has a unique id", () => {
    expect(STORIES.length).toBeGreaterThan(0);
    expect(new Set(STORIES.map((story) => story.id)).size).toBe(STORIES.length);
  });

  for (const story of STORIES) {
    it(`${story.name} is a valid .osidraw file that plays`, async () => {
      const file = await story.load();
      const parsed = osidrawFileSchema.parse(file);
      // What the schema does not know is silently stripped: an entrance or a scene's
      // timing lost here would be a story that no longer plays as it was made.
      expect(parsed.elements).toEqual(file.elements);

      const scenes = parsed.elements.filter((element) => element.type === "frame");
      expect(scenes.length, "a story has more than one scene").toBeGreaterThan(1);
      const steps = scenes.map((scene) => scene.pathStep);
      expect(steps, "every scene has its place on the path").toEqual(
        scenes.map((_, index) => index),
      );
      expect(
        parsed.elements.some((element) => element.enter !== undefined),
        "something in it enters in a way of its own",
      ).toBe(true);
    });

    it(`${story.name} is rigged with nothing the panel's rows cannot write`, async () => {
      // A story is what a person could have made by hand. Two of the rig's values are
      // not typed but picked: a motion is on the first beat or the other one
      // ("On the other beat"), and a pinned thing trails not at all, a little or a lot
      // ("Trails behind"). A script can write any number there, and the row would then
      // show neither choice pressed — a figure nobody could reproduce.
      const file = osidrawFileSchema.parse(await story.load());
      const offsets = file.elements.flatMap((element) =>
        (element.motion ?? []).flatMap((motion) => (motion.offset === undefined ? [] : [motion])),
      );
      expect(
        [...new Set(offsets.map((motion) => motion.offset))],
        "every motion off the first beat is on the other one",
      ).toEqual(offsets.length > 0 ? [OTHER_BEAT] : []);
      const lags = file.elements.flatMap((element) =>
        element.joint?.loose === undefined ? [] : [element.joint.loose],
      );
      const trails = TRAIL_OPTIONS.map((option) => option.value);
      expect(
        [...new Set(lags)].filter((lag) => !trails.includes(lag)),
        `every lag is one of ${trails.join(", ")}`,
      ).toEqual([]);
      for (const lag of lags) expect(trailChoice(lag), `${lag} ms shows as a choice`).toBe(lag);
    });

    it(`${story.name} has a name, a one-line description and a length`, () => {
      expect(story.name.length).toBeGreaterThan(0);
      expect(story.description.length).toBeGreaterThan(0);
      expect(story.description).not.toContain("\n");
      expect(story.length.length).toBeGreaterThan(0);
    });

    it(`${story.name} has a picture under static/stories/`, () => {
      const path = `${staticDir}${story.id}.png`;
      expect(existsSync(path), path).toBe(true);
      expect(statSync(path).size).toBeGreaterThan(0);
    });
  }
});
