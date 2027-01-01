/**
 * What a template's board is held to, judged on the engine's own export beside what the
 * script gave (`boards/kit.ts`, `docs/reference/templates.md`).
 *
 * Each rule answers what is wrong, one line a fault, by the name of the thing and with what
 * to do about it: whoever reads it is drawing a board, and has not read this file. Pure, so
 * that `boards.spec.ts` can show each of them a board that breaks it.
 */
import type { SceneElement } from "../board.ts";
import { TEXT_POINTS, curve, type BoardElement, type Drawn, type Pt } from "./boards/kit.ts";

/** As much of an exported element as the rules read. */
export type Exported = SceneElement & {
  strokeStyle?: string;
  fontFamily?: number;
  autoResize?: boolean;
  baseFontSize?: number;
  startArrowhead?: string | null;
  figure?: { kind: string; sides?: number; ratio?: number };
  created?: unknown;
  updated?: number;
  versionNonce?: number;
  isDeleted?: boolean;
};

export interface Scene {
  type: string;
  version: number;
  elements: Exported[];
}

/** What the panel offers, read from its own lists in the app (`boards.spec.ts` › `offered`). */
export interface Offered {
  strokes: string[];
  fills: string[];
  papers: string[];
  widths: number[];
  dashes: string[];
  hands: number[];
  fillStyles: string[];
  roundness: (number | null)[];
  fonts: number[];
  aligns: string[];
  verticalAligns: string[];
  heads: string[];
  figures: string[];
  sides: { min: number; max: number };
  ratio: { min: number; max: number };
  enters: string[];
  transitions: string[];
}

export const MOST_ELEMENTS = 250;
export const MOST_BYTES = 200_000;

/** Less than this is the rounding of a measure, and not two things on one another. */
const HAIR = 1;

/**
 * The export with the script's own ids and stamps put back, so that two runs are one file.
 * `given` is the engine's answer: each authored id with the one it gave.
 */
export function asKept(exported: Scene, given: [string, string][], drawn: Drawn): Scene {
  const authored = new Map(given.map(([own, minted]) => [minted, own]));
  const own = new Map(drawn.elements.map((element) => [element.id, element]));
  const back = (value: unknown): unknown => {
    if (typeof value === "string") return authored.get(value) ?? value;
    if (Array.isArray(value)) return value.map(back);
    if (value === null || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, one]) => [key, back(one)]));
  };
  return {
    ...exported,
    elements: exported.elements.map((element) => {
      const kept = back(element) as Exported;
      const script = own.get(kept.id);
      // The day it was made: an absent one is a note with no date (`docs/reference/sticky.md`).
      delete kept.created;
      // A group is given a new id as an element is, and the answer does not pair those.
      if (kept.groupIds && script?.["groupIds"]) {
        kept.groupIds = script["groupIds"] as string[];
      }
      kept.version = 1;
      kept.versionNonce = script?.["versionNonce"] as number;
      kept.updated = 1;
      return kept;
    }),
  };
}

const at = (value: unknown): string => JSON.stringify(value) ?? "nothing";

/**
 * The same value, a place or a length to a hundredth of a unit: the engine reads a number of
 * seventeen digits a hair off the one it wrote, and works out a label's place anew when the
 * fonts are in.
 */
function same(one: unknown, other: unknown): boolean {
  if (typeof one === "number" && typeof other === "number") return Math.abs(one - other) < 0.01;
  if (one === null || other === null || typeof one !== "object" || typeof other !== "object") {
    return one === other;
  }
  const keys = new Set([...Object.keys(one), ...Object.keys(other)]);
  const read = (from: object, key: string) => (from as Record<string, unknown>)[key];
  return [...keys].every((key) => same(read(one, key), read(other, key)));
}

/**
 * Where two scenes part ways: `now` is not what is in the file. For a board laid out
 * `anew`, the place and size of texts are left out: those are the engine's measure of the
 * words in the fonts this machine has (`worldTour.spec.ts` › `unmeasured`).
 */
export function apart(kept: Scene, now: Scene, anew = true): string[] {
  const faults: string[] = [];
  const [ids, there] = [kept, now].map((scene) => scene.elements.map((element) => element.id));
  if (at(ids) !== at(there)) {
    const gone = ids!.filter((id) => !there!.includes(id));
    const fresh = there!.filter((id) => !ids!.includes(id));
    faults.push(`not the same things, or another order: gone ${at(gone)}, new ${at(fresh)}`);
  }
  const byId = new Map(now.elements.map((element) => [element.id, element]));
  for (const element of kept.elements) {
    const other = byId.get(element.id);
    if (!other) continue;
    for (const key of new Set([...Object.keys(element), ...Object.keys(other)])) {
      if (anew && element.type === "text" && ["x", "y", "width", "height"].includes(key)) continue;
      const [was, is] = [element, other].map((one) => one[key as keyof Exported]);
      if (!same(was, is)) {
        faults.push(`${element.id}: ${key} is ${at(was)} in the file, ${at(is)} now`);
      }
    }
  }
  return faults;
}

/** Whatever is on the board and could not have been set there in the panel. */
export function notOffered({ elements }: Scene, drawn: Drawn, offered: Offered): string[] {
  const { called } = drawn;
  const given = new Map(drawn.elements.map((element) => [element.id, element["fontSize"]]));
  return elements.flatMap((element) => {
    const faults: string[] = [];
    const one = (what: string, value: unknown, of: readonly unknown[]) => {
      if (value !== undefined && !of.includes(value)) {
        faults.push(`${called.get(element.id)}: the panel offers no ${what} of ${at(value)}`);
      }
    };
    const range = (what: string, value: number | undefined, { min, max }: typeof offered.sides) => {
      if (value !== undefined && !(value >= min && value <= max)) one(what, value, []);
    };
    // A frame's edge is the engine's own, and no row of the panel's.
    if (element.type === "frame") {
      one("way in", element.scene?.enter, offered.enters);
      one("way to the next scene", element.scene?.transition, offered.transitions);
      return faults;
    }
    const note = element.type === "stickynote";
    one("line colour", element.strokeColor, offered.strokes);
    one("background", element.backgroundColor, note ? offered.papers : offered.fills);
    one("line width", element.strokeWidth, offered.widths);
    one("line style", element.strokeStyle, offered.dashes);
    one("sloppiness", element.roughness, offered.hands);
    one("fill style", element.fillStyle, offered.fillStyles);
    one("edges", element.roundness, offered.roundness);
    if (element.opacity !== undefined && element.opacity % 10 !== 0) {
      one("opacity", element.opacity, []);
    }
    if (element.type === "text") {
      // The size the script gave. One the engine came down to is `asGiven`'s to name.
      one("size of text", given.get(element.id), TEXT_POINTS);
      one("font", element.fontFamily, offered.fonts);
      one("alignment", element.textAlign, offered.aligns);
      one("alignment up and down", element.verticalAlign, offered.verticalAligns);
    }
    if (element.type === "arrow") {
      one("head", element.endArrowhead ?? "none", offered.heads);
      one("tail", element.startArrowhead ?? "none", offered.heads);
    }
    one("shape", element.figure?.kind, offered.figures);
    range("number of sides", element.figure?.sides, offered.sides);
    range("ratio", element.figure?.ratio, offered.ratio);
    return faults;
  });
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function bounds(element: Exported): Bounds {
  const { x, y, width, height, points } = element;
  // An arrow's and a line's x and y are where its first point is.
  const xs = points ? points.map((point) => x + point[0]) : [x, x + width];
  const ys = points ? points.map((point) => y + point[1]) : [y, y + height];
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

const within = (one: Bounds, other: Bounds): boolean =>
  one.left >= other.left - HAIR &&
  one.top >= other.top - HAIR &&
  one.right <= other.right + HAIR &&
  one.bottom <= other.bottom + HAIR;

const overlap = (one: Bounds, other: Bounds): boolean =>
  Math.min(one.right, other.right) - Math.max(one.left, other.left) > HAIR &&
  Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > HAIR;

/** The shapes a person sees as the script gave them: a label kept its size, a box did not grow. */
function asGiven({ elements }: Scene, { elements: scripted, called }: Drawn): string[] {
  const own = new Map(scripted.map((element) => [element.id, element]));
  return elements.flatMap((element) => {
    const script = own.get(element.id) as BoardElement;
    const name = called.get(element.id);
    if (element.type === "text") {
      const wanted = script["fontSize"] as number;
      if (element.fontSize === wanted) return [];
      const holder = own.get(element.containerId ?? "");
      const room = holder ? ` (${holder.width} by ${holder.height})` : "";
      const where = holder ? `${called.get(holder.id)}${room}` : name;
      return [
        `${where}: its words came out at ${element.fontSize} and the script says ${wanted}. ` +
          `Make it wider or taller, or cut the words`,
      ];
    }
    // An arrow, a line and a stroke hold no words that could make them larger.
    if (element.points) return [];
    if (element.width <= script.width + HAIR && element.height <= script.height + HAIR) return [];
    const [was, is] = [script, element].map(
      (one) => `${Math.round(one.width)} by ${Math.round(one.height)}`,
    );
    return [`${name}: it grew from ${was} to ${is} to hold its words. Make it that large, or cut`];
  });
}

/** No text lies on another: two free ones, a label and what was written over it. */
function onOneAnother({ elements }: Scene, { called }: Drawn): string[] {
  const texts = elements.filter((element) => element.type === "text");
  return texts.flatMap((one, index) =>
    texts
      .slice(index + 1)
      .filter((other) => overlap(bounds(one), bounds(other)))
      .map((other) => `${called.get(one.id)} and ${called.get(other.id)} lie on one another`),
  );
}

/** Every arrow holds at both ends, to what the script said, unless it is said to be loose. */
function letGo({ elements }: Scene, { elements: scripted, called, loose }: Drawn): string[] {
  const own = new Map(scripted.map((element) => [element.id, element]));
  return elements
    .filter((element) => element.type === "arrow" && !loose.has(element.id))
    .flatMap((arrow) =>
      (["startBinding", "endBinding"] as const)
        .filter((end) => !arrow[end] || arrow[end] !== own.get(arrow.id)?.[end])
        .map((end) => {
          const which = end === "startBinding" ? "start" : "end";
          return `${called.get(arrow.id)}: its ${which} holds on to nothing`;
        }),
    );
}

/**
 * What is in a frame is inside it, and what stands on it is in it: a slide is shown and
 * exported with what is its own. A shape's words are not named beside their shape.
 */
function offTheSlide({ elements }: Scene, { elements: scripted, called }: Drawn): string[] {
  const own = new Map(scripted.map((element) => [element.id, element]));
  const frames = elements.filter((element) => element.type === "frame");
  const inShape = ({ containerId }: Exported): boolean =>
    containerId != null && own.get(containerId)?.type !== "arrow";
  return elements
    .filter((element) => element.type !== "frame" && !inShape(element))
    .flatMap((element) => {
      const name = called.get(element.id);
      const wanted = own.get(element.id)?.["frameId"] as string | undefined;
      const on = (frame: Exported) => within(bounds(element), bounds(frame));
      if (wanted === undefined) {
        // The engine takes in by itself some of what is put on a frame, as for a hand.
        const frame = frames.find((each) => each.id === element.frameId) ?? frames.find(on);
        return frame ? [`${name}: it stands on ${called.get(frame.id)} and is not in it`] : [];
      }
      const frame = frames.find((each) => each.id === wanted)!;
      if (element.frameId !== wanted || !on(frame)) {
        return [`${name}: it is in ${called.get(wanted)} and sticks out of it`];
      }
      return [];
    });
}

/** The frames stand in the file in the order of the slides, and say so. */
function outOfOrder({ elements }: Scene, { slides }: Drawn): string[] {
  const frames = elements.filter((element) => element.type === "frame");
  const order = frames.map((frame) => frame.id);
  const steps = frames.map((frame) => frame.pathStep);
  return at(order) === at(slides) && steps.every((step, index) => step === index)
    ? []
    : [`the slides are ${at(slides)}, and the file has ${at(order)} numbered ${at(steps)}`];
}

function tooMuch(scene: Scene): string[] {
  const bytes = JSON.stringify(scene).length;
  return [
    ...(scene.elements.length > MOST_ELEMENTS
      ? [`${scene.elements.length} things on the board: at most ${MOST_ELEMENTS}`]
      : []),
    ...(bytes > MOST_BYTES ? [`${bytes} bytes: at most ${MOST_BYTES}`] : []),
  ];
}

// ---------------------------------------------------------------- when its words are written over

/** As long as a name on a line has to be able to get, in letters (`docs/reference/templates.md`). */
export const LONGEST_NAME = 24;

/** `text` again and again until it has `length` letters, a space between. */
export const asLongAs = (text: string, length: number): string =>
  `${text} `
    .repeat(Math.ceil(length / text.length))
    .slice(0, length)
    .trimEnd();

/**
 * The words a board is tried with: for each text that stands by itself, the ones to write in its
 * place. Twice as long, and for a name with lines on it as long as a name may get, and a short one.
 */
export function otherWords({ elements }: Scene): { id: string; text: string }[] {
  return (
    elements
      .filter((element) => element.type === "text" && element.containerId == null)
      // A number alone, `3` or `0..*`, is written over with another number, not a longer one.
      .filter(({ text }) => /\p{L}/u.test(text!))
      .flatMap(({ id, text, autoResize }) => {
        const held = elements.some((one) => one.startBinding === id || one.endBinding === id);
        const lines = text!.split("\n");
        const twice = lines.map((line) => asLongAs(line, line.length * 2 + 1)).join("\n");
        const flat = lines.join(" ");
        const name = held && autoResize !== false;
        const tries = name ? [asLongAs(flat, LONGEST_NAME), flat.slice(0, 3)] : [twice];
        return tries.map((words) => ({ id, text: words }));
      })
  );
}

/** The way a line is drawn, in straight runs: a curved one as the engine curves it. */
export function wayOf({ x, y, points, roundness }: Exported): Pt[] {
  const places = points!.map((point): Pt => [x + point[0]!, y + point[1]!]);
  return roundness != null && places.length > 2 ? curve(places, 16) : places;
}

/** Whether a line that goes `way` enters `box`. */
function enters(way: readonly Pt[], box: Bounds): boolean {
  const [low, high] = [
    [box.left + HAIR, box.top + HAIR],
    [box.right - HAIR, box.bottom - HAIR],
  ] as const;
  return way.slice(1).some((to, index) => {
    const from = way[index]!;
    // What is left of the run once it is cut at the box's sides, as shares of its length.
    let [first, last] = [0, 1];
    for (const axis of [0, 1] as const) {
      const long = to[axis] - from[axis];
      if (long === 0) {
        if (from[axis] <= low[axis] || from[axis] >= high[axis]) return false;
        continue;
      }
      const cuts = [(low[axis] - from[axis]) / long, (high[axis] - from[axis]) / long];
      first = Math.max(first, Math.min(...cuts));
      last = Math.min(last, Math.max(...cuts));
    }
    return first < last;
  });
}

/**
 * How far a line goes back on itself, in units, measured along the straight line between its two
 * ends: 0 for one that is nearer its end at each step, a bend to a side or not.
 */
export function goesBack(way: readonly Pt[]): number {
  const [[x0, y0], [x1, y1]] = [way[0]!, way.at(-1)!];
  const long = Math.hypot(x1 - x0, y1 - y0) || 1;
  let [furthest, back] = [0, 0];
  for (const [x, y] of way) {
    const along = ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / long;
    furthest = Math.max(furthest, along);
    back = Math.max(back, furthest - along);
  }
  return back;
}

/** Further than this from what it holds on to, an end stands in the air. */
const REACH = 12;

/** How far `place` is from `box`: 0 on it and in it. */
const offBox = ([x, y]: Pt, { left, top, right, bottom }: Bounds): number =>
  Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));

/** An arrow that goes through words, turns back on itself, or ends away from what it holds. */
function arrowsAstray({ elements }: Scene, { called, loose }: Drawn): string[] {
  const byId = new Map(elements.map((element) => [element.id, element]));
  const texts = elements.filter((element) => element.type === "text");
  return elements
    .filter((element) => element.type === "arrow")
    .flatMap((one) => {
      const name = called.get(one.id);
      const way = wayOf(one);
      const faults = texts
        .filter((text) => text.containerId !== one.id && enters(way, bounds(text)))
        .map((text) => `${name} goes through ${called.get(text.id)}`);
      if (!one.elbowed && goesBack(way) > HAIR) faults.push(`${name} turns back on itself`);
      if (loose.has(one.id)) return faults;
      for (const [end, place] of [
        ["startBinding", way[0]!],
        ["endBinding", way.at(-1)!],
      ] as const) {
        const which = end === "startBinding" ? "start" : "end";
        const holder = byId.get(one[end] ?? "");
        if (!holder) faults.push(`${name}: its ${which} holds on to nothing`);
        else if (offBox(place, bounds(holder)) > REACH) {
          faults.push(`${name}: its ${which} stands in the air`);
        }
      }
      return faults;
    });
}

/** What is wrong once the word `id` is written over: with the arrows, and where the word stands. */
function roundTheWord(scene: Scene, id: string, drawn: Drawn): string[] {
  const { elements } = scene;
  const byId = new Map(elements.map((element) => [element.id, element]));
  const word = byId.get(id);
  if (!word) return ["the word is gone"];
  const at = bounds(word);
  const faults = arrowsAstray(scene, drawn);
  for (const one of elements) {
    if (one.id === id || one.type === "arrow") continue;
    const line = one.type === "line";
    // On a shape, or on a slide: it may be, and has to stay there (below).
    if (one.type === "frame" || (!line && one.type !== "text" && within(at, bounds(one)))) continue;
    const over = line ? enters(wayOf(one), at) : overlap(at, bounds(one));
    if (over) faults.push(`it runs over ${drawn.called.get(one.id)}`);
  }
  const frame = byId.get(word.frameId ?? "");
  if (frame && !within(at, bounds(frame))) {
    faults.push(`it sticks out of ${drawn.called.get(frame.id)}`);
  }
  return faults;
}

/**
 * What went wrong on a board when `text` was written in the place of the word `id`, as somebody
 * who uses the template does: what is wrong `after` and was not `before`.
 */
export function brokenBy(
  { id, text }: { id: string; text: string },
  before: Scene,
  after: Scene,
  drawn: Drawn,
): string[] {
  const were = new Set(roundTheWord(before, id, drawn));
  return roundTheWord(after, id, drawn)
    .filter((fault) => !were.has(fault))
    .map((fault) => `${drawn.called.get(id)} written over with "${text.replaceAll("\n", " ")}": ${fault}`); // prettier-ignore
}

/** Everything wrong with a board, all at once, so that it is corrected all at once. */
export function faults(scene: Scene, drawn: Drawn, offered: Offered): string[] {
  const all = [
    ...notOffered(scene, drawn, offered),
    ...asGiven(scene, drawn),
    ...onOneAnother(scene, drawn),
    ...letGo(scene, drawn),
    ...arrowsAstray(scene, drawn),
    ...offTheSlide(scene, drawn),
    ...outOfOrder(scene, drawn),
    ...tooMuch(scene),
  ];
  // An arrow that lost what it held breaks two rules, in the same words.
  return [...new Set(all)];
}
