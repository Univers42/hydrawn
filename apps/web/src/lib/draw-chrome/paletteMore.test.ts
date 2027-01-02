import { describe, expect, it, vi } from "vitest";
import type { DrawEngine } from "@osionos/draw-engine/engine";
import type { EnterFacts } from "@osionos/draw-engine/types";
import { buildCommands, filterCommands, matchScore, type PaletteHost } from "./commandPalette.ts";
import { ALSO, FIND_WORDS_EN, FIND_WORDS_FR } from "./findWords.ts";
import { ANIMATE_WORDS_EN } from "./animateWords.ts";
import {
  NOT_ANIMATED,
  emptyBoard,
  everyRow,
  everythingSelected,
  paletteHost,
  wholeBoard,
  whyNothing,
} from "./paletteGhost.ts";

/** What Enter would run, for `typed`. */
const first = (host: PaletteHost, typed: string): string =>
  filterCommands(buildCommands(host), typed)[0]?.id ?? "nothing";

/** A board with scenes and things of one selected; and the board there is the first time. */
const film = { toggleBand: () => {}, openRemote: () => {} };
const working = paletteHost({ selection: everythingSelected, more: wholeBoard(), ...film });
const empty = paletteHost(film);

/**
 * The 67 words somebody making a small film typed: what each finds first with a scene's
 * things selected, and — where it is another — on an empty board with nothing selected.
 */
const WORDS: readonly (readonly [string, string, string?])[] = [
  ["animate", "go:appears", "nothing"],
  ["animation", "go:appears", "nothing"],
  ["appear", "go:appears", "nothing"],
  ["fade", "animate:appears:fade", "nothing"],
  ["enter", "go:appears", "nothing"],
  ["scene", "view:path"],
  ["scenes", "view:path"],
  ["voice", "film:record", "go:voice"],
  ["record", "film:record", "go:video"],
  ["microphone", "film:record", "nothing"],
  ["sound", "film:bringIn", "nothing"],
  ["video", "film:playVideo", "go:video"],
  ["download", "film:download", "file:save"],
  ["mp4", "film:download", "go:video"],
  ["film", "film:playVideo", "file:video"],
  ["movie", "film:playVideo", "file:video"],
  ["script", "go:script"],
  ["play", "film:playScene", "view:present"],
  ["present", "view:present"],
  ["preview", "film:playScene", "view:present"],
  ["order", "view:path"],
  ["length", "go:script"],
  ["seconds", "go:script"],
  ["slow", "animate:speed:slow", "nothing"],
  ["eraser", "tool:eraser"],
  ["rubber", "tool:eraser"],
  ["cut", "element:cut", "eraser:cut"],
  ["trim", "eraser:trim"],
  ["pen", "tool:freedraw"],
  ["pencil", "tool:freedraw"],
  ["brush", "tool:freedraw"],
  ["draw", "tool:freedraw"],
  // With nothing selected, the one that picks a colour off the board says so by its name.
  ["colour", "element:changeStroke", "board:pick:stroke"],
  ["color", "element:changeStroke", "board:pick:stroke"],
  ["thick", "go:width", "nothing"],
  ["width", "go:width", "nothing"],
  ["dark", "theme:dark"],
  ["language", "nothing"],
  ["save", "file:save"],
  ["open", "file:open"],
  ["my drawings", "file:gallery"],
  ["share", "file:share"],
  ["chat", "go:chat"],
  ["export", "file:export"],
  ["image", "tool:image"],
  ["picture", "tool:image"],
  ["undo", "editor:undo"],
  ["group", "element:group", "nothing"],
  ["flip", "element:flipHorizontal", "nothing"],
  ["mirror", "element:flipHorizontal", "nothing"],
  ["grid", "view:grid"],
  ["settings", "board:settings"],
  ["help", "help:shortcuts"],
  ["shortcuts", "help:shortcuts"],
  ["clear", "board:reset"],
  ["reset", "board:reset"],
  ["delete", "element:delete", "board:reset"],
  ["gomme", "tool:eraser"],
  ["effacer", "tool:eraser"],
  ["dessiner", "tool:freedraw"],
  ["couleur", "element:changeStroke", "board:background"],
  ["vidéo", "film:playVideo", "go:video"],
  ["scène", "view:path"],
  ["voix", "film:record", "go:voice"],
  ["texte", "tool:text"],
  ["annuler", "editor:undo"],
  ["télécharger", "film:download", "file:save"],
];

describe("Find a command, by the words people type", () => {
  it("has the 67 of them", () => {
    expect(WORDS).toHaveLength(67);
  });

  for (const [typed, found, onEmpty = found] of WORDS) {
    it(`"${typed}" finds ${found}, and ${onEmpty} on an empty board`, () => {
      expect(first(working, typed), "with things of a scene selected").toBe(found);
      expect(first(empty, typed), "on an empty board").toBe(onEmpty);
    });
  }

  it("finds the timeline and the phone remote by their names, in both languages", () => {
    for (const host of [working, empty]) {
      for (const typed of ["timeline", "montage"]) expect(first(host, typed)).toBe("view:band");
      for (const typed of ["phone", "remote", "present from your phone", "téléphone"]) {
        expect(first(host, typed), typed).toBe("view:remote");
      }
    }
  });

  it("does not ask for a selection where there is no timeline or no remote", () => {
    const phone = buildCommands(paletteHost());
    for (const typed of ["timeline", "montage", "clicker"]) {
      expect(whyNothing(phone, typed), typed).toBe(FIND_WORDS_EN.nothing.none);
    }
  });

  it("finds a word typed without its accents, and a thing by the name it had", () => {
    expect(first(working, "telecharger")).toBe("film:download");
    expect(first(working, "scene d'avant")).toBe("film:before");
    expect(first(working, "board")).toBe("view:path");
    expect(first(working, "presets")).toBe("go:readyMade");
    expect(first(working, "build")).toBe("animate:appears:build");
    expect(first(working, "fait coucou")).toBe("animate:ready:wave");
    expect(first(working, "opacity")).toBe("go:opacity");
    expect(first(working, "mouvement")).toBe("go:moves");
  });

  it("knows the words of a colour, a pause, a new scene and a size", () => {
    for (const [typed, found] of [
      ["red", "element:changeStroke"],
      ["rouge", "element:changeStroke"],
      ["blue", "element:changeStroke"],
      ["pause", "film:playVideo"],
      ["add scene", "tool:frame"],
      ["ajouter une scène", "tool:frame"],
      ["police", "go:fontFamily"],
      ["bigger", "view:zoomIn"],
      ["smaller", "view:zoomOut"],
    ] as const) {
      expect(first(working, typed), typed).toBe(found);
    }
  });

  it("finds what turns a scene, and what turns them all, by the names they had", () => {
    for (const typed of ["turn this scene over", "turn over", "flip this scene", "flip the card"]) {
      expect(first(working, typed), typed).toBe("film:turnScene");
    }
    for (const typed of ["turn all scenes over", "flip all", "flip the cards"]) {
      expect(first(working, typed), typed).toBe("film:turnScenes");
    }
  });

  it("says what to select first, when that is what is missing, whatever else it finds", () => {
    const why = (host: PaletteHost, typed: string) => whyNothing(buildCommands(host), typed);
    for (const typed of ["animate", "appear", "slow", "duplicate", "group", "red", "font"]) {
      expect(why(empty, typed), typed).toBe(
        typed === "group" ? FIND_WORDS_EN.nothing.selectSeveral : FIND_WORDS_EN.nothing.selectOne,
      );
    }
    expect(why(empty, "nothing like this")).toBe(FIND_WORDS_EN.nothing.none);
    expect(why(empty, "microphone")).toBe(FIND_WORDS_EN.noScene);
    // Nothing to say where the word is a command's, or the beginning of one's.
    expect(why(working, "red")).toBeNull();
    expect(why(empty, "undo")).toBeNull();
    expect(why(empty, "zoom")).toBeNull();
    expect(why(empty, "")).toBeNull();
    // One thing selected, of which there is no group to make.
    const one = { ...everythingSelected, element: { ...everythingSelected.element, multi: false } };
    expect(why(paletteHost({ selection: one }), "group")).toBe(FIND_WORDS_EN.nothing.selectSeveral);
    // Something selected that has no such row.
    const box = { ...one, can: everyRow(["text"]) };
    expect(why(paletteHost({ selection: box }), "font family")).toBe(
      FIND_WORDS_EN.nothing.notForThis,
    );
  });

  it("counts letters scattered through a name for nothing, past three of them", () => {
    expect(matchScore("film", "Zoom to fit all elements")).toBeNull();
    expect(matchScore("chat", "Draw with your AI… chooses that")).toBeNull();
    expect(matchScore("zin", "Zoom in")).not.toBeNull();
  });

  it("knows no word for a command there is not", () => {
    const ids = new Set(buildCommands(working).map((command) => command.id));
    const maybe = /^element:(ungroup|vectorize)$/;
    expect(Object.keys(ALSO).filter((id) => !ids.has(id) && !maybe.test(id))).toEqual([]);
  });

  it("has no two commands of one id, and none that says nothing", () => {
    const commands = buildCommands(working);
    expect(new Set(commands.map((command) => command.id)).size).toBe(commands.length);
    expect(commands.filter((command) => command.label.trim() === "")).toEqual([]);
  });
});

describe("what it offers for a film", () => {
  it("leaves out what there is nothing to do it to", () => {
    const ids = buildCommands(empty).map((command) => command.id);
    expect(ids.filter((id) => /^(film|animate):/.test(id))).toEqual([]);
    expect(ids).toEqual(expect.arrayContaining(["go:script", "file:open", "board:reset"]));
  });

  it("runs each on the host", () => {
    const playVideo = vi.fn();
    const more = { ...wholeBoard(), film: { ...wholeBoard().film, playVideo } };
    filterCommands(buildCommands(paletteHost({ more })), "play the video")[0]!.run();
    expect(playVideo).toHaveBeenCalledOnce();
  });

  it("goes to the place that was picked", () => {
    const goTo = vi.fn();
    const host = paletteHost({ more: { ...wholeBoard(), goTo } });
    filterCommands(buildCommands(host), "go to width")[0]!.run();
    expect(goTo).toHaveBeenCalledWith(expect.objectContaining({ section: "style", row: "Width" }));
  });
});

describe("every way to appear and to move", () => {
  function picked(id: string, now: EnterFacts = NOT_ANIMATED) {
    const keep = vi.fn();
    const more = { ...wholeBoard(), animate: { now, keep } };
    buildCommands(paletteHost({ more }))
      .find((command) => command.id === id)!
      .run();
    const [choice, write, playOn] = keep.mock.calls[0]!;
    const calls: unknown[][] = [];
    const engine = new Proxy({} as DrawEngine, {
      get:
        (_, method) =>
        (...args: unknown[]) =>
          calls.push([method, ...args]),
    });
    write(engine);
    return { choice, playOn, calls };
  }

  it("is a command each, called as its button is", () => {
    const labels = buildCommands(working).map((command) => command.label);
    for (const name of Object.values(ANIMATE_WORDS_EN.enter.choices)) {
      expect(labels).toContain(`How it appears: ${name}`);
    }
    for (const name of Object.values(ANIMATE_WORDS_EN.motion.choices)) {
      expect(labels).toContain(`How it moves: ${name}`);
    }
  });

  it("is kept as the row keeps it: shown on the drawing, one step", () => {
    const fade = picked("animate:appears:fade");
    expect(fade.choice).toMatchObject({ row: "enter", value: "fade", name: "Fades in" });
    expect(fade.choice.draft).toEqual({ enter: { kind: "fade" } });
    expect(fade.calls).toEqual([["setEntrance", { kind: "fade" }]]);
    expect(fade.playOn).toBe(false);

    const sway = picked("animate:moves:sway");
    expect(sway.choice.draft).toEqual({ move: { index: 0, kind: "sway" } });
    expect(sway.calls).toEqual([["setMotionAt", 0, "sway"]]);
    expect(sway.playOn, "a scene being played plays on").toBe(true);

    expect(picked("animate:moves:still").calls).toEqual([["setMotion", null]]);
    expect(picked("animate:speed:slow").calls).toEqual([["setEntrance", { speed: "slow" }]]);
  });

  it("knows what the thing does already, and speaks of all of them when they differ", () => {
    expect(picked("animate:appears:draw").choice.same).toBe(true);
    expect(picked("animate:moves:still").choice.same).toBe(true);
    const mixed = { ...NOT_ANIMATED, motionMixed: true };
    expect(picked("animate:moves:sway", mixed).choice.draft).toEqual({ move: { kind: "sway" } });
  });
});

describe("in French", () => {
  it("says every command of its own", () => {
    const said = JSON.stringify(FIND_WORDS_FR);
    for (const word of ["Trouver une commande…", "Lire cette scène", "Lire la vidéo", "Vidéo"]) {
      expect(said).toContain(word);
    }
    expect(FIND_WORDS_FR.goTo("Apparition")).toBe("Aller à : Apparition");
    expect(emptyBoard().places.map((place) => place.id)).toEqual([
      "script",
      "voice",
      "video",
      "library",
      "chat",
    ]);
  });
});

it("offers the membership actions the board has in either language", () => {
  const plain = {
    name: null,
    actions: { put: () => {}, out: null, choose: null, select: null, split: () => {} },
  };
  const plainCommands = buildCommands(
    paletteHost({ more: { ...wholeBoard(), presentation: plain } }),
  );
  for (const search of ["presentation", "présentation", "split", "répartir"]) {
    const ids = filterCommands(plainCommands, search).map((c) => c.id);
    expect(ids, search).toContain("film:split");
  }
  for (const search of ["presentation", "présentation", "famille"]) {
    const ids = filterCommands(plainCommands, search).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["film:put", "film:split"]));
    for (const id of ["film:choose", "film:out", "film:select"]) expect(ids).not.toContain(id);
  }
  expect(new Set(plainCommands.map((c) => c.id)).size).toBe(plainCommands.length);
  const labelOf = (commands: ReturnType<typeof buildCommands>, id: string) =>
    commands.find((c) => c.id === id)?.label;
  expect(labelOf(plainCommands, "view:present")).toBe("Present");
  expect(labelOf(plainCommands, "film:playVideo")).toBe("Play the video");
  expect(labelOf(plainCommands, "film:download")).toBe("Download the video…");

  const named = {
    name: "Launch",
    actions: { put: () => {}, out: () => {}, choose: () => {}, select: () => {}, split: () => {} },
  };
  const namedCommands = buildCommands(
    paletteHost({ more: { ...wholeBoard(), presentation: named } }),
  );
  expect(new Set(namedCommands.map((c) => c.id)).size).toBe(namedCommands.length);
  expect(labelOf(namedCommands, "view:present")).toBe("Present “Launch”");
  expect(labelOf(namedCommands, "film:playVideo")).toBe("Play “Launch”");
  expect(labelOf(namedCommands, "film:download")).toBe("Download “Launch”…");
  for (const id of ["film:put", "film:out", "film:choose", "film:select", "film:split"]) {
    expect(filterCommands(namedCommands, "présentation").map((c) => c.id)).toContain(id);
  }
  const oneInScene = buildCommands(
    paletteHost({
      selection: {
        ...everythingSelected,
        element: { ...everythingSelected.element, multi: false },
      },
      more: { ...wholeBoard(), presentation: plain },
    }),
  );
  expect(filterCommands(oneInScene, "group")).toEqual([]);
  expect(whyNothing(oneInScene, "group")).toBe(FIND_WORDS_EN.nothing.selectSeveral);
});
