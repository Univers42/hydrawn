import { describe, expect, it } from "vitest";
import {
  NAME_LENGTH,
  browserSegments,
  clock,
  estimate,
  sceneName,
  scriptRows,
  scriptTotal,
  splitScript,
  type Segments,
} from "./script.ts";

/** The roadmap's proof: seven sentences, in French, pasted as one paragraph. */
const SCRIPT =
  "Comment fait-on une carte de géographie ? D'abord, il faut mesurer le terrain. " +
  "Des géomètres parcourent le pays avec leurs instruments, village après village, pendant des années. " +
  "Ensuite, on dessine. Chaque route, chaque rivière et chaque maison reçoit son symbole. " +
  "C'est long ! Aujourd'hui, les satellites font ce travail en quelques heures, et la carte tient dans une poche.";

const fr = browserSegments("fr");

describe("a script cut into scenes", () => {
  it("makes a scene of each sentence, in order, with nothing lost", () => {
    const scenes = splitScript(SCRIPT, "sentence", fr);
    expect(scenes.map((scene) => scene.note)).toEqual([
      "Comment fait-on une carte de géographie ?",
      "D'abord, il faut mesurer le terrain.",
      "Des géomètres parcourent le pays avec leurs instruments, village après village, pendant des années.",
      "Ensuite, on dessine.",
      "Chaque route, chaque rivière et chaque maison reçoit son symbole.",
      "C'est long !",
      "Aujourd'hui, les satellites font ce travail en quelques heures, et la carte tient dans une poche.",
    ]);
    // Every word of the script is in one scene or another.
    expect(scenes.map((scene) => scene.note).join(" ")).toBe(SCRIPT);
  });

  it("counts the words as the browser does: an elision is one word, a question mark none", () => {
    const words = splitScript(SCRIPT, "sentence", fr).map((scene) => scene.words);
    expect(words).toEqual([7, 6, 14, 3, 10, 2, 16]);
  });

  it("starts a new scene at a new line, and makes none of a blank one", () => {
    const scenes = splitScript("  Un.  Deux.\r\n\r\n\n   \nTrois,\ttrois  ! ", "sentence", fr);
    expect(scenes.map((scene) => scene.note)).toEqual(["Un.", "Deux.", "Trois, trois !"]);
    expect(splitScript("", "sentence", fr)).toEqual([]);
    expect(splitScript(" \n\t\n", "line", fr)).toEqual([]);
  });

  it("makes a scene of each line when she asks for lines, whatever the sentences", () => {
    const scenes = splitScript("Un. Deux.\nTrois", "line", fr);
    expect(scenes.map((scene) => scene.note)).toEqual(["Un. Deux.", "Trois"]);
    expect(scenes.map((scene) => scene.words)).toEqual([2, 1]);
  });

  it("does not end a sentence at a title or an initial", () => {
    const notes = (text: string) => splitScript(text, "sentence", fr).map((scene) => scene.note);
    expect(notes("M. Dupont arrive. Mme Martin aussi.")).toEqual([
      "M. Dupont arrive.",
      "Mme Martin aussi.",
    ]);
    expect(notes("Le Dr. Martin et J. Verne dessinent. C'est tout.")).toEqual([
      "Le Dr. Martin et J. Verne dessinent.",
      "C'est tout.",
    ]);
    // What it is not: a sentence that ends on a full word still ends.
    expect(notes("Il dessine la mer. Elle dessine le ciel.")).toHaveLength(2);
    // An abbreviation with nothing after it is the end of the script.
    expect(notes("Je vous présente le Dr.")).toEqual(["Je vous présente le Dr."]);
  });

  it("keeps a quotation's closing mark with the words it closes, however it is spaced", () => {
    const notes = (text: string) => splitScript(text, "sentence", fr).map((scene) => scene.note);
    // French typography puts a space inside its marks: an ordinary one, a no-break one, a
    // narrow no-break one. The browser's rules end the sentence before it.
    for (const space of [" ", "\u00a0", "\u202f"]) {
      const quoted = `«${space}C'est une honte${space}!${space}» écrivaient les artistes de l'époque. Fin.`;
      expect(notes(quoted), JSON.stringify(space)).toEqual([
        "« C'est une honte ! » écrivaient les artistes de l'époque.",
        "Fin.",
      ]);
    }
    // The sentence is over with its quotation when another one begins after it.
    expect(notes("Les gens disaient : « Elle va tomber. » Elle est toujours là. Fin.")).toEqual([
      "Les gens disaient : « Elle va tomber. »",
      "Elle est toujours là.",
      "Fin.",
    ]);
    // Two sentences in one quotation are two scenes, and the mark goes with the second.
    expect(notes("« Elle tombe. Fuyez ! » cria-t-il.")).toEqual([
      "« Elle tombe.",
      "Fuyez ! » cria-t-il.",
    ]);
    expect(notes("Il a dit « Non. », puis rien.")).toEqual(["Il a dit « Non. », puis rien."]);
    expect(notes("« Bonjour. »")).toEqual(["« Bonjour. »"]);
    // Marks with no space inside them were always right, German ones the other way round.
    expect(notes("“It will fall.” It never did.")).toEqual(["“It will fall.”", "It never did."]);
    expect(notes("Er ging. »Nein!« Sie blieb.")).toEqual(["Er ging.", "»Nein!«", "Sie blieb."]);
  });

  it("cuts a quotation the same without the browser's rules", () => {
    const { Segmenter } = Intl;
    Reflect.set(Intl, "Segmenter", undefined);
    try {
      const notes = splitScript(
        "« C'est une honte ! » écrivait-on. Fin.",
        "sentence",
        browserSegments(),
      );
      expect(notes.map((scene) => scene.note)).toEqual([
        "« C'est une honte ! » écrivait-on.",
        "Fin.",
      ]);
    } finally {
      Reflect.set(Intl, "Segmenter", Segmenter);
    }
  });

  it("names a scene by its sentence, cut at a word", () => {
    expect(sceneName("C'est long !")).toBe("C'est long !");
    const long = sceneName("Des géomètres parcourent le pays avec leurs instruments.");
    expect(long).toBe("Des géomètres parcourent le pays…");
    expect(long.length).toBeLessThanOrEqual(NAME_LENGTH + 1);
    expect(sceneName("Anticonstitutionnellementparlantvraimentbeaucoup trop")).toBe(
      "Anticonstitutionnellementparlant…",
    );
    for (const scene of splitScript(SCRIPT, "sentence", fr)) {
      expect(scene.name).toBe(sceneName(scene.note));
    }
  });

  it("cuts and counts without the browser's segmenter, less well", () => {
    const intl = globalThis.Intl;
    let plain: Segments;
    try {
      // A browser with no `Intl.Segmenter`: the rule of thumb takes over.
      Object.defineProperty(globalThis, "Intl", { value: { ...intl, Segmenter: undefined } });
      plain = browserSegments("fr");
    } finally {
      Object.defineProperty(globalThis, "Intl", { value: intl });
    }
    const scenes = splitScript(SCRIPT, "sentence", plain);
    expect(scenes).toHaveLength(7);
    expect(scenes[5]?.note).toBe("C'est long !");
    // "fait-on" is one word to a space, two to the browser: the estimate is a word short.
    expect(scenes.map((scene) => scene.words)).toEqual([6, 6, 14, 3, 10, 2, 16]);
  });
});

describe("a script's length", () => {
  it("is the engine's estimate for each sentence, added up", () => {
    const scenes = splitScript(SCRIPT, "sentence", fr);
    const asked: number[] = [];
    const total = estimate(scenes, (words) => {
      asked.push(words);
      return Math.max(2000, words * 400);
    });
    expect(asked).toEqual([7, 6, 14, 3, 10, 2, 16]);
    expect(total).toBe(2800 + 2400 + 5600 + 2000 + 4000 + 2000 + 6400);
    expect(estimate([], () => 5000)).toBe(0);
  });

  it("is written as a player writes it", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(25_200)).toBe("0:25");
    expect(clock(59_600)).toBe("1:00");
    expect(clock(725_000)).toBe("12:05");
    expect(clock(-40)).toBe("0:00");
  });
});

describe("the board's scenes as the Script section lists them", () => {
  const stops = [
    { frameId: "b", name: "Second" },
    { frameId: "a", name: "First" },
    { frameId: null, name: "Board" },
    { frameId: "c", name: "Frame" },
  ];
  const elements = [
    { id: "a", scene: { note: "Un." } },
    { id: "b", text: "Two waves.", scene: { hold: 300 } },
    { id: "c" },
    { id: "text", scene: null },
  ];
  const plan = [
    { frameId: "a", drawMs: 600, holdMs: 1400 },
    { frameId: "b", drawMs: 0, holdMs: 300 },
  ];

  it("keeps the path's order, and gives each its words and the engine's length", () => {
    expect(scriptRows(stops, elements, plan)).toEqual([
      { frameId: "b", name: "Second", note: "", about: "Two waves.", lengthMs: 300 },
      { frameId: "a", name: "First", note: "Un.", about: "", lengthMs: 2000 },
      { frameId: "c", name: "Frame", note: "", about: "", lengthMs: 0 },
    ]);
  });

  it("adds the scenes up", () => {
    expect(scriptTotal(scriptRows(stops, elements, plan))).toBe(2300);
    expect(scriptTotal([])).toBe(0);
  });
});

describe("where a piece ends", () => {
  /** Cuts where the test says: what is joined back is this module's doing. */
  const cutAt = (...pieces: string[]): Segments => ({ sentences: () => pieces, words: () => 1 });
  const joined = (...pieces: string[]) =>
    splitScript("x", "sentence", cutAt(...pieces)).map((scene) => scene.note);

  it.each([
    ["M. ", true],
    ["Chez Mme. ", true],
    ["J. ", true],
    ["É.", true],
    ["j. ", false],
    ["Fin. ", false],
    ["Dr.", true],
    ["Dr", false],
    [". ", false],
    ["St.. ", false],
    ["«Dr. ", false],
    ["vs.\u00a0", true],
    // Of a long piece, only the end is read.
    [`${"a".repeat(30)} Dr. `, true],
    [`${"a".repeat(30)}Dr. `, false],
  ])("%j goes on with the next: %j", (piece, goesOn) => {
    expect(joined(piece, "Dupont")).toHaveLength(goesOn ? 1 : 2);
  });

  it("is the end of what was joined, not of the last piece alone", () => {
    expect(joined("M.", "Dr.", "Dupont")).toEqual(["M.Dr.", "Dupont"]);
  });

  it.each([
    ["a".repeat(31) + ", et la suite", "a".repeat(31) + "…"],
    ["Le camion, … - la moto et le vélo", "Le camion, … - la moto et le…"],
    ["Regardez bien la route, les amis ! Oui", "Regardez bien la route, les amis…"],
    ["Regardez bien la route, amis !?… - Oui", "Regardez bien la route, amis…"],
    ["Regardez bien la route, amis: (ici) Oui", "Regardez bien la route, amis…"],
    ["Le petit camion passe le pont - puis la ville", "Le petit camion passe le pont…"],
    ["!".repeat(40), "…"],
  ])("%j is called %j", (note, name) => {
    expect(sceneName(note)).toBe(name);
  });

  // What is read is cut short first: by an expression, the whole of this takes seconds.
  it("is found at once in 50,000 full stops", () => {
    const dots = `${".".repeat(50_000)}x`;
    const began = performance.now();
    joined(dots, "y");
    sceneName(dots);
    expect(performance.now() - began, "milliseconds").toBeLessThan(250);
  });

  it("is found at once in a line of 70,000 initials, which is one sentence", () => {
    const pieces = Array<string>(70_000).fill("M. ");
    const began = performance.now();
    const scenes = splitScript("x", "sentence", { sentences: () => pieces, words: () => 1 });
    const took = performance.now() - began;
    expect(scenes.map((scene) => scene.note)).toEqual([pieces.join("").trim()]);
    expect(took, "milliseconds").toBeLessThan(250);
  });
});

describe("a browser with no segmenter of its own", () => {
  const { sentences } = (() => {
    const own = Intl.Segmenter;
    try {
      Object.defineProperty(Intl, "Segmenter", { value: undefined, configurable: true });
      return browserSegments("fr");
    } finally {
      Object.defineProperty(Intl, "Segmenter", { value: own, configurable: true, writable: true });
    }
  })();

  it.each([
    ["", [""]],
    ["Un", ["Un"]],
    ["Un. Deux.", ["Un. ", "Deux."]],
    ["Un.  Deux ! Trois… Quatre ?", ["Un.  ", "Deux ! ", "Trois… ", "Quatre ?"]],
    ["Un.Deux", ["Un.Deux"]],
    ["Il dit « Va. » Il va.", ["Il dit « Va. ", "» Il va."]],
    ['Il dit "Va." Il va. ', ['Il dit "Va." ', "Il va. "]],
    ["(Un.) [Deux.] “Trois.” Quatre", ["(Un.) ", "[Deux.] ", "“Trois.” ", "Quatre"]],
    ["  Un. Deux", ["  Un. ", "Deux"]],
    [". a", [". ", "a"]],
    ["   ", ["   "]],
  ])("cuts %j after a stop and a space", (text, pieces) => {
    expect(sentences(text)).toEqual(pieces);
  });

  it("cuts 50,000 spaces at once", () => {
    const text = `${" ".repeat(50_000)}x`;
    const began = performance.now();
    expect(sentences(text)).toEqual([text]);
    expect(performance.now() - began, "milliseconds").toBeLessThan(250);
  });
});
