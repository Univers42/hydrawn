import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { drawElementSchema } from "@drawnosaurus/contract";
import {
  FONT_CHOICES,
  QUICK_FONTS,
  type FontEvents,
  type LoadedFace,
  TEXT_FAMILIES,
  fontGroups,
  fontLabel,
  fontListPlace,
  fontPickerKey,
  loadFontFamily,
  loadTextFaces,
  readFontSize,
  watchFonts,
} from "./fonts.ts";

/** `document.fonts`, its faces loaded by hand. `says` is what this browser tells of it. */
function fakeFonts(says: readonly string[] = ["loading", "loadingdone"]) {
  const target = new EventTarget();
  const faces: LoadedFace[] = [];
  let settle = (): void => {};
  const tell = (type: string, fontfaces: LoadedFace[] = []) => {
    if (says.includes(type)) target.dispatchEvent(Object.assign(new Event(type), { fontfaces }));
  };
  const fonts = {
    status: "loaded",
    ready: Promise.resolve() as Promise<unknown>,
    [Symbol.iterator]: () => faces[Symbol.iterator](),
    addEventListener: (type: string, listener: unknown) =>
      target.addEventListener(type, listener as EventListener),
    removeEventListener: (type: string, listener: unknown) =>
      target.removeEventListener(type, listener as EventListener),
    begin() {
      fonts.status = "loading";
      fonts.ready = new Promise<void>((done) => (settle = done));
      tell("loading");
    },
    /** What was loading has come, `come`, or has failed, when there is none. */
    async end(...come: LoadedFace[]) {
      faces.push(...come);
      fonts.status = "loaded";
      tell("loadingdone", come);
      settle();
      await fonts.ready;
    },
    async done(...come: LoadedFace[]) {
      fonts.begin();
      await fonts.end(...come);
    },
  };
  return fonts satisfies FontEvents;
}

/** A face as Chromium reports it: the family quoted, as `fonts.css` declares it. */
function face(family: string, unicodeRange = "U+0-10FFFF", weight = "normal"): LoadedFace {
  return { family: `"${family}"`, style: "normal", weight, unicodeRange, status: "loaded" };
}

describe("watchFonts", () => {
  it("reports each face of a text family the first time it loads", async () => {
    const fonts = fakeFonts();
    let calls = 0;
    watchFonts(fonts, () => calls++);
    await fonts.done(face("Excalifont", "U+20-7E"));
    await fonts.done(face("Excalifont", "U+100-130"));
    expect(calls).toBe(2);
  });

  it("stays silent for a face it has already reported", async () => {
    // Excalidraw bails the same way (`Fonts.onLoaded`, `fonts/Fonts.ts@1118751f:106-127`).
    const fonts = fakeFonts();
    let calls = 0;
    watchFonts(fonts, () => calls++);
    await fonts.done(face("Cascadia"));
    await fonts.done(face("Cascadia"));
    expect(calls).toBe(1);
  });

  it("stays silent for faces no text is drawn in, like the UI's own", async () => {
    // Inter loads in shards as the UI needs them; each one re-laid every text on the board.
    const fonts = fakeFonts();
    let calls = 0;
    watchFonts(fonts, () => calls++);
    await fonts.done(face("Inter", "U+0000-00FF", "400"), face("Inter", "U+0100-02AF", "600"));
    await fonts.done();
    expect(calls).toBe(0);
  });

  it("says nothing on its own when it starts: no face has loaded yet", async () => {
    // It reported `document.fonts.ready` at once, which resolves before any face is asked
    // for — and the engine re-laid every text in the fallback's widths.
    const fonts = fakeFonts();
    let calls = 0;
    watchFonts(fonts, () => calls++);
    await Promise.resolve();
    expect(calls).toBe(0);
  });

  it("reports a face once in a browser that never says it has loaded", async () => {
    // WebKit, which Safari is made of: `loading`, and then only the set's promise.
    const fonts = fakeFonts(["loading"]);
    let calls = 0;
    watchFonts(fonts, () => calls++);
    fonts.begin();
    await Promise.resolve();
    expect(calls, "not before it is there").toBe(0);
    await fonts.end(face("Oswald"));
    expect(calls).toBe(1);
    await fonts.done(face("Inter"));
    await fonts.done();
    expect(calls, "nothing new that a text is drawn in").toBe(1);
    await fonts.done(face("League Gothic"));
    expect(calls).toBe(2);
  });

  it("hears of a face that was on its way, and not of one that was there", async () => {
    const fonts = fakeFonts(["loading"]);
    await fonts.done(face("Virgil"));
    fonts.begin();
    let calls = 0;
    watchFonts(fonts, () => calls++);
    await fonts.end(face("Oswald"));
    expect(calls).toBe(1);
    await fonts.done(face("Inter"));
    expect(calls).toBe(1);
  });

  it("stays silent once stopped", async () => {
    // The engine behind `loaded` may be gone by then.
    const fonts = fakeFonts();
    let calls = 0;
    const stop = watchFonts(fonts, () => calls++);
    stop();
    await fonts.done(face("Virgil"));
    expect(calls).toBe(0);

    // Stopped while one was on its way.
    const again = watchFonts(fonts, () => calls++);
    fonts.begin();
    again();
    await fonts.end(face("Oswald"));
    expect(calls).toBe(0);
  });
});

describe("TEXT_FAMILIES", () => {
  it("names exactly the families fonts.css serves", () => {
    const css = readFileSync(new URL("./fonts.css", import.meta.url), "utf8");
    const declared = new Set([...css.matchAll(/font-family:\s*"([^"]+)"/g)].map((m) => m[1]));
    expect([...declared].sort()).toEqual([...TEXT_FAMILIES].sort());
  });
});

/**
 * The two condensed faces, as `fonts.css` declares them.
 *
 * They are not Excalidraw's, so there is no `fonts/<Family>/index.ts` to copy descriptors
 * from: the ranges are the ones Google Fonts serves each shard with (its stylesheet of
 * 2026-12-29, `static/fonts/LICENSES.md`), and a range is what decides which file a letter
 * is asked of. A range that left a letter out would draw it in the fallback, in a face
 * about twice as wide, in the middle of a word.
 */
describe("the condensed faces in fonts.css", () => {
  const css = readFileSync(new URL("./fonts.css", import.meta.url), "utf8");
  /** Every `@font-face` block of `family`, in the order the file declares them. */
  const rules = (family: string) =>
    [...css.matchAll(/@font-face\s*\{([^}]*)\}/g)]
      .map((match) => match[1] ?? "")
      .filter((body) => body.includes(`font-family: "${family}"`));
  /** The code point ranges a rule asks its file for. */
  const ranges = (body: string): Array<[number, number]> =>
    [
      ...(/unicode-range:([^;]*);/.exec(body)?.[1] ?? "").matchAll(
        /U\+([0-9a-f]+)(?:-([0-9a-f]+))?/gi,
      ),
    ].map((match) => [Number.parseInt(match[1]!, 16), Number.parseInt(match[2] ?? match[1]!, 16)]);
  const FRENCH = "ÀÂÆÇÉÈÊËÎÏÔŒÙÛÜŸàâæçéèêëîïôœùûüÿ«»’'–—€";

  it("declares each in two shards, Latin Extended first, as the engine's table has them", () => {
    for (const family of ["League Gothic", "Oswald"]) {
      const bodies = rules(family);
      expect(bodies.length, family).toBe(2);
      // U+0100 is in the Latin Extended shard and in no other; U+0041 in the Latin one.
      const holds = (body: string, point: number) =>
        ranges(body).some(([from, to]) => from <= point && point <= to);
      expect(holds(bodies[0]!, 0x100) && !holds(bodies[0]!, 0x41), `${family}: first`).toBe(true);
      expect(holds(bodies[1]!, 0x41) && !holds(bodies[1]!, 0x100), `${family}: second`).toBe(true);
      for (const body of bodies) expect(body, family).toContain("font-display: swap");
    }
  });

  it("asks one of the two shards for every French letter and mark", () => {
    for (const family of ["League Gothic", "Oswald"]) {
      const asked = rules(family).flatMap(ranges);
      const left = [...FRENCH].filter(
        (letter) =>
          !asked.some(
            ([from, to]) => from <= letter.codePointAt(0)! && letter.codePointAt(0)! <= to,
          ),
      );
      expect(left, family).toEqual([]);
    }
  });

  it("declares Oswald over its whole weight axis, and League Gothic at one weight", () => {
    // Oswald's two files are one variable face, `wght` 200 to 700. Declared without the
    // range, the browser takes the file for a face of weight 400 only and draws any other
    // weight by smearing that one. Until a text carries a weight the canvas asks for 400.
    // The counts first: with no rule to read, the two loops below would say nothing.
    expect([rules("Oswald").length, rules("League Gothic").length]).toEqual([2, 2]);
    for (const body of rules("Oswald")) expect(body).toMatch(/font-weight:\s*200 700;/);
    for (const body of rules("League Gothic")) expect(body).not.toContain("font-weight");
  });
});

/**
 * The two copies of the faces, and that they are the same files.
 *
 * The app needs a face to *draw* with and an exported SVG needs one to *be* the drawing
 * after it leaves, so the woff2 files are in `apps/web/static/fonts` and in
 * `engine/crates/draw-engine/assets/fonts` — the same bytes, kept twice, and
 * `assets/fonts/LICENSES.md` says why. Nothing in either build stops them drifting: the
 * engine's `include_bytes!` resolves inside its own crate and would still compile with the
 * app's copy deleted, so a renamed or removed file in `static/fonts` would leave the app
 * quietly unable to load a font that every exported SVG still carries. This is the test that
 * notices.
 *
 * The engine's table is read out of its **source text** rather than through a binding, and
 * that is a deliberate trade: the check is about the two trees holding the same paths, and a
 * binding would need a browser to ask. The cost is that a comment naming a path would be read
 * as a declaration, so the pattern below only matches the quoted literals the table is built
 * from and the test asserts a plausible number of them — a table that lost a row fails rather
 * than quietly matching fewer paths.
 */
describe("the faces the SVG exporter embeds", () => {
  const REPO_ROOT = new URL("../../../../../", import.meta.url);
  const engineSource = readFileSync(
    new URL("engine/crates/draw-engine/src/export/font_face.rs", REPO_ROOT),
    "utf8",
  );
  // **Only the table**, not the whole file. The module's own unit test asks about
  // `"/fonts/Nope.woff2"`, and reading the whole file picked it up as a declaration — the
  // exact false positive the comment above this block warns about, found the hard way.
  const table = engineSource.slice(
    engineSource.indexOf("pub const SHIPPED_FONT_FACES"),
    engineSource.indexOf("];", engineSource.indexOf("pub const SHIPPED_FONT_FACES")),
  );
  const named = [...table.matchAll(/"(\/fonts\/[^"]+\.woff2)"/g)].map((match) => match[1]);
  // The `include_bytes!` paths live in the other function, so they are matched *as*
  // `include_bytes!` — matching any quoted `.woff2` read the module's own unit test's
  // `"/fonts/Nope.woff2"`, which is not a file anything ships.
  const alsoInAssets = new Set(
    [...engineSource.matchAll(/include_bytes!\(\s*"([^"]+\.woff2)"/g)].map((match) => match[1]),
  );

  it("names fourteen files, and every one of them is a file the app serves", () => {
    // The count first, because a regex that stopped matching would make the rest vacuous.
    // Ten are the oracle's; four are the two condensed faces', two shards each.
    expect(named.length).toBe(14);
    const missing = named.filter(
      (path) => !existsSync(new URL(`apps/web/static${path}`, REPO_ROOT)),
    );
    expect(missing).toEqual([]);
  });

  it("names the very same files fonts.css declares, no more and no fewer", () => {
    const css = readFileSync(new URL("./fonts.css", import.meta.url), "utf8");
    const inCss = new Set([...css.matchAll(/url\("(\/fonts\/[^"]+)"\)/g)].map((m) => m[1]));
    expect([...new Set(named)].sort()).toEqual([...inCss].sort());
  });

  it("has a compiled-in copy of every file it names", () => {
    // `include_bytes!` is compile-time, so this is really a check that the table and the
    // assets directory have not parted company — the engine's build would fail otherwise,
    // but only for the engine's tree, which is the one that cannot see the app's.
    const missing = [...alsoInAssets].filter(
      (path) => !existsSync(new URL(`engine/crates/draw-engine/assets${path}`, REPO_ROOT)),
    );
    expect(missing).toEqual([]);
  });

  it("carries the same bytes on both sides, for every file", () => {
    for (const path of named) {
      const app = readFileSync(new URL(`apps/web/static${path}`, REPO_ROOT));
      const engine = readFileSync(new URL(`engine/crates/draw-engine/assets${path}`, REPO_ROOT));
      expect(engine.equals(app), path).toBe(true);
    }
  });
});

describe("the font picker's list", () => {
  const ids = (fonts: readonly { id: number }[]) => fonts.map((font) => font.id);

  it("offers the families excalidraw lists and the two condensed faces, in label order", () => {
    // `FontPickerList.tsx@1118751f:126-155`: private (Liberation Sans) and fallback faces
    // are never listed.
    expect(FONT_CHOICES.map((font) => font.label)).toEqual([
      "Cascadia",
      "Comic Shanns",
      "Excalifont",
      "Helvetica",
      "League Gothic",
      "Lilita One",
      "Nunito",
      "Oswald",
      "Virgil",
    ]);
  });

  it("the picker lists League Gothic and Oswald", () => {
    // Not Excalidraw's, whose ids stop at 10 (`constants.ts@1118751f:137-148`): 61 and 60,
    // from the top of the range the contract stores, so the oracle's next id never meets
    // them. Each under its own name, in French as in English: a face's name is not a word
    // of the interface, and "League Gothic" is a Reserved Font Name.
    expect(FONT_CHOICES.find((font) => font.id === 61)).toEqual({
      id: 61,
      label: "League Gothic",
      icon: "fontHeading",
      deprecated: false,
    });
    expect(FONT_CHOICES.find((font) => font.id === 60)).toEqual({
      id: 60,
      label: "Oswald",
      icon: "fontHeading",
      deprecated: false,
    });
    // Offered on a board that uses neither, found by a search, and named in a title.
    expect(ids(fontGroups([], "").available)).toEqual([8, 5, 61, 7, 6, 60]);
    expect(ids(fontGroups([], "goth").available)).toEqual([61]);
    expect(ids(fontGroups([60], "os").inScene)).toEqual([60]);
    expect(fontLabel(61)).toBe("League Gothic");
    expect(fontLabel(60)).toBe("Oswald");
    // And either id is one the contract stores, which the next one up would not be.
    const stored = drawElementSchema.shape.fontFamily;
    for (const id of [60, 61]) expect(stored.safeParse(id).success, `fontFamily ${id}`).toBe(true);
    expect(stored.safeParse(65).success).toBe(false);
  });

  it("puts the board's families first, and leaves the old ones out unless the board uses them", () => {
    const { inScene, available } = fontGroups([1, 6], "");
    expect(ids(inScene)).toEqual([6, 1]);
    // Cascadia, Helvetica and Virgil are deprecated (`font-metadata.ts@1118751f:68-95`).
    expect(ids(available)).toEqual([8, 5, 61, 7, 60]);
  });

  it("narrows both groups to the labels holding the search, whatever its case", () => {
    const { inScene, available } = fontGroups([3], "  CA ");
    expect(ids(inScene)).toEqual([3]);
    expect(ids(available)).toEqual([5]);
    expect(fontGroups([], "nothing like it")).toEqual({ inScene: [], available: [] });
  });

  it("names the quick picks as excalidraw does", () => {
    // `DEFAULT_FONTS`, `FontPicker.tsx@1118751f:42-61`.
    expect(QUICK_FONTS.map((font) => [font.id, font.label])).toEqual([
      [5, "Hand-drawn"],
      [6, "Normal"],
      [8, "Code"],
    ]);
  });

  it("labels a family, the system stack and a mixed selection", () => {
    expect(fontLabel(7)).toBe("Lilita One");
    expect(fontLabel(0)).toBe("System");
    expect(fontLabel(null)).toBe("mixed");
  });
});

describe("fontListPlace", () => {
  it("opens the list beside its trigger, level with the row", () => {
    // The desktop panel: the trigger ends at 214, and the list starts 16px past it.
    expect(fontListPlace({ right: 214, top: 318 }, { width: 1280, height: 800 })).toEqual({
      left: 230,
      top: 306,
    });
  });

  it("brings the list back onto a screen with no room beside the trigger", () => {
    // A phone, 390 wide: the trigger is at the sheet's right edge, and the list opened
    // 16px past it showed 32px of itself. The two condensed faces are reached through the
    // list alone, so off the screen they could not be picked at all.
    const place = fontListPlace({ right: 342, top: 469 }, { width: 390, height: 844 });
    expect(place).toEqual({ left: 142, top: 457 });
    expect(place.left + 240).toBeLessThanOrEqual(390 - 8);
  });

  it("keeps the list off the bottom and the top of the screen", () => {
    const screen = { width: 1280, height: 800 };
    expect(fontListPlace({ right: 214, top: 780 }, screen).top).toBe(800 - 320 - 8);
    expect(fontListPlace({ right: 214, top: 4 }, screen).top).toBe(8);
    // A screen narrower than the list: its left edge is the one kept.
    expect(fontListPlace({ right: 200, top: 100 }, { width: 200, height: 800 }).left).toBe(8);
  });
});

describe("fontPickerKey", () => {
  const key = (k: string, shiftKey = false) => ({
    key: k,
    shiftKey,
    ctrlKey: false,
    metaKey: false,
  });
  const listed = [6, 8, 5];

  it("walks the list round from either end", () => {
    // `arrayToList` links head and tail (`packages/common/src/utils.ts@1118751f:599-620`).
    expect(fontPickerKey(key("ArrowDown"), 6, listed)).toEqual({ kind: "hover", id: 8 });
    expect(fontPickerKey(key("ArrowDown"), 5, listed)).toEqual({ kind: "hover", id: 6 });
    expect(fontPickerKey(key("ArrowUp"), 6, listed)).toEqual({ kind: "hover", id: 5 });
  });

  it("starts from the first or the last when nothing listed is hovered", () => {
    expect(fontPickerKey(key("ArrowDown"), null, listed)).toEqual({ kind: "hover", id: 6 });
    expect(fontPickerKey(key("ArrowUp"), 1, listed)).toEqual({ kind: "hover", id: 5 });
    expect(fontPickerKey(key("ArrowDown"), null, [])).toEqual({ kind: "none" });
  });

  it("picks on Enter, closes on Escape and goes back to the search on Shift+F", () => {
    expect(fontPickerKey(key("Enter"), 8, listed)).toEqual({ kind: "select", id: 8 });
    expect(fontPickerKey(key("Enter"), null, listed)).toEqual({ kind: "none" });
    expect(fontPickerKey(key("Escape"), 8, listed)).toEqual({ kind: "close" });
    expect(fontPickerKey(key("F", true), 8, listed)).toEqual({ kind: "focusSearch" });
  });

  it("leaves typing to the search field", () => {
    expect(fontPickerKey(key("f"), 8, listed)).toBeNull();
    expect(fontPickerKey(key("a"), 8, listed)).toBeNull();
    expect(fontPickerKey({ ...key("F", true), ctrlKey: true }, 8, listed)).toBeNull();
  });
});

describe("loadFontFamily", () => {
  it("asks for the face before anything is laid out in it", async () => {
    const asked: string[] = [];
    await loadFontFamily({ load: async (font) => void asked.push(font) }, '"Nunito", sans-serif');
    expect(asked).toEqual(['10px "Nunito", sans-serif']);
  });

  it("settles when the face cannot be loaded, so the family still changes", async () => {
    await expect(
      loadFontFamily({ load: () => Promise.reject(new Error("offline")) }, "Nunito"),
    ).resolves.toBeUndefined();
  });
});

describe("loadTextFaces", () => {
  it("asks for each face by the letters its texts hold, and says when one was missing", async () => {
    const asked: [string, string | undefined][] = [];
    const fonts = {
      check: (font: string) => font.includes("Virgil"),
      load: async (font: string, text?: string) => void asked.push([font, text]),
    };
    const text = (words: string, fontFamily: number, isDeleted = false) => ({
      type: "text",
      isDeleted,
      text: words,
      fontFamily,
    });
    const stackOf = (id?: number): string => (id === 1 ? "Virgil" : "Nunito");
    const board = [
      text("été", 6),
      text("tué", 6),
      text("gone", 6, true),
      { type: "rectangle", isDeleted: false },
    ];
    expect(await loadTextFaces(fonts, board, stackOf)).toBe(true);
    expect(asked, "one face, each letter once").toEqual([["10px Nunito", "étu"]]);
    // All there already: nothing is asked for, and nothing has to be laid out again.
    asked.length = 0;
    expect(await loadTextFaces(fonts, [text("a", 1)], stackOf)).toBe(false);
    expect(asked).toEqual([]);
  });
});

describe("readFontSize", () => {
  it("reads a number and refuses anything else, an empty field included", () => {
    expect(readFontSize("24")).toBe(24);
    expect(readFontSize(" 12.5 ")).toBe(12.5);
    expect(readFontSize("")).toBeNull();
    expect(readFontSize("big")).toBeNull();
    expect(readFontSize("Infinity")).toBeNull();
  });
});
