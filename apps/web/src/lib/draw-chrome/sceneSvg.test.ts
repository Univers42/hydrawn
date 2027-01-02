import { describe, expect, it } from "vitest";
import type { SlideElement } from "./presentation.ts";
import {
  SCENE_SVG_WORDS,
  SCENE_SVG_WORDS_FR,
  sceneChoices,
  sceneChoiceGroups,
  sceneFileName,
  startingScene,
} from "./sceneSvg.ts";

/** "SVG that draws itself": which scene the dialog starts on, and what its file is called. */

const element = (id: string, more: Partial<SlideElement> = {}): SlideElement => ({
  id,
  type: "frame",
  isDeleted: false,
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  ...more,
});

describe("sceneChoices", () => {
  it("is the scenes in the order they are played, each with its place and its name", () => {
    const scenes = [
      element("b", { name: "The harbour", pathStep: 1 }),
      element("a", { name: "Home", pathStep: 0 }),
      element("c", { type: "rectangle" }),
      element("d"),
    ];
    expect(sceneChoices(scenes).map(({ frameId, label }) => [frameId, label])).toEqual([
      ["a", "1. Home"],
      ["b", "2. The harbour"],
      ["d", "3. Frame"],
    ]);
  });

  it("is none for a board with no frame on it", () => {
    expect(sceneChoices([element("c", { type: "rectangle" })])).toEqual([]);
  });
});

describe("startingScene", () => {
  const choices = sceneChoices([element("a"), element("b")]);

  it("is the scene selected, or the one what is selected is in, or the first", () => {
    expect(startingScene(choices, [{ id: "b" }])).toBe("b");
    expect(startingScene(choices, [{ id: "x" }, { id: "y", frameId: "b" }])).toBe("b");
    expect(startingScene(choices, [{ id: "x", frameId: null }])).toBe("a");
    expect(startingScene(choices, [])).toBe("a");
    expect(startingScene([], [])).toBeNull();
  });
});

describe("sceneFileName", () => {
  it("is the scene's name, less what a file system will not take", () => {
    expect(sceneFileName("La Fête: 2/3")).toBe("la-fête-23.svg");
    expect(sceneFileName("???")).toBe("scene.svg");
  });
});

it("says every word in French too", () => {
  for (const key of Object.keys(SCENE_SVG_WORDS) as Array<keyof typeof SCENE_SVG_WORDS>) {
    expect(SCENE_SVG_WORDS_FR[key].trim()).not.toBe("");
    expect(SCENE_SVG_WORDS_FR[key], key).not.toBe(SCENE_SVG_WORDS[key]);
  }
});

it("numbers each presentation from one and keeps the flat plain list", () => {
  const plain = [element("a"), element("b")];
  expect(sceneChoiceGroups(plain)).toEqual([{ film: null, choices: sceneChoices(plain) }]);
  expect(
    sceneChoiceGroups([{ ...plain[0]!, film: "Deck" }, plain[1]!]).map((g) => g.choices[0]?.label),
  ).toEqual(["1. Frame", "1. Frame"]);
});
