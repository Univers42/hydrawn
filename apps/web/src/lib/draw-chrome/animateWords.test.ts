import {
  DRAWS_WITH,
  DRAW_ORDERS,
  ENTER_KINDS,
  ENTER_SPEEDS,
  MOTION_AMOUNTS,
  MOTION_KINDS,
  WIPE_FROMS,
} from "@osionos/draw-engine/types";
import { describe, expect, it } from "vitest";
import { ANIMATE_PRESETS } from "./animatePresets.ts";
import {
  ANIMATE_WORDS,
  ANIMATE_WORDS_EN,
  ANIMATE_WORDS_FR,
  type AnimateWords,
} from "./animateWords.ts";

const LANGUAGES = [
  ["English", ANIMATE_WORDS_EN],
  ["French", ANIMATE_WORDS_FR],
] as const;

/** What to give a sentence that takes something, so that it says all it can say. */
function given(where: string): unknown[][] {
  if (where === ".joint.attachedTo") return [["arrow"], [null]];
  if (where.startsWith(".joint") || where.startsWith(".pick")) return [["click"], ["tap"]];
  if (where.startsWith(".acts.summary")) return [["1.5", "3"]];
  return [
    [1, 40],
    [2, 80],
  ];
}

/** Every sentence a table says, by where it is. */
function said(words: object, at = ""): [string, string][] {
  return Object.entries(words).flatMap(([key, value]: [string, unknown]): [string, string][] => {
    const where = `${at}.${key}`;
    if (typeof value === "string") return [[where, value]];
    if (typeof value !== "function") return said(value as object, where);
    const say = value as (...given: unknown[]) => string;
    return [
      [
        where,
        given(where)
          .map((each) => say(...each))
          .join(" "),
      ],
    ];
  });
}

/** Each row of choices: what it is read aloud as, and its words by the engine's values. */
const rows = (words: AnimateWords): { aria: string; choices: Record<string, string> }[] => [
  words.presets,
  words.enter,
  words.from,
  words.order,
  words.start,
  words.speed,
  words.stays,
  words.trails,
  { aria: words.motion.names[0].kinds, choices: words.motion.choices },
  { aria: words.motion.names[0].pace, choices: {} },
  { aria: words.motion.names[0].amount, choices: words.motion.amounts },
  { aria: words.motion.names[0].bends, choices: words.motion.bend },
  { aria: words.motion.names[1].kinds, choices: {} },
  { aria: words.motion.names[1].pace, choices: {} },
  { aria: words.motion.names[1].amount, choices: {} },
  { aria: words.motion.names[1].bends, choices: {} },
  { aria: words.motion.names[2].kinds, choices: {} },
  { aria: words.motion.names[2].pace, choices: {} },
  { aria: words.motion.names[2].amount, choices: {} },
  { aria: words.motion.names[2].bends, choices: {} },
  { aria: words.joint.aria, choices: {} },
  { aria: words.acts.aria, choices: {} },
  { aria: words.acts.seen, choices: words.acts.seens },
];

const sceneRows = (words: AnimateWords): { aria: string; choices: Record<string, string> }[] => [
  { aria: words.scene.hold.aria, choices: {} },
  words.scene.next,
  words.scene.shows,
  words.scene.rhythm,
  { aria: words.scene.step.aria, choices: {} },
  words.scene.pen,
  { aria: words.scene.enter.aria, choices: words.enter.choices },
];

describe("the words of the Animate rows", () => {
  it.each(LANGUAGES)("has a word for every value the engine has: %s", (_name, words) => {
    const pairs: [object, readonly string[]][] = [
      [words.enter.choices, ENTER_KINDS],
      [words.from.choices, WIPE_FROMS],
      [words.order.choices, DRAW_ORDERS],
      [words.speed.choices, ENTER_SPEEDS],
      [words.motion.choices, ["still", ...MOTION_KINDS]],
      [words.motion.amounts, MOTION_AMOUNTS],
      [words.scene.pen.choices, ["nothing", ...DRAWS_WITH]],
      [words.presets.choices, ANIMATE_PRESETS.map((preset) => preset.id)],
      [words.presets.says, ANIMATE_PRESETS.map((preset) => preset.id)],
    ];
    for (const [choices, values] of pairs) {
      expect(Object.keys(choices).sort()).toEqual([...values].sort());
    }
    for (const [where, text] of said(words)) expect(text.trim(), where).not.toBe("");
  });

  it("says each thing in both languages, and nothing in French that is the English", () => {
    const english = said(ANIMATE_WORDS_EN);
    const french = new Map(said(ANIMATE_WORDS_FR));
    expect([...french.keys()]).toEqual(english.map(([where]) => where));
    // The sign of the second is one in both.
    const same = english.filter(([where, text]) => french.get(where) === text).map(([, t]) => t);
    expect(new Set(same)).toEqual(new Set(["s"]));
  });

  it("shows the English until there is a switch", () => {
    expect(ANIMATE_WORDS).toBe(ANIMATE_WORDS_EN);
  });

  it.each(LANGUAGES)("calls no two rows of a panel the same, read aloud: %s", (_name, words) => {
    for (const panel of [rows(words), sceneRows(words)]) {
      const names = panel.map((row) => row.aria.toLowerCase());
      expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
    }
    // Over the choices, one word stands over two rows, and is the same thing of each.
    const headings = [
      words.presets,
      words.enter,
      words.from,
      words.order,
      words.speed,
      words.start,
      words.stays,
      words.joint,
      words.trails,
      words.acts,
    ].map((row) => row.label);
    headings.push(...words.motion.names.map((name) => name.kinds));
    headings.push(words.motion.amount, words.motion.bends);
    expect(new Set(headings).size).toBe(headings.length);
  });

  it.each(LANGUAGES)("uses a word that stands in two rows for one thing: %s", (_name, words) => {
    const standsIn = new Map<string, string[]>();
    for (const row of [...rows(words), ...sceneRows(words).slice(0, -1)]) {
      for (const [value, word] of Object.entries(row.choices)) {
        standsIn.set(word, [...(standsIn.get(word) ?? []), value]);
      }
    }
    const twice = [...standsIn.entries()].filter(([, values]) => values.length > 1);
    // A ready-made motion is the motion of that name; the rest are how much of something,
    // and one after the other of a thing and of all a scene holds.
    const one = words.motion;
    const allowed = new Map([
      [one.choices.still, ["still", "still"]],
      [one.choices.sway, ["sway", "sway"]],
      [one.choices.talk, ["talk", "talk"]],
      [one.choices.blink, ["blink", "blink"]],
      [words.speed.choices.normal, ["normal", "normal"]],
      [words.start.choices.after, ["after", "drawn"]],
    ]);
    if (words === ANIMATE_WORDS_EN) allowed.set(words.trails.choices.none, ["none", "stiff"]);
    expect(new Map(twice)).toEqual(allowed);
  });

  it("answers the question its row asks, and gives no order", () => {
    // The words that were there: an order, a trade's word, or one that said the contrary.
    const old =
      /\b(Draw|Fade|Pop|None|Build|Drop|Grow|Scratch|Uncover|Boil|act|acts|joint|pin|unpin|pinned|onion)\b/;
    for (const [where, text] of said(ANIMATE_WORDS_EN)) expect(text, where).not.toMatch(old);
    // Nor a word of how it is built.
    for (const [, words] of LANGUAGES) {
      const all = said(words).map(([, text]) => text);
      expect(all.join(" ")).not.toMatch(/\b(bone|rig|keyframe|easing|IK|FK)\b/i);
    }
  });
});
