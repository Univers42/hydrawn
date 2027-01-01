import type { OsidrawFile } from "@drawnosaurus/contract";
import { feature } from "../host/feature.ts";
import boards from "./boards.json";

/**
 * The templates: boards worth opening, looked at in `TemplateGallery.svelte`
 * (`docs/reference/templates.md`).
 *
 * What is said of each is data, in `boards.json`, and is what the gallery shows before anything
 * is fetched. A template's scene is asked for when it is chosen (`load`), and its pictures when
 * they come into view, so a hundred of them weigh nothing on somebody who draws a rectangle.
 */

/** The categories, in the order the gallery shows them. One with nothing in it is not shown. */
export const GROUPS = [
  "Software",
  "Flowcharts and maps",
  "Wireframes",
  "Slides and film",
  "Planning and meetings",
  "Ideas and strategy",
  "Teaching and study",
  "Games",
] as const;

export type Group = (typeof GROUPS)[number];

export interface Template {
  /** Also the name of its scene here and of its pictures under `static/templates/`. */
  id: string;
  name: string;
  /** One line, on the card. */
  description: string;
  group: Group;
  useCase: string;
  /** What is on it, for somebody looking at the large picture. */
  board: string;
  /** What of the app it shows. */
  shows: readonly string[];
  /**
   * What else a person may type to find it, in English and in French: what it is and what it is
   * for. A word is found in part, so a plural written here answers to its singular as well.
   */
  words: readonly string[];
  /** It is looked through one frame at a time, and has this many, a picture each. */
  steps?: number;
  /**
   * Every word and line of it stands on a shape with a light fill, so it is read under the dark
   * theme too. Unset, some are black on the bare sheet, and she is told (`darkSheet.ts`).
   */
  ownGround?: true;
  load: () => Promise<OsidrawFile>;
}

/** What `boards.json` says of a board: all of it but the scene, and no type holds the category. */
export interface Said extends Omit<Template, "group" | "ownGround" | "load"> {
  group: string;
  ownGround?: boolean;
}

type Scene = () => Promise<{ default: unknown }>;

/** A scene, kept once it has come and asked for again when it did not. */
function kept(load: Scene): Template["load"] {
  const file = feature(load, "default");
  return async () => (await file()).default as OsidrawFile;
}

/**
 * The templates of what is said and of the scenes there are, by path: category by category, and
 * in each the order they are said in. Nothing is fetched.
 *
 * A board of no category, or with no scene, is refused by name. A scene nobody speaks of is
 * not: one is there while its board is being drawn, and the app must open for that
 * (`docs/reference/templates.md` › "Adding one"). `index.test.ts` refuses it.
 */
export function templatesOf(
  said: readonly Said[],
  scenes: Readonly<Record<string, Scene>>,
): readonly Template[] {
  const all = said.map(({ ownGround, ...board }): Template => {
    const group = GROUPS.find((one) => one === board.group);
    if (!group) throw new Error(`boards.json: ${board.id} is in no category: "${board.group}"`);
    const scene = scenes[`./${board.id}.osidraw.json`];
    if (!scene) throw new Error(`boards.json: ${board.id} has no scene`);
    return { ...board, group, ...(ownGround && { ownGround }), load: kept(scene) };
  });
  return GROUPS.flatMap((group) => all.filter((template) => template.group === group));
}

export const TEMPLATES = templatesOf(
  boards,
  import.meta.glob<{ default: unknown }>("./*.osidraw.json"),
);
