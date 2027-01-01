/**
 * The kit a template's board is written with: `docs/reference/templates.md`.
 *
 * A board is a script: boxes, arrows "from this to that", notes, strokes, each with a place
 * and its words, as a hand would put them. **Nothing here measures or draws.** The engine
 * lays the board out — wraps a label in its box, routes an elbow arrow, runs an end to its
 * shape — and the file kept is its own export; `boards.spec.ts` does that, and holds the two
 * together. What the script gave is kept beside it, so that a label the engine had to
 * shrink, or a box it had to grow, is refused by name and not found by looking.
 *
 * Every choice is a **name** the panel has (`"M"`, `"dashed"`, `"blue"`). The numbers behind
 * the names are written here a second time, because the panel's own lists cannot be read
 * outside the app; that they are still the panel's is checked in the app, on every board.
 *
 * Deterministic: no clock and no chance, so the same script is the same drawing.
 */
import { Pen, type Pt, type StoryElement } from "../worldTour/pen.ts";

export type { Pt };

// ---------------------------------------------------------------- the names

/** The colour picker's grid (`draw-chrome/colors.ts` › `COLOR_PALETTE`), light to dark. */
const SHADES = {
  gray: ["#f8f9fa", "#e9ecef", "#ced4da", "#868e96", "#343a40"],
  red: ["#fff5f5", "#ffc9c9", "#ff8787", "#fa5252", "#e03131"],
  pink: ["#fff0f6", "#fcc2d7", "#f783ac", "#e64980", "#c2255c"],
  grape: ["#f8f0fc", "#eebefa", "#da77f2", "#be4bdb", "#9c36b5"],
  violet: ["#f3f0ff", "#d0bfff", "#9775fa", "#7950f2", "#6741d9"],
  blue: ["#e7f5ff", "#a5d8ff", "#4dabf7", "#228be6", "#1971c2"],
  cyan: ["#e3fafc", "#99e9f2", "#3bc9db", "#15aabf", "#0c8599"],
  teal: ["#e6fcf5", "#96f2d7", "#38d9a9", "#12b886", "#099268"],
  green: ["#ebfbee", "#b2f2bb", "#69db7c", "#40c057", "#2f9e44"],
  yellow: ["#fff9db", "#ffec99", "#ffd43b", "#fab005", "#f08c00"],
  orange: ["#fff4e6", "#ffd8a8", "#ffa94d", "#fd7e14", "#e8590c"],
  bronze: ["#f8f1ee", "#eaddd7", "#d2bab0", "#a18072", "#846358"],
} as const;

/** One of the grid's shades, 1 the lightest: `"gray-2"`. For a drawing, not for a diagram. */
type Shade = `${keyof typeof SHADES}-${1 | 2 | 3 | 4 | 5}` | "white";

/** The panel's five quick picks for a line and for words. */
const LINES = {
  black: "#1e1e1e",
  red: "#e03131",
  green: "#2f9e44",
  blue: "#1971c2",
  orange: "#f08c00",
} as const;
/** The panel's five quick picks for a background. */
const FILLS = {
  none: "transparent",
  red: "#ffc9c9",
  green: "#b2f2bb",
  blue: "#a5d8ff",
  yellow: "#ffec99",
} as const;
/** The five papers of a sticky note. */
const PAPERS = {
  yellow: "#ffdf6b",
  pink: "#fcc2d7",
  green: "#b2f2bb",
  blue: "#a5d8ff",
  orange: "#ffd8a8",
} as const;

export type Line = keyof typeof LINES | Shade;
export type Fill = keyof typeof FILLS | Shade;
export type Paper = keyof typeof PAPERS;

const WIDTHS = { S: 1, M: 2, L: 4 } as const;
const HANDS = { fine: 0, rough: 1, extra: 2 } as const;
const FILL_STYLES = { solid: "solid", hachure: "hachure", cross: "cross-hatch" } as const;
/** Hand-drawn is what the board writes in; `title` is the broad one, for a heading. */
const FONTS = { hand: 5, plain: 6, code: 8, title: 7 } as const;

/** The only sizes of text there are: the panel's four, and three for slides and film. */
export const TEXT_SIZES = { slideTitle: 64, slideBody: 40, sceneTitle: 120 } as const;
export type TextSize = 16 | 20 | 28 | 36 | keyof typeof TEXT_SIZES;
export const TEXT_POINTS: readonly number[] = [16, 20, 28, 36, ...Object.values(TEXT_SIZES)];

export type Arrowhead =
  | "none"
  | "arrow"
  | "triangle"
  | "triangle_outline"
  | "circle"
  | "circle_outline"
  | "diamond"
  | "diamond_outline"
  | "bar"
  | "cardinality_one"
  | "cardinality_many"
  | "cardinality_one_or_many"
  | "cardinality_exactly_one"
  | "cardinality_zero_or_one"
  | "cardinality_zero_or_many";

export type Side = "left" | "right" | "top" | "bottom";

// ---------------------------------------------------------------- what a script says

/** Where a thing is, in the board's own units: its top left corner and its size. */
export interface Place {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Something on the board: what an arrow is drawn to, and what the next thing is put beside. */
export interface Thing extends Place {
  readonly id: string;
}

/** What a thing is in. `in` is only needed outside `inside`. */
interface Held {
  /** The frame it belongs to: it is on that slide, and goes with it. */
  in?: Thing;
}

export interface Look {
  /** The colour of its line. */
  line?: Line;
  fill?: Fill;
  width?: keyof typeof WIDTHS;
  dash?: "solid" | "dashed" | "dotted";
  /** How steady the hand is. */
  hand?: keyof typeof HANDS;
  fillStyle?: keyof typeof FILL_STYLES;
  edges?: "sharp" | "round";
  /** In tens, 0 to 100. */
  opacity?: number;
}

export interface Words {
  size?: TextSize;
  font?: keyof typeof FONTS;
  /** The colour of the words. */
  ink?: Line;
  align?: "left" | "center" | "right";
  valign?: "top" | "middle" | "bottom";
}

export interface BoxOptions extends Place, Look, Words, Held {
  text?: string;
}

export interface FigureOptions extends BoxOptions {
  /** A polygon's sides, a star's points: 3 to 12. */
  sides?: number;
  /** What bends the figure (`docs/reference/figure.md`): 0.05 to 0.95, in hundredths. */
  ratio?: number;
}

export interface NoteOptions extends Place, Words, Held {
  paper?: Paper;
  text: string;
}

/**
 * Words on their own. With no `w` they are as wide as they come out, from `x` on. With a
 * `w` they are wrapped in it — and to be centred or set right they need one, since how wide
 * they come out is the engine's to say and a script cannot centre what it cannot measure.
 *
 * `grows`: `w` is how wide these words come out, and says only where they stand. Whoever writes
 * longer ones there has them on one line, and they grow away from the side they are set to
 * (centred, to both). A word in a `w` cut to itself breaks a longer one. Mind what is there to
 * grow into: `boardRules.ts` › `brokenBy` writes longer words in the place of each.
 */
export type TextOptions = { x: number; y: number; text: string } & Held &
  Pick<Words, "size" | "font" | "ink"> &
  (
    | { w?: undefined; align?: "left"; grows?: undefined }
    | { w: number; align?: "left" | "center" | "right"; grows?: true }
  );

export interface LineOptions extends Omit<Look, "edges">, Held {
  /** A curve through its points, and not straight runs between them. */
  curved?: boolean;
}

export interface StrokeOptions extends Held {
  line?: Line | "none";
  fill?: Fill;
  width?: keyof typeof WIDTHS;
  /** Straight runs between the points, for a thing with corners. */
  sharp?: boolean;
  /** How far the hand strays, in units: 1.2 when not said, 0.4 for something small. */
  wobble?: number;
  opacity?: number;
}

/** A side of a shape, and how far along it: `"right"` is its middle, `["right", 0.25]` higher up. */
export type Anchor = Side | readonly [side: Side, along: number];

export interface ArrowOptions extends Omit<Look, "fill" | "fillStyle" | "edges">, Held {
  /** The side it leaves by. Always said, for an elbow arrow with none runs through its shapes. */
  from?: Anchor;
  /** The side it comes in by. */
  to?: Anchor;
  kind?: "sharp" | "curved" | "elbow";
  text?: string;
  size?: TextSize;
  font?: keyof typeof FONTS;
  ink?: Line;
  /** How far along the arrow its words sit, 0 to 1. The middle when not said. */
  textAt?: number;
  head?: Arrowhead;
  tail?: Arrowhead;
  /** Places it goes through on its way. Not for an elbow arrow, which finds its own. */
  via?: readonly Pt[];
  /** An end is a place and not a shape, on purpose. */
  loose?: true;
}

export interface FrameOptions extends Place {
  /** A film scene: what is said over it, how long it stays once drawn, how things come in. */
  scene?: {
    note?: string;
    /** In seconds. */
    hold?: number;
    enter?: "draw" | "fade" | "pop" | "none" | "build" | "drop" | "slide" | "grow" | "cut";
    transition?: "fly" | "cut";
  };
}

export interface PersonOptions extends Held {
  /** The middle of the head's top. */
  x: number;
  y: number;
  /** From the head's top to the feet. */
  h?: number;
  line?: Line;
  /** Of every line of it: `"L"` for one that is large. */
  width?: keyof typeof WIDTHS;
  /** The colour of the head. */
  fill?: Fill;
  /** Written under the feet. */
  name?: string;
  size?: TextSize;
}

/** A stick figure. An arrow holds on to its `head`: a stroke is nothing an arrow can hold. */
export interface Person extends Place {
  readonly head: Thing;
}

// ---------------------------------------------------------------- what comes of it

/** An element as it is handed to the engine. */
export type BoardElement = StoryElement;

/** One board as its script says it: what the engine is given, and what it is held to. */
export interface Drawn {
  readonly elements: readonly BoardElement[];
  /** The frames' ids, in the order they were made: the slides. */
  readonly slides: readonly string[];
  /** The arrows that were said to hold on to nothing. */
  readonly loose: ReadonlySet<string>;
  /** What to call each element when something is wrong with it: `box "Rent tents"`. */
  readonly called: ReadonlyMap<string, string>;
}

export interface Board {
  readonly id: string;
  /** It is looked through one frame at a time, and has a picture of each. */
  readonly steps: boolean;
  /** The board, made anew: the same every time. */
  draw(): Drawn;
}

/** A template's board. `id` is its file's name and its template's. */
export function board(
  id: string,
  script: (b: Kit) => void,
  options: { steps?: boolean } = {},
): Board {
  return {
    id,
    steps: options.steps ?? false,
    draw() {
      const kit = new Kit(id);
      script(kit);
      return kit.done();
    },
  };
}

// ---------------------------------------------------------------- what a drawing needs

/** A curve through `places`, as many short runs: for an outline that also has corners. */
export function curve(places: readonly Pt[], runs = 8): Pt[] {
  const out: Pt[] = [];
  const at = (i: number) => places[Math.min(Math.max(i, 0), places.length - 1)]!;
  for (let i = 0; i < places.length - 1; i += 1) {
    const [p, q, r, s] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let run = 0; run < runs; run += 1) {
      const t = run / runs;
      const on = (axis: 0 | 1) =>
        0.5 *
        (2 * q[axis] +
          (r[axis] - p[axis]) * t +
          (2 * p[axis] - 5 * q[axis] + 4 * r[axis] - s[axis]) * t * t +
          (3 * q[axis] - p[axis] - 3 * r[axis] + s[axis]) * t * t * t);
      out.push([on(0), on(1)]);
    }
  }
  return [...out, at(places.length - 1)];
}

// ---------------------------------------------------------------- how it is said to the engine

function colour(name: Line | Fill, quick: Readonly<Record<string, string>>): string {
  if (name === "white") return "#ffffff";
  const own = quick[name];
  if (own !== undefined) return own;
  const [family, shade] = name.split("-") as [keyof typeof SHADES, string];
  const found = SHADES[family]?.[Number(shade) - 1];
  if (found === undefined) throw new Error(`there is no colour called "${name}"`);
  return found;
}

const points = (size: TextSize): number => (typeof size === "number" ? size : TEXT_SIZES[size]);
const hundredths = (value: number): number => Math.round(value * 100) / 100;

const slug = (words: string): string =>
  words
    .normalize("NFD")
    .replace(/[^A-Za-z0-9]+/g, "-")
    // One dash at most at either end: every run was made one dash just above.
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 32)
    .replace(/-$/, "");

/** A number from a name, for a seed that is this board's own. */
function seedOf(name: string): number {
  let hash = 0x811c9dc5;
  for (let at = 0; at < name.length; at += 1) {
    hash = Math.imul(hash ^ name.charCodeAt(at), 0x01000193) >>> 0;
  }
  return hash;
}

/**
 * How far outside its side an arrow's end is anchored: what a hand leaves, and enough for an
 * elbow arrow to know which way is out. 4.2 units is `[1.03, 0.5]` on a box 140 wide.
 */
const OUTSIDE = 4.2;

const OUT: Record<Side, Pt> = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] };

/** Where an end is, and which way is out from there. */
interface End {
  at: Pt;
  out: Pt;
  /** The place as a share of the shape's width and height, as an arrow stores it. */
  share: [number, number] | null;
  thing: Thing | null;
}

export class Kit {
  private readonly elements: BoardElement[] = [];
  private readonly slides: string[] = [];
  private readonly loose = new Set<string>();
  /** The texts that say `grows`. */
  private readonly growing = new Set<string>();
  private readonly called = new Map<string, string>();
  /** What cannot hold an arrow, though it was handed one: a line, a stroke. */
  private readonly unheld = new Set<string>();
  private readonly pen: Pen;
  private readonly seed: number;
  private groups: string[] = [];
  private groupCount = 0;
  private frameNow: Thing | null = null;

  constructor(id: string) {
    this.seed = seedOf(id);
    this.pen = new Pen(null, 0, 0, this.seed);
  }

  done(): Drawn {
    const { elements, slides, loose, called } = this;
    return { elements, slides, loose, called };
  }

  // ------------------------------------------------------------ frames and groups

  /** A frame, named. Frames are slides in the order they are made. */
  frame(name: string, { x, y, w, h, scene }: FrameOptions): Thing {
    const frame = this.add(
      "frame",
      `frame "${name}"`,
      name,
      { x, y, w, h },
      {
        strokeColor: "#bbbbbb",
        roughness: 0,
        name,
      },
    );
    if (scene) {
      const { hold, ...rest } = scene;
      frame["scene"] = {
        ...rest,
        ...(hold === undefined ? {} : { hold: Math.round(hold * 1000) }),
      };
    }
    this.slides.push(frame.id);
    return { id: frame.id, x, y, w, h };
  }

  /** Everything made in `draw` is in `frame`, as if each had said `in: frame`. */
  inside(frame: Thing, draw: () => void): void {
    const before = this.frameNow;
    this.frameNow = frame;
    draw();
    this.frameNow = before;
  }

  /** Everything made in `draw` is one group: picked up and moved as one. Groups nest. */
  group<T>(draw: () => T): T {
    this.groupCount += 1;
    // Innermost first: the array is the nesting.
    this.groups = [`group-${this.groupCount}`, ...this.groups];
    const made = draw();
    this.groups = this.groups.slice(1);
    return made;
  }

  // ------------------------------------------------------------ shapes

  box(options: BoxOptions): Thing {
    return this.shape("rectangle", "box", options);
  }

  diamond(options: BoxOptions): Thing {
    return this.shape("diamond", "diamond", options);
  }

  ellipse(options: BoxOptions): Thing {
    return this.shape("ellipse", "ellipse", options);
  }

  figure(
    kind: "polygon" | "star" | "parallelogram" | "trapezoid" | "cylinder" | "document",
    { sides, ratio, ...options }: FigureOptions,
  ): Thing {
    return this.shape("figure", kind, options, {
      figure: {
        kind,
        ...(sides === undefined ? {} : { sides }),
        ...(ratio === undefined ? {} : { ratio }),
      },
    });
  }

  /** A sticky note. */
  note({ paper = "yellow", text, ...options }: NoteOptions): Thing {
    const { x, y, w, h } = options;
    const note = this.add(
      "stickynote",
      `note "${text}"`,
      text,
      { x, y, w, h },
      {
        backgroundColor: PAPERS[paper],
        strokeColor: colour(options.ink ?? "black", LINES),
        roundness: 8,
        baseHeight: h,
        ...this.held(options),
      },
    );
    this.label(note, text, options, { baseFontSize: points(options.size ?? 20) });
    return { id: note.id, x, y, w, h };
  }

  /** A box crossed from corner to corner: where a picture will go. */
  cross(options: Place & Look & Held): Thing {
    return this.group(() => {
      const box = this.box({ edges: "sharp", ...options });
      const { x, y, w, h } = options;
      const line: LineOptions = { ...options, fill: "none" };
      this.line([[x, y], [x + w, y + h]], line); // prettier-ignore
      this.line([[x + w, y], [x, y + h]], line); // prettier-ignore
      return box;
    });
  }

  // ------------------------------------------------------------ words and lines

  /**
   * Puts words above all that is drawn so far. A press reaches some way round a line, and the
   * topmost of what it reaches is taken: small words with lines drawn after them are hard to press.
   */
  front({ id }: Thing): void {
    const at = this.elements.findIndex((element) => element.id === id);
    this.elements.push(...this.elements.splice(at, 1));
  }

  /** Words on their own. */
  text(options: TextOptions): Thing {
    const { x, y, w, text, align = "left" } = options;
    const size = points(options.size ?? 20);
    // Not a measure: a box for the engine to replace, and for an arrow to aim at.
    const lines = text.split("\n");
    const guess = {
      w: w ?? Math.max(...lines.map((line) => line.length)) * size * 0.5,
      h: lines.length * size * 1.25,
    };
    const element = this.add(
      "text",
      `text "${text}"`,
      text,
      { x, y, ...guess },
      {
        ...this.worded(text, options),
        textAlign: align,
        ...(w === undefined || options.grows ? {} : { autoResize: false }),
        ...this.held(options),
      },
    );
    if (options.grows) this.growing.add(element.id);
    return { id: element.id, x, y, ...guess };
  }

  /** A line through `places`. */
  line(places: readonly Pt[], options: LineOptions = {}): Thing {
    return this.path(places, options, {});
  }

  /** A closed line round `places`, filled: a flat shape with corners of its own. */
  closed(places: readonly Pt[], options: LineOptions = {}): Thing {
    return this.path([...places, places[0]!], options, { polygon: true });
  }

  /** A freehand stroke through `places`, as a pen goes. */
  stroke(places: readonly Pt[], options: StrokeOptions = {}): Thing {
    return this.inked("stroke", options, (ink) => this.pen.line(places, ink));
  }

  /** A freehand stroke that comes back to where it began, coloured in with `fill`. */
  blob(places: readonly Pt[], options: StrokeOptions = {}): Thing {
    return this.inked("blob", options, (ink) => this.pen.shape(places, ink));
  }

  /** A round blob, `rx` by `ry` about `(cx, cy)`: a sun, a wheel, a head. */
  round(cx: number, cy: number, rx: number, ry: number, options: StrokeOptions = {}): Thing {
    return this.inked("round", options, (ink) => this.pen.round(cx, cy, rx, ry, ink));
  }

  /** A stick figure, one group. */
  person({ x, y, h = 110, fill = "none", ...options }: PersonOptions): Person {
    const held = options.in ? { in: options.in } : {};
    const { line = "black", width = "M" } = options;
    const head = h * 0.3;
    const [neck, hip, foot, reach] = [y + head, y + h * 0.66, y + h, h * 0.22];
    return this.group(() => {
      const round = this.ellipse({
        x: x - head / 2,
        y,
        w: head,
        h: head,
        line,
        width,
        fill,
        ...held,
      });
      const limb = (...places: Pt[]) => this.stroke(places, { line, width, wobble: 0.6, ...held });
      limb([x, neck], [x, hip]);
      limb([x - reach, y + h * 0.52], [x, y + h * 0.4], [x + reach, y + h * 0.52]);
      limb([x, hip], [x - reach * 0.8, foot]);
      limb([x, hip], [x + reach * 0.8, foot]);
      if (options.name !== undefined) {
        const w = Math.max(h, options.name.length * points(options.size ?? 20) * 0.7);
        const { name: text, size = 20 } = options;
        this.text({ x: x - w / 2, y: foot + 8, w, align: "center", text, size, ...held });
      }
      return { x: x - reach, y, w: reach * 2, h, head: round };
    });
  }

  // ------------------------------------------------------------ arrows

  /**
   * An arrow from one thing to another. `from` and `to` name the side at each end. An end
   * that is a place on the board, and not a thing, is for an arrow that says `loose`.
   */
  arrow(from: Thing | Pt, to: Thing | Pt, options: ArrowOptions = {}): Thing {
    const { kind = "sharp", text, via } = options;
    const between = `arrow from ${this.nameOf(from)} to ${this.nameOf(to)}`;
    const start = this.end(from, options.from, "from", between);
    const end = this.end(to, options.to, "to", between);
    if ((!start.thing || !end.thing) && !options.loose) {
      throw new Error(`${between}: an end holds on to nothing. Give it a shape, or say loose`);
    }
    if (kind === "elbow" && via) {
      throw new Error(`${between}: an elbow arrow finds its own way and takes no via`);
    }
    const way: Pt[] = [
      start.at,
      ...(via ?? (kind === "curved" ? this.bowed(start, end) : [])),
      end.at,
    ];
    const [x0, y0] = start.at;
    const xs = way.map((place) => place[0]);
    const ys = way.map((place) => place[1]);
    const size = { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    const arrow = this.add(
      "arrow",
      between,
      `${this.wordsOf(from)} ${this.wordsOf(to)}`,
      {
        x: hundredths(x0),
        y: hundredths(y0),
        w: hundredths(size.w),
        h: hundredths(size.h),
      },
      {
        ...this.looked(options),
        roundness: kind === "curved" ? 8 : null,
        points: way.map(([x, y]) => [hundredths(x - x0), hundredths(y - y0)]),
        startArrowhead: options.tail ?? "none",
        endArrowhead: options.head ?? "arrow",
        ...(kind === "elbow" ? { elbowed: true } : {}),
        ...(start.thing
          ? { startBinding: start.thing.id, startFixedPoint: start.share, startBindMode: "orbit" }
          : {}),
        ...(end.thing
          ? { endBinding: end.thing.id, endFixedPoint: end.share, endBindMode: "orbit" }
          : {}),
        ...this.held(options),
      },
    );
    if (options.loose) this.loose.add(arrow.id);
    if (text !== undefined) {
      const at = options.textAt === undefined ? {} : { labelPosition: options.textAt };
      this.label(arrow, text, options, at);
    }
    return { id: arrow.id, x: Math.min(...xs), y: Math.min(...ys), ...size };
  }

  private end(to: Thing | Pt, anchor: Anchor | undefined, which: string, between: string): End {
    if (!("id" in to)) return { at: to, out: [0, 0], share: null, thing: null };
    if (this.unheld.has(to.id)) {
      throw new Error(`${between}: an arrow cannot hold on to ${this.nameOf(to)}`);
    }
    if (anchor === undefined) {
      throw new Error(`${between}: say the side with ${which}, or it may run through the shape`);
    }
    const [side, along] = typeof anchor === "string" ? [anchor, 0.5] : anchor;
    const out = OUT[side];
    // Kept as a share of the width, so a word five times as long would push its line five times as
    // far off: on the edge itself the engine leaves its own gap, which is the same at any width.
    const off = this.growing.has(to.id) ? 0 : OUTSIDE;
    const at: Pt = [
      out[0] === 0 ? to.x + to.w * along : to.x + (out[0] > 0 ? to.w : 0) + out[0] * off,
      out[1] === 0 ? to.y + to.h * along : to.y + (out[1] > 0 ? to.h : 0) + out[1] * off,
    ];
    const share = (value: number) => Math.round(value * 10_000) / 10_000;
    return {
      at,
      out,
      share: [share((at[0] - to.x) / to.w), share((at[1] - to.y) / to.h)],
      thing: to,
    };
  }

  /** Two places on the way of a curve that leaves and comes in square to its shapes. */
  private bowed(start: End, end: End): Pt[] {
    const [a, b] = [start.at, end.at];
    const reach = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.4;
    const c: Pt = [a[0] + start.out[0] * reach, a[1] + start.out[1] * reach];
    const d: Pt = [b[0] + end.out[0] * reach, b[1] + end.out[1] * reach];
    const on = (t: number, axis: 0 | 1): number =>
      (1 - t) ** 3 * a[axis] +
      3 * (1 - t) ** 2 * t * c[axis] +
      3 * (1 - t) * t ** 2 * d[axis] +
      t ** 3 * b[axis];
    return [1 / 3, 2 / 3].map((t): Pt => [on(t, 0), on(t, 1)]);
  }

  // ------------------------------------------------------------ the parts of an element

  private shape(type: string, kind: string, options: BoxOptions, more: object = {}): Thing {
    const { x, y, w, h, text } = options;
    const shape = this.add(
      type,
      `${kind} "${text ?? ""}"`,
      text ?? "",
      { x, y, w, h },
      {
        ...this.looked(options),
        roundness: options.edges === "sharp" ? null : 8,
        ...more,
        ...this.held(options),
      },
    );
    if (text !== undefined) this.label(shape, text, options);
    return { id: shape.id, x, y, w, h };
  }

  /** The words in a shape or on an arrow: an element of their own, that belongs to it. */
  private label(holder: BoardElement, text: string, options: Words & Held, more: object = {}) {
    const { x, y, width: w, height: h } = holder;
    const label = this.add(
      "text",
      `the words "${text}"`,
      `${holder.id}-words`,
      { x, y, w, h },
      {
        ...this.worded(text, options),
        ...(options.align ? { textAlign: options.align } : {}),
        ...(options.valign ? { verticalAlign: options.valign } : {}),
        containerId: holder.id,
        ...more,
        ...this.held(options),
      },
    );
    holder["boundTextId"] = label.id;
  }

  private worded(text: string, { size = 20, font = "hand", ink = "black" }: Words) {
    return {
      text,
      originalText: text,
      fontSize: points(size),
      fontFamily: FONTS[font],
      lineHeight: 1.25,
      strokeColor: colour(ink, LINES),
    };
  }

  private looked(look: Look) {
    return {
      strokeColor: colour(look.line ?? "black", LINES),
      backgroundColor: colour(look.fill ?? "none", FILLS),
      fillStyle: FILL_STYLES[look.fillStyle ?? "solid"],
      strokeWidth: WIDTHS[look.width ?? "M"],
      strokeStyle: look.dash ?? "solid",
      roughness: HANDS[look.hand ?? "rough"],
      opacity: look.opacity ?? 100,
    };
  }

  private held(options: Held) {
    const frame = options.in ?? this.frameNow;
    return frame ? { frameId: frame.id } : {};
  }

  private path(places: readonly Pt[], options: LineOptions, more: object): Thing {
    const xs = places.map((place) => place[0]);
    const ys = places.map((place) => place[1]);
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    const place = { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    const line = this.add("line", `line at ${Math.round(x)}, ${Math.round(y)}`, "", place, {
      ...this.looked(options),
      roundness: options.curved ? 8 : null,
      points: places.map(([px, py]) => [hundredths(px - x), hundredths(py - y)]),
      ...more,
      ...this.held(options),
    });
    this.unheld.add(line.id);
    return { id: line.id, ...place };
  }

  /** A stroke of the pen's, made this board's own. */
  private inked(
    kind: string,
    options: StrokeOptions,
    draw: (ink: Parameters<Pen["line"]>[1]) => StoryElement,
  ): Thing {
    const { line = "black", sharp, wobble } = options;
    const drawn = draw({
      stroke: line === "none" ? "transparent" : colour(line, LINES),
      fill: colour(options.fill ?? "none", FILLS),
      width: WIDTHS[options.width ?? "M"],
      opacity: options.opacity ?? 100,
      ...(sharp === undefined ? {} : { sharp }),
      ...(wobble === undefined ? {} : { wobble }),
    });
    const { x, y, width: w, height: h } = drawn;
    const place = { x: hundredths(x), y: hundredths(y), w: hundredths(w), h: hundredths(h) };
    const where = `${kind} at ${Math.round(x)}, ${Math.round(y)}`;
    const { strokeColor, backgroundColor, strokeWidth, opacity } = drawn;
    const stroke = this.add("freedraw", where, "", place, {
      strokeColor,
      backgroundColor,
      strokeWidth,
      opacity,
      points: drawn["points"],
      ...this.held(options),
    });
    this.unheld.add(stroke.id);
    return { id: stroke.id, ...place };
  }

  /** One element, with an id that says what it is, whole but for what `fields` adds. */
  private add(
    type: string,
    called: string,
    words: string,
    { x, y, w, h }: Place,
    fields: object,
  ): BoardElement {
    const count = this.elements.length + 1;
    const stem = [type, slug(words)].filter(Boolean).join("-");
    const id = words === "" || this.called.has(stem) ? `${stem}-${count}` : stem;
    const element: BoardElement = {
      id,
      type,
      x,
      y,
      width: w,
      height: h,
      angle: 0,
      strokeColor: LINES.black,
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      roundness: null,
      seed: (this.seed + count * 7919) % 2 ** 31,
      ...(this.groups.length > 0 ? { groupIds: [...this.groups] } : {}),
      version: 1,
      versionNonce: count,
      updated: 1,
      isDeleted: false,
      ...fields,
    };
    this.called.set(id, called.replaceAll("\n", " "));
    this.elements.push(element);
    return element;
  }

  private nameOf(end: Thing | Pt): string {
    if (!("id" in end)) return `${Math.round(end[0])}, ${Math.round(end[1])}`;
    return this.called.get(end.id) ?? end.id;
  }

  private wordsOf(end: Thing | Pt): string {
    return "id" in end ? end.id.replace(/^[a-z]+-/, "") : "";
  }
}
