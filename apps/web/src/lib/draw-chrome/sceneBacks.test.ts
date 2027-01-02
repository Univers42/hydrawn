import type { SceneBox } from "@osionos/draw-engine/types";
import { describe, expect, it } from "vitest";
import {
  BUTTON,
  NONE_TURNED,
  allTurned,
  SMALLEST_PX,
  anyTurned,
  backLook,
  cardTakes,
  cardToTurnBack,
  cardsOf,
  isCardClick,
  isSecondPress,
  isTurned,
  mayMoveScenes,
  roomToWrite,
  turnAll,
  turnOne,
  turners,
  ROOM_FOR_TAG,
  tagged,
  turningNow,
  turnsAsOne,
  underCards,
  WRITING,
  type CardFacts,
} from "./sceneBacks.ts";

const box = (id: string, more: Partial<SceneBox> = {}): SceneBox => ({
  id,
  name: id,
  step: 1,
  layer: 0,
  x: 0,
  y: 0,
  width: 320,
  height: 200,
  nameWidth: 30,
  visible: true,
  within: null,
  radius: 0,
  sheet: { x: 0, y: 0, width: 320, height: 200 },
  clear: true,
  ...more,
});
const everywhere = () => true;

describe("one card", () => {
  it("is turned over, and back, and no other with it", () => {
    const over = turnOne(NONE_TURNED, "a");
    expect(isTurned(over, "a")).toBe(true);
    expect(isTurned(over, "b")).toBe(false);
    expect(isTurned(turnOne(over, "a"), "a")).toBe(false);
    expect(isTurned(NONE_TURNED, "a"), "what was handed in is left alone").toBe(false);
  });
});

describe("all of them", () => {
  const ids = ["a", "b", "c"];
  const shown = (turned: ReturnType<typeof turnAll>) => ids.filter((id) => isTurned(turned, id));

  it("are turned over, then back, and one she turned by herself stays", () => {
    const hers = turnOne(NONE_TURNED, "b");
    const over = turnAll(hers, ids);
    expect(shown(over)).toEqual(ids);
    expect(allTurned(over, ids)).toBe(true);
    expect(shown(turnAll(over, ids))).toEqual(["b"]);
  });

  it("are all turned over while one of them is not, and never half and half", () => {
    const but = turnOne(turnAll(NONE_TURNED, ids), "c");
    expect(shown(but)).toEqual(["a", "b"]);
    expect(allTurned(but, ids)).toBe(false);
    const over = turnAll(but, ids);
    expect(shown(over)).toEqual(ids);
    expect(shown(turnAll(over, ids))).toEqual([]);
  });

  it("are turned back when she turned every one by herself", () => {
    const each = ids.reduce(turnOne, NONE_TURNED);
    expect(shown(turnAll(each, ids))).toEqual([]);
    expect(anyTurned(turnAll(each, ids))).toBe(false);
  });

  it("are the ones there are: a scene made since shows its front", () => {
    const over = turnAll(NONE_TURNED, ids);
    expect(anyTurned(over)).toBe(true);
    expect(isTurned(over, "new")).toBe(false);
    expect(allTurned(over, [...ids, "new"])).toBe(false);
    expect(allTurned(NONE_TURNED, [])).toBe(false);
  });
});

describe("a scene in a scene", () => {
  const boxes = [
    box("outer"),
    box("inner", { within: "outer" }),
    box("innermost", { within: "inner" }),
    box("beside"),
  ];
  const under = (...ids: string[]) => [...underCards(boxes, ids.reduce(turnOne, NONE_TURNED))];

  it("is under the card of any it is in, and over the board when none is turned", () => {
    expect(under("outer")).toEqual(["inner", "innermost"]);
    expect(under("inner")).toEqual(["innermost"]);
    expect(under("innermost", "beside")).toEqual([]);
    expect(under()).toEqual([]);
  });

  it("is looked for once, in frames that say they are in each other", () => {
    const round = [box("a", { within: "b" }), box("b", { within: "a" })];
    expect([...underCards(round, turnOne(NONE_TURNED, "elsewhere"))]).toEqual([]);
  });
});

const facts = (more: Partial<CardFacts> = {}): CardFacts => ({
  rows: [{ frameId: "a", note: "Said.", about: "Waves.", lengthMs: 2400 }],
  waiting: () => undefined,
  voiced: () => false,
  holder: () => null,
  ...more,
});

describe("what a card says", () => {
  const turned = turnOne(NONE_TURNED, "a");

  it("is the scene's sentence, its length, its voice and who has it", () => {
    const boxes = [box("a"), box("b")];
    const [only, ...more] = cardsOf(boxes, turned, facts({ holder: () => "Ana" }));
    expect(more).toEqual([]);
    expect(only).toMatchObject({
      note: "Said.",
      about: "Waves.",
      lengthMs: 2400,
      voiced: false,
      holder: "Ana",
    });
  });

  it("is what waits to be written, while somebody else has the scene", () => {
    const [only] = cardsOf(
      [box("a")],
      turned,
      facts({ waiting: (_, part) => (part === "note" ? "Mine." : undefined) }),
    );
    expect(only).toMatchObject({ note: "Mine.", about: "Waves." });
  });

  it("is nothing for a scene off the screen, and empty for one nobody read yet", () => {
    expect(cardsOf([box("a", { visible: false })], turned, facts())).toEqual([]);
    const [unread] = cardsOf([box("a")], turned, facts({ rows: [] }));
    expect(unread).toMatchObject({ note: "", lengthMs: null });
  });
});

describe("how the back is set", () => {
  const at = (width: number, height: number, letters = 40) => backLook({ width, height }, letters);

  it("has less on it as the card gets smaller on the screen", () => {
    expect(at(640, 360).detail).toBe("whole");
    expect(at(240, 170).detail).toBe("whole");
    expect(at(160, 90).detail).toBe("words");
    expect(at(80, 45).detail).toBe("number");
    expect(at(30, 16).detail).toBe("blank");
    // Upright, as a phone's video is.
    expect(at(200, 355).detail).toBe("words");
    expect(at(24, 42).detail).toBe("number");
    // A strip: as wide as a whole card, with no height for one.
    expect(at(640, 60).detail).toBe("words");
    expect(at(640, 30).detail, "with no height for a line of them").toBe("number");
  });

  it("is never written too small to read, at any size with any words", () => {
    expect(SMALLEST_PX).toBeGreaterThanOrEqual(12);
    for (let width = 20; width < 1600; width += 7) {
      for (const letters of [0, 12, 300, 10_000]) {
        const look = at(width, (width * 9) / 16, letters);
        if (look.detail === "blank") continue;
        expect(look.words, `${width} wide, ${letters} letters`).toBeGreaterThanOrEqual(SMALLEST_PX);
        expect(look.head).toBeGreaterThanOrEqual(SMALLEST_PX);
      }
    }
  });

  it("sets few words large and many smaller, and all of them larger on a larger card", () => {
    expect(at(640, 360, 20).words).toBeGreaterThan(at(640, 360, 200).words);
    expect(at(1280, 720, 200).words).toBeGreaterThan(at(640, 360, 200).words);
  });

  it("has a few words no larger than their card is for: a tenth of its width", () => {
    expect(at(640, 1200, 3).words).toBe(64);
    expect(at(4000, 4000, 3).words).toBe(72);
  });

  it("is whole while it is written on, however small it is", () => {
    expect(backLook({ width: 60, height: 40 }, 10, true).detail).toBe("whole");
  });

  it("has a line at least of first words, and as many as there is room for", () => {
    expect(at(120, 36).lines).toBe(1);
    expect(at(200, 110).lines).toBeGreaterThan(3);
  });
});

describe("the turn", () => {
  const ids = ["a", "b"];
  const over = turnOne(NONE_TURNED, "a");

  it("is of the cards that change sides, each its own way", () => {
    expect([...turningNow(NONE_TURNED, over, ids)]).toEqual([["a", "over"]]);
    expect([...turningNow(over, NONE_TURNED, ids)]).toEqual([["a", "back"]]);
    expect([...turningNow(over, turnAll(over, ids), ids)]).toEqual([["b", "over"]]);
    expect(turningNow(NONE_TURNED, over, ["b"]).size, "off the screen").toBe(0);
  });

  it("keeps a card up until it has turned to its front", () => {
    const back = turningNow(over, NONE_TURNED, ids);
    expect(cardsOf([box("a")], NONE_TURNED, facts(), back)).toHaveLength(1);
    expect(cardsOf([box("a")], NONE_TURNED, facts())).toEqual([]);
  });

  it("is a fade for a crowd of them", () => {
    const crowd = Array.from({ length: 25 }, (_, i) => `${i}`);
    expect(turnsAsOne(turningNow(NONE_TURNED, turnAll(NONE_TURNED, crowd), crowd))).toBe(true);
    expect(turnsAsOne(turningNow(NONE_TURNED, over, ids))).toBe(false);
  });
});

describe("a press on a card", () => {
  it("is not the card's with the hand or the laser, nor where the scene is resized", () => {
    expect(cardTakes("select", "move")).toBe(true);
    expect(cardTakes("freedraw", "crosshair"), "nothing is drawn under a card").toBe(true);
    expect(cardTakes("hand", "grab")).toBe(false);
    expect(cardTakes("laser", "default")).toBe(false);
    expect(cardTakes("select", "nwse-resize")).toBe(false);
  });

  it("writes when it ends where it began, however long it took", () => {
    expect(isCardClick({ x: 10, y: 10 }, { x: 13, y: 12 })).toBe(true);
    expect(isCardClick({ x: 10, y: 10 }, { x: 40, y: 10 })).toBe(false);
  });

  it("is the card's again just after, in the same place, wherever the card has gone", () => {
    const first = { id: "one", part: "note", x: 10, y: 10, at: 1000 } as const;
    expect(isSecondPress(first, { x: 12, y: 11 }, 1500)).toBe(true);
    expect(isSecondPress(first, { x: 12, y: 11 }, 1501), "later").toBe(false);
    expect(isSecondPress(first, { x: 30, y: 10 }, 1100), "elsewhere").toBe(false);
    expect(isSecondPress(null, { x: 10, y: 10 }, 1000)).toBe(false);
  });
});

describe("a card that is written on", () => {
  const room = (width: number, height: number, clear = true) =>
    roomToWrite({ clear, sheet: { x: 0, y: 0, width, height } });

  it("is written on where it is once there is room on it, and all of that is in sight", () => {
    expect(room(240, 170)).toBe(true);
    expect(room(239, 170)).toBe(false);
    expect(room(240, 169)).toBe(false);
    expect(room(900, 600, false), "half off the window").toBe(false);
  });

  it("has as much of its height for words when it is long and low", () => {
    const { pad, head } = backLook({ width: 1000, height: 240 }, 40);
    expect(2 * pad + 2 * head).toBeLessThan(240 / 3);
  });

  it("is come close to until there is, with some to spare", () => {
    expect(room(WRITING.width, WRITING.height)).toBe(true);
    expect(room(WRITING.width * 0.9, WRITING.height * 0.9)).toBe(true);
  });
});

describe("the button beside a name", () => {
  it("is on what is on the screen and wide enough for it, a finger's being wider", () => {
    const boxes = [box("wide"), box("narrow", { width: 60 }), box("off", { visible: false })];
    const on = (boxes: SceneBox[], pointer: "mouse" | "touch") =>
      turners(boxes, pointer, new Set(), NONE_TURNED);
    expect(on(boxes, "mouse").map((each) => each.id)).toEqual(["wide", "narrow"]);
    expect(on(boxes, "touch").map((each) => each.id)).toEqual(["wide"]);
    expect(on([box("sliver", { width: 40 })], "mouse")).toEqual([]);
  });

  it("is not where something is drawn, but for a scene turned over, which it turns back", () => {
    const beside = new Set(["a", "b"]);
    const has = turners([box("a"), box("b"), box("c")], "mouse", beside, turnOne(NONE_TURNED, "a"));
    expect(has.map((each) => each.id)).toEqual(["a", "c"]);
  });
});

describe("the card Escape turns back", () => {
  const turned = turnOne(turnOne(NONE_TURNED, "a"), "b");

  it("is the one selected, and nothing while something else is", () => {
    expect(cardToTurnBack(turned, ["a"], everywhere)).toBe("a");
    expect(cardToTurnBack(turned, ["drawing"], everywhere)).toBeNull();
    expect(cardToTurnBack(turned, ["a", "b"], everywhere)).toBeNull();
  });

  it("is the last she turned with nothing selected, of those still on the board", () => {
    expect(cardToTurnBack(turned, [], everywhere)).toBe("b");
    expect(cardToTurnBack(turned, [], (id) => id !== "b")).toBe("a");
    expect(cardToTurnBack(NONE_TURNED, [], everywhere)).toBeNull();
  });
});

describe("which presses may move a scene", () => {
  it("one with a tool that takes hold, or that nobody has looked at, and no other", () => {
    const takes = ["select", "frame", "embed", "hand", "a tool made tomorrow"];
    const draws = ["freedraw", "autoshape", "eraser", "laser", "lasso"];
    expect([...takes, ...draws].filter(mayMoveScenes)).toEqual(takes);
  });
});

it("labels only named scenes with room beside their painted name", () => {
  const boxes = [
    box("wide", { film: "Draft" }),
    box("tight", { width: 110, film: "Draft" }),
    box("ink", { film: "Draft" }),
    box("plain"),
  ];
  expect([...tagged(boxes, new Set(["tight"]), new Set(["ink"]), "touch")]).toEqual([
    ["wide", "Draft"],
  ]);

  const edge = (width: number) => box(`w${width}`, { width, nameWidth: 40, film: "Deck" });
  // Without a turn button, room is width - nameWidth - BUTTON.gap (6).
  const exact = 40 + BUTTON.gap + ROOM_FOR_TAG;
  expect([...tagged([edge(exact), edge(exact - 1)], new Set(), new Set(), "mouse")]).toEqual([
    [`w${exact}`, "Deck"],
  ]);
  // With a mouse turn button (22 + 6), a wider frame is needed than without one.
  const withMouse = exact + BUTTON.size.mouse + BUTTON.gap;
  expect([
    ...tagged(
      [edge(withMouse), edge(withMouse - 1)],
      new Set([`w${withMouse}`, `w${withMouse - 1}`]),
      new Set(),
      "mouse",
    ),
  ]).toEqual([[`w${withMouse}`, "Deck"]]);
});
