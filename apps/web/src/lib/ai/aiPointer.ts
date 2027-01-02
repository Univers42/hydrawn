/**
 * Where a connected AI is working, as a cursor with its name on it.
 *
 * A person watching their board being drawn on by a program in a terminal sees shapes
 * appear with nothing to say who made them or where to look next. Other people in a live
 * room see less: the changes arrive as the host's own. So the AI gets what every other
 * collaborator has — a cursor, named, that goes where it works and leaves when it stops.
 *
 * Nothing here computes a position. The cursor is put where the AI *said*: the point it
 * asked a batch to be centred on, the coordinates of the first thing it placed, the place
 * it moved something to — or, for an edit that names no place, where the engine has that
 * element. It is a pointer to "here", not a measure of anything.
 */
import { NAME_MAX_LENGTH } from "../realtime/collabProfile.ts";
import type { AiBoard, EngineEdits } from "./aiBoard.ts";

export interface BoardPoint {
  x: number;
  y: number;
}

/** The AI's cursor as the surface draws it, beside the room's other cursors. */
export interface AiCursor {
  clientId: string;
  name: string;
  color: string;
  x: number;
  y: number;
}

/** A violet no palette colour of the room's is, so the AI is not mistaken for a person. */
export const AI_CURSOR_COLOR = "#7048e8";

/** How long the cursor stays after the AI's last change before it leaves. */
export const AI_CURSOR_LINGER_MS = 8_000;

const AI_MARK = " (AI)";
/** The room cuts a name at `NAME_MAX_LENGTH` (`cleanName`); the mark has to be inside it. */
const NAME_CHARS = NAME_MAX_LENGTH - AI_MARK.length;

/**
 * The name on the cursor, from what the AI client called itself when it connected
 * (`clientInfo.name` and version, `packages/ai-link`): `claude-code/2.1.0` is
 * "claude-code". It is whatever a program on the person's own machine chose to say, shown
 * as text and nothing else, and cut to a length a cursor's flag can hold.
 */
export function aiCursorName(client: string): string {
  // Printable characters only: a name is drawn on a board other people are looking at.
  const said = (client.split("/")[0] ?? "")
    .replace(/[^\p{L}\p{N} ._-]/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  // Cut by character, as the room cuts it, and trimmed again: a cut can end on a space.
  const cut = Array.from(said).slice(0, NAME_CHARS).join("").trim();
  return cut ? `${cut}${AI_MARK}` : "AI";
}

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function point(value: unknown): BoardPoint | null {
  const at = record(value);
  if (!at) return null;
  const { x, y } = at;
  return typeof x === "number" && typeof y === "number" && Number.isFinite(x) && Number.isFinite(y)
    ? { x, y }
    : null;
}

function parsed(json: string): Record<string, unknown> | null {
  try {
    return record(JSON.parse(json));
  } catch {
    return null;
  }
}

function first(list: unknown): unknown {
  return Array.isArray(list) ? list[0] : undefined;
}

/** Where the first element of a scene the AI placed says it is. */
function placedAt(json: string): BoardPoint | null {
  return point(first(parsed(json)?.elements));
}

/**
 * Where an edit happened: the place its first applied edit moved something to, or, when it
 * named none, where the board has that element now.
 */
function editedAt(board: AiBoard, json: string, done: EngineEdits): BoardPoint | null {
  const id = done.edited[0];
  if (id === undefined) return null;
  const edits = parsed(json)?.edits;
  const edit = Array.isArray(edits) ? edits.map(record).find((each) => each?.id === id) : null;
  const moved = point(edit);
  if (moved) return moved;
  const scene = parsed(board.exportJson())?.elements;
  const element = Array.isArray(scene) ? scene.map(record).find((each) => each?.id === id) : null;
  return point(element);
}

/** Whether `json` asks for anything to be deleted. */
function deletes(json: string): boolean {
  const edits = parsed(json)?.edits;
  return Array.isArray(edits) && edits.some((each) => record(each)?.delete === true);
}

/** Where everything on the board is, by id. */
function places(board: AiBoard): Map<string, BoardPoint> {
  const scene = parsed(board.exportJson())?.elements;
  const at = new Map<string, BoardPoint>();
  for (const each of Array.isArray(scene) ? scene : []) {
    const element = record(each);
    const where = point(element);
    if (typeof element?.id === "string" && where) at.set(element.id, where);
  }
  return at;
}

/**
 * `onPoint`, heard only while a linked AI is connected, and `onState` passed on as it is.
 *
 * A tool already running when the link is turned off is let finish (`PageLink`): a
 * diagram still being laid out lands a moment later, and pointed where it landed — which
 * brought back, for eight seconds and to the whole room, the cursor that had just left.
 */
export function whileConnected<State extends { status: string }>(
  onState: (state: State) => void,
  onPoint: (at: BoardPoint) => void,
): { onState: (state: State) => void; onPoint: (at: BoardPoint) => void } {
  let connected = false;
  return {
    onState(state) {
      connected = state.status === "connected";
      onState(state);
    },
    onPoint(at) {
      if (connected) onPoint(at);
    },
  };
}

/**
 * `board`, with `onPoint` told where each change the AI makes through it lands. Reads go
 * through untouched, and so does a change the board refused: the cursor follows what
 * happened, not what was asked.
 */
export function pointing(board: AiBoard, onPoint: (at: BoardPoint) => void): AiBoard {
  const tell = (at: BoardPoint | null): void => {
    if (at) onPoint(at);
  };
  return {
    ...board,
    insertJson(json, at) {
      const placed = board.insertJson(json, at);
      if (placed) tell(at);
      return placed;
    },
    insertScenes(json, at) {
      const placed = board.insertScenes(json, at);
      if (placed) tell(at);
      return placed;
    },
    insertPlaced(json) {
      const placed = board.insertPlaced(json);
      if (placed && placed.length > 0) tell(placedAt(json));
      return placed;
    },
    editElements(json) {
      // Where a thing is can only be read while it is there.
      const before = deletes(json) ? places(board) : null;
      const done = board.editElements(json);
      if (done) {
        const gone = done.deleted[0];
        tell(
          editedAt(board, json, done) ??
            (before && gone !== undefined ? (before.get(gone) ?? null) : null),
        );
      }
      return done;
    },
  };
}

export interface PointerTimers {
  set(run: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const systemTimers: PointerTimers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * The AI's cursor over time: shown where it last worked, gone a few seconds after it
 * stops, gone at once when it disconnects. `onChange` hears every move and the leaving
 * (`null`); what to do with them — draw it, send it to the room — is the surface's.
 */
export class AiPointer {
  private cursor: AiCursor | null = null;
  private leaving: unknown = null;
  private name = "AI";

  constructor(
    private readonly clientId: string,
    private readonly onChange: (cursor: AiCursor | null) => void,
    private readonly timers: PointerTimers = systemTimers,
    private readonly lingerMs = AI_CURSOR_LINGER_MS,
  ) {}

  get current(): AiCursor | null {
    return this.cursor;
  }

  /** Who the cursor belongs to, as the client that is connected called itself. */
  named(client: string): void {
    this.name = aiCursorName(client);
  }

  /** The AI changed something at `at`. */
  at(at: BoardPoint): void {
    this.cursor = {
      clientId: this.clientId,
      name: this.name,
      color: AI_CURSOR_COLOR,
      x: at.x,
      y: at.y,
    };
    this.onChange(this.cursor);
    if (this.leaving !== null) this.timers.clear(this.leaving);
    this.leaving = this.timers.set(() => {
      this.leaving = null;
      this.leave();
    }, this.lingerMs);
  }

  /** The AI is gone, or has been quiet long enough: the cursor goes. */
  leave(): void {
    if (this.leaving !== null) {
      this.timers.clear(this.leaving);
      this.leaving = null;
    }
    if (!this.cursor) return;
    this.cursor = null;
    this.onChange(null);
  }
}
