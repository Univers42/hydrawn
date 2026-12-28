import { existsSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { osidrawFileSchema } from "@drawnosaurus/contract";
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
