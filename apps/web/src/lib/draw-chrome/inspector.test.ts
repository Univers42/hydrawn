import { describe, expect, it } from "vitest";
import {
  ANIMATE_COLUMNS,
  ARROW_TYPES,
  CANVAS_BACKGROUNDS,
  DARK_FILL_SWATCHES,
  DARK_STROKE_SWATCHES,
  EDGES,
  CUT_OUT_WORDS,
  CUT_OUT_WORDS_FR,
  DRAWS_WITH_FR,
  DRAWS_WITH_OPTIONS,
  DRAWS_WITH_WORDS,
  DRAWS_WITH_WORDS_FR,
  drawsWithChoice,
  drawsWithFor,
  ENTER_COLUMNS,
  DRAW_ORDER_COLUMNS,
  DRAW_ORDER_FR,
  DRAW_ORDER_OPTIONS,
  ENTER_FROM_COLUMNS,
  ENTER_FROM_FR,
  ENTER_FROM_OPTIONS,
  PICTURE_WORDS,
  PICTURE_WORDS_FR,
  drawsInOrder,
  pictureSays,
  ENTER_KIND_FR,
  ENTER_KIND_OPTIONS,
  ENTER_SPEED_OPTIONS,
  ERASER_MODE_OPTIONS,
  ERASER_SIZES,
  FIGURE_KIND_OPTIONS,
  FIGURE_RATIO_RANGE,
  FIGURE_SIDES_RANGE,
  roundnessFor,
  GRID_SIZES,
  LIGHT_FILL_SWATCHES,
  LIGHT_STROKE_SWATCHES,
  MOTION_AMOUNT_OPTIONS,
  MOTION_KIND_OPTIONS,
  MOTION_PACE_OPTIONS,
  SCENE_HOLD_RANGE,
  SCENE_RHYTHM_FR,
  SCENE_RHYTHM_OPTIONS,
  SCENE_SHOWS_OPTIONS,
  SCENE_STEP_PICTURES,
  SCENE_STEP_RANGE,
  SCENE_TRANSITION_OPTIONS,
  STAYS_FR,
  STAYS_OPTIONS,
  STAY_RANGE,
  STICKY_NOTE_BACKGROUND_PICKS,
  colorRow,
  entersFrom,
  enterStart,
  getFillSwatches,
  getStrokeSwatches,
  holdSeconds,
  motionChoice,
  motionKind,
  readHold,
  readStay,
  readStep,
  rhythmStep,
  sceneRhythm,
  sceneShows,
  staySeconds,
  staysChoice,
  staysFor,
  stepSays,
  textWrap,
} from "./inspector.ts";
import {
  DEFAULT_STAY_MS,
  DRAWS_WITH,
  DRAW_ORDERS,
  ENTER_KINDS,
  ENTER_SPEEDS,
  ERASER_MODES,
  MAX_SCENE_STEP,
  MAX_STAY_MS,
  MOTION_AMOUNTS,
  MOTION_KINDS,
  SCENE_TRANSITIONS,
  WIPE_FROMS,
} from "@osionos/draw-engine/types";

/** Two words in the order of the alphabet. */
const byName = (one: string, other: string) => one.localeCompare(other);
import { picturesASecond } from "@osionos/draw-engine/playbackMath";
import { EXPORT_FPS } from "../export/boardExport.ts";
import { ICONS } from "./icons.ts";

describe("quick colour picks", () => {
  const rows = {
    "light stroke": LIGHT_STROKE_SWATCHES,
    "dark stroke": DARK_STROKE_SWATCHES,
    "light fill": LIGHT_FILL_SWATCHES,
    "dark fill": DARK_FILL_SWATCHES,
  };

  it("offers exactly five, as Excalidraw does", () => {
    // Five picks + a divider + the current colour is what fits the panel on one line.
    // Six plus a separate transparent button plus the colour input wrapped onto a
    // second row and orphaned the current colour below the presets.
    for (const [name, row] of Object.entries(rows)) {
      expect(row, name).toHaveLength(5);
    }
  });

  it("has no duplicates within a row", () => {
    for (const [name, row] of Object.entries(rows)) {
      expect(new Set(row).size, name).toBe(row.length);
    }
  });

  it("puts transparent first in the fill rows and nowhere in the stroke rows", () => {
    // Positional, like theirs: transparent is one of the five rather than an extra
    // control hung off the side.
    expect(LIGHT_FILL_SWATCHES[0]).toBe("transparent");
    expect(DARK_FILL_SWATCHES[0]).toBe("transparent");
    expect(LIGHT_STROKE_SWATCHES).not.toContain("transparent");
    expect(DARK_STROKE_SWATCHES).not.toContain("transparent");
  });

  it("gives every non-transparent pick a hex colour", () => {
    for (const [name, row] of Object.entries(rows)) {
      for (const color of row) {
        if (color === "transparent") continue;
        expect(color, `${name}: ${color}`).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it("hands back the row for the theme", () => {
    expect(getStrokeSwatches("light")).toBe(LIGHT_STROKE_SWATCHES);
    expect(getStrokeSwatches("dark")).toBe(DARK_STROKE_SWATCHES);
    expect(getFillSwatches("light")).toBe(LIGHT_FILL_SWATCHES);
    expect(getFillSwatches("dark")).toBe(DARK_FILL_SWATCHES);
    expect(getStrokeSwatches()).toBe(LIGHT_STROKE_SWATCHES);
  });

  it("keeps the dark rows distinct from the light ones", () => {
    // A dark stroke row that reused the light colours would be invisible on a dark
    // canvas, which is the whole reason there are two.
    expect(DARK_STROKE_SWATCHES).not.toEqual(LIGHT_STROKE_SWATCHES);
    expect(DARK_FILL_SWATCHES).not.toEqual(LIGHT_FILL_SWATCHES);
  });
});

describe("a note's colour rows", () => {
  it("offers a note the oracle's background picks, the default paper first", () => {
    // `STICKY_NOTE_BACKGROUND_PICKS` (`common/src/colors.ts@1118751f:273-281`).
    expect(STICKY_NOTE_BACKGROUND_PICKS).toEqual([
      "#ffdf6b",
      "#fcc2d7",
      "#b2f2bb",
      "#a5d8ff",
      "#ffd8a8",
    ]);
    expect(colorRow("background", "sticky", "light")).toEqual({
      label: "Background",
      picks: STICKY_NOTE_BACKGROUND_PICKS,
      hideTransparent: true,
    });
  });

  it("calls a note's stroke its text colour, with the regular picks", () => {
    // A note has no stroke: its "stroke" is its text's and its footer's ink
    // (`actionProperties.tsx@1118751f:405-408`).
    expect(colorRow("stroke", "sticky", "dark")).toEqual({
      label: "Text color",
      picks: DARK_STROKE_SWATCHES,
      hideTransparent: true,
    });
  });

  it("keeps the regular rows for a mixed selection and for everything else", () => {
    for (const domain of ["regular", "mixed"] as const) {
      expect(colorRow("stroke", domain, "light"), domain).toEqual({
        label: "Stroke",
        picks: LIGHT_STROKE_SWATCHES,
        hideTransparent: false,
      });
      expect(colorRow("background", domain, "light"), domain).toEqual({
        label: "Background",
        picks: LIGHT_FILL_SWATCHES,
        hideTransparent: false,
      });
    }
  });
});

describe("the other option rows", () => {
  it("offers every mode the engine's eraser has, the default first", () => {
    // The engine's own list: a mode it gains has to be offered, or the panel hides it.
    expect(ERASER_MODE_OPTIONS.map((mode) => mode.value)).toEqual(ERASER_MODES);
    expect(ERASER_MODE_OPTIONS[0]?.value).toBe("object");
  });

  it("offers eraser sizes that grow, with the old fixed reach among them", () => {
    // 20 is the eraser before it had a size: a board erases as it did when M is picked.
    const values = ERASER_SIZES.map((size) => size.value);
    expect(values).toContain(20);
    expect([...values].sort((a, b) => a - b)).toEqual(values);
    expect(new Set(values).size).toBe(values.length);
    expect(new Set(ERASER_SIZES.map((size) => size.label)).size).toBe(ERASER_SIZES.length);
  });

  it("offers sharp and round edges, and nothing between", () => {
    // Excalidraw's roundness is a mode, not a radius: their elements carry
    // `roundness: {type: 3}` with no value at all.
    expect(EDGES.map((e) => e.label)).toEqual(["Sharp", "Round"]);
    expect(EDGES.map((e) => roundnessFor(e.value))).toEqual([null, 8]);
  });

  it("names both edges, so a mixed selection (null) marks neither as chosen", () => {
    expect(EDGES.map((e) => e.value)).not.toContain(null);
  });

  it("offers grid spacings that stay aligned with each other", () => {
    // Halves and doubles of 20, so a drawing made on one spacing still lands on
    // another's intersections.
    const values = GRID_SIZES.map((g) => g.value);
    expect(values).toContain(20);
    for (const v of values) {
      expect(Math.max(v, 20) % Math.min(v, 20), `${v} vs 20`).toBe(0);
    }
  });

  it("offers canvas backgrounds that are all light enough to draw on", () => {
    for (const color of CANVAS_BACKGROUNDS) {
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      const value = parseInt(color.slice(1), 16);
      const [r, g, b] = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
      expect((r + g + b) / 3, color).toBeGreaterThan(200);
    }
  });
});

describe("the arrow-type row", () => {
  it("offers the oracle's three types in its order, each with its label and an icon that exists", () => {
    expect(ARROW_TYPES.map((t) => [t.value, t.label])).toEqual([
      ["sharp", "Sharp arrow"],
      ["round", "Curved arrow"],
      ["elbow", "Elbow arrow"],
    ]);
    for (const option of ARROW_TYPES) {
      expect(ICONS[option.icon].length, option.label).toBeGreaterThan(0);
    }
  });

  it("draws the elbow as the oracle's elbowArrowIcon", () => {
    expect(ICONS.arrowElbow).toEqual([
      { tag: "path", d: "M4,19L10,19C11.097,19 12,18.097 12,17L12,9C12,7.903 12.903,7 14,7L21,7" },
      { tag: "path", d: "M18 4l3 3l-3 3" },
    ]);
  });
});

describe("the Shapes picker's kind row", () => {
  it("offers all six kinds, each with an icon that exists", () => {
    expect(FIGURE_KIND_OPTIONS.map((k) => k.value)).toEqual([
      "polygon",
      "star",
      "parallelogram",
      "trapezoid",
      "cylinder",
      "document",
    ]);
    for (const option of FIGURE_KIND_OPTIONS) {
      expect(ICONS[option.icon], option.label).toBeDefined();
      expect(ICONS[option.icon].length, option.label).toBeGreaterThan(0);
    }
  });

  it("mirrors the engine's SIDES_RANGE/RATIO_RANGE", () => {
    expect(FIGURE_SIDES_RANGE).toEqual({ min: 3, max: 12 });
    expect(FIGURE_RATIO_RANGE.min).toBe(0.05);
    expect(FIGURE_RATIO_RANGE.max).toBe(0.95);
  });
});

describe("the wrap row", () => {
  const facts = {
    hasFreeText: false,
    autoResize: null,
    hasLabel: false,
    labelWrap: null,
  };

  it("reads a free text's fixed width, and a label's wrapping, as wrapping", () => {
    expect(textWrap({ ...facts, hasFreeText: true, autoResize: false })).toBe("wrap");
    expect(textWrap({ ...facts, hasFreeText: true, autoResize: true })).toBe("grow");
    expect(textWrap({ ...facts, hasLabel: true, labelWrap: true })).toBe("wrap");
    expect(textWrap({ ...facts, hasLabel: true, labelWrap: false })).toBe("grow");
  });

  it("marks nothing for a mixed selection, or one with no text", () => {
    expect(textWrap({ ...facts, hasFreeText: true, autoResize: null })).toBeNull();
    const both = { hasFreeText: true, autoResize: true, hasLabel: true, labelWrap: true };
    expect(textWrap(both)).toBeNull();
    expect(textWrap({ ...both, labelWrap: false })).toBe("grow");
    expect(textWrap(facts)).toBeNull();
  });
});

describe("the playback rows", () => {
  it("offers every entrance and speed the engine has, by the engine's own words", () => {
    expect(ENTER_KIND_OPTIONS.map((option) => option.value)).toEqual([...ENTER_KINDS]);
    expect(ENTER_SPEED_OPTIONS.map((option) => option.value)).toEqual([...ENTER_SPEEDS]);
  });

  it("names the twelve entrances as the design does: the four that move a thing in, Scratch, then the three a cut-out film is made of", () => {
    expect(ENTER_KIND_OPTIONS.map((option) => option.label)).toEqual([
      "Draw",
      "Fade",
      "Pop",
      "None",
      "Build",
      "Drop",
      "Slide",
      "Grow",
      "Scratch",
      "Cut in",
      "In pieces",
      "Uncover",
    ]);
  });

  it("puts the entrances three to a line: twelve of them in four full lines", () => {
    // "Scratch" does not fit a quarter of the panel, and "In pieces" less
    // (`e2e/motionPanel.spec.ts` measures both), so they are three to a line; twelve
    // leave no line short.
    expect(ENTER_COLUMNS).toBe(3);
    expect(ENTER_KIND_OPTIONS.length % ENTER_COLUMNS).toBe(0);
    expect(ENTER_COLUMNS).toBeLessThan(ANIMATE_COLUMNS);
  });

  it("offers From for an Uncover alone, with every side the engine has", () => {
    expect(ENTER_FROM_OPTIONS.map((option) => option.value)).toEqual([...WIPE_FROMS]);
    expect(ENTER_FROM_OPTIONS.map((option) => option.label)).toEqual([
      "Left",
      "Right",
      "Top",
      "Bottom",
      "Round",
    ]);
    expect(ENTER_FROM_COLUMNS, "five words do not fit one line of the panel").toBe(3);
    expect(entersFrom("wipe")).toBe(true);
    for (const kind of ENTER_KINDS.filter((each) => each !== "wipe")) {
      expect(entersFrom(kind), kind).toBe(false);
    }
    expect(entersFrom(null), "a mixed selection has no one side to show").toBe(false);
  });

  it("reads the Stays row off the engine's facts: to the end, for a while, or mixed", () => {
    expect(STAYS_OPTIONS.map((option) => option.value)).toEqual(["end", "for"]);
    expect(staysChoice(null)).toBe("end");
    expect(staysChoice(120)).toBe("for");
    expect(staysChoice(0), "no time at all is still a time").toBe("for");
    expect(staysChoice("mixed")).toBeNull();
  });

  it("shows a stay in seconds to the hundredth, and keeps it in milliseconds", () => {
    // A card of three pictures at twenty-five a second: 0.12, not 0.1.
    expect(staySeconds(120)).toBe(0.12);
    expect(staySeconds(1200)).toBe(1.2);
    expect(staySeconds(null)).toBeNull();
    expect(staySeconds("mixed")).toBeNull();
    expect(readStay("0.12")).toBe(120);
    expect(readStay("0,12"), "a comma is a decimal point to half the world").toBe(120);
    expect(readStay("2")).toBe(2000);
    expect(readStay("0"), "held to the shortest a thing is seen for").toBe(STAY_RANGE.min * 1000);
    expect(readStay("99999")).toBe(MAX_STAY_MS);
    expect(STAY_RANGE.max * 1000).toBe(MAX_STAY_MS);
    expect(readStay("")).toBeNull();
    expect(readStay("soon")).toBeNull();
  });

  it("writes the stay it had, or the engine's own when it had none, when For a while is picked", () => {
    expect(staysFor(null)).toBe(DEFAULT_STAY_MS);
    expect(staysFor("mixed")).toBe(DEFAULT_STAY_MS);
    expect(staysFor(120)).toBe(120);
  });

  it("reads the Rhythm row off the scene's step: smooth, in steps, or mixed", () => {
    expect(SCENE_RHYTHM_OPTIONS.map((option) => option.value)).toEqual(["smooth", "steps"]);
    expect(SCENE_RHYTHM_OPTIONS.map((option) => option.label)).toEqual(["Smooth", "In steps"]);
    expect(sceneRhythm(0)).toBe("smooth");
    expect(sceneRhythm(2)).toBe("steps");
    expect(sceneRhythm(null)).toBeNull();
  });

  it("writes two pictures to a step when In steps is first picked, and keeps a step it had", () => {
    expect(SCENE_STEP_PICTURES, "on twos: the beat a cut-out film moves on").toBe(2);
    expect(rhythmStep("steps", 0)).toBe(2);
    expect(rhythmStep("steps", null)).toBe(2);
    expect(rhythmStep("steps", 3), "pressed again, it changes nothing").toBe(3);
    expect(rhythmStep("smooth", 3)).toBe(0);
    expect(rhythmStep("smooth", 0)).toBe(0);
  });

  it("reads a typed step as a whole count of pictures, held to what a scene can be told", () => {
    expect(SCENE_STEP_RANGE).toEqual({ min: 1, max: MAX_SCENE_STEP, step: 1 });
    expect(readStep("3")).toBe(3);
    expect(readStep("2.6"), "a step is whole pictures").toBe(3);
    expect(readStep("0")).toBe(1);
    expect(readStep("400")).toBe(MAX_SCENE_STEP);
    expect(readStep("")).toBeNull();
    expect(readStep("twos")).toBeNull();
  });

  it("says what a step lasts in the engine's own milliseconds, and nothing for a smooth scene", () => {
    expect(stepSays(2, 66.66666666666667)).toBe(
      "2 pictures of the video to a step: 67 ms. Everything here comes in a step at a time.",
    );
    expect(stepSays(1, 40)).toBe(
      "1 picture of the video to a step: 40 ms. Everything here comes in a step at a time.",
    );
    expect(stepSays(2, 80, CUT_OUT_WORDS_FR)).toBe(
      "2 images de la vidéo par pas : 80 ms. Tout ici arrive un pas à la fois.",
    );
    expect(stepSays(0, null)).toBeNull();
    expect(stepSays(null, null)).toBeNull();
    expect(stepSays(2, null), "the time is the engine's, and is not worked out here").toBeNull();
  });

  it("has French beside the English for every new word", () => {
    const flat = (words: object): string[] =>
      Object.values(words).flatMap((value: unknown) =>
        typeof value === "string"
          ? [value]
          : typeof value === "function"
            ? [(value as (pictures: number, ms: number) => string)(2, 80)]
            : flat(value as object),
      );
    const english = flat(CUT_OUT_WORDS);
    const french = flat(CUT_OUT_WORDS_FR);
    expect(french).toHaveLength(english.length);
    for (const [index, said] of french.entries()) {
      expect(said.trim(), `the French for "${english[index]}"`).not.toBe("");
      expect(said, `"${english[index]}" is left in English`).not.toBe(english[index]);
    }
    expect(Object.keys(ENTER_KIND_FR).sort(byName)).toEqual(["cut", "pieces", "wipe"]);
    expect(Object.keys(ENTER_FROM_FR).sort(byName)).toEqual([...WIPE_FROMS].sort(byName));
    expect(Object.keys(STAYS_FR).sort(byName)).toEqual(["end", "for"]);
    expect(Object.keys(SCENE_RHYTHM_FR).sort(byName)).toEqual(["smooth", "steps"]);
    for (const map of [ENTER_KIND_FR, ENTER_FROM_FR, STAYS_FR, SCENE_RHYTHM_FR]) {
      for (const said of Object.values(map)) expect(said.trim()).not.toBe("");
    }
  });

  it("offers every hand the engine has and nothing, in plain words, in French beside", () => {
    expect(DRAWS_WITH_OPTIONS.map((option) => option.value)).toEqual(["nothing", ...DRAWS_WITH]);
    expect(DRAWS_WITH_OPTIONS.map((option) => option.label)).toEqual([
      "Nothing",
      "Pen",
      "Right hand",
      "Left hand",
    ]);
    // What a pick writes is what the row then shows; nothing is the engine's null.
    for (const { value } of DRAWS_WITH_OPTIONS) {
      expect(drawsWithChoice(drawsWithFor(value))).toBe(value);
    }
    expect(drawsWithFor("nothing")).toBeNull();
    for (const { label, value } of DRAWS_WITH_OPTIONS) {
      expect(DRAWS_WITH_FR[value].trim(), `the French for "${label}"`).not.toBe("");
      expect(DRAWS_WITH_FR[value], `"${label}" is left in English`).not.toBe(label);
    }
    for (const key of ["label", "aria", "hint"] as const) {
      expect(DRAWS_WITH_WORDS_FR[key].trim()).not.toBe("");
      expect(DRAWS_WITH_WORDS_FR[key]).not.toBe(DRAWS_WITH_WORDS[key]);
    }
  });

  it("offers an order for a picture drawn along its own lines, and for nothing else", () => {
    expect(DRAW_ORDER_OPTIONS.map((option) => option.value)).toEqual([...DRAW_ORDERS]);
    expect(DRAW_ORDER_OPTIONS.map((option) => option.label)).toEqual([
      "As it comes",
      "Left to right",
      "Top to bottom",
      "Outside in",
    ]);
    expect(DRAW_ORDER_COLUMNS, "four choices of two or three words: two lines of two").toBe(2);
    expect(drawsInOrder("draw", "lines")).toBe(true);
    // Scribbled in, there is no line to take in any order; faded in, nothing is drawn.
    expect(drawsInOrder("draw", "scribble")).toBe(false);
    expect(drawsInOrder("fade", "lines")).toBe(false);
    expect(drawsInOrder("draw", null), "not a picture, or pictures that differ").toBe(false);
    expect(drawsInOrder(null, "lines"), "a mixed selection").toBe(false);
  });

  it("says how a drawn picture comes in, and nothing of one that is not drawn", () => {
    expect(pictureSays("draw", "lines")).toBe(PICTURE_WORDS.lines);
    expect(pictureSays("draw", "scribble")).toBe(PICTURE_WORDS.scribble);
    expect(pictureSays("draw", "scribble", PICTURE_WORDS_FR)).toBe(PICTURE_WORDS_FR.scribble);
    expect(pictureSays("fade", "lines")).toBeNull();
    expect(pictureSays("draw", null)).toBeNull();
    expect(pictureSays(null, "lines")).toBeNull();
  });

  it("has the picture's words in French too", () => {
    expect(Object.keys(DRAW_ORDER_FR).sort(byName)).toEqual([...DRAW_ORDERS].sort(byName));
    for (const said of Object.values(DRAW_ORDER_FR)) expect(said.trim()).not.toBe("");
    const pairs: Array<[string, string]> = [
      [PICTURE_WORDS.order.label, PICTURE_WORDS_FR.order.label],
      [PICTURE_WORDS.order.aria, PICTURE_WORDS_FR.order.aria],
      [PICTURE_WORDS.lines, PICTURE_WORDS_FR.lines],
      [PICTURE_WORDS.scribble, PICTURE_WORDS_FR.scribble],
    ];
    for (const [english, french] of pairs) {
      expect(french.trim(), `the French for "${english}"`).not.toBe("");
      expect(french, `"${english}" is left in English`).not.toBe(english);
    }
  });

  it("counts a step in the pictures the video export takes", () => {
    // A scene's step is so many pictures at the engine's rate. The export takes its
    // pictures at its own; the two are one number, or a step of two pictures is two in
    // the file and three by turns (`docs/reference/playback.md` › "The rhythm").
    expect(picturesASecond()).toBe(EXPORT_FPS.webm);
  });

  it("offers only the transitions that play as they are named", () => {
    // The engine stores `fade` too; nothing blends two scenes yet, so it is not offered.
    expect(SCENE_TRANSITION_OPTIONS.map((option) => option.value)).toEqual(["fly", "cut"]);
    for (const option of SCENE_TRANSITION_OPTIONS) {
      expect(SCENE_TRANSITIONS).toContain(option.value);
    }
  });

  it("reads the Start row off the engine's `with`, mixed as mixed", () => {
    expect(enterStart(false)).toBe("after");
    expect(enterStart(true)).toBe("with");
    expect(enterStart(null)).toBeNull();
  });

  it("reads the Shows row off the engine's `instant`, mixed as mixed", () => {
    expect(sceneShows(false)).toBe("drawn");
    expect(sceneShows(true)).toBe("instant");
    expect(sceneShows(null)).toBeNull();
    expect(SCENE_SHOWS_OPTIONS.map((option) => option.value)).toEqual(["drawn", "instant"]);
  });

  it("shows a hold in seconds and keeps it in milliseconds", () => {
    expect(holdSeconds(1200)).toBe(1.2);
    expect(holdSeconds(0)).toBe(0);
    expect(holdSeconds(null)).toBeNull();
    expect(readHold("2.5")).toBe(2500);
    expect(readHold("2,5"), "a comma is a decimal point to half the world").toBe(2500);
    expect(readHold("0")).toBe(0);
  });

  it("shows a hold as it was typed, to the millisecond", () => {
    // It rounded to tenths: a typed 0.12 read back as 0.1, and nobody could see what a
    // scene was really told.
    expect(holdSeconds(120)).toBe(0.12);
    expect(holdSeconds(80)).toBe(0.08);
    expect(holdSeconds(1234)).toBe(1.234);
    expect(holdSeconds(readHold("0.12"))).toBe(0.12);
    expect(holdSeconds(readHold("2,125"))).toBe(2.125);
  });

  it("holds a typed time to what a scene can be told, and refuses what is not a time", () => {
    expect(readHold("-3")).toBe(0);
    expect(readHold("99999")).toBe(SCENE_HOLD_RANGE.max * 1000);
    expect(readHold("")).toBeNull();
    expect(readHold("soon")).toBeNull();
  });
});

describe("the motion rows", () => {
  // Ours, and the engine's words (`scene/motion.rs`): no oracle, Excalidraw moves nothing.
  const still = { motion: null, motionMixed: false };

  it("offers Still first, then every motion the engine has, in the engine's order", () => {
    expect(MOTION_KIND_OPTIONS.map((option) => option.value)).toEqual(["still", ...MOTION_KINDS]);
    expect(MOTION_KIND_OPTIONS.map((option) => option.label)).toEqual([
      "Still",
      "Sway",
      "Bob",
      "Drift",
      "Wave",
      "Swing",
      "Flap",
      "Dance",
      "Spin",
      "Pulse",
      "Boil",
      "Talk",
      "Blink",
    ]);
  });

  it("offers the engine's three paces and three amounts, by the engine's own words", () => {
    expect(MOTION_PACE_OPTIONS.map((option) => option.value)).toEqual([...ENTER_SPEEDS]);
    expect(MOTION_PACE_OPTIONS.map((option) => option.label)).toEqual(["Slow", "Normal", "Fast"]);
    expect(MOTION_AMOUNT_OPTIONS.map((option) => option.value)).toEqual([...MOTION_AMOUNTS]);
    expect(MOTION_AMOUNT_OPTIONS.map((option) => option.label)).toEqual(["Small", "Normal", "Big"]);
  });

  it("presses Still when nothing selected moves, and the motion when all of it shares one", () => {
    expect(motionChoice(still)).toBe("still");
    expect(motionChoice({ motion: "bob", motionMixed: false })).toBe("bob");
  });

  it("presses nothing for a selection that moves in more than one way", () => {
    // The engine says `motion: null` for both a still selection and a mixed one; only
    // `motionMixed` tells them apart, and Still pressed over a moving thing would be a lie.
    expect(motionChoice({ motion: null, motionMixed: true })).toBeNull();
  });

  it("turns a pick back into what the engine is told: a kind, or nothing for Still", () => {
    expect(motionKind("still")).toBeNull();
    for (const kind of MOTION_KINDS) expect(motionKind(kind), kind).toBe(kind);
  });
});
