/**
 * What a template's board is held to, judged on the engine's own export beside what the
 * script gave (`boards/kit.ts`, `docs/reference/templates.md`).
 *
 * Each rule answers what is wrong, one line a fault, by the name of the thing and with what
 * to do about it: whoever reads it is drawing a board, and has not read this file. Pure, so
 * that `boards.spec.ts` can show each of them a board that breaks it.
 */
import type { SceneElement } from "../board.ts";
import { TEXT_POINTS, type BoardElement, type Drawn } from "./boards/kit.ts";

/** As much of an exported element as the rules read. */
export type Exported = SceneElement & {
  strokeStyle?: string;
  fontFamily?: number;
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

/** Everything wrong with a board, all at once, so that it is corrected all at once. */
export function faults(scene: Scene, drawn: Drawn, offered: Offered): string[] {
  return [
    ...notOffered(scene, drawn, offered),
    ...asGiven(scene, drawn),
    ...onOneAnother(scene, drawn),
    ...letGo(scene, drawn),
    ...offTheSlide(scene, drawn),
    ...outOfOrder(scene, drawn),
    ...tooMuch(scene),
  ];
}
