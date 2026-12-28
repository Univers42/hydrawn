/**
 * A felt-tip pen and a box of markers, for a story that is drawn by a script.
 *
 * `worldTour.spec.ts` builds its board from these: every line is a freehand stroke through
 * points a hand might have made — a curve through a few places, with a little wobble — and
 * every colour is a closed stroke with a fill, which the engine lays in with a marker when
 * the scene is played (`docs/reference/playback.md`). Nothing here draws: it only says
 * where the pen went, in the order it went there, which is also the order a scene plays in.
 *
 * Deterministic: the wobble comes from a seeded generator, so the same script is the same
 * drawing, stroke for stroke, every time it runs.
 *
 * A stroke can also be told how it **moves** once it is drawn (`docs/reference/motion.md`):
 * the pen only writes the word — `sway`, `flap`, `wave` — on the element. Where the thing is
 * at a moment is the engine's to work out, and nothing here computes a position in time.
 */

export type Pt = readonly [number, number];

export interface Entrance {
  kind?: "draw" | "fade" | "pop" | "none" | "build" | "drop" | "slide" | "grow";
  speed?: "slow" | "normal" | "fast";
  with?: boolean;
}

/**
 * How a thing keeps moving once it has arrived, while its scene is played: the engine's
 * `Motion` (`engine/src/types.ts`), less `together` — that one is said by where the motion
 * is given, on a stroke or on a whole `together`.
 */
export interface Motion {
  kind: "sway" | "bob" | "drift" | "wave" | "swing" | "flap" | "dance" | "spin" | "pulse" | "boil";
  speed?: "slow" | "normal" | "fast";
  amount?: "small" | "normal" | "big";
}

/** The most motions the engine reads off one element: its `MAX_MOTIONS`. */
const MAX_MOTIONS = 3;

const motions = (motion: Motion | readonly Motion[] | undefined): readonly Motion[] => {
  if (motion === undefined) return [];
  return "kind" in motion ? [motion] : motion;
};

export interface StoryElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  [field: string]: unknown;
}

export interface Ink {
  /** The line's colour; `"transparent"` for a colour with no edge. */
  stroke?: string;
  /** The marker's colour: a closed stroke is filled with it. */
  fill?: string;
  /** The line's width, in drawing units. */
  width?: number;
  /** Straight runs between the points, not a curve through them. */
  sharp?: boolean;
  /** How far the hand strays from the path, in drawing units. */
  wobble?: number;
  enter?: Entrance;
  /**
   * How this stroke moves by itself: an arm that swings, a wing that flaps. It turns about
   * its **first** place — a limb is drawn from the shoulder out.
   */
  motion?: Motion | readonly Motion[];
  /** Its opacity, 0 to 100. */
  opacity?: number;
}

export const INK = "#1e1e1e";

/** mulberry32: small, fast, and the same on every machine. */
function generator(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How far apart the samples of a stroke are, in drawing units. */
const STEP = 6;

/** A point on the Catmull-Rom curve through `p1` and `p2`, `t` of the way from one to the other. */
function spline(p0: Pt, p1: Pt, p2: Pt, p3: Pt, t: number): [number, number] {
  const t2 = t * t;
  const t3 = t2 * t;
  const axis = (a: number, b: number, c: number, d: number) =>
    0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
  return [axis(p0[0], p1[0], p2[0], p3[0]), axis(p0[1], p1[1], p2[1], p3[1])];
}

/** The pen's path through `places`: a curve through them, or straight runs between them. */
function path(places: readonly Pt[], closed: boolean, sharp: boolean): [number, number][] {
  const count = places.length;
  const at = (index: number): Pt =>
    closed
      ? places[((index % count) + count) % count]!
      : places[Math.min(Math.max(index, 0), count - 1)]!;
  const runs = closed ? count : count - 1;
  const out: [number, number][] = [];
  for (let run = 0; run < runs; run += 1) {
    const [from, to] = [at(run), at(run + 1)];
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / STEP));
    for (let step = 0; step < steps; step += 1) {
      const t = step / steps;
      out.push(
        sharp
          ? [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t]
          : spline(at(run - 1), from, to, at(run + 2), t),
      );
    }
  }
  const last = at(runs);
  out.push([last[0], last[1]]);
  return out;
}

/** One scene's worth of drawing, in the scene's own coordinates. */
export class Pen {
  readonly elements: StoryElement[] = [];
  private count = 0;
  private readonly random: () => number;
  private group: string | null = null;

  /** What its elements' ids begin with. */
  private get name(): string {
    return this.frameId ?? "cover";
  }

  /**
   * `frameId` is the scene everything belongs to — `null` for what is in no scene, and so
   * is always there — and `(left, top)` where that scene's frame is on the board: what is
   * drawn at `(0, 0)` lands on the frame's corner.
   */
  private readonly frameId: string | null;

  /**
   * Whether what this pen draws can move. Only what is in a scene does
   * (`docs/reference/motion.md` › "What moves, and when"), so a pen in no scene writes no
   * motion at all, whatever it is asked for: the cover's Mia and Pip are drawn by the same
   * `cast.ts` as the ones in the story, and would otherwise carry a bob and a swing that
   * nothing ever plays and the panel shows as set.
   */
  private get moves(): boolean {
    return this.frameId !== null;
  }
  private readonly left: number;
  private readonly top: number;

  /**
   * A vignette: everything drawn is made `by` times its size about `about`, lines and
   * letters with it — a small drawing in the middle of a white page, as the series this is
   * modelled on composes every one of its pictures.
   */
  private readonly vignette: { about: Pt; by: number } | null;
  private groups = 0;

  constructor(
    frameId: string | null,
    left: number,
    top: number,
    seed: number,
    vignette: { about: Pt; by: number } | null = null,
  ) {
    this.frameId = frameId;
    this.left = left;
    this.top = top;
    this.random = generator(seed);
    this.vignette = vignette;
  }

  /** A length, at the vignette's scale. */
  private sized(length: number): number {
    return length * (this.vignette?.by ?? 1);
  }

  /** A place, moved to where the vignette's scale puts it. */
  private placed(point: readonly [number, number]): [number, number] {
    if (!this.vignette) return [point[0], point[1]];
    const { about, by } = this.vignette;
    return [about[0] + (point[0] - about[0]) * by, about[1] + (point[1] - about[1]) * by];
  }

  /**
   * Everything drawn inside `draw` is one thing: it moves as one when it is picked up, and
   * when the scene is played it arrives as one drawing, its strokes end to end in a single
   * short entrance — `enter` says how, when it is not simply drawn in its turn. A group
   * inside a group belongs to the outer one.
   *
   * `motion` is how the whole of it moves **as one body**: a bird that bobs, bobs as a
   * bird. It is written on every member, marked `together` — the engine reads it off the
   * first and moves them all about the box round the lot — after whatever a member does by
   * itself, so a wing flaps on a body that bobs.
   */
  together(
    name: string,
    draw: () => void,
    enter?: Entrance,
    motion?: Motion | readonly Motion[],
  ): void {
    if (this.group !== null) {
      draw();
      return;
    }
    this.groups += 1;
    this.group = `${this.name}-${name}-${this.groups}`;
    const first = this.elements.length;
    draw();
    this.group = null;
    // A group enters the way its first member says.
    const leader = this.elements[first];
    if (enter && leader) leader["enter"] = enter;
    const asOne = motions(motion).map((one) => ({ ...one, together: true }));
    if (asOne.length === 0 || !this.moves) return;
    for (const member of this.elements.slice(first)) {
      const own = (member["motion"] as Motion[] | undefined) ?? [];
      if (own.length + asOne.length > MAX_MOTIONS) {
        throw new Error(`${member.id} is moved in more ways than the engine reads`);
      }
      member["motion"] = [...own, ...asOne];
    }
  }

  private add(type: string, x: number, y: number, width: number, height: number, ink: Ink) {
    this.count += 1;
    const element: StoryElement = {
      id: `${this.name}-${this.count}`,
      type,
      x: x + this.left,
      y: y + this.top,
      width,
      height,
      angle: 0,
      strokeColor: ink.stroke ?? INK,
      backgroundColor: ink.fill ?? "transparent",
      fillStyle: "solid",
      strokeWidth: this.sized(ink.width ?? 4),
      strokeStyle: "solid",
      // The marker is a little off the line, as a hand's is.
      roughness: 1,
      opacity: ink.opacity ?? 100,
      roundness: null,
      seed: Math.floor(this.random() * 2 ** 31),
      groupIds: this.group ? [this.group] : [],
      version: 1,
      versionNonce: Math.floor(this.random() * 2 ** 31),
      updated: 1,
      isDeleted: false,
    };
    if (this.frameId !== null) element["frameId"] = this.frameId;
    if (ink.enter) element["enter"] = ink.enter;
    const own = motions(ink.motion);
    if (own.length > 0 && this.moves) element["motion"] = own.map((one) => ({ ...one }));
    this.elements.push(element);
    return element;
  }

  /** The pen's path as a hand follows it: a little off it, and never twice the same way. */
  private wobbled(points: readonly Pt[], wobble: number): [number, number][] {
    const [phaseX, phaseY] = [this.random() * 7, this.random() * 7];
    const [paceX, paceY] = [28 + this.random() * 24, 34 + this.random() * 26];
    let travelled = 0;
    let before: Pt | null = null;
    return points.map((point) => {
      if (before) travelled += Math.hypot(point[0] - before[0], point[1] - before[1]);
      before = point;
      return [
        point[0] + wobble * Math.sin(travelled / paceX + phaseX),
        point[1] + wobble * Math.cos(travelled / paceY + phaseY),
      ];
    });
  }

  private stroke(places: readonly Pt[], closed: boolean, ink: Ink): StoryElement {
    const samples = this.wobbled(path(places, closed, ink.sharp ?? false), ink.wobble ?? 1.2);
    // A loop ends exactly where it began, or it is not one and takes no colour.
    if (closed) samples[samples.length - 1] = [samples[0]![0], samples[0]![1]];
    return this.drawn(samples, ink);
  }

  /** A freehand stroke through `samples`, which are where the pen was. */
  private drawn(samples: [number, number][], ink: Ink): StoryElement {
    samples.forEach((point, index) => {
      samples[index] = this.placed(point);
    });
    const xs = samples.map((point) => point[0]);
    const ys = samples.map((point) => point[1]);
    const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
    const element = this.add(
      "freedraw",
      minX,
      minY,
      Math.max(...xs) - minX,
      Math.max(...ys) - minY,
      ink,
    );
    element["points"] = samples.map(([x, y]) => [
      Math.round((x - minX) * 100) / 100,
      Math.round((y - minY) * 100) / 100,
    ]);
    return element;
  }

  /** A line through `places`. */
  line(places: readonly Pt[], ink: Ink = {}): StoryElement {
    return this.stroke(places, false, ink);
  }

  /** A closed line round `places`, coloured in when `ink.fill` is given. */
  shape(places: readonly Pt[], ink: Ink = {}): StoryElement {
    return this.stroke(places, true, ink);
  }

  /**
   * A limb with what is on the end of it — an arm and its hand — as **one** stroke: out
   * along the limb, round the hand, and back the way it came. One stroke, because a stroke
   * that swings is bent about its first place by the engine, and a hand drawn apart would
   * be left in the air by the arm that carried it. And a closed one, ending where it began,
   * so the hand takes its colour: the way out and the way back enclose nothing.
   */
  limb(places: readonly Pt[], radius: number, ink: Ink = {}): StoryElement {
    const hand = places[places.length - 1]!;
    const before = places[places.length - 2]!;
    // The wrist: where the limb meets the hand, on the side it comes from.
    const from = Math.atan2(before[1] - hand[1], before[0] - hand[0]);
    const round = (angle: number): Pt => [
      hand[0] + radius * Math.cos(angle),
      hand[1] + radius * Math.sin(angle),
    ];
    const out = this.wobbled(
      path([...places.slice(0, -1), round(from)], false, ink.sharp ?? false),
      ink.wobble ?? 1.2,
    );
    const turns = Math.max(8, Math.ceil((radius * Math.PI * 2) / STEP));
    const samples: [number, number][] = [...out];
    for (let turn = 1; turn < turns; turn += 1) {
      const [px, py] = round(from + (turn / turns) * Math.PI * 2);
      samples.push([px, py]);
    }
    for (let back = out.length - 1; back >= 0; back -= 1) {
      samples.push([out[back]![0], out[back]![1]]);
    }
    return this.drawn(samples, ink);
  }

  /**
   * A block with straight sides and `corners`: a stone, a brick. Coloured in when
   * `ink.fill` is given.
   *
   * Not `shape` with `sharp`, though it is nearly that. The engine fills a freehand line
   * from an outline it first simplifies and then rounds between what is left
   * (`render/path_data.rs` › `freehand_outline`, `smooth_closed_outline`): right for a
   * line a hand drew, which is never straight, but a side that is perfectly straight is
   * reduced to its two ends, and the rounding then cuts every corner off from the middle
   * of one side to the middle of the next — a brick comes out a cushion. So each side
   * bows out by a hair, from a little after one corner to a little before the next: enough
   * that the points beside a corner are kept, and the corner with them.
   */
  block(corners: readonly Pt[], ink: Ink = {}): StoryElement {
    // How far from a corner a side starts to bow, and by how much.
    const [near, bow] = [10, 2.4];
    // Twice the area, signed: which way round the corners go, and so which side is out.
    const turning = corners.reduce((sum, [x, y], index) => {
      const [nx, ny] = corners[(index + 1) % corners.length]!;
      return sum + (x * ny - nx * y);
    }, 0);
    const out = turning > 0 ? 1 : -1;
    const places: Pt[] = [];
    corners.forEach((corner, index) => {
      const next = corners[(index + 1) % corners.length]!;
      const [dx, dy] = [next[0] - corner[0], next[1] - corner[1]];
      const length = Math.hypot(dx, dy);
      const [ux, uy] = [dx / length, dy / length];
      const bowed = (along: number): Pt => [
        corner[0] + ux * along + uy * bow * out,
        corner[1] + uy * along - ux * bow * out,
      ];
      places.push(corner);
      // A side too short for two takes one, in its middle.
      if (length > near * 3) places.push(bowed(near), bowed(length - near));
      else places.push(bowed(length / 2));
    });
    return this.stroke(places, true, { ...ink, sharp: true });
  }

  /** A dashed line through `places`, curved: a route on a map. */
  route(places: readonly Pt[], ink: Ink = {}): StoryElement {
    const xs = places.map((point) => point[0]);
    const ys = places.map((point) => point[1]);
    const [minX, minY] = [Math.min(...xs), Math.min(...ys)];
    const element = this.add(
      "line",
      minX,
      minY,
      Math.max(...xs) - minX,
      Math.max(...ys) - minY,
      ink,
    );
    Object.assign(element, {
      points: places.map(([x, y]) => [x - minX, y - minY]),
      roundness: 8,
      strokeStyle: "dashed",
    });
    return element;
  }

  /** A patch of colour with no edge: a cheek, a shadow, a wash of sky. */
  wash(places: readonly Pt[], fill: string, ink: Ink = {}): StoryElement {
    return this.stroke(places, true, { stroke: "transparent", width: 1, ...ink, fill });
  }

  /** A round thing, `rx` by `ry` about `(cx, cy)`. */
  round(cx: number, cy: number, rx: number, ry: number, ink: Ink = {}): StoryElement {
    const places: Pt[] = [];
    const turns = Math.max(6, Math.min(14, Math.round((rx + ry) / 9)));
    // Not from the top: a hand starts a circle a little to one side of it.
    const start = -2.1;
    for (let i = 0; i < turns; i += 1) {
      const angle = start + (i / turns) * Math.PI * 2;
      places.push([cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]);
    }
    return this.stroke(places, true, ink);
  }

  /** A dot: a round thing filled with its own ink. */
  dot(cx: number, cy: number, radius: number, ink: Ink = {}): StoryElement {
    return this.round(cx, cy, radius, radius, {
      width: 2,
      wobble: 0.3,
      fill: ink.stroke ?? INK,
      ...ink,
    });
  }

  /**
   * Words, written where they are put. The size is the font's; the box is an estimate —
   * the engine measures the text itself when it lays it out.
   */
  write(
    x: number,
    y: number,
    words: string,
    size: number,
    ink: Ink & { align?: "left" | "center" } = {},
  ): StoryElement {
    const lines = words.split("\n");
    const fontSize = this.sized(size);
    const width = Math.max(...lines.map((line) => line.length)) * fontSize * 0.55;
    const height = lines.length * fontSize * 1.25;
    const [px, py] = this.placed([x, y]);
    const left = ink.align === "center" ? px - width / 2 : px;
    const element = this.add("text", left, py, width, height, { ...ink, width: 2 });
    Object.assign(element, {
      text: words,
      originalText: words,
      fontSize,
      // Excalifont: the hand-written face.
      fontFamily: 5,
      lineHeight: 1.25,
      textAlign: ink.align ?? "left",
      roughness: 0,
    });
    return element;
  }

  /**
   * A speech bubble with its tail towards whoever is speaking, and what they say in it.
   * The bubble is sized for the words; the words are written once the bubble is drawn.
   */
  say(x: number, y: number, words: string, towards: Pt, ink: { size?: number } = {}): void {
    const size = ink.size ?? 26;
    const lines = words.split("\n");
    const textWidth = Math.max(...lines.map((line) => line.length)) * size * 0.55;
    const textHeight = lines.length * size * 1.25;
    // An ellipse round a box is the box's half-sizes times the square root of two.
    const [rx, ry] = [(textWidth / 2) * 1.42 + 14, (textHeight / 2) * 1.42 + 10];
    const [cx, cy] = [x + rx, y + ry];
    this.together(`say-${this.count}`, () => {
      // The tail first, so the bubble's own white covers where it joins.
      const root: Pt = [
        cx + Math.sign(towards[0] - cx) * rx * 0.4,
        cy + Math.sign(towards[1] - cy) * ry * 0.8,
      ];
      this.shape([[root[0] - 16, root[1]], towards, [root[0] + 16, root[1]]], {
        fill: "#ffffff",
        width: 3,
        sharp: true,
      });
      this.round(cx, cy, rx, ry, { fill: "#ffffff", width: 3 });
      this.write(cx, cy - textHeight / 2, words, size, { align: "center" });
    });
  }

  /**
   * A keyword: a few words in red capitals on a stroke of highlighter, the way the series
   * names what it is showing. One thing to read at a glance; the picture says the rest.
   */
  tag(x: number, y: number, words: string, size = 26, ink: { enter?: Entrance } = {}): void {
    const width = words.length * size * 0.6 + 28;
    const height = size * 1.25 + 14;
    this.together("tag", () => {
      this.wash(
        [
          [x, y + 4],
          [x + width, y],
          [x + width - 4, y + height],
          [x + 6, y + height - 3],
        ],
        "#fff3bf",
        { sharp: true, ...ink },
      );
      this.write(x + 14, y + 7, words.toUpperCase(), size, { stroke: "#e03131" });
    });
  }
}

/** A scene: a frame the camera stops at, and how long it stays once it is drawn. */
export function scene(
  id: string,
  name: string,
  box: { x: number; y: number; width: number; height: number },
  step: number,
  timing: { hold?: number; transition?: "fly" | "cut" } = {},
): StoryElement {
  const frame: StoryElement = {
    id,
    type: "frame",
    ...box,
    angle: 0,
    strokeColor: "#bbbbbb",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    roundness: null,
    seed: 1000 + step,
    groupIds: [],
    name,
    pathStep: step,
    version: 1,
    versionNonce: 2000 + step,
    updated: 1,
    isDeleted: false,
  };
  if (timing.hold !== undefined || timing.transition !== undefined) frame["scene"] = timing;
  return frame;
}
