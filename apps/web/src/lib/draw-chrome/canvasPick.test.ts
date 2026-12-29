import { describe, expect, it, vi } from "vitest";
import {
  DOUBLE_CLICK_MS,
  IDLE_PICK,
  applyPick,
  cancelPick,
  holdPick,
  pickCursor,
  pickHint,
  pickHoldsPose,
  pickLeave,
  pickPose,
  pickRefusal,
  pickWarning,
  pressPick,
  releasePick,
  resumePick,
  samePick,
  selectionPick,
  settlePick,
  startPick,
  swallowsDoubleClick,
  type PickEngine,
  type PickState,
} from "./canvasPick.ts";

/** A press and its release on the board, as the host's two callbacks give them. */
const press = (state: PickState, button = 0) => pressPick(state, { button });
const release = (state: PickState, x = 500, y = 300, type = "pointerup") =>
  releasePick(state, { type, x, y });

const joint = (ids = ["arm"]) => startPick(IDLE_PICK, { kind: "joint" }, ids);

/** A whole click while picking: claimed, let go, and handed on. */
function click(state: PickState, x = 500, y = 300) {
  const down = press(state);
  const up = release(down.state, x, y);
  return { claim: down.claim, state: up.state, click: up.click };
}

const along = (ids = ["arm"]) => startPick(IDLE_PICK, { kind: "along" }, ids);

const fakeEngine = (): PickEngine => ({
  setJointAt: vi.fn(() => "set" as const),
  cutJointAt: vi.fn(() => true),
  pinToAt: vi.fn(() => true),
  aimActAt: vi.fn(() => true),
  moveActTo: vi.fn(() => true),
  reachActAt: vi.fn(() => false),
});

describe("starting and ending", () => {
  it("picks nothing until a button asks, and then for what is selected", () => {
    expect(IDLE_PICK.picking).toBeNull();
    const state = joint(["arm", "hand"]);
    expect(state.picking).toEqual({ kind: "joint" });
    expect(state.ids).toEqual(["arm", "hand"]);
    // "Add a joint along it…": no joint placed by this run, and none cut yet.
    expect(along().picking).toEqual({ kind: "along", cuts: 0, onEnd: false });
    expect(startPick(IDLE_PICK, { kind: "aim", act: 2 }, ["arm"]).picking).toEqual({
      kind: "aim",
      act: 2,
    });
  });

  it("ends on a second press of the button that started it, with nothing done", () => {
    const again = startPick(joint(), { kind: "joint" }, ["arm"]);
    expect(again.picking).toBeNull();
    expect(again.armed).toBe(false);
    expect(startPick(along(), { kind: "along" }, ["arm"]).picking).toBeNull();
    // A run that has gone on along the stroke is its button's too, however far it got.
    const cut = settlePick(click(joint()).state, "cut", ["forearm"], 0);
    expect(startPick(cut, { kind: "along" }, ["forearm"]).picking).toBeNull();
  });

  it("goes over to another button's picking, and to another act's", () => {
    expect(startPick(joint(), { kind: "pin" }, ["arm"]).picking).toEqual({ kind: "pin" });
    const first = startPick(IDLE_PICK, { kind: "aim", act: 0 }, ["arm"]);
    expect(startPick(first, { kind: "aim", act: 1 }, ["arm"]).picking).toEqual({
      kind: "aim",
      act: 1,
    });
    // Where an act points and where it takes the thing are two buttons of one card.
    expect(startPick(first, { kind: "move", act: 0 }, ["arm"]).picking).toEqual({
      kind: "move",
      act: 0,
    });
    expect(startPick(first, { kind: "reach", act: 0 }, ["arm"]).picking).toEqual({
      kind: "reach",
      act: 0,
    });
  });

  it("tells which button is the one pressed", () => {
    expect(samePick(null, { kind: "joint" })).toBe(false);
    expect(samePick({ kind: "joint" }, { kind: "joint" })).toBe(true);
    expect(samePick({ kind: "along", cuts: 2, onEnd: false }, { kind: "along" })).toBe(true);
    expect(
      samePick({ kind: "along", cuts: 2, onEnd: false }, { kind: "joint" }),
      "the joint is placed: what is waited for now is the next one along",
    ).toBe(false);
    expect(samePick({ kind: "joint" }, { kind: "along" })).toBe(false);
    expect(samePick({ kind: "joint" }, { kind: "pin" })).toBe(false);
    expect(samePick({ kind: "aim", act: 1 }, { kind: "aim", act: 1 })).toBe(true);
    expect(samePick({ kind: "aim", act: 1 }, { kind: "aim", act: 0 }), "another act's").toBe(false);
    expect(samePick({ kind: "aim", act: 1 }, { kind: "reach", act: 1 })).toBe(false);
    expect(samePick({ kind: "move", act: 1 }, { kind: "move", act: 1 })).toBe(true);
    expect(samePick({ kind: "move", act: 1 }, { kind: "move", act: 0 }), "another act's").toBe(
      false,
    );
    expect(samePick({ kind: "move", act: 1 }, { kind: "aim", act: 1 }), "its neighbour").toBe(
      false,
    );
    const moving = startPick(IDLE_PICK, { kind: "move", act: 1 }, ["arm"]);
    expect(startPick(moving, { kind: "move", act: 1 }, ["arm"]).picking, "pressed again").toBe(
      null,
    );
  });

  it("is cancelled whole: nothing armed, nothing held", () => {
    const held = holdPick(press(joint()).state);
    expect(cancelPick(held)).toMatchObject({ picking: null, armed: false, held: false, ids: [] });
  });
});

describe("the press", () => {
  it("is the engine's own while nothing is picked", () => {
    expect(press(IDLE_PICK)).toEqual({ state: IDLE_PICK, claim: false });
  });

  it("is claimed while picking, so the click neither selects nor draws nor drags", () => {
    const { state, claim } = press(joint());
    expect(claim).toBe(true);
    expect(state.armed).toBe(true);
  });

  it("is claimed for the primary button only", () => {
    // 3 and 4 are the mouse's side buttons and 5 a pen's eraser, whose press the host
    // answers by taking the eraser tool: claimed, the tool would never be put back.
    for (const button of [1, 2, 3, 4, 5]) {
      const state = joint();
      expect(press(state, button), `button ${button}`).toEqual({ state, claim: false });
    }
  });
});

describe("the release", () => {
  it("is the click, where the pointer was let go", () => {
    const { click: picked, state } = click(joint(), 412, 288);
    expect(picked).toEqual({ picking: { kind: "joint" }, x: 412, y: 288 });
    expect(state.armed).toBe(false);
    expect(state.held, "the selection is the engine's until it has answered").toBe(true);
  });

  it("is nothing when no press was claimed", () => {
    const state = joint();
    expect(release(state)).toEqual({ state, click: null });
    expect(release(IDLE_PICK)).toEqual({ state: IDLE_PICK, click: null });
  });

  it("is no click when the host only found out the press had ended", () => {
    // `pointerInput.ts` ends a gesture whose release never reached the canvas on the next
    // event that shows it, and hands that event over: a move, a press, anything.
    for (const type of ["pointermove", "pointerdown", "pointercancel"]) {
      const { state, click: picked } = release(press(joint()).state, 1, 1, type);
      expect(picked, type).toBeNull();
      expect(state.armed, type).toBe(false);
      expect(state.picking, "and the picking goes on").toEqual({ kind: "joint" });
    }
  });
});

describe("handing the click to the engine", () => {
  it("calls the one call the picking is for, with the pointer's own pixels", () => {
    const engine = fakeEngine();
    expect(applyPick(engine, { picking: { kind: "joint" }, x: 10.5, y: 20.25 })).toBe("set");
    expect(engine.setJointAt).toHaveBeenCalledWith(10.5, 20.25);
    // A joint along a stroke is a cut and nothing else: never `setJointAt`, which would
    // move the joint to wherever a click that missed the line landed.
    expect(
      applyPick(engine, { picking: { kind: "along", cuts: 1, onEnd: false }, x: 3, y: 4 }),
    ).toBe(true);
    expect(engine.cutJointAt).toHaveBeenCalledWith(3, 4);
    expect(applyPick(engine, { picking: { kind: "pin" }, x: 1, y: 2 })).toBe(true);
    expect(engine.pinToAt).toHaveBeenCalledWith(1, 2);
    expect(applyPick(engine, { picking: { kind: "aim", act: 3 }, x: 5, y: 6 })).toBe(true);
    expect(engine.aimActAt).toHaveBeenCalledWith(3, 5, 6);
    // Where it goes is the engine's `moveActTo`, and never a turn.
    expect(applyPick(engine, { picking: { kind: "move", act: 2 }, x: 9.5, y: 11.25 })).toBe(true);
    expect(engine.moveActTo).toHaveBeenCalledWith(2, 9.5, 11.25);
    expect(applyPick(engine, { picking: { kind: "reach", act: 1 }, x: 7, y: 8 })).toBe(false);
    expect(engine.reachActAt).toHaveBeenCalledWith(1, 7, 8);
    for (const call of Object.values(engine)) expect(call).toHaveBeenCalledTimes(1);
  });
});

describe("what the engine answered", () => {
  it("ends a joint that was set, and one that could not be", () => {
    for (const answer of ["set", null] as const) {
      const done = settlePick(click(joint()).state, answer, ["arm"], 1000);
      expect(done).toMatchObject({ picking: null, held: false, armed: false, actedAt: 1000 });
    }
  });

  it("goes on down the stroke after a cut, for the far piece the engine selected", () => {
    const cut = settlePick(click(joint(["arm"])).state, "cut", ["forearm"], 1000);
    expect(cut.picking).toEqual({ kind: "along", cuts: 1, onEnd: false });
    expect(cut.ids).toEqual(["forearm"]);
    expect(cut.held).toBe(false);
    // The elbow, then the wrist: the next click is `cutJointAt`, and its `true` goes on
    // to the hand.
    const next = click(cut);
    expect(next.click?.picking).toEqual({ kind: "along", cuts: 1, onEnd: false });
    const again = settlePick(next.state, true, ["hand"], 1400);
    expect(again.picking).toEqual({ kind: "along", cuts: 2, onEnd: false });
    expect(again.ids).toEqual(["hand"]);
    // And a click that cuts nothing is the last.
    const done = settlePick(click(again).state, false, ["hand"], 1800);
    expect(done).toMatchObject({ picking: null, actedAt: 1800 });
  });

  it("goes on along the stroke after a joint on its end: shoulder, elbow, wrist", () => {
    const shoulder = settlePick(click(joint(["arm"])).state, "end", ["arm"], 100);
    expect(shoulder.picking).toEqual({ kind: "along", cuts: 0, onEnd: true });
    expect(shoulder.ids, "the same stroke: nothing was cut").toEqual(["arm"]);
    const elbow = settlePick(click(shoulder).state, true, ["forearm"], 200);
    expect(elbow.picking).toEqual({ kind: "along", cuts: 1, onEnd: true });
    const wrist = settlePick(click(elbow).state, true, ["hand"], 300);
    expect(wrist.picking).toEqual({ kind: "along", cuts: 2, onEnd: true });
    expect(wrist.ids).toEqual(["hand"]);
    expect(settlePick(click(wrist).state, false, ["hand"], 400).picking).toBeNull();
  });

  it("takes the words a joint answers only from a joint, and a cut only from a cut", () => {
    // `"set"` — the joint is there, on no end of anything that can be cut — is the last.
    expect(settlePick(click(joint()).state, "set", ["arm"], 0).picking).toBeNull();
    // Along a stroke the answer is a boolean; a word is not a cut.
    for (const answer of ["cut", "end", "set", null, false] as const) {
      expect(settlePick(click(along()).state, answer, ["arm"], 0).picking, `${answer}`).toBeNull();
    }
    // And `true` is no word a joint answers.
    expect(settlePick(click(joint()).state, true, ["arm"], 0).picking).toBeNull();
  });

  it("ends every other picking on its one click, done or not", () => {
    for (const request of [
      { kind: "pin" },
      { kind: "aim", act: 0 },
      { kind: "move", act: 0 },
      { kind: "reach", act: 0 },
    ] as const) {
      for (const answer of [true, false]) {
        const state = click(startPick(IDLE_PICK, request, ["arm"])).state;
        expect(settlePick(state, answer, ["arm"], 5).picking, request.kind).toBeNull();
      }
    }
  });

  it("is a cut only for a joint: `true` from a pin is not one", () => {
    const pin = click(startPick(IDLE_PICK, { kind: "pin" }, ["arm"])).state;
    expect(settlePick(pin, "cut", ["arm"], 5).picking).toBeNull();
    expect(settlePick(pin, "end", ["arm"], 5).picking).toBeNull();
  });
});

describe("the selection changing", () => {
  it("ends the picking when it is somebody else's change", () => {
    expect(selectionPick(joint(["arm"]), ["leg"]).picking).toBeNull();
    expect(selectionPick(joint(["arm"]), []).picking).toBeNull();
    expect(selectionPick(joint(["arm"]), ["arm", "leg"]).picking).toBeNull();
  });

  it("does not, when what is selected is what was — in whatever order", () => {
    const state = joint(["arm", "hand"]);
    expect(selectionPick(state, ["hand", "arm"])).toBe(state);
    expect(selectionPick(IDLE_PICK, ["anything"])).toBe(IDLE_PICK);
  });

  it("is not read while the engine cuts: the far piece being selected ends nothing", () => {
    // `setJointAt` selects the far piece before it returns "cut".
    const applying = click(joint(["arm"])).state;
    expect(selectionPick(applying, ["forearm"])).toBe(applying);
    expect(selectionPick(applying, [])).toBe(applying);
  });

  it("is read again once the engine has answered", () => {
    const cut = settlePick(click(joint(["arm"])).state, "cut", ["forearm"], 0);
    expect(selectionPick(cut, ["forearm"])).toBe(cut);
    expect(selectionPick(cut, ["arm"]).picking, "a click elsewhere").toBeNull();
  });
});

describe("a gesture that takes the press", () => {
  it("drops the press, so a pinch's last lift is nobody's click", () => {
    // The first finger was claimed; the second makes it a pinch (`cancelEngineGesture`).
    const pinching = holdPick(press(joint()).state);
    expect(pinching.armed).toBe(false);
    expect(release(pinching).click).toBeNull();
  });

  it("keeps the picking through the selection being dropped and put back", () => {
    // The engine's cancel clears the selection, and the host selects it again: two events.
    let state = holdPick(joint(["arm"]));
    state = selectionPick(state, []);
    state = selectionPick(state, ["arm"]);
    state = resumePick(state, ["arm"]);
    expect(state.picking).toEqual({ kind: "joint" });
    expect(state.held).toBe(false);
  });

  it("ends it when what comes back is something else", () => {
    // A long press on another thing: the menu's own hit test selected it.
    expect(resumePick(holdPick(joint(["arm"])), ["leg"]).picking).toBeNull();
  });

  it("is nothing to a board that picks nothing", () => {
    expect(holdPick(IDLE_PICK)).toBe(IDLE_PICK);
    expect(resumePick(IDLE_PICK, ["arm"])).toBe(IDLE_PICK);
  });
});

describe("a double-click", () => {
  it("is swallowed while picking: two quick joints are not a text to edit", () => {
    expect(swallowsDoubleClick(joint(), 0)).toBe(true);
  });

  it("is swallowed for a moment after a picked click, and is the board's again after", () => {
    const done = settlePick(click(joint()).state, "set", ["arm"], 1000);
    expect(swallowsDoubleClick(done, 1000 + DOUBLE_CLICK_MS)).toBe(true);
    expect(swallowsDoubleClick(done, 1001 + DOUBLE_CLICK_MS)).toBe(false);
    expect(DOUBLE_CLICK_MS).toBe(500);
  });

  it("is the board's own when nothing was ever picked, or it was only cancelled", () => {
    expect(swallowsDoubleClick(IDLE_PICK, 0)).toBe(false);
    expect(swallowsDoubleClick(cancelPick(joint()), 10)).toBe(false);
  });
});

describe("what a person is shown", () => {
  it("has a crosshair while picking and leaves the cursor alone otherwise", () => {
    expect(pickCursor(joint())).toBe("crosshair");
    expect(pickCursor(IDLE_PICK)).toBeNull();
  });

  it("says what the next click is for, and how to leave", () => {
    expect(pickHint({ kind: "joint" })).toBe("Click where it turns — Esc to cancel");
    expect(pickHint({ kind: "along", cuts: 1, onEnd: false })).toBe(
      "Cut there. Click the next joint along it — Esc to finish",
    );
    expect(pickHint({ kind: "along", cuts: 2, onEnd: true }), "a cut is the last news").toBe(
      "Cut there. Click the next joint along it — Esc to finish",
    );
    expect(pickHint({ kind: "along", cuts: 0, onEnd: true })).toBe(
      "Its joint is on that end. Click the next joint along it — Esc to finish",
    );
    expect(pickHint({ kind: "along", cuts: 0, onEnd: false })).toBe(
      "Click on its line, where the next joint is — Esc to cancel",
    );
    expect(pickHint({ kind: "pin" })).toBe("Click what it is pinned to — Esc to cancel");
    expect(pickHint({ kind: "aim", act: 0 })).toBe("Click where it points — Esc to cancel");
    expect(pickHint({ kind: "move", act: 0 })).toBe("Click where it goes — Esc to cancel");
    expect(pickHint({ kind: "reach", act: 0 })).toBe("Click what it reaches for — Esc to cancel");
  });

  it("says it for a finger where there is no Esc: a tap, and the way out is a button", () => {
    expect(pickHint({ kind: "joint" }, "tap")).toBe("Tap where it turns");
    expect(pickHint({ kind: "along", cuts: 2, onEnd: false }, "tap")).toBe(
      "Cut there. Tap the next joint along it",
    );
    expect(pickHint({ kind: "along", cuts: 0, onEnd: true }, "tap")).toBe(
      "Its joint is on that end. Tap the next joint along it",
    );
    expect(pickHint({ kind: "along", cuts: 0, onEnd: false }, "tap")).toBe(
      "Tap on its line, where the next joint is",
    );
    expect(pickHint({ kind: "pin" }, "tap")).toBe("Tap what it is pinned to");
    expect(pickHint({ kind: "aim", act: 0 }, "tap")).toBe("Tap where it points");
    expect(pickHint({ kind: "move", act: 0 }, "tap")).toBe("Tap where it goes");
    expect(pickHint({ kind: "reach", act: 0 }, "tap")).toBe("Tap what it reaches for");
    for (const picking of [
      { kind: "joint" } as const,
      { kind: "along", cuts: 1, onEnd: false } as const,
      { kind: "along", cuts: 0, onEnd: true } as const,
      { kind: "along", cuts: 0, onEnd: false } as const,
      { kind: "pin" } as const,
      { kind: "aim", act: 0 } as const,
      { kind: "move", act: 0 } as const,
      { kind: "reach", act: 0 } as const,
    ]) {
      expect(pickHint(picking, "tap"), "no key a phone does not have").not.toMatch(/Esc|Click/);
    }
    // The button that leaves: nothing is undone by it once a joint is placed or a stroke
    // has been cut.
    expect(pickLeave({ kind: "joint" })).toBe("Cancel");
    expect(pickLeave({ kind: "along", cuts: 0, onEnd: false })).toBe("Cancel");
    expect(pickLeave({ kind: "along", cuts: 0, onEnd: true })).toBe("Done");
    expect(pickLeave({ kind: "along", cuts: 1, onEnd: false })).toBe("Done");
    expect(pickLeave({ kind: "pin" })).toBe("Cancel");
    expect(pickLeave({ kind: "aim", act: 1 })).toBe("Cancel");
    expect(pickLeave({ kind: "move", act: 1 })).toBe("Cancel");
    expect(pickLeave({ kind: "reach", act: 1 })).toBe("Cancel");
  });

  it("uses a person's words: nothing of how it is built", () => {
    const said = [
      pickHint({ kind: "joint" }),
      pickHint({ kind: "along", cuts: 3, onEnd: false }),
      pickHint({ kind: "pin" }),
      pickHint({ kind: "aim", act: 0 }),
      pickHint({ kind: "move", act: 0 }),
      pickHint({ kind: "move", act: 0 }, "tap"),
      pickRefusal({ kind: "move", act: 0 }, false),
      pickHint({ kind: "reach", act: 0 }),
      pickHint({ kind: "joint" }, "tap"),
      pickHint({ kind: "along", cuts: 3, onEnd: false }, "tap"),
      pickHint({ kind: "pin" }, "tap"),
      pickHint({ kind: "aim", act: 0 }, "tap"),
      pickHint({ kind: "reach", act: 0 }, "tap"),
      pickHint({ kind: "along", cuts: 0, onEnd: true }),
      pickHint({ kind: "along", cuts: 0, onEnd: false }),
      pickRefusal({ kind: "joint" }, null),
      pickRefusal({ kind: "along", cuts: 0, onEnd: false }, false),
      pickRefusal({ kind: "pin" }, false),
      pickRefusal({ kind: "aim", act: 0 }, false),
      pickRefusal({ kind: "reach", act: 0 }, false),
    ].join(" ");
    expect(said).not.toMatch(/\b(bone|rig|keyframe|IK|FK)\b/i);
  });

  it("says when a move was done and put it where it is not seen", () => {
    const move = { kind: "move", act: 0 } as const;
    expect(pickWarning(move, true, true)).toBe(
      "It goes outside its scene there, where it is not seen.",
    );
    // Seen there: nothing to say. Refused: the refusal is what is said.
    expect(pickWarning(move, true, false)).toBeNull();
    expect(pickWarning(move, false, true)).toBeNull();
    // A pointing or a reach moves nothing off its scene by this rule.
    expect(pickWarning({ kind: "aim", act: 0 }, true, true)).toBeNull();
    expect(pickWarning({ kind: "joint" }, "set", true)).toBeNull();
    expect(pickWarning(move, true, true)).not.toMatch(/\b(bone|rig|keyframe|IK|FK)\b/i);
  });

  it("says why a click did nothing, and nothing when it did something", () => {
    expect(pickRefusal({ kind: "joint" }, null)).toBe("A joint cannot be put there.");
    expect(pickRefusal({ kind: "pin" }, false)).toBe("There is nothing there to pin it to.");
    expect(pickRefusal({ kind: "aim", act: 0 }, false)).toBe("It cannot be pointed there.");
    expect(pickRefusal({ kind: "move", act: 0 }, false)).toBe("It cannot be moved there.");
    expect(pickRefusal({ kind: "move", act: 0 }, true)).toBeNull();
    expect(pickRefusal({ kind: "reach", act: 0 }, false)).toBe(
      "It cannot reach: it is not pinned to something with a joint.",
    );
    expect(pickRefusal({ kind: "joint" }, "set")).toBeNull();
    expect(pickRefusal({ kind: "joint" }, "cut")).toBeNull();
    expect(pickRefusal({ kind: "joint" }, "end")).toBeNull();
    // "Add a joint along it…" and a click that missed the line: said.
    expect(pickRefusal({ kind: "along", cuts: 0, onEnd: false }, false)).toBe(
      "That is not on its line, away from both ends: nothing was cut.",
    );
    expect(pickRefusal({ kind: "along", cuts: 0, onEnd: false }, true)).toBeNull();
    // The click that ends a run of joints is how a person says they are done: no notice.
    expect(pickRefusal({ kind: "along", cuts: 1, onEnd: false }, false)).toBeNull();
    expect(pickRefusal({ kind: "along", cuts: 0, onEnd: true }, false)).toBeNull();
    expect(pickRefusal({ kind: "pin" }, true)).toBeNull();
  });

  it("shows the act that is being pointed or moved, and nothing for a joint or a pin", () => {
    // A finger is never over the act's rows, and a phone's sheet shuts for the tap: the
    // picking itself says which pose the board shows.
    expect(pickPose({ kind: "aim", act: 2 })).toBe(2);
    expect(pickPose({ kind: "move", act: 3 }), "where it goes is seen as it is asked").toBe(3);
    expect(pickPose({ kind: "reach", act: 0 })).toBe(0);
    expect(pickPose({ kind: "joint" })).toBeNull();
    expect(pickPose({ kind: "along", cuts: 1, onEnd: false })).toBeNull();
    expect(pickPose({ kind: "pin" })).toBeNull();
    expect(pickPose(null)).toBeNull();
  });

  it("keeps an act's pose up while that act is being pointed", () => {
    expect(pickHoldsPose({ kind: "aim", act: 2 }, 2)).toBe(true);
    expect(pickHoldsPose({ kind: "reach", act: 2 }, 2)).toBe(true);
    expect(pickHoldsPose({ kind: "move", act: 2 }, 2)).toBe(true);
    expect(pickHoldsPose({ kind: "move", act: 2 }, 0), "another act's").toBe(false);
    expect(pickHoldsPose({ kind: "aim", act: 2 }, 1), "another act's").toBe(false);
    expect(pickHoldsPose({ kind: "joint" }, 0)).toBe(false);
    expect(pickHoldsPose({ kind: "pin" }, 0)).toBe(false);
    expect(pickHoldsPose(null, 0)).toBe(false);
  });
});
