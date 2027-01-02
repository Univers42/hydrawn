import { describe, expect, it } from "vitest";
import { cleanName } from "../realtime/collabProfile.ts";
import type { AiBoard, EngineEdits } from "./aiBoard.ts";
import {
  AI_CURSOR_COLOR,
  AiPointer,
  aiCursorName,
  pointing,
  whileConnected,
  type AiCursor,
  type BoardPoint,
} from "./aiPointer.ts";

/** A board that does what it is told to answer, and holds one scene. */
function board(over: Partial<AiBoard> = {}): AiBoard {
  return {
    exportJson: () =>
      JSON.stringify({
        elements: [
          { id: "api", x: 120, y: 80 },
          { id: "db", x: 600, y: -40 },
        ],
      }),
    getSelection: () => [],
    insertJson: () => true,
    insertScenes: () => true,
    insertPlaced: () => [["a", "el-1"]],
    editElements: () => ({ edited: [], deleted: [], skipped: [] }),
    screenToWorld: (sx, sy) => ({ x: sx, y: sy }),
    viewSize: () => ({ width: 800, height: 600 }),
    busy: () => false,
    exportPng: () => Promise.resolve(null),
    reveal: () => undefined,
    mermaidToElements: () => Promise.resolve([]),
    ...over,
  };
}

function watched(over: Partial<AiBoard> = {}): { board: AiBoard; points: BoardPoint[] } {
  const points: BoardPoint[] = [];
  return { board: pointing(board(over), (at) => points.push(at)), points };
}

const edits = (list: unknown[]): string => JSON.stringify({ edits: list });
const did = (edited: string[]): EngineEdits => ({ edited, deleted: [], skipped: [] });

describe("where the AI is pointing", () => {
  it("is the point it asked a batch to be centred on", () => {
    const { board, points } = watched();
    board.insertJson("{}", { x: 310, y: -25 });
    board.insertScenes("{}", { x: 7, y: 8 });
    expect(points).toEqual([
      { x: 310, y: -25 },
      { x: 7, y: 8 },
    ]);
  });

  it("is where the first thing it placed exactly was told to be", () => {
    const { board, points } = watched();
    board.insertPlaced(
      JSON.stringify({
        elements: [
          { id: "a", x: 40, y: 900 },
          { id: "b", x: 0, y: 0 },
        ],
      }),
    );
    expect(points).toEqual([{ x: 40, y: 900 }]);
  });

  it("is where an edit moved something to", () => {
    const { board, points } = watched({ editElements: () => did(["db"]) });
    board.editElements(
      edits([
        { id: "api", x: 1, y: 2 },
        { id: "db", x: 700, y: 55 },
      ]),
    );
    // The first edit the engine *applied*, not the first asked for: `api` was skipped.
    expect(points).toEqual([{ x: 700, y: 55 }]);
  });

  it("is where the board has the element, for an edit that names no place", () => {
    const { board, points } = watched({ editElements: () => did(["db"]) });
    board.editElements(edits([{ id: "db", style: { strokeColor: "#e03131" } }]));
    expect(points).toEqual([{ x: 600, y: -40 }]);
    // One axis is no place either: the other comes from the board, and so do both.
    board.editElements(edits([{ id: "db", x: 9 }]));
    expect(points[1]).toEqual({ x: 600, y: -40 });
  });

  it("is where something was, when the AI takes it away", () => {
    const { board, points } = watched({
      editElements: () => ({ edited: [], deleted: ["db"], skipped: ["api"] }),
    });
    board.editElements(
      edits([
        { id: "api", delete: true },
        { id: "db", delete: true },
      ]),
    );
    // The first it did delete, read before it went: afterwards there is nowhere to read.
    expect(points).toEqual([{ x: 600, y: -40 }]);
  });

  it.each([
    ["a batch the board refused", (b: AiBoard) => b.insertJson("{}", { x: 1, y: 2 })],
    ["scenes the board refused", (b: AiBoard) => b.insertScenes("{}", { x: 1, y: 2 })],
    [
      "an exact batch the board refused",
      (b: AiBoard) => b.insertPlaced('{"elements":[{"x":1,"y":2}]}'),
    ],
    [
      "an edit the board was too busy for",
      (b: AiBoard) => b.editElements(edits([{ id: "api", x: 1, y: 2 }])),
    ],
  ])("does not move for %s", (_what, act) => {
    const { board, points } = watched({
      insertJson: () => false,
      insertScenes: () => false,
      insertPlaced: () => null,
      editElements: () => null,
    });
    act(board);
    expect(points).toEqual([]);
  });

  it("does not move for an edit that changed nothing, or for what it cannot read", () => {
    const { board, points } = watched({ editElements: () => did([]) });
    board.editElements(edits([{ id: "ghost", x: 1, y: 2 }]));
    board.insertPlaced("not json");
    board.insertPlaced('{"elements":[{"x":"left","y":2}]}');
    board.insertPlaced('{"elements":[{"x":1,"y":null}]}');
    expect(points).toEqual([]);
  });

  it("passes every answer back as the board gave it", () => {
    const { board } = watched({
      insertPlaced: () => [["a", "el-9"]],
      editElements: () => did(["api"]),
    });
    expect(board.insertJson("{}", { x: 0, y: 0 })).toBe(true);
    expect(board.insertPlaced('{"elements":[{"x":0,"y":0}]}')).toEqual([["a", "el-9"]]);
    expect(board.editElements(edits([{ id: "api", x: 3 }]))).toEqual(did(["api"]));
    expect(board.viewSize()).toEqual({ width: 800, height: 600 });
  });
});

describe("a linked AI's cursor", () => {
  it("is followed only while that AI is connected", () => {
    const points: BoardPoint[] = [];
    const states: string[] = [];
    const heard = whileConnected<{ status: string }>(
      (state) => states.push(state.status),
      (at) => points.push(at),
    );
    heard.onPoint({ x: 1, y: 1 });
    heard.onState({ status: "connected" });
    heard.onPoint({ x: 2, y: 2 });
    // Turned off while a diagram was still being laid out: it lands, and points nowhere —
    // or the cursor that had just left came back for eight seconds with nobody behind it.
    heard.onState({ status: "off" });
    heard.onPoint({ x: 3, y: 3 });
    expect(points).toEqual([{ x: 2, y: 2 }]);
    expect(states, "and every state is passed on").toEqual(["connected", "off"]);
  });
});

describe("the name on the cursor", () => {
  it("is what the AI client called itself, marked as an AI", () => {
    expect(aiCursorName("claude-code/2.1.0")).toBe("claude-code (AI)");
    expect(aiCursorName("Cursor")).toBe("Cursor (AI)");
    expect(aiCursorName("VS Code/1.99")).toBe("VS Code (AI)");
  });

  it("is plain text of a length a flag holds, whatever was said", () => {
    expect(aiCursorName("<img src=x onerror=alert(1)>/9")).toBe("img srcx onerrorale (AI)");
    // A room cuts every name to `NAME_MAX_LENGTH` (`cleanName`), and a name cut there
    // had lost the mark that says it is not a person.
    for (const long of ["a".repeat(200), "abcdefghijklmnopqrstuvwx/1.0"]) {
      const name = aiCursorName(long);
      expect(name.endsWith(" (AI)"), name).toBe(true);
      expect(cleanName(name), "as the room shows it").toBe(name);
    }
    expect(aiCursorName("\u202Eevil\u0000")).toBe("evil (AI)");
  });

  it("is AI when nothing usable was said", () => {
    for (const nothing of ["", "/1.0", "   ", "<>"]) expect(aiCursorName(nothing)).toBe("AI");
  });
});

describe("the cursor over time", () => {
  function clock() {
    let pending: { run: () => void; ms: number } | null = null;
    return {
      timers: {
        set: (run: () => void, ms: number) => {
          pending = { run, ms };
          return pending;
        },
        clear: (handle: unknown) => {
          if (pending === handle) pending = null;
        },
      },
      waiting: () => pending?.ms ?? null,
      fire: () => {
        const due = pending;
        pending = null;
        due?.run();
      },
    };
  }

  it("is shown where the AI works, under its name, and follows it", () => {
    const seen: (AiCursor | null)[] = [];
    const time = clock();
    const pointer = new AiPointer("me:ai", (cursor) => seen.push(cursor), time.timers, 8_000);
    pointer.named("claude-code/2.1.0");
    pointer.at({ x: 10, y: 20 });
    pointer.at({ x: 300, y: 40 });
    expect(seen).toEqual([
      { clientId: "me:ai", name: "claude-code (AI)", color: AI_CURSOR_COLOR, x: 10, y: 20 },
      { clientId: "me:ai", name: "claude-code (AI)", color: AI_CURSOR_COLOR, x: 300, y: 40 },
    ]);
    expect(pointer.current?.x).toBe(300);
  });

  it("leaves a while after the AI's last change, counted from the last", () => {
    const seen: (AiCursor | null)[] = [];
    const time = clock();
    const pointer = new AiPointer("me:ai", (cursor) => seen.push(cursor), time.timers, 8_000);
    pointer.at({ x: 1, y: 1 });
    expect(time.waiting()).toBe(8_000);
    pointer.at({ x: 2, y: 2 });
    expect(time.waiting(), "one wait, restarted").toBe(8_000);
    time.fire();
    expect(seen.at(-1)).toBeNull();
    expect(pointer.current).toBeNull();
    expect(time.waiting()).toBeNull();
  });

  it("leaves at once when told to, and says so once", () => {
    const seen: (AiCursor | null)[] = [];
    const time = clock();
    const pointer = new AiPointer("me:ai", (cursor) => seen.push(cursor), time.timers);
    pointer.leave();
    expect(seen, "nothing to take away").toEqual([]);
    pointer.at({ x: 1, y: 1 });
    pointer.leave();
    pointer.leave();
    expect(seen.filter((cursor) => cursor === null)).toHaveLength(1);
    expect(time.waiting(), "and nothing left waiting to take it away again").toBeNull();
  });
});
