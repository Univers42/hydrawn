/**
 * Export › "SVG that draws itself": which scene, what it is called, and every word the
 * dialog says of it. The file itself is the engine's, timing and all
 * (`engine.exportSceneSvg`; `docs/reference/export.md` › "A scene that draws itself").
 */
import { filmsOf } from "./films.ts";
import { slidesFromScene, type SlideElement } from "./presentation.ts";

export interface SceneChoice {
  frameId: string;
  /** "2. The harbour": its place in the film and its name. */
  label: string;
  name: string;
}

export interface SceneSvgWords {
  title: string;
  /** What it is, on its card. */
  says: string;
  /** On the card of a board with no scene in it. */
  noScene: string;
  scene: string;
  /** What is not in the file. */
  leaves: string;
  /** While the pictures in it are being read. */
  making: string;
  failed: string;
}

export const SCENE_SVG_WORDS: SceneSvgWords = {
  title: "SVG that draws itself",
  says: "One scene, playing by itself on any web page",
  noScene: "Needs a scene: put the drawing in a frame first",
  scene: "Scene",
  leaves:
    "It plays once and stays. What moves after it has arrived stands still in it, and it has no camera and no sound.",
  making: "Making the file…",
  failed: "The file could not be made. Try again.",
};

export const SCENE_SVG_WORDS_FR: SceneSvgWords = {
  title: "SVG qui se dessine tout seul",
  says: "Une scène, qui se joue seule sur n’importe quelle page web",
  noScene: "Il faut une scène : placez d’abord le dessin dans un cadre",
  scene: "Scène",
  leaves:
    "Il se joue une fois et reste affiché. Ce qui bouge après son arrivée y reste immobile, et il n’a ni caméra ni son.",
  making: "Création du fichier…",
  failed: "Le fichier n’a pas pu être créé. Réessayez.",
};

/** The board's scenes in the order they are played. */
export function sceneChoices(elements: readonly SlideElement[]): SceneChoice[] {
  return slidesFromScene(elements).flatMap(({ frameId, name }, index) =>
    frameId === null ? [] : [{ frameId, name, label: `${index + 1}. ${name}` }],
  );
}

/** The scene the dialog starts on: the one selected, or the one what is selected is in,
 *  and otherwise the first. */
export function startingScene(
  choices: readonly SceneChoice[],
  selected: ReadonlyArray<{ id: string; frameId?: string | null }>,
): string | null {
  const has = (id: string | null | undefined) => choices.some((choice) => choice.frameId === id);
  const from = selected.flatMap(({ id, frameId }) => [id, frameId]).find(has);
  return from ?? choices[0]?.frameId ?? null;
}

/** A scene's file: its name, with what a file system will not take left out. */
export function sceneFileName(name: string): string {
  const safe = name
    .replace(/[^\p{L}\p{N} _-]+/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .toLowerCase();
  return `${safe || "scene"}.svg`;
}

export function sceneChoiceGroups(elements: readonly SlideElement[]) {
  const frames = elements.filter((el) => el.type === "frame" && !el.isDeleted);
  if (frames.length === 0) return [];
  const byId = new Map(frames.map((el) => [el.id, el]));
  const ordered = slidesFromScene(frames).flatMap(({ frameId }) =>
    frameId ? [byId.get(frameId)!] : [],
  );
  return filmsOf(
    ordered.map((el, index) => ({
      id: el.id,
      film: el.film ?? undefined,
      step: index + 1,
    })),
  ).map((f) => ({ film: f.name, choices: sceneChoices(f.scenes.map((id) => byId.get(id)!)) }));
}
