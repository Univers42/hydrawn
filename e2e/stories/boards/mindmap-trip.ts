import { board, type Kit, type Line, type Pt, type Thing } from "./kit.ts";

/**
 * A school trip to the sea, as a tree: the bus in the middle, six branches, seventeen twigs.
 * Every line holds on to the words at both its ends, so a word that is moved takes its line.
 *
 * A branch and its twigs have one colour. Three branches go right and three left, and the two
 * sides mirror each other about the bus.
 *
 * It is there to be written over, and holds a name of up to 24 letters. A name grows away from
 * the bus and never towards it, so the bus's line stays where it is. A twig has one place on its
 * way, close to its words and past the end of the longest name: with one nearer the bus, a long
 * name ended beyond it and its twigs curled back. No closer than a seventh of the way either, or
 * a short name's twigs run past their words and come back. `boardRules.ts` › `brokenBy` holds both.
 */

const MIDDLE = 1000;
/** How far from the middle the branches' names begin, and the twigs' words. */
const [NAMES, TWIGS] = [290, 910] as const;
/** From a twig's words back to the place it goes through, and how near their height that is. */
const TURN = { back: 76, down: 0.9 } as const;
/** The middle of each row of branches. */
const [HIGH, LEVEL, LOW] = [190, 590, 990] as const;
const BUS = { x: MIDDLE - 190, y: 480, w: 380, h: 180 } as const;

interface Branch {
  name: string;
  /** How wide the name comes out: lines hold on to both its sides. */
  w: number;
  line: Line;
  side: "left" | "right";
  y: number;
  leaves: readonly ["left" | "right" | "top" | "bottom", number];
  twigs: readonly string[];
  /** A small drawing, `(x, y)` its middle. */
  draw: (b: Kit, x: number, y: number) => void;
}

const BRANCHES: readonly Branch[] = [
  {
    name: "Where",
    w: 112,
    line: "blue-5",
    side: "right",
    y: HIGH,
    leaves: ["top", 0.7],
    twigs: ["A beach with a lifeguard", "Two hours by bus", "Leave at 8, back by 6"],
    draw: wave,
  },
  {
    name: "Who",
    w: 78,
    line: "grape-5",
    side: "right",
    y: LEVEL,
    leaves: ["right", 0.3],
    twigs: ["28 children", "4 grown-ups", "In pairs, hand in hand"],
    draw: face,
  },
  {
    name: "Money",
    w: 116,
    line: "orange-5",
    side: "right",
    y: LOW,
    leaves: ["bottom", 0.62],
    twigs: ["The bus costs 280", "Ice creams: the school pays", "10 for each child"],
    draw: coin,
  },
  {
    name: "Food",
    w: 98,
    line: "green-5",
    side: "left",
    y: HIGH,
    leaves: ["top", 0.3],
    twigs: ["A packed lunch each", "Water for the whole day", "Who cannot eat what?"],
    draw: apple,
  },
  {
    name: "Weather",
    w: 146,
    line: "cyan-5",
    side: "left",
    y: LEVEL,
    leaves: ["left", 0.3],
    twigs: ["Sun: hats and sun cream", "Rain: the aquarium"],
    draw: cloud,
  },
  {
    name: "If it goes wrong",
    w: 280,
    line: "red-5",
    side: "left",
    y: LOW,
    leaves: ["bottom", 0.38],
    twigs: ["The first-aid box", "A list of phone numbers", "Lost? Meet at the flag"],
    draw: plaster,
  },
];

export default board("mindmap-trip", (b) => {
  const bus = theBus(b);
  for (const branch of BRANCHES) grow(b, bus, branch);
});

function grow(b: Kit, bus: Thing, branch: Branch): void {
  const { name: text, w, line, side, y, leaves, twigs } = branch;
  const inward = side === "right" ? "left" : "right";
  /** From the middle outwards, on this branch's side: where a thing `wide` across begins. */
  const out = (far: number, wide: number) =>
    side === "right" ? MIDDLE + far : MIDDLE - far - wide;

  const h = 45;
  const x = out(NAMES, w);
  const name = b.text({
    x,
    y: y - h / 2,
    w,
    text,
    size: 36,
    ink: line,
    align: inward,
    grows: true,
  });
  branch.draw(b, x + w / 2, y - h / 2 - 62);
  const foot: Pt = [side === "right" ? x : x + w, y];
  const [edge, along] = leaves;
  // Up or down out of the bus and then across, or only a little down on the way across.
  const start: Pt =
    edge === "top" || edge === "bottom"
      ? [BUS.x + BUS.w * along, edge === "top" ? BUS.y : BUS.y + BUS.h]
      : [edge === "left" ? BUS.x : BUS.x + BUS.w, BUS.y + BUS.h * along];
  const corner: Pt = edge === "top" || edge === "bottom" ? [start[0], y] : [(start[0] + foot[0]) / 2, y]; // prettier-ignore
  const branchVia = [1 / 3, 2 / 3].map((t) => bent(start, corner, foot, t));
  b.arrow(bus, name, { from: leaves, to: inward, kind: "curved", via: branchVia, line, width: "L", hand: "fine", head: "none" }); // prettier-ignore

  twigs.forEach((said, at) => {
    const down = y + (at - (twigs.length - 1) / 2) * 76;
    const wide = 290;
    const words = b.text({
      x: out(TWIGS, wide),
      y: down - 12.5,
      w: wide,
      text: said,
      align: inward,
    });
    const to: Pt = [side === "right" ? words.x : words.x + wide, down];
    const back = side === "right" ? -TURN.back : TURN.back;
    const via: Pt[] = [[to[0] + back, y + (down - y) * TURN.down]];
    b.arrow(name, words, { from: side, to: inward, kind: "curved", via, line, hand: "fine", head: "none" }); // prettier-ignore
  });
  b.front(name);
}

/** The place a share `t` of the way from `from` to `to`, on the curve pulled towards `corner`. */
function bent(from: Pt, corner: Pt, to: Pt, t: number): Pt {
  const on = (axis: 0 | 1) =>
    (1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * corner[axis] + t ** 2 * to[axis];
  return [on(0), on(1)];
}

/** It drives to the right. Its side carries what the whole board is about. */
function theBus(b: Kit): Thing {
  const { x, y, w, h } = BUS;
  return b.group(() => {
    const side = b.box({
      ...BUS,
      text: "Our trip to the sea",
      size: 28,
      fill: "yellow-3",
      valign: "middle",
    });
    for (let pane = 0; pane < 5; pane += 1) {
      b.box({ x: x + 22 + pane * 70, y: y + 20, w: 56, h: 44, fill: "blue-1" });
    }
    b.line([[x + 6, y + 126], [x + w - 6, y + 126]], { line: "orange-5", width: "L" }); // prettier-ignore
    b.round(x + w - 16, y + 148, 9, 9, { fill: "white", wobble: 0.3 });
    for (const wheel of [x + 76, x + w - 76]) {
      b.round(wheel, y + h, 34, 34, { fill: "gray-5", wobble: 0.5 });
      b.round(wheel, y + h, 14, 14, { fill: "gray-2", wobble: 0.3 });
    }
    return side;
  });
}

// ---------------------------------------------------------------- one drawing for each branch

const around = (x: number, y: number, places: readonly Pt[]): Pt[] =>
  places.map(([dx, dy]): Pt => [x + dx, y + dy]);

/** One that is about to break, and the water it stands in. */
function wave(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.blob(
      around(x, y, [[-66, 34], [-40, 20], [-20, -14], [12, -36], [42, -26], [50, -2], [36, -12], [18, -6], [14, 14], [34, 28], [66, 34], [30, 40], [-30, 40]]), // prettier-ignore
      { fill: "blue-2", wobble: 0.4 },
    );
    b.stroke(around(x, y, [[-22, 26], [-6, 2], [14, -18]]), { line: "blue-5", wobble: 0.3 }); // prettier-ignore
  });
}

function face(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.round(x, y, 40, 40, { fill: "yellow-2", wobble: 0.6 });
    for (const eye of [-14, 14]) b.round(x + eye, y - 9, 3, 4, { fill: "gray-5", wobble: 0.2 });
    b.stroke(around(x, y, [[-20, 10], [-10, 21], [10, 21], [20, 10]]), { wobble: 0.3 }); // prettier-ignore
    b.blob(around(x, y, [[-40, -4], [-38, -24], [-20, -42], [4, -46], [28, -36], [40, -14], [40, -2], [26, -20], [4, -24], [-16, -20], [-30, -18]]), { fill: "bronze-5", wobble: 0.3 }); // prettier-ignore
  });
}

function coin(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.round(x + 26, y + 10, 32, 32, { fill: "yellow-3", wobble: 0.5 });
    b.round(x - 14, y, 40, 40, { fill: "yellow-3", wobble: 0.5 });
    b.round(x - 14, y, 30, 30, { line: "orange-5", wobble: 0.4 });
    b.text({ x: x - 39, y: y - 17.5, w: 50, text: "10", size: 28, align: "center" });
  });
}

function apple(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.blob(
      around(x, y, [[0, -18], [20, -26], [38, -10], [34, 18], [16, 38], [0, 34], [-16, 38], [-34, 18], [-38, -10], [-20, -26]]), // prettier-ignore
      { fill: "red-3", wobble: 0.5 },
    );
    b.stroke(around(x, y, [[0, -18], [2, -32], [8, -42]]), { line: "bronze-5", width: "L", wobble: 0.3 }); // prettier-ignore
    b.blob(around(x, y, [[6, -32], [20, -46], [38, -42], [24, -30]]), { fill: "green-3", wobble: 0.3 }); // prettier-ignore
  });
}

/** Half in front of the sun: it may go either way. */
function cloud(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.round(x + 26, y - 16, 28, 28, { fill: "yellow-3", wobble: 0.5 });
    b.blob(
      around(x, y, [[-56, 34], [-66, 14], [-48, -2], [-36, -24], [-10, -28], [8, -10], [30, -12], [42, 6], [60, 14], [56, 34], [0, 38]]), // prettier-ignore
      { fill: "gray-2", wobble: 0.5 },
    );
  });
}

function plaster(b: Kit, x: number, y: number): void {
  // Lying across, from low on the left to high on the right.
  const tilted = (places: readonly Pt[]): Pt[] =>
    places.map(([along, over]): Pt => [x + along * 0.88 + over * 0.47, y - along * 0.47 + over * 0.88]); // prettier-ignore
  b.group(() => {
    b.blob(
      tilted([[-44, -19], [0, -19], [44, -19], [60, -10], [60, 10], [44, 19], [0, 19], [-44, 19], [-60, 10], [-60, -10]]), // prettier-ignore
      { fill: "orange-2", wobble: 0.4 },
    );
    b.blob(tilted([[-17, -19], [17, -19], [17, 19], [-17, 19]]), { fill: "white", sharp: true, wobble: 0.3 }); // prettier-ignore
    for (const [along, over] of [
      [-7, -7],
      [7, -7],
      [-7, 7],
      [7, 7],
    ] as const) {
      const [[dx, dy]] = tilted([[along, over]]) as [Pt];
      b.round(dx, dy, 2, 2, { fill: "gray-5", wobble: 0.1 });
    }
  });
}
