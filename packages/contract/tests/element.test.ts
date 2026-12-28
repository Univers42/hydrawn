import { describe, expect, it } from "vitest";
import { osidrawFileSchema, patchElementsSchema } from "../src/board.ts";
import { drawElementSchema } from "../src/element.ts";
import * as contract from "../src/index.ts";
import {
  MAX_IMAGE_DATA_URL_LENGTH,
  MAX_POINTS_PER_ELEMENT,
  MAX_TEXT_LENGTH,
} from "../src/limits.ts";
import { element } from "./factory.ts";

describe("drawElementSchema", () => {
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
  const TEXT_MODEL_KEYS = ["originalText", "fontFamily", "lineHeight", "wrap"];

  it("survives validation, so the source text and the font come back after a reload", () => {
    const parsed = drawElementSchema.parse({
      ...legacyLabel,
      originalText: "hello world",
      fontFamily: 5,
      lineHeight: 1.15,
      wrap: false,
    });
    expect(parsed).toMatchObject({
      originalText: "hello world",
      fontFamily: 5,
      lineHeight: 1.15,
      wrap: false,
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
    expect(contract.ENTER_KINDS.at(-1)).toBe("scratch");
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
