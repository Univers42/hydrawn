import { describe, expect, it } from "vitest";
import { FILMS_WORDS, FILMS_WORDS_EN as en, FILMS_WORDS_FR as fr } from "./filmsWords.ts";

function sampleArgs(where: string): unknown[][] {
  if (where === ".voices") return [[1, 3, "4 MB"]];
  if (where === ".slide") return [["Launch", 2, 7]];
  if (where === ".said.part") return [[2, 3, "Launch"]];
  if (where === ".said.renamed") return [["Old", "New"]];
  if (where === ".split.sum")
    return [
      [1, 1],
      [3, 7],
    ];
  if (
    where === ".chip" ||
    where === ".row" ||
    where === ".dialog.into" ||
    where === ".said.now" ||
    where === ".said.presenting" ||
    where === ".said.joined" ||
    where === ".said.apart"
  ) {
    return [
      ["Launch", 1],
      ["Launch", 3],
    ];
  }
  if (where === ".addSelected" || where === ".said.put" || where === ".said.selected") {
    return [
      [1, "Launch"],
      [3, "Launch"],
    ];
  }
  if (where === ".split.start") return [[2, "Intro"]];
  if (
    where === ".count" ||
    where === ".in.aria" ||
    where === ".put.title" ||
    where === ".dialog.here" ||
    where === ".dialog.after" ||
    where === ".split.name" ||
    where === ".split.out" ||
    where === ".split.go" ||
    where === ".said.out" ||
    where === ".said.made"
  ) {
    return [[1], [3]];
  }
  return [["Launch"]];
}

function said(words: object, at = ""): [string, string][] {
  return Object.entries(words).flatMap(([key, value]: [string, unknown]): [string, string][] => {
    const where = `${at}.${key}`;
    if (typeof value === "string") return [[where, value]];
    if (typeof value !== "function") return said(value as object, where);
    const say = value as (...args: unknown[]) => string;
    return [
      [
        where,
        sampleArgs(where)
          .map((args) => say(...args))
          .join(" | "),
      ],
    ];
  });
}

describe("presentation words", () => {
  it("says every key in both languages and never repeats English in French", () => {
    const english = said(en);
    const french = new Map(said(fr));
    expect([...french.keys()]).toEqual(english.map(([where]) => where));
    for (const [where, text] of english) {
      expect(text.trim(), where).not.toBe("");
      const frText = french.get(where)!;
      expect(frText.trim(), where).not.toBe("");
      expect(frText, where).not.toBe(text);
    }
    expect(FILMS_WORDS).toBe(en);
  });

  it("uses presentation rather than video for the group in both languages", () => {
    for (const [where, text] of [...said(en), ...said(fr)]) {
      expect(text, where).not.toMatch(/\b(video|vidéo|film|group|family|tag)\b/i);
    }
  });

  it("handles singular and plural on every counted string", () => {
    expect(en.count(1)).toBe("1 scene");
    expect(en.count(3)).toBe("3 scenes");
    expect(fr.count(1)).toBe("1 scène");
    expect(fr.count(3)).toBe("3 scènes");

    expect(en.in.aria(1)).toBe("The presentation this scene is in");
    expect(en.in.aria(2)).toBe("The presentation these scenes are in");
    expect(fr.in.aria(1)).toBe("La présentation de cette scène");
    expect(fr.in.aria(2)).toBe("La présentation de ces scènes");

    expect(en.put.title(1)).toBe("Put 1 scene in a presentation");
    expect(en.put.title(4)).toBe("Put 4 scenes in a presentation");
    expect(fr.put.title(1)).toBe("Mettre 1 scène dans une présentation");
    expect(fr.put.title(4)).toBe("Mettre 4 scènes dans une présentation");

    expect(en.addSelected(1, "Launch")).toBe("Add the selected scene to “Launch”");
    expect(en.addSelected(2, "Launch")).toBe("Add the 2 selected scenes to “Launch”");
    expect(fr.addSelected(1, "Launch")).toBe(
      "Ajouter la scène sélectionnée à «\u00a0Launch\u00a0»",
    );
    expect(fr.addSelected(2, "Launch")).toBe(
      "Ajouter les 2 scènes sélectionnées à «\u00a0Launch\u00a0»",
    );

    expect(en.dialog.here(1)).toBe("The scene already here");
    expect(en.dialog.here(3)).toBe("The 3 scenes already here");
    expect(fr.dialog.here(1)).toBe("La scène déjà là");
    expect(fr.dialog.here(3)).toBe("Les 3 scènes déjà là");

    expect(en.split.sum(1, 1)).toBe("1 presentation, 1 scene");
    expect(en.split.sum(2, 5)).toBe("2 presentations, 5 scenes");
    expect(fr.split.sum(1, 1)).toBe("1 présentation, 1 scène");
    expect(fr.split.sum(2, 5)).toBe("2 présentations, 5 scènes");

    expect(en.split.out(1)).toBe("1 scene stays out.");
    expect(en.split.out(2)).toBe("2 scenes stay out.");
    expect(fr.split.out(1)).toBe("1 scène reste en dehors.");
    expect(fr.split.out(2)).toBe("2 scènes restent en dehors.");

    expect(en.split.go(1)).toBe("Make 1 presentation");
    expect(en.split.go(3)).toBe("Make 3 presentations");
    expect(fr.split.go(1)).toBe("Créer 1 présentation");
    expect(fr.split.go(3)).toBe("Créer 3 présentations");

    expect(en.said.put(1, "Launch")).toBe("1 scene is now in “Launch”");
    expect(en.said.put(2, "Launch")).toBe("2 scenes are now in “Launch”");
    expect(fr.said.put(1, "Launch")).toBe("1 scène est maintenant dans «\u00a0Launch\u00a0»");
    expect(fr.said.put(2, "Launch")).toBe("2 scènes sont maintenant dans «\u00a0Launch\u00a0»");

    expect(en.said.out(1)).toBe("1 scene taken out. It is with the other scenes.");
    expect(en.said.out(2)).toBe("2 scenes taken out. They are with the other scenes.");
    expect(fr.said.out(1)).toBe("1 scène retirée. Elle est avec les autres scènes.");
    expect(fr.said.out(2)).toBe("2 scènes retirées. Elles sont avec les autres scènes.");

    expect(en.said.made(1)).toBe("1 presentation made");
    expect(en.said.made(3)).toBe("3 presentations made");
    expect(fr.said.made(1)).toBe("1 présentation créée");
    expect(fr.said.made(3)).toBe("3 présentations créées");
  });
});
