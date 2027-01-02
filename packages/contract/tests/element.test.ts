import { describe, expect, it } from "vitest";
import { osidrawFileSchema, patchElementsSchema } from "../src/board.ts";
import { drawElementSchema } from "../src/element.ts";
import * as contract from "../src/index.ts";
import {
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_POINTS_PER_ELEMENT,
  MAX_SOUND_DATA_URL_LENGTH,
  MAX_TEXT_LENGTH,
} from "../src/limits.ts";
import { element } from "./factory.ts";

describe("drawElementSchema", () => {
  it("keeps the name of the presentation a frame is in", () => {
    expect(drawElementSchema.parse({ ...element(), type: "frame", film: "Démo" }).film).toBe(
      "Démo",
    );
  });

  it("refuses a name longer than the engine holds", () => {
    expect(
      drawElementSchema.safeParse({ ...element(), type: "frame", film: "😀".repeat(33) }).success,
    ).toBe(false);
  });

  it("accepts a well-formed element", () => {
    expect(drawElementSchema.safeParse(element()).success).toBe(true);
  });

  it("rejects NaN and Infinity coordinates", () => {
    // A non-finite coordinate reaching the renderer blanks the canvas, so this is
    // the single most important thing the boundary catches.
    expect(drawElementSchema.safeParse(element({ x: Number.NaN })).success).toBe(false);
    expect(drawElementSchema.safeParse(element({ y: Number.POSITIVE_INFINITY })).success).toBe(
      false,
    );
    expect(drawElementSchema.safeParse(element({ width: Number.NEGATIVE_INFINITY })).success).toBe(
      false,
    );
  });

  it("rejects an out-of-range opacity", () => {
    expect(drawElementSchema.safeParse(element({ opacity: 101 })).success).toBe(false);
    expect(drawElementSchema.safeParse(element({ opacity: -1 })).success).toBe(false);
  });

  it("rejects an unknown element type", () => {
    expect(drawElementSchema.safeParse({ ...element(), type: "hologram" }).success).toBe(false);
  });

  it("keeps a scale of any size, and refuses what is not a size", () => {
    // One over the zoom an element was made at, and the camera goes ten decades each way
    // (`docs/reference/depth.md`). It was held to [0.1, 10] while the zoom was 10% to 3000%.
    for (const scale of [10, 0.1, 0.05, 11, 1e-10, 1e10]) {
      expect(drawElementSchema.parse({ ...element(), sizeScale: scale }).sizeScale).toBe(scale);
    }
    for (const bad of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(drawElementSchema.safeParse({ ...element(), sizeScale: bad }).success).toBe(false);
    }
  });

  it("stores the lengths of an element made at any depth", () => {
    // Each is stored already multiplied by the scale, so each is as wide a range as the
    // scale is: a refused element is a refused save, and with it the whole drawing's.
    const deep = { strokeWidth: 2e-7, fontSize: 2e-6, baseFontSize: 2e-6, cornerRadius: 3.2e-6 };
    const high = { strokeWidth: 2e7, fontSize: 2e8, baseFontSize: 2e8, cornerRadius: 3.2e8 };
    for (const lengths of [deep, high]) {
      const text = { ...element(), type: "text", text: "x", ...lengths };
      expect(drawElementSchema.parse(text)).toMatchObject(lengths);
    }
    const note = { ...element(), type: "stickynote", baseHeight: 1.5e9 };
    expect(drawElementSchema.parse(note).baseHeight).toBe(1.5e9);
    // And what is no length is still refused, on every one of them.
    for (const key of ["strokeWidth", "cornerRadius", "baseHeight"]) {
      for (const bad of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(drawElementSchema.safeParse({ ...element(), [key]: bad }).success, key).toBe(false);
      }
    }
    for (const key of ["fontSize", "baseFontSize"]) {
      for (const bad of [0, -4, Number.NaN, Number.POSITIVE_INFINITY]) {
        expect(drawElementSchema.safeParse({ ...element(), [key]: bad }).success, key).toBe(false);
      }
    }
  });

  it("strips unknown keys instead of failing, so a newer engine still writes", () => {
    const parsed = drawElementSchema.parse({ ...element(), somethingNew: "from a later engine" });
    expect(parsed).not.toHaveProperty("somethingNew");
    expect(parsed.id).toBe("el-1");
  });

  it("requires a version of at least 1", () => {
    expect(drawElementSchema.safeParse(element({ version: 0 })).success).toBe(false);
  });

  it("caps freehand point arrays", () => {
    const tooMany = Array.from(
      { length: MAX_POINTS_PER_ELEMENT + 1 },
      () => [0, 0] as [number, number],
    );
    expect(
      drawElementSchema.safeParse(element({ type: "freedraw", points: tooMany })).success,
    ).toBe(false);
  });
});

describe("an image's picture", () => {
  const PNG =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

  it("survives validation, so an image does not come back empty after a reload", () => {
    const parsed = drawElementSchema.parse(element({ type: "image", dataUrl: PNG }));
    expect(parsed.dataUrl).toBe(PNG);
  });

  it("is optional: an image still loading, or any other element, carries none", () => {
    expect(drawElementSchema.safeParse(element({ type: "image" })).success).toBe(true);
  });

  it("refuses anything that is not a base64 picture", () => {
    for (const dataUrl of [
      "javascript:alert(1)",
      "https://example.com/cat.png",
      "data:text/html;base64,PGgxPmhpPC9oMT4=",
      "data:image/png,<svg onload=alert(1)>",
      "data:image/png;base64,not base64!",
    ]) {
      expect(
        drawElementSchema.safeParse(element({ type: "image", dataUrl })).success,
        dataUrl,
      ).toBe(false);
    }
  });

  it("is bounded, so one element cannot fill a board's document", () => {
    const header = "data:image/png;base64,";
    const atLimit = header + "A".repeat(MAX_IMAGE_DATA_URL_LENGTH - header.length);
    expect(drawElementSchema.safeParse(element({ type: "image", dataUrl: atLimit })).success).toBe(
      true,
    );
    expect(
      drawElementSchema.safeParse(element({ type: "image", dataUrl: atLimit + "A" })).success,
    ).toBe(false);
  });
});

describe("the text model's fields", () => {
  /** A label as every board saved before these fields existed carries it. */
  const legacyLabel = element({
    type: "text",
    text: "hello\nworld",
    fontSize: 20,
    containerId: "el-box",
  });
  const TEXT_MODEL_KEYS = [
    "originalText",
    "fontFamily",
    "lineHeight",
    "wrap",
    "fontWeight",
    "letterSpacing",
    "squeeze",
  ];

  it("survives validation, so the source text and the font come back after a reload", () => {
    const parsed = drawElementSchema.parse({
      ...legacyLabel,
      originalText: "hello world",
      fontFamily: 5,
      lineHeight: 1.15,
      wrap: false,
      fontWeight: 700,
      letterSpacing: 0.04,
      squeeze: 0.9,
    });
    expect(parsed).toMatchObject({
      originalText: "hello world",
      fontFamily: 5,
      lineHeight: 1.15,
      wrap: false,
      fontWeight: 700,
      letterSpacing: 0.04,
      squeeze: 0.9,
    });
  });

  it("adds nothing to an element that carries none of them", () => {
    // A default here would stamp a choice nobody made onto every text passing through
    // the server, and re-lay-out every board saved before the fields existed.
    const parsed = drawElementSchema.parse(legacyLabel);
    for (const key of TEXT_MODEL_KEYS) expect(parsed, key).not.toHaveProperty(key);
    expect(parsed).toEqual(legacyLabel);
  });

  it("accepts each bound's edges", () => {
    for (const patch of [
      { fontFamily: 1 },
      { fontFamily: 64 },
      { lineHeight: 0.5 },
      { lineHeight: 4 },
      { originalText: "" },
      { originalText: "a".repeat(MAX_TEXT_LENGTH) },
      { wrap: true },
      { fontWeight: 100 },
      { fontWeight: 900 },
      { letterSpacing: -0.1 },
      { letterSpacing: 1 },
      { squeeze: 0.4 },
      { squeeze: 2 },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...legacyLabel, ...patch }).success,
        JSON.stringify(patch),
      ).toBe(true);
    }
  });

  it("refuses what is out of range or of the wrong kind", () => {
    for (const patch of [
      { fontFamily: 0 },
      { fontFamily: 65 },
      { fontFamily: 1.5 },
      { fontFamily: Number.NaN },
      { fontFamily: "5" },
      { lineHeight: 0.49 },
      { lineHeight: 4.01 },
      { lineHeight: Number.POSITIVE_INFINITY },
      { lineHeight: Number.NaN },
      { originalText: "a".repeat(MAX_TEXT_LENGTH + 1) },
      { originalText: null },
      { wrap: "false" },
      { fontWeight: 0 },
      { fontWeight: 450 },
      { fontWeight: 1000 },
      { fontWeight: "700" },
      { letterSpacing: -0.11 },
      { letterSpacing: 1.01 },
      { letterSpacing: Number.NaN },
      { squeeze: 0.39 },
      { squeeze: 2.01 },
      { squeeze: null },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...legacyLabel, ...patch }).success,
        JSON.stringify(patch),
      ).toBe(false);
    }
  });
});

describe("a sticky note's fields", () => {
  /** A note as the sticky tool draws it, and the label typed into it. */
  const note = element({
    id: "note",
    type: "stickynote",
    backgroundColor: "#ffdf6b",
    fillStyle: "solid",
    width: 250,
    height: 250,
  });
  const label = element({ id: "label", type: "text", text: "hi", containerId: "note" });
  const STICKY_KEYS = ["baseHeight", "created", "baseFontSize"];

  it("is an element type, so a note is not refused at the boundary", () => {
    expect(drawElementSchema.safeParse(note).success).toBe(true);
  });

  it("survives validation, so a note keeps its size, its date and its label's ceiling", () => {
    const parsed = drawElementSchema.parse({
      ...note,
      baseHeight: 250,
      created: 1_758_758_400_000,
    });
    expect(parsed).toMatchObject({ baseHeight: 250, created: 1_758_758_400_000 });
    expect(drawElementSchema.parse({ ...label, baseFontSize: 36 }).baseFontSize).toBe(36);
  });

  it("adds nothing to an element that carries none of them", () => {
    // A note drawn before these fields existed — or any other element — must come back
    // as it went in: a default would stamp a size or a date nobody chose. (Byte for byte is
    // the engine's to keep, `ci_sticky.rs`; zod orders keys by its schema.)
    for (const legacy of [note, label, element()]) {
      const parsed = drawElementSchema.parse(legacy);
      for (const key of STICKY_KEYS) expect(parsed, key).not.toHaveProperty(key);
      expect(parsed).toEqual(legacy);
    }
  });

  it("accepts a note whose date is unknown, as the oracle writes it", () => {
    expect(drawElementSchema.safeParse({ ...note, created: null }).success).toBe(true);
  });

  it("refuses what is out of range or of the wrong kind", () => {
    for (const patch of [
      { baseHeight: Number.NaN },
      { baseHeight: Number.POSITIVE_INFINITY },
      { baseHeight: -1 },
      { created: Number.NaN },
      { created: "2025-09-24" },
      { baseFontSize: 0 },
      { baseFontSize: -16 },
      { baseFontSize: Number.NaN },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...note, ...patch }).success,
        JSON.stringify(patch),
      ).toBe(false);
    }
  });
});

describe("a line's polygon flag", () => {
  const loop = element({
    type: "line",
    points: [
      [0, 0],
      [40, 0],
      [20, 40],
      [0, 0],
    ],
  });

  it("accepts a closed line", () => {
    const parsed = drawElementSchema.parse({ ...loop, polygon: true });
    expect(parsed.polygon).toBe(true);
  });

  it("adds nothing to a line that carries none: absent must read as false, the open polyline it always was", () => {
    const parsed = drawElementSchema.parse(loop);
    expect(parsed).not.toHaveProperty("polygon");
    expect(parsed).toEqual(loop);
  });

  it("refuses a non-boolean value", () => {
    expect(drawElementSchema.safeParse({ ...loop, polygon: "true" }).success).toBe(false);
    expect(drawElementSchema.safeParse({ ...loop, polygon: 1 }).success).toBe(false);
  });
});

describe("a frame's step on the presentation path", () => {
  const frame = element({ type: "frame", name: "Intro" });

  it("accepts a whole step from 0", () => {
    expect(drawElementSchema.parse({ ...frame, pathStep: 0 }).pathStep).toBe(0);
    expect(drawElementSchema.parse({ ...frame, pathStep: 9 }).pathStep).toBe(9);
  });

  it("adds nothing to a frame nobody placed", () => {
    const parsed = drawElementSchema.parse(frame);
    expect(parsed).not.toHaveProperty("pathStep");
    expect(parsed).toEqual(frame);
  });

  it("refuses a negative, fractional or non-numeric step", () => {
    for (const pathStep of [-1, 1.5, "1", null]) {
      expect(drawElementSchema.safeParse({ ...frame, pathStep }).success, String(pathStep)).toBe(
        false,
      );
    }
  });
});

describe("playback: an element's entrance and a frame's timing as a scene", () => {
  const shape = element({ type: "rectangle" });
  const frame = element({ type: "frame", name: "Intro" });

  it("carries an entrance through, whole or in part", () => {
    const whole = { kind: "fade", speed: "slow", with: true };
    expect(drawElementSchema.parse({ ...shape, enter: whole }).enter).toEqual(whole);
    expect(drawElementSchema.parse({ ...shape, enter: { kind: "pop" } }).enter).toEqual({
      kind: "pop",
    });
    for (const kind of ["draw", "fade", "pop", "none"]) {
      expect(drawElementSchema.safeParse({ ...shape, enter: { kind } }).success, kind).toBe(true);
    }
  });

  it("carries a scene's hold and transition through", () => {
    const timing = { hold: 2500, transition: "cut" };
    expect(drawElementSchema.parse({ ...frame, scene: timing }).scene).toEqual(timing);
    expect(drawElementSchema.parse({ ...frame, scene: { hold: 0 } }).scene).toEqual({ hold: 0 });
  });

  it("carries a flipbook cel's own fields through", () => {
    const cel = { hold: 125, transition: "cut", instant: true, after: "frame-1" };
    expect(drawElementSchema.parse({ ...frame, scene: cel }).scene).toEqual(cel);
    for (const scene of [{ instant: "yes" }, { after: "" }, { after: 7 }]) {
      expect(drawElementSchema.safeParse({ ...frame, scene }).success, JSON.stringify(scene)).toBe(
        false,
      );
    }
  });

  it("carries a scene's voice through: the small part on its scene, the sound beside it", () => {
    const voice = { id: "take-1", ms: 4200, env: "AAECAwQ=", gain: 250, from: 100, to: 4000 };
    const sound = "data:audio/webm;base64,GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibQ==";
    const narrated = drawElementSchema.parse({ ...frame, scene: { voice }, sound });
    expect(narrated.scene).toEqual({ voice });
    expect(narrated.sound).toBe(sound);
    // The least a voice says: which take, and how long.
    expect(
      drawElementSchema.parse({ ...frame, scene: { voice: { id: "t", ms: 1 } } }).scene,
    ).toEqual({ voice: { id: "t", ms: 1 } });
    // A frame nobody narrated says nothing of one, as before.
    expect("sound" in drawElementSchema.parse(frame)).toBe(false);

    for (const bad of [
      { id: "", ms: 10 },
      { id: "x".repeat(65), ms: 10 },
      { ms: 10 },
      { id: "t" },
      { id: "t", ms: 0 },
      { id: "t", ms: 600_001 },
      { id: "t", ms: 10.5 },
      { id: "t", ms: 10, env: "not base64!" },
      { id: "t", ms: 10, env: "A".repeat(40_001) },
      { id: "t", ms: 10, gain: 9 },
      { id: "t", ms: 10, gain: 801 },
      { id: "t", ms: 10, from: -1 },
      { id: "t", ms: 10, to: 600_001 },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...frame, scene: { voice: bad } }).success,
        JSON.stringify(bad).slice(0, 60),
      ).toBe(false);
    }
  });

  it("takes a sound that is a base64 data:audio URL and nothing else", () => {
    for (const sound of [
      "data:audio/webm;base64,AAAA",
      "data:audio/mp4;base64,AAAA",
      "data:audio/mpeg;base64,AA==",
      "data:audio/x-m4a;base64,",
    ]) {
      expect(drawElementSchema.safeParse({ ...frame, sound }).success, sound).toBe(true);
    }
    for (const sound of [
      "https://example.com/voice.webm",
      "javascript:alert(1)",
      "data:image/png;base64,AAAA",
      "data:audio/webm,AAAA",
      "data:audio/webm;codecs=opus;base64,AAAA",
      "data:audio/webm;base64,AA===",
      "data:audio/webm;base64,not base64",
      7,
    ]) {
      expect(drawElementSchema.safeParse({ ...frame, sound }).success, String(sound)).toBe(false);
    }
    const over = `data:audio/webm;base64,${"A".repeat(MAX_SOUND_DATA_URL_LENGTH)}`;
    expect(drawElementSchema.safeParse({ ...frame, sound: over }).success).toBe(false);
  });

  it("carries a scripted scene's sentence and its length from its words through", () => {
    const scripted = { note: "Comment fait-on une carte de géographie ?", target: 2400 };
    expect(drawElementSchema.parse({ ...frame, scene: scripted }).scene).toEqual(scripted);
    const held = { ...scripted, hold: 3000, transition: "cut" };
    expect(drawElementSchema.parse({ ...frame, scene: held }).scene).toEqual(held);
    expect(drawElementSchema.parse({ ...frame, scene: { target: 0 } }).scene).toEqual({
      target: 0,
    });
    const tooLong = "x".repeat(10_001);
    for (const scene of [
      { note: "" },
      { note: 7 },
      { note: tooLong },
      { target: -1 },
      { target: 2400.5 },
      { target: 600_001 },
      { target: "2400" },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...frame, scene }).success,
        JSON.stringify(scene).slice(0, 40),
      ).toBe(false);
    }
  });

  it("adds neither to an element nobody animated", () => {
    const parsed = drawElementSchema.parse(shape);
    expect(parsed).not.toHaveProperty("enter");
    expect(parsed).not.toHaveProperty("scene");
    expect(parsed).toEqual(shape);
  });

  it("refuses a kind, a speed or a transition it does not know, and a hold out of range", () => {
    const bad = [
      { enter: { kind: "spin" } },
      { enter: { speed: "warp" } },
      { enter: { with: "yes" } },
      { enter: "fade" },
      { scene: { transition: "wipe" } },
      { scene: { hold: -1 } },
      { scene: { hold: 1.5 } },
      { scene: { hold: 600_001 } },
    ];
    for (const fields of bad) {
      expect(
        drawElementSchema.safeParse({ ...frame, ...fields }).success,
        JSON.stringify(fields),
      ).toBe(false);
    }
  });
});

describe("the entrances that move a thing into its place", () => {
  const shape = element({ type: "rectangle" });

  it("accepts build, drop, slide and grow, and carries each through", () => {
    for (const kind of ["build", "drop", "slide", "grow"]) {
      const parsed = drawElementSchema.safeParse({ ...shape, enter: { kind, speed: "fast" } });
      expect(parsed.success, kind).toBe(true);
      if (parsed.success) expect(parsed.data.enter, kind).toEqual({ kind, speed: "fast" });
    }
  });

  it("lists them after the four it had, so the list is the engine's", () => {
    expect([...contract.ENTER_KINDS]).toEqual([
      "draw",
      "fade",
      "pop",
      "none",
      "build",
      "drop",
      "slide",
      "grow",
      "scratch",
      "cut",
      "pieces",
      "wipe",
    ]);
  });

  it("accepts scratch, the entrance that uncovers a thing, and carries it through", () => {
    // Whole from the first moment and covered, then scratched out: it draws nothing and
    // moves nothing, so it is the last word of the list and not one of the four above.
    for (const enter of [{ kind: "scratch" }, { kind: "scratch", speed: "slow", with: true }]) {
      const parsed = drawElementSchema.safeParse({ ...shape, enter });
      expect(parsed.success, JSON.stringify(enter)).toBe(true);
      if (parsed.success) expect(parsed.data.enter).toEqual(enter);
    }
    expect(contract.ENTER_KINDS).toContain("scratch");
    for (const kind of ["Scratch", "scratched", "scribble"]) {
      expect(drawElementSchema.safeParse({ ...shape, enter: { kind } }).success, kind).toBe(false);
    }
  });

  it("still refuses a way of arriving it does not know", () => {
    // A motion's word is not an entrance's: `spin` is how a thing keeps moving.
    for (const kind of ["spin", "rise", "Build", ""]) {
      expect(drawElementSchema.safeParse({ ...shape, enter: { kind } }).success, kind).toBe(false);
    }
  });
});

describe("a picture drawn in along its own lines", () => {
  const image = element({ type: "image" });
  // As the engine packs one — a line across a picture's top and one down its right
  // (`e2e/pictures.ts` › `TWO_LINES_PLAN`). Opaque here, as it is to everything but the
  // engine: a generation, a colon, base64.
  const PLAN = "p1:AAAAQAACAAEAAADlAAIAmhkzM5mZMzMBAAAATAECAGbmmhlm5mbm";

  it("carries a picture's plan through, and refuses what is not one", () => {
    const parsed = drawElementSchema.parse({ ...image, drawPlan: PLAN });
    expect(parsed.drawPlan).toBe(PLAN);
    for (const drawPlan of [
      "",
      "p1:",
      "p1:not base64!",
      "p2:AAAA",
      "javascript:alert(1)",
      `p1:${"A".repeat(contract.MAX_DRAW_PLAN_LENGTH)}`,
      7,
      null,
      {},
    ]) {
      expect(
        drawElementSchema.safeParse({ ...image, drawPlan }).success,
        JSON.stringify(drawPlan).slice(0, 40),
      ).toBe(false);
    }
    // As long as the engine ever makes one.
    const longest = `p1:${"A".repeat(contract.MAX_DRAW_PLAN_LENGTH - 3)}`;
    expect(drawElementSchema.safeParse({ ...image, drawPlan: longest }).success).toBe(true);
  });

  it("is never added to a picture that has none", () => {
    expect(drawElementSchema.parse(image)).not.toHaveProperty("drawPlan");
  });

  it("carries the order a picture is drawn in, and refuses one it does not know", () => {
    expect([...contract.DRAW_ORDERS]).toEqual(["plan", "across", "down", "inward"]);
    for (const order of contract.DRAW_ORDERS) {
      expect(drawElementSchema.parse({ ...image, enter: { order } }).enter, order).toEqual({
        order,
      });
    }
    for (const order of ["left", "Across", "", 2, null]) {
      expect(
        drawElementSchema.safeParse({ ...image, enter: { order } }).success,
        String(order),
      ).toBe(false);
    }
  });
});

describe("a cut-out film: cut in, in pieces, uncovered, on a beat, and gone again", () => {
  const shape = element({ type: "rectangle" });
  const frame = element({ type: "frame", name: "Title" });

  it("accepts cut, pieces and wipe, and carries each through", () => {
    for (const kind of ["cut", "pieces", "wipe"]) {
      const parsed = drawElementSchema.safeParse({ ...shape, enter: { kind, speed: "slow" } });
      expect(parsed.success, kind).toBe(true);
      if (parsed.success) expect(parsed.data.enter, kind).toEqual({ kind, speed: "slow" });
    }
    for (const kind of ["Cut", "piece", "uncover", "wiped"]) {
      expect(drawElementSchema.safeParse({ ...shape, enter: { kind } }).success, kind).toBe(false);
    }
  });

  it("carries the side an uncover comes from, and refuses one it does not know", () => {
    expect([...contract.WIPE_FROMS]).toEqual(["left", "right", "top", "bottom", "round"]);
    for (const from of contract.WIPE_FROMS) {
      const enter = { kind: "wipe", from };
      expect(drawElementSchema.parse({ ...shape, enter }).enter, from).toEqual(enter);
    }
    // By itself too: a thing that enters as its scene says, and says only from where.
    expect(drawElementSchema.parse({ ...shape, enter: { from: "top" } }).enter).toEqual({
      from: "top",
    });
    for (const from of ["middle", "Left", "", 3, null]) {
      expect(
        drawElementSchema.safeParse({ ...shape, enter: { kind: "wipe", from } }).success,
        String(from),
      ).toBe(false);
    }
  });

  it("carries a scene's rhythm and what everything in it enters as", () => {
    const staged = { step: 2, enter: "pieces" };
    expect(drawElementSchema.parse({ ...frame, scene: staged }).scene).toEqual(staged);
    const all = { hold: 800, transition: "cut", step: contract.MAX_SCENE_STEP, enter: "cut" };
    expect(drawElementSchema.parse({ ...frame, scene: all }).scene).toEqual(all);
    for (const enter of contract.ENTER_KINDS) {
      expect(drawElementSchema.safeParse({ ...frame, scene: { enter } }).success, enter).toBe(true);
    }
  });

  it("keeps what the film is made with, and refuses a rate or a paper that is none", () => {
    const film = { rate: 25, paper: "#fffce8" };
    expect(drawElementSchema.parse({ ...frame, scene: film }).scene).toEqual(film);
    for (const rate of contract.FILM_RATES) {
      const parsed = drawElementSchema.parse({ ...frame, scene: { rate } });
      expect(parsed.scene).toEqual({ rate });
    }
    for (const bad of [{ rate: 0 }, { rate: 29.97 }, { paper: "red" }, { paper: "url(x)" }]) {
      const parsed = drawElementSchema.safeParse({ ...frame, scene: bad });
      expect(parsed.success, JSON.stringify(bad)).toBe(false);
    }
  });

  it("carries what a film is seen drawn with, and refuses a hand it does not know", () => {
    expect([...contract.DRAWS_WITH]).toEqual(["pen", "right", "left"]);
    for (const pen of contract.DRAWS_WITH) {
      expect(drawElementSchema.parse({ ...frame, scene: { pen } }).scene).toEqual({ pen });
    }
    expect(drawElementSchema.parse({ ...frame, scene: { hold: 1 } }).scene).toEqual({ hold: 1 });
    for (const pen of ["Right", "nothing", "", null, true, { hand: "right" }]) {
      expect(
        drawElementSchema.safeParse({ ...frame, scene: { pen } }).success,
        JSON.stringify(pen),
      ).toBe(false);
    }
  });

  it("refuses a step that is not a count of pictures, and an entrance it does not know", () => {
    const bad = [
      { step: 0 },
      { step: -1 },
      { step: 1.5 },
      { step: contract.MAX_SCENE_STEP + 1 },
      { step: "2" },
      { enter: "spin" },
      { enter: { kind: "cut" } },
    ];
    for (const scene of bad) {
      expect(drawElementSchema.safeParse({ ...frame, scene }).success, JSON.stringify(scene)).toBe(
        false,
      );
    }
  });

  it("carries a thing's leaving through, with how long it stays or without", () => {
    expect([...contract.LEAVE_KINDS]).toEqual(["cut"]);
    for (const leave of [
      { kind: "cut", stay: 120 },
      { kind: "cut", stay: 0 },
      { kind: "cut", stay: contract.MAX_STAY_MS },
      { kind: "cut" },
    ]) {
      const parsed = drawElementSchema.safeParse({ ...shape, leave });
      expect(parsed.success, JSON.stringify(leave)).toBe(true);
      if (parsed.success) expect(parsed.data.leave).toEqual(leave);
    }
  });

  it("refuses a leaving with no kind, one it does not know, and a stay that is not a time", () => {
    const bad = [
      { stay: 120 },
      { kind: "fade" },
      { kind: "cut", stay: -1 },
      { kind: "cut", stay: 1.5 },
      { kind: "cut", stay: contract.MAX_STAY_MS + 1 },
      { kind: "cut", stay: "soon" },
      "cut",
    ];
    for (const leave of bad) {
      expect(drawElementSchema.safeParse({ ...shape, leave }).success, JSON.stringify(leave)).toBe(
        false,
      );
    }
  });

  it("adds none of it to an element that has none", () => {
    const parsed = drawElementSchema.parse({ ...shape, enter: { kind: "cut" } });
    expect(parsed).not.toHaveProperty("leave");
    expect(parsed.enter).toEqual({ kind: "cut" });
    const timed = drawElementSchema.parse({ ...frame, scene: { hold: 500 } });
    expect(timed.scene).toEqual({ hold: 500 });
  });
});

describe("motion: what has arrived can keep moving", () => {
  const shape = element({ type: "freedraw", points: [[0, 0] as [number, number], [40, 10]] });
  const KINDS = [
    "sway",
    "bob",
    "drift",
    "wave",
    "swing",
    "flap",
    "dance",
    "spin",
    "pulse",
    "boil",
    "talk",
    "blink",
  ];
  const AMOUNTS = ["small", "normal", "big"];

  it("exports its lists beside the entrance's, in the design's order", () => {
    expect(contract.MOTION_KINDS, "MOTION_KINDS").toEqual(KINDS);
    expect(contract.MOTION_AMOUNTS, "MOTION_AMOUNTS").toEqual(AMOUNTS);
    expect(contract.MAX_MOTIONS, "MAX_MOTIONS").toBe(3);
  });

  it("carries one motion through, whole or as its kind alone", () => {
    // Stripped, as an unknown key is, a saved board would come back still.
    const whole = [{ kind: "flap", speed: "fast", amount: "big", together: true }];
    expect(drawElementSchema.parse({ ...shape, motion: whole }).motion).toEqual(whole);
    const bare = [{ kind: "bob" }];
    expect(drawElementSchema.parse({ ...shape, motion: bare }).motion).toEqual(bare);
  });

  it("carries three motions through in the order they were written", () => {
    // The order is the order they are applied in: it is part of what is stored.
    const three = [
      { kind: "flap", amount: "small" },
      { kind: "bob", together: true },
      { kind: "drift", speed: "slow", together: false },
    ];
    expect(drawElementSchema.parse({ ...shape, motion: three }).motion).toEqual(three);
  });

  it("accepts every kind", () => {
    for (const kind of KINDS) {
      const parsed = drawElementSchema.safeParse({ ...shape, motion: [{ kind }] });
      expect(parsed.success, kind).toBe(true);
      if (parsed.success) expect(parsed.data.motion, kind).toEqual([{ kind }]);
    }
  });

  it("accepts every amount and every speed", () => {
    for (const amount of AMOUNTS) {
      const motion = [{ kind: "sway", amount }];
      expect(drawElementSchema.parse({ ...shape, motion }).motion, amount).toEqual(motion);
    }
    for (const speed of ["slow", "normal", "fast"]) {
      const motion = [{ kind: "sway", speed }];
      expect(drawElementSchema.parse({ ...shape, motion }).motion, speed).toEqual(motion);
    }
  });

  it("accepts together as either boolean", () => {
    for (const together of [true, false]) {
      const motion = [{ kind: "dance", together }];
      expect(drawElementSchema.parse({ ...shape, motion }).motion, String(together)).toEqual(
        motion,
      );
    }
  });

  it("refuses a kind, a speed or an amount it does not know, and a motion with no kind", () => {
    for (const motion of [
      [{ kind: "wobble" }],
      // An entrance's word is not a motion's.
      [{ kind: "fade" }],
      [{ kind: "Sway" }],
      [{ kind: 3 }],
      [{}],
      [{ speed: "fast" }],
      [{ kind: "bob", speed: "warp" }],
      [{ kind: "bob", amount: "huge" }],
      [{ kind: "bob", amount: 2 }],
      // One bad motion refuses the list, wherever it is in it.
      [{ kind: "bob" }, { kind: "wobble" }],
    ]) {
      expect(
        drawElementSchema.safeParse({ ...shape, motion }).success,
        JSON.stringify(motion),
      ).toBe(false);
    }
  });

  it("refuses four motions", () => {
    const four = [{ kind: "sway" }, { kind: "bob" }, { kind: "drift" }, { kind: "pulse" }];
    expect(drawElementSchema.safeParse({ ...shape, motion: four }).success).toBe(false);
    // And three of the same four are fine: it is the count that is refused.
    expect(drawElementSchema.safeParse({ ...shape, motion: four.slice(0, 3) }).success).toBe(true);
  });

  it("refuses what is not a list", () => {
    for (const motion of [{ kind: "bob" }, "bob", true, 1, null, ["bob"], [null], [["bob"]]]) {
      expect(
        drawElementSchema.safeParse({ ...shape, motion }).success,
        JSON.stringify(motion),
      ).toBe(false);
    }
  });

  it("carries an offset through: a share of the motion's cycle, from 0 to 1", () => {
    // Stripped, two legs told to step would swing together after a reload.
    for (const offset of [0, 0.25, 0.5, 1]) {
      const motion = [{ kind: "swing", offset }];
      const parsed = drawElementSchema.safeParse({ ...shape, motion });
      expect(parsed.success, String(offset)).toBe(true);
      if (parsed.success) expect(parsed.data.motion, String(offset)).toEqual(motion);
    }
    const whole = [{ kind: "blink", speed: "slow", amount: "big", together: true, offset: 0.5 }];
    expect(drawElementSchema.parse({ ...shape, motion: whole }).motion).toEqual(whole);
  });

  it("refuses an offset that is not a share of a cycle", () => {
    for (const offset of [
      -0.01,
      1.01,
      2,
      "0.5",
      true,
      null,
      Number.NaN,
      Number.POSITIVE_INFINITY,
    ]) {
      expect(
        drawElementSchema.safeParse({ ...shape, motion: [{ kind: "swing", offset }] }).success,
        String(offset),
      ).toBe(false);
    }
  });

  it("refuses a together that is not a boolean", () => {
    for (const together of ["true", 1, 0, null, "yes"]) {
      expect(
        drawElementSchema.safeParse({ ...shape, motion: [{ kind: "bob", together }] }).success,
        JSON.stringify(together),
      ).toBe(false);
    }
  });

  it("carries stiff and going through: a limb that does not bend, a step only while going", () => {
    // Stripped, a thigh would bend like rope and step for ever after a reload.
    const walk = [{ kind: "swing", offset: 0.5, stiff: true, going: true }];
    expect(drawElementSchema.parse({ ...shape, motion: walk }).motion).toEqual(walk);
    // Each by itself, and a "no" as it was written: the engine hands back what it read.
    for (const said of [true, false]) {
      for (const motion of [[{ kind: "flap", stiff: said }], [{ kind: "bob", going: said }]]) {
        const parsed = drawElementSchema.safeParse({ ...shape, motion });
        expect(parsed.success, JSON.stringify(motion)).toBe(true);
        if (parsed.success) expect(parsed.data.motion).toEqual(motion);
      }
    }
  });

  it("refuses a stiff or a going that is not a yes or a no", () => {
    for (const said of ["true", 1, 0, null, "yes", {}]) {
      for (const field of ["stiff", "going"]) {
        const motion = [{ kind: "swing", [field]: said }];
        expect(
          drawElementSchema.safeParse({ ...shape, motion }).success,
          `${field}: ${JSON.stringify(said)}`,
        ).toBe(false);
      }
    }
  });

  it("adds nothing to an element nobody set moving", () => {
    // A default here would write a list onto every element passing through the server,
    // and a board saved before motion existed would no longer read as it did.
    for (const still of [shape, element(), element({ type: "frame", name: "Intro" })]) {
      const parsed = drawElementSchema.parse(still);
      expect(parsed).not.toHaveProperty("motion");
      expect(Object.keys(parsed)).not.toContain("motion");
      expect(parsed).toEqual(still);
    }
  });

  it("adds no default to a motion either: only what was written is stored", () => {
    const parsed = drawElementSchema.parse({ ...shape, motion: [{ kind: "wave" }] });
    expect(Object.keys(parsed.motion?.[0] ?? {})).toEqual(["kind"]);
    // An offset least of all: a motion nobody put on another beat carries none.
    for (const kind of ["talk", "blink", "swing"]) {
      const one = drawElementSchema.parse({ ...shape, motion: [{ kind }] });
      expect(one.motion?.[0], kind).not.toHaveProperty("offset");
      expect(one.motion?.[0], kind).not.toHaveProperty("stiff");
      expect(one.motion?.[0], kind).not.toHaveProperty("going");
    }
  });
});

describe("an elbow arrow's fields", () => {
  const routed = element({
    type: "arrow",
    points: [
      [0, 0],
      [60, 0],
      [60, 80],
      [120, 80],
    ],
  });
  const kept = { index: 2, start: [60, 0], end: [60, 80] };

  it("keeps the route's type, its kept segments and its special ends", () => {
    const parsed = drawElementSchema.parse({
      ...routed,
      elbowed: true,
      fixedSegments: [kept],
      startIsSpecial: false,
      endIsSpecial: null,
    });
    expect(parsed.elbowed).toBe(true);
    expect(parsed.fixedSegments).toEqual([kept]);
    expect(parsed.startIsSpecial).toBe(false);
    expect(parsed.endIsSpecial).toBeNull();
  });

  it("takes the oracle's null and its fresh empty list", () => {
    expect(drawElementSchema.parse({ ...routed, fixedSegments: null }).fixedSegments).toBeNull();
    expect(drawElementSchema.parse({ ...routed, fixedSegments: [] }).fixedSegments).toEqual([]);
  });

  it("adds nothing to an arrow saved before them: it stays sharp or curved", () => {
    const parsed = drawElementSchema.parse(routed);
    for (const key of ["elbowed", "fixedSegments", "startIsSpecial", "endIsSpecial"]) {
      expect(parsed).not.toHaveProperty(key);
    }
    expect(parsed).toEqual(routed);
  });

  it("refuses a malformed segment", () => {
    for (const segment of [
      { ...kept, index: 0 },
      { ...kept, index: 1.5 },
      { ...kept, start: [Number.NaN, 0] },
      { index: 2, start: [60, 0] },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...routed, elbowed: true, fixedSegments: [segment] }).success,
        JSON.stringify(segment),
      ).toBe(false);
    }
    expect(drawElementSchema.safeParse({ ...routed, elbowed: "yes" }).success).toBe(false);
  });
});

describe("an arrow's arrowheads", () => {
  const arrow = element({
    type: "arrow",
    points: [
      [0, 0],
      [100, 0],
    ],
  });

  it("accepts every modern value, including the cardinality/crow's-foot markers", () => {
    for (const arrowhead of [
      "none",
      "arrow",
      "triangle",
      "triangle_outline",
      "circle",
      "circle_outline",
      "diamond",
      "diamond_outline",
      "bar",
      "cardinality_one",
      "cardinality_many",
      "cardinality_one_or_many",
      "cardinality_exactly_one",
      "cardinality_zero_or_one",
      "cardinality_zero_or_many",
    ] as const) {
      expect(
        drawElementSchema.safeParse({
          ...arrow,
          startArrowhead: arrowhead,
          endArrowhead: arrowhead,
        }).success,
        arrowhead,
      ).toBe(true);
    }
  });

  it("still accepts a board saved with a legacy spelling, so it keeps loading unchanged", () => {
    // The engine's own deserializer normalizes these on the way in (dot -> circle,
    // crowfoot_one -> cardinality_one, crowfoot_many -> cardinality_many,
    // crowfoot_one_or_many -> cardinality_one_or_many); the boundary's job is only to not
    // refuse them.
    for (const legacy of [
      "dot",
      "crowfoot_one",
      "crowfoot_many",
      "crowfoot_one_or_many",
    ] as const) {
      const parsed = drawElementSchema.safeParse({ ...arrow, endArrowhead: legacy });
      expect(parsed.success, legacy).toBe(true);
      if (parsed.success) expect(parsed.data.endArrowhead).toBe(legacy);
    }
  });

  it("refuses an arrowhead that is neither a modern nor a legacy spelling", () => {
    expect(drawElementSchema.safeParse({ ...arrow, endArrowhead: "hologram" }).success).toBe(false);
  });

  it("adds nothing to an arrow that carries neither: absent must read as the engine's own default", () => {
    const parsed = drawElementSchema.parse(arrow);
    expect(parsed).not.toHaveProperty("startArrowhead");
    expect(parsed).not.toHaveProperty("endArrowhead");
    expect(parsed).toEqual(arrow);
  });
});

describe("a figure's fields", () => {
  const triangle = element({ id: "fig", type: "figure", figure: { kind: "polygon", sides: 3 } });

  it("is an element type, so a figure is not refused at the boundary", () => {
    expect(drawElementSchema.safeParse(triangle).success).toBe(true);
  });

  it("accepts every kind, with sides/ratio absent", () => {
    for (const kind of [
      "polygon",
      "star",
      "parallelogram",
      "trapezoid",
      "cylinder",
      "document",
    ] as const) {
      expect(
        drawElementSchema.safeParse(element({ type: "figure", figure: { kind } })).success,
        kind,
      ).toBe(true);
    }
  });

  it("adds nothing to an element that carries none: absent falls back to the kind's own default", () => {
    const parsed = drawElementSchema.parse(element());
    expect(parsed).not.toHaveProperty("figure");
    expect(parsed).toEqual(element());
  });

  it("accepts each bound's edges", () => {
    for (const figure of [
      { kind: "polygon", sides: 3 },
      { kind: "polygon", sides: 12 },
      { kind: "cylinder", ratio: 0.05 },
      { kind: "cylinder", ratio: 0.95 },
    ] as const) {
      expect(
        drawElementSchema.safeParse({ ...triangle, figure }).success,
        JSON.stringify(figure),
      ).toBe(true);
    }
  });

  it("refuses what is out of range or of the wrong kind", () => {
    for (const figure of [
      { kind: "hologram" },
      { kind: "polygon", sides: 2 },
      { kind: "polygon", sides: 13 },
      { kind: "polygon", sides: 3.5 },
      { kind: "cylinder", ratio: 0.04 },
      { kind: "cylinder", ratio: 0.96 },
      { kind: "cylinder", ratio: Number.NaN },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...triangle, figure }).success,
        JSON.stringify(figure),
      ).toBe(false);
    }
  });
});

describe("osidrawFileSchema", () => {
  it("accepts the envelope the engine emits", () => {
    const parsed = osidrawFileSchema.safeParse({
      type: "osidraw",
      version: 1,
      elements: [element()],
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects a future envelope version rather than guessing", () => {
    expect(osidrawFileSchema.safeParse({ type: "osidraw", version: 2, elements: [] }).success).toBe(
      false,
    );
  });

  it("rejects a foreign document type", () => {
    expect(
      osidrawFileSchema.safeParse({ type: "excalidraw", version: 1, elements: [] }).success,
    ).toBe(false);
  });
});

describe("patchElementsSchema", () => {
  it("accepts elements without an order", () => {
    expect(patchElementsSchema.safeParse({ elements: [element()] }).success).toBe(true);
  });

  it("accepts an explicit z-order", () => {
    const parsed = patchElementsSchema.safeParse({ elements: [element()], order: ["el-1"] });
    expect(parsed.success).toBe(true);
  });
});

describe("the piece a thing is in, and the pause before it", () => {
  it("carries both through, with and without the rest of an entrance", () => {
    // Stripped, every piece of a scene is gone after a reload and its pauses with them
    // (`docs/reference/pieces.md`).
    for (const enter of [
      { at: 2.250131 },
      { at: 3.000001, wait: 1000 },
      { kind: "cut", at: -4, wait: contract.MAX_WAIT_MS },
      { wait: 0 },
    ]) {
      expect(drawElementSchema.parse({ ...element(), enter }).enter).toEqual(enter);
    }
    expect(drawElementSchema.parse({ ...element(), enter: { kind: "pop" } }).enter).toEqual({
      kind: "pop",
    });
  });

  it("refuses a key that is no number and a pause out of range", () => {
    for (const enter of [
      { at: "2" },
      { at: Number.NaN },
      { at: Number.POSITIVE_INFINITY },
      { wait: -1 },
      { wait: 10.5 },
      { wait: contract.MAX_WAIT_MS + 1 },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...element(), enter }).success,
        JSON.stringify(enter),
      ).toBe(false);
    }
  });
});

describe("a tracing picture", () => {
  it("keeps what makes a picture a tracing picture, and adds nothing to one that is not", () => {
    // Stripped, what comes back from a save is an ordinary picture: it plays, it is in every
    // export, and it is in her video (`docs/reference/tracing.md`).
    const image = element({ type: "image", locked: true, opacity: 30 });
    const parsed = drawElementSchema.safeParse({ ...image, underlay: true });
    expect(parsed.success).toBe(true);
    expect(parsed.data?.underlay).toBe(true);
    expect(drawElementSchema.parse(image)).not.toHaveProperty("underlay");
    expect(drawElementSchema.safeParse({ ...image, underlay: "yes" }).success).toBe(false);
  });
});

describe("a stroke carries its own width: how hard the pen pressed at each point", () => {
  const stroke = element({
    type: "freedraw",
    points: [
      [0, 0],
      [40, 10],
      [80, 0],
    ],
  });

  it("carries a stroke's pressures through, as they were written", () => {
    // Excalidraw's `pressures` (`packages/element/src/types.ts@1118751f:434`). Stripped,
    // a pen's line would come back from the server as a mouse's: one width worked out
    // from the speed of the hand, and every marker line tapered to a point.
    for (const pressures of [
      [0.2, 0.5, 1],
      [0, 0, 0],
      [1, 1, 1],
      [0.123, 0.5, 0.999],
    ]) {
      const parsed = drawElementSchema.safeParse({ ...stroke, pressures });
      expect(parsed.success, JSON.stringify(pressures)).toBe(true);
      if (parsed.success) expect(parsed.data.pressures).toEqual(pressures);
    }
  });

  it("carries whether a stroke is one width or varies, and nothing else of the option", () => {
    // Excalidraw's `strokeOptions` (`packages/element/src/types.ts@1118751f:425-436`).
    // Stripped, an even line would come back from a reload thinned by the hand's speed.
    for (const variability of ["constant", "variable"]) {
      const parsed = drawElementSchema.parse({ ...stroke, strokeOptions: { variability } });
      expect(parsed.strokeOptions).toEqual({ variability });
    }
    const theirs = { variability: "constant", streamline: 0.5 };
    expect(drawElementSchema.parse({ ...stroke, strokeOptions: theirs }).strokeOptions).toEqual({
      variability: "constant",
    });
    // Absent is a stroke drawn as it always was, and stays absent.
    expect("strokeOptions" in drawElementSchema.parse(stroke)).toBe(false);
    for (const strokeOptions of [{}, { variability: "wavy" }, "constant", null]) {
      expect(drawElementSchema.safeParse({ ...stroke, strokeOptions }).success).toBe(false);
    }
  });

  it("takes the oracle's empty list, and its simulatePressure either way", () => {
    // What Excalidraw writes for a stroke whose width is worked out:
    // `pressures: [], simulatePressure: true` (`App.tsx@1118751f:9926-9939`).
    const simulated = drawElementSchema.parse({
      ...stroke,
      pressures: [],
      simulatePressure: true,
    });
    expect(simulated.pressures).toEqual([]);
    expect(simulated.simulatePressure).toBe(true);
    const read = drawElementSchema.parse({ ...stroke, simulatePressure: false });
    expect(read.simulatePressure).toBe(false);
  });

  it("adds neither to a stroke that has none", () => {
    // Every stroke a mouse draws, and every stroke saved before this existed: it must
    // come back byte for byte.
    const parsed = drawElementSchema.parse(stroke);
    expect("pressures" in parsed, "pressures").toBe(false);
    expect("simulatePressure" in parsed, "simulatePressure").toBe(false);
    expect(parsed).toEqual(stroke);
  });

  it("refuses a pressure no pen could give", () => {
    // From 0 to 1 is all a pointer reports. The engine never writes another, and reads
    // one from elsewhere as the nearest it can — but a document that says 7 is a
    // document that means something else by the word.
    for (const pressures of [
      [0.2, 1.01, 0.5],
      [-0.1, 0.5, 0.5],
      [0.5, "1", 0.5],
      [0.5, null, 0.5],
      [Number.NaN, 0.5, 0.5],
      [Number.POSITIVE_INFINITY, 0.5, 0.5],
      [[0.5], [0.5], [0.5]],
      "hard",
      0.5,
      null,
      { 0: 0.5 },
    ]) {
      expect(
        drawElementSchema.safeParse({ ...stroke, pressures }).success,
        JSON.stringify(pressures),
      ).toBe(false);
    }
    for (const simulatePressure of ["yes", 1, 0, null]) {
      expect(
        drawElementSchema.safeParse({ ...stroke, simulatePressure }).success,
        JSON.stringify(simulatePressure),
      ).toBe(false);
    }
  });

  it("bounds the list as it bounds the points it is for", () => {
    const most = new Array<number>(MAX_POINTS_PER_ELEMENT).fill(0.5);
    expect(drawElementSchema.safeParse({ ...stroke, pressures: most }).success).toBe(true);
    expect(drawElementSchema.safeParse({ ...stroke, pressures: [...most, 0.5] }).success).toBe(
      false,
    );
  });

  it("does not judge how many there are against the points", () => {
    // One for each point is what the engine reads; a list of any other length it reads
    // as none and drops at the door (`scene/element.rs` › `normalize_pressures`). Refused
    // here, a board that had one could never be saved again.
    expect(drawElementSchema.safeParse({ ...stroke, pressures: [0.5] }).success).toBe(true);
  });
});

describe("rig: a joint, what it is pinned to, and what it does once", () => {
  const shape = element({ type: "freedraw", points: [[0, 0] as [number, number], [40, 10]] });

  it("exports its limits beside the motion's", () => {
    expect(contract.MAX_ACTS, "MAX_ACTS").toBe(8);
    expect(contract.ACT_EASES, "ACT_EASES").toEqual(["bounce"]);
    expect(contract.MAX_ACT_AT_MS, "MAX_ACT_AT_MS").toBe(600_000);
    expect(contract.MAX_ACT_OVER_MS, "MAX_ACT_OVER_MS").toBe(60_000);
    expect(contract.MAX_ACT_TURN, "MAX_ACT_TURN").toBe(1440);
    expect(contract.MAX_LOOSE_MS, "MAX_LOOSE_MS").toBe(1000);
    expect(contract.MIN_ACTS_EVERY_MS, "MIN_ACTS_EVERY_MS").toBe(200);
    expect(contract.MAX_ACTS_EVERY_MS, "MAX_ACTS_EVERY_MS").toBe(660_000);
  });

  it("adds none of it to an element nobody rigged", () => {
    // A board saved before any of this must read exactly as it did.
    const parsed = drawElementSchema.parse(shape);
    for (const key of ["joint", "acts", "actsEvery"]) expect(key in parsed, key).toBe(false);
  });

  it("carries a joint through, bare or pinned and loose", () => {
    // Stripped, as an unknown key is, every arm would turn about its box after a reload.
    for (const joint of [
      { x: 0, y: 0 },
      { x: -12.5, y: 300 },
      { x: 4, y: 8, to: "body" },
      { x: 4, y: 8, to: "body", loose: 0 },
      { x: 4, y: 8, to: "body", loose: 120 },
      { x: 4, y: 8, to: "body", loose: 1000 },
    ]) {
      const parsed = drawElementSchema.safeParse({ ...shape, joint });
      expect(parsed.success, JSON.stringify(joint)).toBe(true);
      if (parsed.success) expect(parsed.data.joint, JSON.stringify(joint)).toEqual(joint);
    }
  });

  it("refuses a joint that is not a place, or trails out of range, or names nothing", () => {
    for (const joint of [
      {},
      { x: 1 },
      { y: 1 },
      { x: "1", y: 2 },
      { x: Number.NaN, y: 2 },
      { x: 1, y: Number.POSITIVE_INFINITY },
      { x: 1, y: 2, to: "" },
      { x: 1, y: 2, to: 7 },
      { x: 1, y: 2, to: null },
      { x: 1, y: 2, to: "x".repeat(129) },
      { x: 1, y: 2, to: "body", loose: -1 },
      { x: 1, y: 2, to: "body", loose: 1001 },
      { x: 1, y: 2, to: "body", loose: "120" },
      [1, 2],
      "shoulder",
      null,
    ]) {
      expect(drawElementSchema.safeParse({ ...shape, joint }).success, JSON.stringify(joint)).toBe(
        false,
      );
    }
  });

  it("carries what a cut stroke keeps of the stroke it was, either end or both", () => {
    // Stripped, the two pieces of an arm cut at its elbow would each be inked as a stroke
    // of its own after a reload, and the cut would show as a nick.
    expect(contract.MAX_CUT_SAMPLES, "MAX_CUT_SAMPLES").toBe(2);
    for (const cut of [
      { before: [[-35, 0]] },
      { after: [[120, 0.5]] },
      {
        before: [
          [-35, 0],
          [-15, 0],
        ],
        after: [
          [45, 0],
          [65, -2.25],
        ],
      },
    ]) {
      const parsed = drawElementSchema.safeParse({ ...shape, cut });
      expect(parsed.success, JSON.stringify(cut)).toBe(true);
      if (parsed.success) expect(parsed.data.cut, JSON.stringify(cut)).toEqual(cut);
    }
    expect("cut" in drawElementSchema.parse(shape), "never added").toBe(false);
  });

  it("refuses a cut whose samples are not places, or are more than two", () => {
    for (const cut of [
      { before: [] },
      { after: [] },
      { before: [[1]] },
      { before: [[1, 2, 3]] },
      { before: [[1, "2"]] },
      { before: [[Number.NaN, 2]] },
      { after: [[1, Number.POSITIVE_INFINITY]] },
      {
        after: [
          [1, 2],
          [3, 4],
          [5, 6],
        ],
      },
      { before: [1, 2] },
      { before: null },
      [[1, 2]],
      "elbow",
      null,
    ]) {
      expect(drawElementSchema.safeParse({ ...shape, cut }).success, JSON.stringify(cut)).toBe(
        false,
      );
    }
  });

  it("carries the pressures of the samples past a cut, one for each sample", () => {
    // A stroke that carries its own width is as wide at a cut as the samples either side
    // of it were pressed, and one of those is past the cut. Stripped, a piece would be a
    // little too wide or too narrow at its cut after a reload: a step.
    for (const cut of [
      { before: [[-35, 0]], beforePressures: [0.4] },
      { after: [[120, 0.5]], afterPressures: [1] },
      {
        before: [
          [-35, 0],
          [-15, 0],
        ],
        beforePressures: [0, 0.25],
        after: [
          [45, 0],
          [65, -2.25],
        ],
        afterPressures: [0.5, 0.625],
      },
    ]) {
      const parsed = drawElementSchema.safeParse({ ...shape, cut });
      expect(parsed.success, JSON.stringify(cut)).toBe(true);
      if (parsed.success) expect(parsed.data.cut, JSON.stringify(cut)).toEqual(cut);
    }
    const plain = drawElementSchema.parse({ ...shape, cut: { before: [[-35, 0]] } }).cut;
    expect(plain && "beforePressures" in plain, "never added").toBe(false);
  });

  it("refuses pressures past a cut that are not pressures, or are more than two", () => {
    for (const cut of [
      { before: [[1, 2]], beforePressures: [] },
      { before: [[1, 2]], beforePressures: [1.5] },
      { before: [[1, 2]], beforePressures: [-0.1] },
      { before: [[1, 2]], beforePressures: ["0.5"] },
      { before: [[1, 2]], beforePressures: [Number.NaN] },
      { before: [[1, 2]], beforePressures: 0.5 },
      { before: [[1, 2]], beforePressures: null },
      { after: [[1, 2]], afterPressures: [0.1, 0.2, 0.3] },
    ]) {
      expect(drawElementSchema.safeParse({ ...shape, cut }).success, JSON.stringify(cut)).toBe(
        false,
      );
    }
  });

  it("carries acts through, whole or as their time alone, in the order written", () => {
    const acts = [
      { at: 0 },
      {
        at: 1200,
        over: 250,
        turn: -70,
        dx: 12,
        dy: -4.5,
        scale: 1.5,
        seen: false,
        ease: "bounce",
      },
      { at: 600_000, over: 0, turn: 1440, scale: 0.05 },
      { at: 3000, over: 60_000, turn: -1440, scale: 20, seen: true },
    ];
    const parsed = drawElementSchema.parse({ ...shape, acts, actsEvery: 2400 });
    expect(parsed.acts).toEqual(acts);
    expect(parsed.actsEvery).toBe(2400);
    // An empty list is nothing to refuse; the engine never writes one.
    expect(drawElementSchema.safeParse({ ...shape, acts: [] }).success).toBe(true);
  });

  it("refuses an act with no time, or with a value out of range or of the wrong kind", () => {
    for (const act of [
      {},
      { turn: 40 },
      { at: -1 },
      { at: 600_001 },
      { at: "0" },
      { at: Number.NaN },
      { at: 0, over: -1 },
      { at: 0, over: 60_001 },
      { at: 0, turn: 1441 },
      { at: 0, turn: -1441 },
      { at: 0, turn: Number.POSITIVE_INFINITY },
      { at: 0, dx: Number.NaN },
      { at: 0, dy: "3" },
      { at: 0, scale: 0.04 },
      { at: 0, scale: 21 },
      { at: 0, scale: 0 },
      { at: 0, seen: "no" },
      { at: 0, seen: 0 },
      { at: 0, ease: "spring" },
      { at: 0, ease: true },
      null,
      "wave",
    ]) {
      expect(
        drawElementSchema.safeParse({ ...shape, acts: [act] }).success,
        JSON.stringify(act),
      ).toBe(false);
      // One bad act refuses the list, wherever it is in it.
      expect(
        drawElementSchema.safeParse({ ...shape, acts: [{ at: 0 }, act] }).success,
        JSON.stringify(act),
      ).toBe(false);
    }
  });

  it("refuses nine acts, and acts that are not a list", () => {
    const nine = Array.from({ length: 9 }, (_, index) => ({ at: index * 100 }));
    expect(drawElementSchema.safeParse({ ...shape, acts: nine }).success).toBe(false);
    expect(drawElementSchema.safeParse({ ...shape, acts: nine.slice(0, 8) }).success).toBe(true);
    for (const acts of [{ at: 0 }, "wave", true, 1, null]) {
      expect(drawElementSchema.safeParse({ ...shape, acts }).success, JSON.stringify(acts)).toBe(
        false,
      );
    }
  });

  it("holds how often acts start over between a fifth of a second and the longest list", () => {
    for (const actsEvery of [200, 2400, 660_000]) {
      expect(drawElementSchema.parse({ ...shape, actsEvery }).actsEvery).toBe(actsEvery);
    }
    for (const actsEvery of [199, 0, -1, 660_001, "2400", true, null, Number.NaN]) {
      expect(drawElementSchema.safeParse({ ...shape, actsEvery }).success, String(actsEvery)).toBe(
        false,
      );
    }
  });

  it("carries a frame's text, which is what its scene shows (`engine.setSceneAbout`)", () => {
    const text = "The girl points at the waves.\nDraw the boat small.";
    const scene = { note: "Why is the sea blue?" };
    expect(drawElementSchema.parse(element({ type: "frame", text, scene }))).toMatchObject({
      text,
      scene,
    });
  });
});
