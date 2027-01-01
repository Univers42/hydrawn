import { describe, expect, it } from "vitest";
import { find, groupsOf, look, suggestions } from "./find.ts";
import { TEMPLATES, type Group, type Template } from "./index.ts";

const template = (id: string, group: Group, more: Partial<Template> = {}): Template => ({
  id,
  name: id,
  description: "",
  group,
  useCase: "",
  board: "",
  shows: [],
  words: [],
  load: () => Promise.reject(new Error("looking for a template fetched it")),
  ...more,
});

const GANTT = template("gantt-fair", "Planning and meetings", {
  name: "Gantt chart",
  description: "A village fair in ten weeks.",
  words: ["gantt", "planning", "calendrier"],
});
const LESSON = template("lesson-water", "Teaching and study", {
  name: "A lesson on one board",
  description: "Where rain comes from.",
  words: ["school", "leçon", "cœur"],
});
const DECK = template("deck", "Slides and film", { steps: 3 });
const FLOW = template("flow", "Flowcharts and maps");
const LIST = [FLOW, DECK, GANTT, LESSON];

const found = (asked: string): string[] => find(LIST, asked).map(({ id }) => id);

describe("find", () => {
  it("reads neither case nor accents, in the list or in what is typed", () => {
    expect(found("GANTT")).toEqual(["gantt-fair"]);
    expect(found("planning")).toEqual(["gantt-fair"]);
    expect(found("leçon")).toEqual(["lesson-water"]);
    expect(found("lecon")).toEqual(["lesson-water"]);
    expect(found("LEC\u0327ON"), "typed as two characters").toEqual(["lesson-water"]);
    expect(found("coeur")).toEqual(["lesson-water"]);
  });

  it("looks in the name, the description, the category and the words", () => {
    expect(found("chart")).toContain("gantt-fair");
    expect(found("village")).toEqual(["gantt-fair"]);
    expect(found("teaching")).toEqual(["lesson-water"]);
    expect(found("calendrier")).toEqual(["gantt-fair"]);
  });

  it("wants every word, in any order and anywhere", () => {
    expect(found("fair chart")).toEqual(["gantt-fair"]);
    expect(found("fair rain")).toEqual([]);
  });

  it("finds nothing for what is nowhere, and everything for nothing", () => {
    expect(found("xyz")).toEqual([]);
    expect(found("  ")).toEqual(LIST.map(({ id }) => id));
  });
});

/** What a French speaker types, and the boards that are it, or are for it. */
const IN_FRENCH: Record<string, string[]> = {
  diagramme: [
    "flow-found",
    "arch-services",
    "uml-class",
    "gantt-fair",
    "flow-lanes",
    "sequence-bicycle",
  ],
  "diagramme de classes": ["uml-class"],
  "diagramme de Gantt": ["gantt-fair"],
  schémas: [
    "flow-found",
    "arch-services",
    "uml-class",
    "lesson-water",
    "flow-lanes",
    "sequence-bicycle",
    "mindmap-trip",
  ],
  organigramme: ["flow-found"],
  logigramme: ["flow-found", "flow-lanes"],
  procédure: ["flow-found", "flow-lanes"],
  "architecture logicielle": ["arch-services"],
  informatique: ["arch-services", "uml-class", "sequence-bicycle"],
  planning: ["gantt-fair"],
  projet: ["gantt-fair", "deck-idea"],
  calendrier: ["gantt-fair"],
  tâches: ["gantt-fair"],
  maquette: ["wireframe-tablet", "wireframe-phone"],
  écran: ["wireframe-tablet", "wireframe-phone"],
  application: ["wireframe-tablet", "wireframe-phone"],
  ÉCOLE: ["lesson-water", "flow-lanes", "maths-triangle", "mindmap-trip"],
  ecole: ["lesson-water", "flow-lanes", "maths-triangle", "mindmap-trip"],
  cours: ["lesson-water", "maths-triangle"],
  leçon: ["lesson-water", "maths-triangle"],
  "cycle de l'eau": ["lesson-water"],
  réunion: ["deck-idea", "retro-board"],
  rétrospective: ["retro-board"],
  présentation: ["deck-idea"],
  exposé: ["deck-idea"],
  diapo: ["deck-idea"],
  "carte mentale": ["mindmap-trip"],
  couloirs: ["flow-lanes"],
  "diagramme de séquence": ["sequence-bicycle"],
  téléphone: ["wireframe-phone"],
  géométrie: ["maths-triangle"],
  mathématiques: ["maths-triangle"],
  scénario: ["storyboard-six"],
  vidéo: ["storyboard-six"],
  "dessin animé": ["storyboard-six"],
  "bande dessinée": ["storyboard-six"],
  brainstorming: ["retro-board", "mindmap-trip"],
  mindmap: ["mindmap-trip"],
  diaporama: ["deck-idea"],
  powerpoint: ["deck-idea"],
  échéancier: ["gantt-fair"],
  chronologie: ["gantt-fair"],
  sciences: ["lesson-water"],
  workflow: ["flow-found", "flow-lanes"],
  "chat perdu": ["wireframe-phone"],
};

describe("the templates, asked for in French", () => {
  const foundBy = (asked: string) => find(TEMPLATES, asked).map(({ id }) => id);

  for (const [asked, ids] of Object.entries(IN_FRENCH)) {
    it(`"${asked}" finds what it is the word for`, () => {
      expect(foundBy(asked)).toEqual(expect.arrayContaining(ids));
      expect(foundBy(asked).length, "and not everything").toBeLessThan(TEMPLATES.length);
    });
  }

  it("are each found by a word that is not what they are called in English", () => {
    const english = TEMPLATES.map((one) => ({ ...one, words: [] }));
    const only = Object.keys(IN_FRENCH).filter((asked) => find(english, asked).length === 0);
    const there = new Set(only.flatMap(foundBy));
    expect(TEMPLATES.map(({ id }) => id).filter((id) => !there.has(id))).toEqual([]);
  });
});

describe("groupsOf", () => {
  it("has the categories in their order, and none that is empty", () => {
    expect(groupsOf([LESSON, GANTT, DECK])).toEqual([
      "Slides and film",
      "Planning and meetings",
      "Teaching and study",
    ]);
  });
});

describe("suggestions", () => {
  it("are of different categories first, and no more than there are", () => {
    const two = template("flow-two", "Flowcharts and maps");
    const ids = (list: Template[]) => suggestions(list).map(({ id }) => id);
    expect(ids([FLOW, two, DECK, GANTT, LESSON])).toEqual(["flow", "deck", "gantt-fair"]);
    expect(ids([FLOW, two, DECK])).toEqual(["flow", "deck", "flow-two"]);
    expect(ids([FLOW])).toEqual(["flow"]);
  });
});

describe("look", () => {
  it("goes through a template's frames, then to the next, both ways and round", () => {
    const seen = [{ id: "flow", step: 0 }];
    for (let press = 0; press < 6; press += 1) seen.push(look(LIST, seen.at(-1)!, 1));
    expect(seen.map(({ id, step }) => `${id} ${step}`)).toEqual([
      "flow 0",
      "deck 0",
      "deck 1",
      "deck 2",
      "gantt-fair 0",
      "lesson-water 0",
      "flow 0",
    ]);
    expect(look(LIST, { id: "gantt-fair", step: 0 }, -1)).toEqual({ id: "deck", step: 2 });
    expect(look(LIST, { id: "flow", step: 0 }, -1)).toEqual({ id: "lesson-water", step: 0 });
  });

  it("stays where it is when that is all there is", () => {
    expect(look([FLOW], { id: "flow", step: 0 }, 1)).toEqual({ id: "flow", step: 0 });
  });
});
