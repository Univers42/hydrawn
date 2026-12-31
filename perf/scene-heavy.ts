/**
 * A made-up board as heavy as the heaviest one people work on: 15,740 shapes and about
 * 439,000 points, laid out as sheets, so zooming out puts nearly all of it on screen at once.
 *
 * Nothing of a real board is in it. What it is made from is counts: how many of each kind,
 * how many points a shape has, how large the shapes are, how many have an outline or a fill,
 * and how unevenly a board is filled. Every place, colour, word and outline is made here, from
 * a fixed seed, so two runs give the same board.
 *
 * Made by a function and never stored: as a file it is 15 MB.
 */

export interface HeavyElement {
  id: string;
  type: "line" | "freedraw" | "text" | "ellipse" | "rectangle" | "frame";
  x: number;
  y: number;
  width: number;
  height: number;
  [key: string]: unknown;
}

/** What the board is made of. `scale` 1 is that board; 20,000 / 15,740 is the most one may hold. */
export const HEAVY = {
  line: 8472,
  freedraw: 3606,
  text: 1638,
  ellipse: 1614,
  rectangle: 401,
  frame: 9,
} as const;

type Kind = keyof typeof HEAVY;
type Curve = readonly (readonly [number, number])[];

/** The longer side of a shape: [share of the shapes that are smaller, size in world units]. */
const SIZE: Record<Exclude<Kind, "frame">, Curve> = {
  line: [
    [0, 3],
    [0.1, 20],
    [0.25, 57],
    [0.5, 154],
    [0.75, 287],
    [0.9, 500],
    [0.99, 1880],
    [1, 1940],
  ],
  freedraw: [
    [0, 7],
    [0.1, 24],
    [0.25, 34],
    [0.5, 49],
    [0.75, 83],
    [0.9, 189],
    [0.99, 375],
    [1, 500],
  ],
  text: [
    [0, 20],
    [0.1, 78],
    [0.25, 128],
    [0.5, 215],
    [0.75, 302],
    [0.9, 420],
    [0.99, 1370],
    [1, 1500],
  ],
  ellipse: [
    [0, 4],
    [0.1, 12],
    [0.25, 14],
    [0.5, 28],
    [0.75, 116],
    [0.9, 276],
    [0.99, 800],
    [1, 1460],
  ],
  rectangle: [
    [0, 16],
    [0.1, 36],
    [0.25, 81],
    [0.5, 180],
    [0.75, 480],
    [0.9, 1900],
    [1, 1920],
  ],
};

/** How many points a line and a stroke hold, the same way. */
const POINTS: Record<"line" | "freedraw", Curve> = {
  line: [
    [0, 4],
    [0.033, 4.9],
    [0.1, 7],
    [0.25, 13],
    [0.5, 29],
    [0.75, 46],
    [0.9, 91],
    [0.97, 159],
    [0.99, 221],
    [1, 611],
  ],
  freedraw: [
    [0, 2],
    [0.1, 6],
    [0.25, 13],
    [0.5, 24],
    [0.75, 39],
    [0.9, 46],
    [0.97, 53],
    [0.99, 61],
    [1, 129],
  ],
};

/** mulberry32: small, seeded, and the same everywhere. */
function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function along(curve: Curve, q: number): number {
  for (let i = 1; i < curve.length; i += 1) {
    const [q1, v1] = curve[i]!;
    const [q0, v0] = curve[i - 1]!;
    if (q <= q1) return v0 + ((v1 - v0) * (q - q0)) / (q1 - q0);
  }
  return curve[curve.length - 1]![1];
}

const round = (value: number): number => Math.round(value * 1000) / 1000;

/** A sheet is 1,920 by 1,080, one every 2,000 by 1,200. */
const SHEET = { width: 1920, height: 1080, stepX: 2000, stepY: 1200 } as const;

/**
 * Where the sheets are and how full: a crowded block of 8 by 9 holding two thirds of the
 * board, and a thin one of 17 by 8 beside it. The nine frames are the crowded block's middle.
 */
function sheets(): { column: number; row: number; weight: number }[] {
  const all = [];
  for (let row = 0; row < 9; row += 1)
    for (let column = 0; column < 8; column += 1)
      all.push({
        column,
        row,
        weight: [9, 6, 3, 1.6, 1][(row * 3 + column * 5) % 5]! * (row > 5 ? 0.4 : 1),
      });
  for (let row = 0; row < 8; row += 1)
    for (let column = 8; column < 25; column += 1)
      all.push({ column, row, weight: 0.55 + ((row * 7 + column * 3) % 6) * 0.14 });
  return all;
}

const WORDS = [
  "sheet",
  "colour",
  "step two",
  "the lamp",
  "blue ink",
  "a long shadow",
  "soft edge",
  "side view",
  "take this one",
  "notes",
];

export function buildHeavyScene(scale = 1): HeavyElement[] {
  const roll = dice(20261231);
  const places = sheets();
  const total = places.reduce((sum, place) => sum + place.weight, 0);
  const framed = places.filter(
    ({ column, row }) => column >= 2 && column < 5 && row >= 2 && row < 5,
  );
  const elements: HeavyElement[] = [];
  const colour = (): string => {
    // Some 700 fills, as a coloured drawing has: neighbours seldom share one.
    const channel = (): string => (Math.floor(roll() * 9) * 30 + 10).toString(16).padStart(2, "0");
    return `#${channel()}${channel()}${channel()}`;
  };
  const base = (type: Kind, x: number, y: number, width: number, height: number): HeavyElement => ({
    id: `heavy-${elements.length}`,
    type,
    x: round(x),
    y: round(y),
    width: round(width),
    height: round(height),
    angle: 0,
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    seed: 1_000_003 + elements.length * 7919,
    version: 1,
    versionNonce: 2_000_003 + elements.length * 6791,
    isDeleted: false,
    groupIds: [],
    frameId: null,
    roundness: null,
    updated: 1,
  });

  for (const { column, row } of framed) {
    const frame = base("frame", column * SHEET.stepX, row * SHEET.stepY, SHEET.width, SHEET.height);
    elements.push({
      ...frame,
      id: `heavy-frame-${column}-${row}`,
      strokeColor: "#bbbbbb",
      strokeWidth: 2,
      name: `Sheet ${column}.${row}`,
    });
  }

  // The kinds, shuffled: along a real stack the kind changes at almost every other shape.
  const kinds: Exclude<Kind, "frame">[] = [];
  for (const kind of ["line", "freedraw", "text", "ellipse", "rectangle"] as const)
    for (let i = 0; i < Math.round(HEAVY[kind] * scale); i += 1) kinds.push(kind);
  for (let i = kinds.length - 1; i > 0; i -= 1) {
    const j = Math.floor(roll() * (i + 1));
    [kinds[i], kinds[j]] = [kinds[j]!, kinds[i]!];
  }

  // Shapes come in drawings of about eight, a drawing at a place on a sheet.
  let left = 0;
  let group = 0;
  let centre = { x: 0, y: 0, column: 0, row: 0 };
  for (const kind of kinds) {
    if (left === 0) {
      left = 4 + Math.floor(roll() * 9);
      group += 1;
      let at = roll() * total;
      const place = places.find(({ weight }) => (at -= weight) < 0) ?? places[0]!;
      centre = {
        x: place.column * SHEET.stepX + (0.12 + 0.76 * roll()) * SHEET.width,
        y: place.row * SHEET.stepY + (0.12 + 0.76 * roll()) * SHEET.height,
        column: place.column,
        row: place.row,
      };
    }
    left -= 1;
    const size = along(SIZE[kind], roll());
    const aspect = 0.25 + roll() * 0.75;
    const [width, height] =
      kind === "text" || roll() < 0.5 ? [size, size * aspect] : [size * aspect, size];
    const x = centre.x + (roll() - 0.5) * 260 - width / 2;
    const y = centre.y + (roll() - 0.5) * 260 - height / 2;
    const element = base(kind, x, y, width, height);
    element["groupIds"] =
      kind === "text" && roll() < 0.7 ? [] : [`drawing-${group}`, `part-${group % 900}`];
    // A shape in a frame, and one in fifteen of those sticking out of it, which is cut.
    if (framed.some((sheet) => sheet.column === centre.column && sheet.row === centre.row))
      element["frameId"] = `heavy-frame-${centre.column}-${centre.row}`;
    if (roll() < (kind === "freedraw" ? 0.37 : kind === "ellipse" ? 0.28 : 0.13))
      element["angle"] = round(roll() * 6.28);

    if (kind === "line") line(element, roll, colour);
    else if (kind === "freedraw") stroke(element, roll, colour);
    else if (kind === "text") text(element, roll);
    else {
      const outlined = roll() < (kind === "ellipse" ? 0.48 : 0.82);
      element["strokeColor"] = outlined ? "#1e1e1e" : "transparent";
      element["strokeWidth"] = 2.4;
      // Never neither: a shape with no line and no colour is not there to be seen.
      element["backgroundColor"] = outlined && roll() < 0.2 ? "transparent" : colour();
    }
    elements.push(element);
  }
  return elements;
}

/** A filled outline with no line round it, which is what 19 lines in 20 of such a board are. */
function line(element: HeavyElement, roll: () => number, colour: () => string): void {
  const count = Math.max(4, Math.floor(along(POINTS.line, roll())));
  const phase = roll() * 6.28;
  const points: [number, number][] = [];
  for (let i = 0; i < count - 1; i += 1) {
    const turn = (i / (count - 1)) * Math.PI * 2;
    const reach = 0.86 + 0.14 * Math.sin(turn * 3 + phase);
    points.push([
      round((element.width / 2) * (1 + reach * Math.cos(turn))),
      round((element.height / 2) * (1 + reach * Math.sin(turn))),
    ]);
  }
  // From its first point, which is where a line begins, and closed on it.
  const [fromX, fromY] = points[0]!;
  element.x = round(element.x + fromX);
  element.y = round(element.y + fromY);
  element["points"] = [...points, points[0]!].map(([px, py]) => [
    round(px - fromX),
    round(py - fromY),
  ]);
  element["polygon"] = true;
  element["backgroundColor"] = colour();
  if (roll() < 0.032) element["strokeColor"] = "#1e1e1e";
}

/** A stroke of a pen held at one width, a third of them loops with a colour in. */
function stroke(element: HeavyElement, roll: () => number, colour: () => string): void {
  const count = Math.max(2, Math.floor(along(POINTS.freedraw, roll())));
  const loop = count > 5 && roll() < 0.73;
  const bend = 1 + roll() * 2;
  const points: [number, number][] = [];
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    points.push(
      loop
        ? [
            round((element.width / 2) * (Math.cos(t * 6.283) - 1)),
            round((element.height / 2) * Math.sin(t * 6.283)),
          ]
        : [round(element.width * t), round((element.height / 2) * Math.sin(t * 3.14 * bend))],
    );
  }
  if (loop) points[count - 1] = [0, 0];
  element["points"] = points;
  element["strokeColor"] = roll() < 0.963 ? "#1e1e1e" : "transparent";
  element["backgroundColor"] = loop && roll() < 0.92 ? colour() : "transparent";
  element["strokeWidth"] = 1.5 + Math.floor(roll() * 9) * 0.45;
  element["strokeOptions"] = { variability: "constant" };
}

function text(element: HeavyElement, roll: () => number): void {
  const words = WORDS[Math.floor(roll() * WORDS.length)]!;
  // Its size is what makes a line of these words as wide as the box.
  const fontSize = Math.min(60, Math.max(14, Math.round(element.width / (words.length * 0.55))));
  element.height = round(fontSize * 1.25);
  Object.assign(element, {
    text: words,
    originalText: words,
    fontSize,
    fontFamily: 5,
    lineHeight: 1.25,
    textAlign: "left",
    verticalAlign: "top",
    autoResize: true,
    strokeColor: "#1e1e1e",
  });
}
