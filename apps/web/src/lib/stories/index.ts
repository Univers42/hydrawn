import type { OsidrawFile } from "@drawnosaurus/contract";
import { feature } from "../host/feature.ts";

/**
 * The gallery's Stories: boards that play — drawn in scene by scene when Play is pressed
 * (`docs/reference/stories.md`).
 *
 * A story is a `.osidraw` scene like a template's, with scenes, entrances and timings in
 * it. It is not in `TEMPLATES`: a template is small and goes in the app's own bundle,
 * and a story is a few hundred freehand strokes — four tenths of a megabyte — that nobody
 * should download to draw a rectangle. So a story is **loaded when it is opened**, and
 * until then the gallery has only its name and its picture.
 */
export interface Story {
  id: string;
  name: string;
  description: string;
  /** How long it plays, said the way a person would. */
  length: string;
  load: () => Promise<OsidrawFile>;
}

const worldTour = feature(() => import("./worldTour.osidraw.json"), "default");
const lastLight = feature(() => import("./lastLight.osidraw.json"), "default");

export const STORIES: readonly Story[] = [
  {
    id: "worldTour",
    name: "Mia & Pip go around the world",
    description: "Two friends, five countries, seven scenes — drawn in front of you as it is told.",
    length: "under a minute",
    load: async () => (await worldTour()).default as OsidrawFile,
  },
  {
    id: "lastLight",
    name: "The last light",
    description:
      "A boy, a dead lighthouse, a broken bridge: an anime short made with the skills below.",
    length: "21 seconds",
    load: async () => (await lastLight()).default as OsidrawFile,
  },
] as const;
