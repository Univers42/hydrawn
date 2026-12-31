import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { osidrawFileSchema, type OsidrawFile } from "@drawnosaurus/contract";
import { contrast, over, parseColor } from "../board/contrast.ts";
import { GROUPS, TEMPLATES } from "./index.ts";

/**
 * The templates of before the kit (`e2e/stories/boards/kit.ts`): a scene kept from an old
 * story, and no script. Each goes in the commit that registers its replacement.
 */
const WITHOUT_A_SCRIPT = ["mindmap", "pitch", "retro"];

const names = (dir: string, ending: string): string[] =>
  readdirSync(fileURLToPath(new URL(dir, import.meta.url)))
    .filter((name) => name.endsWith(ending))
    .map((name) => name.slice(0, name.length - ending.length))
    .sort();

/** The sheet of the dark theme (`board.css` › `--surface`). */
const DARK_SHEET = parseColor("#232329");

/**
 * The words and lines that are lost on the dark sheet: a dark ink, and no light fill under it.
 * By boxes: a word in the corner of an ellipse's box counts as standing on the ellipse.
 */
function lostInTheDark({ elements }: Pick<OsidrawFile, "elements">): string[] {
  const filled = ({ backgroundColor }: (typeof elements)[number]): boolean =>
    backgroundColor !== undefined && backgroundColor !== "transparent";
  const under = (one: (typeof elements)[number], ground: (typeof elements)[number]): boolean =>
    ground.x <= one.x &&
    ground.y <= one.y &&
    ground.x + ground.width >= one.x + one.width &&
    ground.y + ground.height >= one.y + one.height;
  return elements.flatMap((one, at) => {
    if (!["text", "arrow", "line", "freedraw"].includes(one.type) || filled(one)) return [];
    const ground = elements
      .slice(0, at)
      .filter((other) => filled(other) && under(one, other))
      .at(-1);
    const sheet = ground ? over(parseColor(ground.backgroundColor!), DARK_SHEET) : DARK_SHEET;
    if (ground && contrast(sheet, DARK_SHEET) >= 3) return [];
    return contrast(over(parseColor(one.strokeColor ?? "#1e1e1e"), sheet), sheet) < 3
      ? [one.id]
      : [];
  });
}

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

    it(`${template.id} says whether it brings its own ground`, async () => {
      const lost = lostInTheDark(await template.load());
      expect(template.ownGround === true, `lost in the dark: ${lost.length}`).toBe(!lost.length);
    });
  }

  it("are asked for black words on the bare sheet, and not for those on a light shape", () => {
    const at = (id: string, type: string, more: object) =>
      ({ id, type, x: 0, y: 0, width: 100, height: 100, strokeColor: "#1e1e1e", ...more }) as never;
    const word = at("word", "text", { x: 10, y: 10, width: 50, height: 20 });
    const paper = (fill: string) => at("paper", "rectangle", { backgroundColor: fill });
    expect(lostInTheDark({ elements: [word] })).toEqual(["word"]);
    expect(lostInTheDark({ elements: [paper("#ffffff"), word] })).toEqual([]);
    expect(lostInTheDark({ elements: [paper("transparent"), word] })).toEqual(["word"]);
    expect(lostInTheDark({ elements: [paper("#343a40"), word] })).toEqual(["word"]);
    expect(lostInTheDark({ elements: [word, paper("#ffffff")] }), "it is over it").toHaveLength(1);
    const white = at("white", "text", { strokeColor: "#ffffff" });
    expect(lostInTheDark({ elements: [white] })).toEqual([]);
  });
});
