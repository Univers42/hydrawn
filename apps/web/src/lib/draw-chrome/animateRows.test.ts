import { describe, expect, it } from "vitest";
import {
  MAX_ACTS,
  MAX_ACTS_EVERY_MS,
  MAX_ACT_AT_MS,
  MAX_ACT_OVER_MS,
  MAX_ACT_SCALE,
  MAX_ACT_TURN,
  MAX_LOOSE_MS,
  MAX_MOTIONS,
  MIN_ACTS_EVERY_MS,
  MIN_ACT_SCALE,
} from "@drawnosaurus/contract";
import { MOTION_KINDS, type Act, type JointFacts, type Motion } from "@osionos/draw-engine/types";
import {
  ACTS_EVERY_RANGE,
  ACT_AFTER_RANGE,
  ACT_OVER_MS,
  ACT_OVER_RANGE,
  ACT_SEEN_OPTIONS,
  ACT_SIZE_RANGE,
  ACT_TURN_RANGE,
  ACT_TURN_SLIDER,
  ALSO_KIND_OPTIONS,
  BENDS_OPTIONS,
  OTHER_BEAT,
  TRAIL_OPTIONS,
  actRow,
  actSeen,
  actSummary,
  alsoMoves,
  bendsRow,
  bendsStiff,
  canAddAct,
  canAddMotion,
  everyDefault,
  jointHint,
  jointSays,
  keptPose,
  limbNote,
  motionHasAmount,
  motionRowNames,
  motionRows,
  readMove,
  readNumber,
  readSeconds,
  readSize,
  saysGoingNowhere,
  putInScene,
  sceneNote,
  sceneToPlay,
  seconds,
  shownMove,
  shownTurn,
  sizePercent,
  sliderTurn,
  trailChoice,
} from "./animateRows.ts";
import { ANIMATE_WORDS, ANIMATE_WORDS_EN, ANIMATE_WORDS_FR } from "./animateWords.ts";

describe("the motions' rows", () => {
  it("are one row a motion, with what is not said read as it plays", () => {
    expect(motionRows({ motions: [] })).toEqual([]);
    expect(motionRows({ motions: [{ kind: "bob" }] })).toEqual([
      {
        index: 0,
        kind: "bob",
        speed: "normal",
        amount: "normal",
        together: false,
        otherBeat: false,
        going: false,
      },
    ]);
    expect(
      motionRows({
        motions: [
          { kind: "swing", speed: "fast", amount: "big", together: true, offset: 0.5, going: true },
          { kind: "blink" },
        ],
      }),
    ).toEqual([
      {
        index: 0,
        kind: "swing",
        speed: "fast",
        amount: "big",
        together: true,
        otherBeat: true,
        going: true,
      },
      {
        index: 1,
        kind: "blink",
        speed: "normal",
        amount: "normal",
        together: false,
        otherBeat: false,
        going: false,
      },
    ]);
  });

  it("tick only-while-going where the motion says so, and for nothing else", () => {
    const going = (motion: { going?: boolean; stiff?: boolean }) =>
      motionRows({ motions: [{ kind: "swing", ...motion }] })![0]!.going;
    expect(going({ going: true })).toBe(true);
    expect(going({})).toBe(false);
    expect(going({ going: false }), "as a file may say it").toBe(false);
    expect(going({ stiff: true }), "stiff is another thing").toBe(false);
  });

  it("have a Bends row where the engine says there is a line to bend, and only there", () => {
    // `enter.bends`, one answer a motion: the engine's, from the things selected.
    expect(bendsRow([true], 0), "it bends them along their length").toEqual({ value: "along" });
    expect(bendsRow([false], 0), "it was told to be stiff").toEqual({ value: "stiff" });
    expect(bendsRow(["mixed"], 0), "they differ: a row with nothing pressed").toEqual({
      value: null,
    });
    expect(bendsRow([null], 0), "a bob, a swing on a box: nothing to bend, no row").toBeNull();
    // Each motion has its own answer, and one the engine did not speak of has no row.
    expect(bendsRow([null, false, true], 1)).toEqual({ value: "stiff" });
    expect(bendsRow([null, false, true], 2)).toEqual({ value: "along" });
    expect(bendsRow([true], 1), "past what the engine answered").toBeNull();
    expect(bendsRow([], 0), "nothing selected moves").toBeNull();
  });

  it("offer two ways to bend, and write stiff for the one that does not", () => {
    expect(BENDS_OPTIONS).toEqual([
      { label: "Along its length", value: "along" },
      { label: "Not at all", value: "stiff" },
    ]);
    expect(bendsStiff("stiff")).toBe(true);
    // `false`, and not nothing: `setMotionAt` leaves what it is not told, and takes
    // stiff off only when told `false`.
    expect(bendsStiff("along")).toBe(false);
    // What is pressed is what a pick of it would write again.
    for (const answer of [true, false]) {
      expect(bendsStiff(bendsRow([answer], 0)!.value!), `bends: ${answer}`).toBe(!answer);
    }
    expect(BENDS_OPTIONS.map((option) => option.label).join(" ")).not.toMatch(
      /\b(bone|rig|keyframe|IK|FK)\b/i,
    );
  });

  it("are no list at all for a selection that does not all move alike", () => {
    expect(motionRows({ motions: "mixed" })).toBeNull();
  });

  it("are none once what they were about is gone, and throw nothing", () => {
    expect(motionRows(null)).toBeNull();
    expect(canAddMotion(motionRows(null)), "nothing to add a motion to").toBe(false);
  });

  it("tick the other beat at a half, clear it at nothing, and neither for a script's own", () => {
    expect(OTHER_BEAT).toBe(0.5);
    const beat = (offset: number) =>
      motionRows({ motions: [{ kind: "swing", offset }] })![0]!.otherBeat;
    expect(beat(0.5)).toBe(true);
    expect(beat(0)).toBe(false);
    expect(beat(0.25), "a quarter of a cycle is neither").toBeNull();
  });

  it("offer another motion once it moves, up to the three a thing may have", () => {
    const rows = (count: number) =>
      motionRows({ motions: Array.from({ length: count }, () => ({ kind: "bob" as const })) });
    expect(canAddMotion(rows(0)), "still: there is nothing to add to").toBe(false);
    expect(canAddMotion(rows(1))).toBe(true);
    expect(canAddMotion(rows(2))).toBe(true);
    expect(canAddMotion(rows(3))).toBe(false);
    expect(canAddMotion(null), "mixed").toBe(false);
    expect(MAX_MOTIONS, "the contract's own limit").toBe(3);
  });

  it("pick a second motion from every kind the engine has, and never from Still", () => {
    expect(ALSO_KIND_OPTIONS.map((option) => option.value)).toEqual([...MOTION_KINDS]);
  });

  it("have no Amount for a blink, which is one size whatever it is told", () => {
    expect(MOTION_KINDS.filter((kind) => !motionHasAmount(kind))).toEqual(["blink"]);
  });

  it("are named apart: the first, the one it also does, a third", () => {
    expect(motionRowNames(0).kinds).toBe("How it moves");
    expect(motionRowNames(1).kinds).toBe("How it also moves");
    expect(motionRowNames(2).kinds).toBe("A third way it moves");
    expect(motionRowNames(7), "three is the most a thing has").toBe(motionRowNames(2));
    expect(motionRowNames(-1)).toBe(motionRowNames(0));
    const names = [0, 1, 2].flatMap((index) => {
      const { group, kinds, pace, amount, bends } = motionRowNames(index);
      return [group, kinds, pace, amount, bends];
    });
    expect(new Set(names).size, "no two rows share a name").toBe(names.length);
  });

  it("say why a motion that waits to go will stand still, when nothing takes it anywhere", () => {
    // Ticked, and the engine says nothing moves it: said.
    expect(saysGoingNowhere(true, true)).toBe(true);
    // A selection that differs on the box: some of it waits, so it is said too.
    expect(saysGoingNowhere(null, true)).toBe(true);
    // Not ticked — the fact is some other motion's — or something does take it.
    expect(saysGoingNowhere(false, true)).toBe(false);
    expect(saysGoingNowhere(true, false)).toBe(false);
    // It names the way out in the panel's own words.
    for (const words of [ANIMATE_WORDS_EN, ANIMATE_WORDS_FR]) {
      expect(words.motion.goingNowhere).toContain(words.acts.add);
      expect(words.motion.goingNowhere).toContain(words.acts.moveTo);
    }
  });

  it("say that a leg's motion on several things is every one of them swinging", () => {
    const walk: Motion = { kind: "swing", stiff: true, going: true };
    const said = limbNote([walk], true);
    expect(said).toMatch(/Steps and Walks are for one leg/);
    expect(said).not.toMatch(/\b(bone|rig|keyframe|IK|FK)\b/i);
    expect(limbNote([{ kind: "bob" }, { kind: "flap", stiff: true }], true)).toBe(said);
    // One thing: it is the leg.
    expect(limbNote([walk], false)).toBeNull();
    // A swing that bends, a group's own swing, another motion: not a leg's.
    expect(limbNote([{ kind: "swing" }], true)).toBeNull();
    expect(limbNote([{ kind: "swing", stiff: true, together: true }], true)).toBeNull();
    expect(limbNote([{ kind: "bob", stiff: true }], true)).toBeNull();
    expect(limbNote([], true)).toBeNull();
    // Things that do not move alike have their own line.
    expect(limbNote("mixed", true)).toBeNull();
  });

  it("say, where only the first is shown, that the others are kept", () => {
    // A phone's sheet and a tablet's popover show the first motion alone.
    expect(alsoMoves(1)).toBe("It also moves one other way, which is kept as it is.");
    expect(alsoMoves(2)).toBe("It also moves two other ways, which are kept as they are.");
    expect(alsoMoves(0), "nothing to say of none").toBe("");
    expect(`${alsoMoves(1)} ${alsoMoves(2)}`).not.toMatch(/\b(bone|rig|keyframe|IK|FK)\b/i);
  });
});

describe("the joint's row", () => {
  const joint = (more: Partial<JointFacts> = {}): JointFacts => ({
    to: null,
    toKind: null,
    loose: 0,
    canReach: false,
    ...more,
  });

  it("says what it turns about, and what it is attached to by a person's word for it", () => {
    expect(jointSays(joint())).toBe("It turns about its own point.");
    expect(jointSays(joint({ to: "b", toKind: "rectangle" }))).toBe(
      "It turns about its own point, attached to the rectangle under it.",
    );
    expect(jointSays(joint({ to: "b", toKind: "freedraw" })), "nobody draws a freedraw").toBe(
      "It turns about its own point, attached to the stroke under it.",
    );
    expect(jointSays(joint({ to: "b", toKind: "image" }))).toContain("the picture under it");
    expect(jointSays(joint({ to: "b", toKind: null }))).toContain("the thing under it");
  });

  it("speaks of a cut only for what a click would cut, and still does once it has a joint", () => {
    const turns = "Click where it turns: a shoulder, a hip, a hinge.";
    expect(jointHint(false, false), "a box, a loop, two things").toBe(turns);
    expect(jointHint(false, true), "one open stroke or line").toBe(
      `${turns} Click on its line to cut it there.`,
    );
    expect(jointHint(false, true, "tap")).toBe(
      "Tap where it turns: a shoulder, a hip, a hinge. Tap on its line to cut it there.",
    );
    expect(jointHint(false, false, "tap")).not.toMatch(/Click|cut/);
    // With a joint the way to an elbow is the button over this line.
    expect(jointHint(true, true)).toBe(
      "Another along its line cuts it there — an elbow, a knee — and the far piece is attached to this one.",
    );
    expect(jointHint(true, true, "tap")).toBe(jointHint(true, true));
    for (const said of [jointHint(false, true), jointHint(true, true), jointHint(false, false)]) {
      expect(said).not.toMatch(/\b(bone|rig|keyframe|IK|FK)\b/i);
    }
  });

  it("offers three ways to trail behind, in the milliseconds the engine stores", () => {
    expect(TRAIL_OPTIONS).toEqual([
      { label: "Not at all", value: 0 },
      { label: "A little", value: 120 },
      { label: "A lot", value: 260 },
    ]);
    for (const option of TRAIL_OPTIONS) {
      expect(option.value).toBeLessThanOrEqual(MAX_LOOSE_MS);
      expect(trailChoice(option.value)).toBe(option.value);
    }
    expect(trailChoice(200), "a script's own lag presses nothing").toBeNull();
  });
});

describe("what is typed", () => {
  it("shows milliseconds as seconds, to the hundredth", () => {
    expect(seconds(1200)).toBe(1.2);
    expect(seconds(0)).toBe(0);
    expect(seconds(1234)).toBe(1.23);
    expect(seconds(400)).toBe(0.4);
  });

  it("reads seconds back as milliseconds, held to the row's range", () => {
    expect(readSeconds("1.2", ACT_AFTER_RANGE)).toBe(1200);
    expect(readSeconds("1,2", ACT_AFTER_RANGE), "a comma is a point").toBe(1200);
    expect(readSeconds("-3", ACT_AFTER_RANGE)).toBe(0);
    expect(readSeconds("9999", ACT_AFTER_RANGE)).toBe(MAX_ACT_AT_MS);
    expect(readSeconds("9999", ACT_OVER_RANGE)).toBe(MAX_ACT_OVER_MS);
    expect(readSeconds("0", ACTS_EVERY_RANGE)).toBe(MIN_ACTS_EVERY_MS);
    expect(readSeconds("99999", ACTS_EVERY_RANGE)).toBe(MAX_ACTS_EVERY_MS);
  });

  it("reads nothing from what is not a number, so nothing is written for it", () => {
    for (const typed of ["", "  ", "soon", "1.2.3", "NaN", "Infinity"]) {
      expect(readSeconds(typed, ACT_AFTER_RANGE), `"${typed}"`).toBeNull();
      expect(readNumber(typed, ACT_TURN_RANGE), `"${typed}"`).toBeNull();
      expect(readSize(typed), `"${typed}"`).toBeNull();
      expect(readMove(typed), `"${typed}"`).toBeNull();
    }
  });

  it("takes a turn as typed, two whole turns included, and no further than four", () => {
    expect(readNumber("720", ACT_TURN_RANGE)).toBe(720);
    expect(readNumber("-40", ACT_TURN_RANGE)).toBe(-40);
    expect(readNumber("5000", ACT_TURN_RANGE)).toBe(MAX_ACT_TURN);
    expect(readNumber("-5000", ACT_TURN_RANGE)).toBe(-MAX_ACT_TURN);
    expect(ACT_TURN_SLIDER, "the slider is half a turn either way").toEqual({
      min: -180,
      max: 180,
      step: 1,
    });
  });

  it("shows a turn to the hundredth of a degree: a pointing is not a round number", () => {
    expect(shownTurn(-29.954321)).toBe(-29.95);
    expect(shownTurn(40)).toBe(40);
    expect(shownTurn(-90.00000001)).toBe(-90);
  });

  it("puts the slider's thumb at its end for a turn past it", () => {
    expect(sliderTurn(40)).toBe(40);
    expect(sliderTurn(720)).toBe(180);
    expect(sliderTurn(-270)).toBe(-180);
    expect(sliderTurn(12.4)).toBe(12);
  });

  it("shows a scale as a per cent, and reads one back within what an act may be", () => {
    expect(sizePercent(1)).toBe(100);
    expect(sizePercent(1.5)).toBe(150);
    expect(readSize("150")).toBe(1.5);
    expect(readSize("0")).toBe(MIN_ACT_SCALE);
    expect(readSize("99999")).toBe(MAX_ACT_SCALE);
    expect(ACT_SIZE_RANGE.min / 100).toBe(MIN_ACT_SCALE);
    expect(ACT_SIZE_RANGE.max / 100).toBe(MAX_ACT_SCALE);
  });

  it("shows a move to the hundredth: a click on a zoomed board is not a round number", () => {
    expect(shownMove(226.27737226277372)).toBe(226.28);
    expect(shownMove(-91.005)).toBe(-91);
    expect(shownMove(310)).toBe(310);
    expect(shownMove(12.5)).toBe(12.5);
  });

  it("takes a move of any size, either way", () => {
    expect(readMove("-12.5")).toBe(-12.5);
    expect(readMove("4000")).toBe(4000);
  });
});

describe("an act's row", () => {
  it("fills in what an act does not say with what it plays as", () => {
    expect(ACT_OVER_MS).toBe(400);
    expect(actRow({ at: 1200 })).toEqual({
      at: 1200,
      over: 400,
      turn: 0,
      dx: 0,
      dy: 0,
      scale: 1,
      seen: true,
      bounce: false,
    });
    expect(
      actRow({ at: 0, over: 0, turn: -70, dx: 4, dy: -2, scale: 2, seen: false, ease: "bounce" }),
    ).toEqual({ at: 0, over: 0, turn: -70, dx: 4, dy: -2, scale: 2, seen: false, bounce: true });
  });

  it("says seen in two words", () => {
    expect(ACT_SEEN_OPTIONS.map((option) => option.value)).toEqual(["shown", "hidden"]);
    expect(actSeen(true)).toBe("shown");
    expect(actSeen(false)).toBe("hidden");
  });

  it("is summed up in one line: when, and what", () => {
    expect(actSummary({ at: 1200, turn: 40 })).toBe("After 1.2 s: turns 40°");
    expect(actSummary({ at: 0, turn: -70.456 }), "a minus, not a hyphen").toBe(
      "After 0 s: turns \u221270.46°",
    );
    expect(actSummary({ at: 500, dx: 10 })).toBe("After 0.5 s: moves");
    expect(actSummary({ at: 0, scale: 1.5, seen: false })).toBe("After 0 s: 150% size, hides");
    expect(actSummary({ at: 2000, turn: 10, dy: 3, scale: 0.5 })).toBe(
      "After 2 s: turns 10°, moves, 50% size",
    );
  });

  it("is summed up in French with the comma French numbers have", () => {
    const words = ANIMATE_WORDS_FR.acts.summary;
    expect(actSummary({ at: 1200, turn: 12.5 }, words)).toBe("Après 1,2 s : tourne de 12,5°");
    expect(actSummary({ at: 0, scale: 1.5, seen: false }, words)).toBe(
      "Après 0 s : taille 150 %, se cache",
    );
  });

  it("says of an act with nothing set that it is the way back", () => {
    expect(actSummary({ at: 1500 })).toBe("After 1.5 s: as it was drawn");
    expect(actSummary({ at: 1500, over: 0, ease: "bounce" }), "how is not what").toBe(
      "After 1.5 s: as it was drawn",
    );
  });
});

describe("the list of acts", () => {
  const acts = (count: number): Act[] => Array.from({ length: count }, (_, at) => ({ at }));

  it("takes another until it has eight, and says why not at eight", () => {
    expect(MAX_ACTS).toBe(8);
    expect(canAddAct(acts(0))).toBe(true);
    expect(canAddAct(acts(7))).toBe(true);
    expect(canAddAct(acts(8))).toBe(false);
    expect(ANIMATE_WORDS.acts.full).toContain("Eight");
  });

  it("keeps a pose up while the selection still has that act, and lets it go otherwise", () => {
    expect(keptPose(1, acts(3))).toBe(1);
    expect(keptPose(2, acts(3))).toBe(2);
    expect(keptPose(3, acts(3)), "the act is gone").toBeNull();
    expect(keptPose(0, acts(0))).toBeNull();
    expect(keptPose(0, "mixed"), "no one list to show an act of").toBeNull();
    expect(keptPose(0, undefined), "nothing selected can act").toBeNull();
    expect(keptPose(null, acts(3)), "none was shown").toBeNull();
    expect(keptPose(-1, acts(3))).toBeNull();
  });

  it("can always be added to when the selection's acts differ: each gets its own", () => {
    expect(canAddAct("mixed")).toBe(true);
  });

  it("starts over a breath after the last act is done, and no sooner than two seconds", () => {
    expect(everyDefault([{ at: 0 }]), "400 + 600 is under two seconds").toBe(2000);
    expect(everyDefault([{ at: 0 }, { at: 2000, over: 300 }])).toBe(2900);
    expect(everyDefault([{ at: 1234, over: 0 }]), "to the tenth of a second").toBe(2000);
    expect(everyDefault([{ at: 3333, over: 0 }])).toBe(4000);
    expect(everyDefault([{ at: 5000 }, { at: 0, over: 9000 }]), "the last to be done").toBe(9600);
    // The latest act there can be, done: a breath after it is past the longest a cycle
    // may be, and the default is held to that — it is what the engine would store.
    expect(everyDefault([{ at: MAX_ACT_AT_MS, over: MAX_ACT_OVER_MS }])).toBe(MAX_ACTS_EVERY_MS);
    expect(everyDefault([{ at: MAX_ACT_AT_MS - 1000, over: MAX_ACT_OVER_MS }])).toBe(
      MAX_ACTS_EVERY_MS - 400,
    );
    expect(everyDefault([]), "nothing to wait for").toBe(2000);
  });
});

describe("the scene it is in", () => {
  it("is what Play this scene plays, when all of it is in one", () => {
    expect(sceneToPlay("frame-1")).toBe("frame-1");
    expect(sceneToPlay(null)).toBeNull();
    expect(sceneToPlay("mixed")).toBeNull();
  });

  it("is said when there is none: a thing in no frame is never played", () => {
    expect(sceneNote("frame-1")).toBeNull();
    expect(sceneNote(null)).toBe("Only things in a scene are animated. Put a frame around it.");
    expect(sceneNote("mixed")).toBe("These are not all in one scene: each plays with its own.");
  });

  it("can be made for it, and what it was asked for stays selected", () => {
    const calls: string[] = [];
    const board = (made: string | null) => ({
      getSelection: () => ["picture"],
      wrapSelectionInFrame: () => {
        calls.push("wrap");
        return made;
      },
      select: (ids: string[]) => calls.push(`select ${ids.join()}`),
    });
    putInScene(board("frame-1"));
    expect(calls).toEqual(["wrap", "select picture"]);
    calls.length = 0;
    putInScene(board(null));
    expect(calls, "nothing was wrapped: nothing is selected again").toEqual(["wrap"]);
  });

  it("names its own button where it says how a scene comes to hold something", () => {
    for (const words of [ANIMATE_WORDS_EN, ANIMATE_WORDS_FR]) {
      expect(words.scene.empty).toContain(words.wrap);
    }
  });
});
