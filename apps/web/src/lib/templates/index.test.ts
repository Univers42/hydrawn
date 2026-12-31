import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { osidrawFileSchema } from "@drawnosaurus/contract";
import { GROUPS, TEMPLATES } from "./index.ts";

/**
 * The templates of before the kit (`e2e/stories/boards/kit.ts`): a scene kept from an old
 * story, and no script. Each goes in the commit that registers its replacement.
 */
const WITHOUT_A_SCRIPT = ["architecture", "mindmap", "pitch", "retro"];

const names = (dir: string, ending: string): string[] =>
  readdirSync(fileURLToPath(new URL(dir, import.meta.url)))
    .filter((name) => name.endsWith(ending))
    .map((name) => name.slice(0, name.length - ending.length))
    .sort();

const ids = TEMPLATES.map(({ id }) => id).sort();

describe("the templates", () => {
  it("are the scenes that are kept here, no more and no fewer", () => {
    expect(new Set(ids).size).toBe(ids.length);
    expect(names("./", ".osidraw.json")).toEqual(ids);
  });

  it("are the boards that are drawn by a script, and the old ones named above", () => {
    const scripts = names("../../../../../e2e/stories/boards/", ".ts").filter(
      (name) => name !== "kit",
    );
    expect([...scripts, ...WITHOUT_A_SCRIPT].sort()).toEqual(ids);
  });

  it("have a picture for the card and a large one, or one for each frame, and no other", () => {
    const pictures = TEMPLATES.flatMap(({ id, steps }) => [
      `${id}.webp`,
      ...(steps ? Array.from({ length: steps }, (_, at) => `${id}-${at + 1}.webp`) : []),
      ...(steps ? [] : [`${id}-large.webp`]),
    ]);
    expect(names("../../../static/templates/", "")).toEqual(pictures.sort());
  });

  it("stand category by category", () => {
    const order = TEMPLATES.map(({ group }) => GROUPS.indexOf(group));
    expect(order).toEqual([...order].sort((one, other) => one - other));
  });

  for (const template of TEMPLATES) {
    it(`${template.id} says what it is, and loads a scene the schema takes`, async () => {
      for (const said of [template.name, template.description, template.board]) {
        expect(said.trim()).toMatch(/^\S.*\S$/);
      }
      expect(template.shows.length).toBeGreaterThan(0);
      expect(template.words.length).toBeGreaterThan(0);
      const file = osidrawFileSchema.parse(await template.load());
      expect(file.elements.length).toBeGreaterThan(0);
      if (template.steps === undefined) return;
      const frames = file.elements.filter((element) => element.type === "frame");
      expect(frames).toHaveLength(template.steps);
    });
  }
});
