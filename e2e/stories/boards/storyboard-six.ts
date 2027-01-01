import { board, type Fill, type Kit, type Line, type Pt, type StrokeOptions } from "./kit.ts";

/**
 * A film of six scenes, told by the drawings alone: a girl finds a map, and there is a friend
 * where the cross is. What is said is each scene's own note, so it is on the card's back.
 *
 * Each scene is drawn from the back to the front, which is also the order it comes in when it
 * is played: the sky, the land, and then who is in it. A group comes in as one drawing.
 */

const [WIDE, HIGH] = [1920, 1080] as const;
/** From one frame to the next, and what is left above a row for its numbers. */
const [ACROSS, DOWN] = [WIDE + 220, HIGH + 340] as const;

/** A name that is a colour of line and of fill both. */
type Shade = Exclude<Extract<Fill, Line>, "red" | "green" | "blue">;

interface Scene {
  name: string;
  said: string;
  /** How long it lasts when it is played, in seconds: what is written above it. */
  lasts: number;
  /** How long it stays once it is drawn: what `lasts` leaves. `engine.scenePlan()` says. */
  hold: number;
  enter?: "pop" | "slide";
  draw: (s: Brush) => void;
}

const SCENES: readonly Scene[] = [
  {
    name: "The map",
    said: "In a chest under the roof, Lena finds an old map. What is the red cross?",
    lasts: 7,
    hold: 4.93,
    draw: theMap,
  },
  {
    name: "The hill",
    said: "She follows it up the hill. From the top she can see the sea.",
    lasts: 7,
    hold: 3.76,
    enter: "pop",
    draw: theHill,
  },
  {
    name: "The storm",
    said: "Then the storm comes. She holds on tight, and she does not turn back.",
    lasts: 7,
    hold: 3.644,
    draw: theStorm,
  },
  {
    name: "The boat",
    said: "In the morning the sea is calm. She finds a boat and sails away.",
    lasts: 7,
    hold: 4.032,
    enter: "slide",
    draw: theBoat,
  },
  {
    name: "The island",
    said: "Here is the island, and here is the cross. And here is a dog, all alone.",
    lasts: 8,
    hold: 5.87,
    enter: "pop",
    draw: theIsland,
  },
  {
    name: "Home",
    said: "That night they walk home together. She was not looking for gold after all.",
    lasts: 8,
    hold: 3.893,
    draw: home,
  },
];

export default board(
  "storyboard-six",
  (b) => {
    SCENES.forEach(({ name, said, lasts, hold, enter, draw }, at) => {
      const [x, y] = [(at % 3) * ACROSS, Math.floor(at / 3) * DOWN];
      const scene = { note: said, hold, ...(enter ? { enter } : {}) };
      const frame = b.frame(name, { x, y, w: WIDE, h: HIGH, scene });
      b.inside(frame, () => draw(new Brush(b, x, y)));
      b.text({ x, y: y - 220, text: `${at + 1}`, size: "sceneTitle" });
      b.text({ x: x + 130, y: y - 168, text: `${lasts} seconds`, size: "slideTitle" });
    });
  },
  { steps: true },
);

// ---------------------------------------------------------------- what it is drawn with

/** The kit's pen, moved to `(x, y)`, `by` times as large, and turned to the left by `-1`. */
class Brush {
  readonly b: Kit;
  private readonly x: number;
  private readonly y: number;
  private readonly by: number;
  private readonly way: 1 | -1;

  constructor(b: Kit, x: number, y: number, by = 1, way: 1 | -1 = 1) {
    this.b = b;
    this.x = x;
    this.y = y;
    this.by = by;
    this.way = way;
  }

  /** The same pen for a thing that stands at `(x, y)`, one group. */
  thing(x: number, y: number, by: number, draw: (s: Brush) => void, way: 1 | -1 = 1): void {
    const [px, py] = this.at([x, y]);
    this.b.group(() => draw(new Brush(this.b, px, py, this.by * by, way)));
  }

  /** A soft shape, drawn with the pen. */
  shape(places: readonly Pt[], fill: Fill): void {
    this.b.blob(places.map(this.at), { fill, width: "L", wobble: 0.6 });
  }

  /** A shape with corners: a line with a place at each, and so far lighter than the pen's. */
  cut(places: readonly Pt[], fill: Fill, line: Line = "black", curved = false): void {
    this.b.closed(places.map(this.at), { fill, line, width: "L", hand: "fine", curved });
  }

  /** Colour with no edge: sky, land, sea. Its edge is its own colour. */
  flat(places: readonly Pt[], fill: Shade): void {
    this.b.closed(places.map(this.at), { fill, line: fill, width: "S", hand: "fine" });
  }

  round(x: number, y: number, rx: number, ry: number, fill: Fill, options: StrokeOptions = {}) {
    const [cx, cy] = this.at([x, y]);
    this.b.round(cx, cy, rx * this.by, ry * this.by, { fill, width: "L", wobble: 0.6, ...options });
  }

  stroke(places: readonly Pt[], line: Line = "black", options: StrokeOptions = {}): void {
    this.b.stroke(places.map(this.at), { line, width: "L", wobble: 0.5, ...options });
  }

  /** A straight line. */
  rule(places: readonly Pt[], line: Line = "black"): void {
    this.b.line(places.map(this.at), { line, width: "L" });
  }

  /** A dashed way through `places`. */
  dashes(places: readonly Pt[]): void {
    const look = { width: "L", dash: "dashed", hand: "fine", curved: true } as const;
    this.b.line(places.map(this.at), look);
  }

  /** As thick as `2 r` all along `places`, with round ends: an arm, a trunk, a tail. */
  tube(places: readonly Pt[], r: number, fill: Fill, line: Line = "black"): void {
    const way = places.length > 2 ? curve(places, 4) : places;
    const turn = (i: number) => {
      const [a, c] = [way[Math.max(i - 1, 0)]!, way[Math.min(i + 1, way.length - 1)]!];
      return Math.atan2(c[1] - a[1], c[0] - a[0]);
    };
    const off = (i: number, angle: number): Pt => [
      way[i]![0] + Math.cos(turn(i) + angle) * r,
      way[i]![1] + Math.sin(turn(i) + angle) * r,
    ];
    const last = way.length - 1;
    const cap = (i: number, from: number) =>
      [0, 1, 2, 3, 4, 5, 6].map((step) => off(i, from + (step * Math.PI) / 6));
    const there = way.slice(1, -1).map((_, i) => off(i + 1, -Math.PI / 2));
    const back = way.slice(1, -1).map((_, i) => off(i + 1, Math.PI / 2));
    this.cut([...there, ...cap(last, -Math.PI / 2), ...back.reverse(), ...cap(0, Math.PI / 2)], fill, line, places.length > 2); // prettier-ignore
  }

  private readonly at = ([x, y]: Pt): Pt => [this.x + x * this.by * this.way, this.y + y * this.by];
}

/** A curve through `places`, as many short runs: for an outline that also has corners. */
function curve(places: readonly Pt[], runs = 8): Pt[] {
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

/** The picture's edges: a little inside the frame's. */
const [L, T, R, F] = [4, 4, WIDE - 4, HIGH - 4] as const;

const sky = (s: Brush, fill: Shade) => s.flat([[L, T], [R, T], [R, F], [L, F]], fill); // prettier-ignore
/** Everything under a line that goes through `places`, from the left edge to the right one. */
const land = (s: Brush, places: readonly Pt[], fill: Shade, runs = 8) =>
  s.flat([...curve(places, runs), [places.at(-1)![0], F], [places[0]![0], F]], fill);

/** Places along a wavy line from one edge to the other. */
const waves = (y: number, high: number, long: number): Pt[] => {
  const count = Math.round((R - L) / long) * 2;
  return Array.from({ length: count + 1 }, (_, i): Pt => [
    L + ((R - L) * i) / count,
    y + (i % 2 === 0 ? high : -high),
  ]);
};

// ---------------------------------------------------------------- who is in it

interface Pose {
  /** Where her hands are, from between her feet. */
  left: Pt;
  right: Pt;
  /** Which way she looks: how far her face is moved. */
  look?: Pt;
  mouth?: "smile" | "open" | "worried";
  sits?: true;
  /** An arm comes across her, and so is over her coat. */
  reaches?: true;
  /** What she carries: over her coat and under her hands. */
  carry?: (s: Brush) => void;
}

/** Lena: a red coat, yellow boots, brown hair. 400 high, `(0, 0)` between her feet. */
function girl(
  s: Brush,
  { left, right, look = [0, 0], mouth = "smile", sits, reaches, carry }: Pose,
): void {
  s.shape([[0, -398], [62, -380], [86, -318], [82, -250], [50, -232], [-50, -232], [-82, -250], [-86, -318], [-62, -380]], "bronze-5"); // prettier-ignore
  if (!sits) {
    for (const x of [-30, 30]) {
      s.tube([[x, -95], [x, -30]], 13, "gray-5"); // prettier-ignore
      s.cut([[x - 20, -46], [x + 18, -46], [x + 20, -22], [x + 32, 0], [x - 20, 0]], "yellow-3"); // prettier-ignore
    }
  }
  const arm = (side: 1 | -1, hand: Pt) => {
    const from: Pt = [side * 38, -218];
    // The elbow hangs a little under the straight way to the hand.
    const elbow: Pt = [(from[0] + hand[0]) / 2 + side * 10, (from[1] + hand[1]) / 2 + 16];
    s.tube([from, elbow, hand], 17, "red-4");
  };
  const arms = () => {
    arm(-1, left);
    arm(1, right);
  };
  if (!reaches) arms();
  s.cut([[-36, -246], [36, -246], [62, -170], [92, -84], [0, -74], [-92, -84], [-62, -170]], "red-4"); // prettier-ignore
  if (reaches) arms();
  s.round(0, -312, 68, 64, "orange-2");
  s.shape([[-70, -310], [-66, -352], [-34, -384], [10, -390], [52, -368], [70, -316], [48, -338], [12, -352], [-30, -344]], "bronze-5"); // prettier-ignore
  const [dx, dy] = look;
  for (const side of [-1, 1]) {
    s.round(side * 24 + dx, -312 + dy, 6, 8, "gray-5", { wobble: 0.1 });
    s.round(side * 42 + dx * 0.3, -288 + dy, 11, 8, "red-3", { line: "none", wobble: 0.1 });
  }
  if (mouth === "open") s.round(dx, -278 + dy, 11, 13, "red-5", { wobble: 0.1 });
  else {
    const bend = mouth === "smile" ? 10 : -9;
    s.stroke([[dx - 17, -284 + dy], [dx, -284 + bend + dy], [dx + 17, -284 + dy]]); // prettier-ignore
  }
  carry?.(s);
  for (const hand of [left, right]) s.round(hand[0], hand[1], 18, 18, "orange-2");
}

/** The dog looks to the right. 210 high, `(0, 0)` between its feet. */
function dog(s: Brush): void {
  s.tube([[-78, -104], [-116, -132], [-122, -182]], 10, "orange-3"); // prettier-ignore
  for (const x of [-60, -32, 34, 62]) s.tube([[x, -72], [x, -11]], 12, "orange-3"); // prettier-ignore
  s.shape([[-92, -98], [-66, -134], [0, -138], [56, -142], [84, -112], [72, -66], [0, -58], [-74, -60]], "orange-3"); // prettier-ignore
  s.round(92, -164, 48, 43, "orange-3");
  s.tube([[116, -148], [146, -146]], 20, "bronze-1"); // prettier-ignore
  s.round(162, -156, 11, 9, "gray-5", { wobble: 0.1 });
  s.round(104, -176, 6, 8, "gray-5", { wobble: 0.1 });
  s.stroke([[112, -140], [128, -134], [146, -139]]); // prettier-ignore
  s.shape([[58, -202], [80, -192], [76, -142], [56, -122], [38, -144], [42, -186]], "bronze-5"); // prettier-ignore
}

// ---------------------------------------------------------------- what is in it

function sun(s: Brush): void {
  const rays = Array.from({ length: 24 }, (_, i): Pt => {
    const far = i % 2 === 0 ? 165 : 116;
    return [far * Math.cos((i * Math.PI) / 12), far * Math.sin((i * Math.PI) / 12)];
  });
  s.flat(rays, "orange-3");
  s.round(0, 0, 98, 98, "yellow-3");
}

/** Flat below and in heaps above, about its middle. */
function cloud(s: Brush, fill: Fill): void {
  const feet: Pt[] = [[-115, 40], [-95, -10], [-45, -45], [30, -45], [85, -10], [115, 40]]; // prettier-ignore
  const heaps = feet.slice(0, -1).flatMap((a, i) => {
    const c = feet[i + 1]!;
    const [mx, my] = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    return [0, 1, 2, 3, 4, 5, 6, 7].map((step): Pt => {
      const [cos, sin] = [Math.cos((step * Math.PI) / 8), Math.sin((step * Math.PI) / 8)];
      const [rx, ry] = [a[0] - mx, a[1] - my];
      return [mx + rx * cos - ry * sin, my + rx * sin + ry * cos];
    });
  });
  s.cut([...heaps, [104, 44], [60, 47], [0, 49], [-60, 47]], fill, "black", true); // prettier-ignore
}

/** A round tree, its foot at `(0, 0)`. */
function tree(s: Brush): void {
  s.tube([[0, -10], [0, -120]], 13, "bronze-5"); // prettier-ignore
  s.shape([[0, -310], [74, -280], [98, -200], [60, -130], [0, -116], [-60, -130], [-98, -200], [-74, -280]], "green-5"); // prettier-ignore
}

/** Lena's house, 400 high with its chimney. At night its door and window are lit. */
function house(s: Brush, night: boolean): void {
  s.cut([[60, -400], [110, -400], [110, -300], [60, -300]], "bronze-4"); // prettier-ignore
  s.cut([[-180, -200], [180, -200], [180, 0], [-180, 0]], "yellow-1"); // prettier-ignore
  s.cut([[-222, -190], [-130, -345], [130, -345], [222, -190]], "orange-4"); // prettier-ignore
  const arch = Array.from({ length: 11 }, (_, i) => i).map((step): Pt => {
    const turn = Math.PI + (step * Math.PI) / 10;
    return [-92 + 38 * Math.cos(turn), -98 + 38 * Math.sin(turn)];
  });
  s.cut([[-130, 0], ...arch, [-54, 0]], night ? "yellow-3" : "blue-4"); // prettier-ignore
  s.cut([[20, -145], [130, -145], [130, -55], [20, -55]], night ? "yellow-3" : "blue-2"); // prettier-ignore
  s.rule([[75, -145], [75, -55]]); // prettier-ignore
  s.rule([[20, -100], [130, -100]]); // prettier-ignore
}

function cross(s: Brush, r: number): void {
  s.tube([[-r, -r], [r, r]], r * 0.26, "red-5", "red-5"); // prettier-ignore
  s.tube([[r, -r], [-r, r]], r * 0.26, "red-5", "red-5"); // prettier-ignore
}

// ---------------------------------------------------------------- the six scenes

function theMap(s: Brush): void {
  s.b.group(() => {
    sky(s, "orange-2");
    s.flat([[L, 850], [R, 850], [R, F], [L, F]], "bronze-3"); // prettier-ignore
    s.rule([[L + 6, 850], [R - 6, 850]], "bronze-5"); // prettier-ignore
    s.rule([[L + 6, 960], [R - 6, 960]], "bronze-5"); // prettier-ignore
    // The roof comes down on both sides.
    s.flat([[L, T], [560, T], [L, 640]], "bronze-4"); // prettier-ignore
    s.flat([[R, T], [1360, T], [R, 640]], "bronze-4"); // prettier-ignore
  });
  s.thing(1400, 330, 1, (w) => {
    w.round(0, 0, 130, 130, "blue-2");
    w.rule([[0, -128], [0, 128]]); // prettier-ignore
    w.rule([[-128, 0], [128, 0]]); // prettier-ignore
  });
  s.thing(380, 940, 1, (c) => {
    c.cut([[-210, -250], [-180, -400], [180, -400], [210, -250]], "bronze-4"); // prettier-ignore
    c.shape([[-180, -262], [-120, -300], [-60, -272], [10, -306], [80, -272], [140, -296], [180, -262], [180, -230], [-180, -230]], "blue-3"); // prettier-ignore
    c.cut([[-210, -250], [210, -250], [196, 0], [-196, 0]], "bronze-5"); // prettier-ignore
    c.cut([[-32, -262], [32, -262], [32, -196], [-32, -196]], "yellow-3"); // prettier-ignore
  });
  const map = (m: Brush) => {
    m.cut([...curve([[-150, -232], [-50, -222], [50, -232], [150, -222]], 4), ...curve([[150, -62], [50, -72], [-50, -62], [-150, -72]], 4)], "yellow-2"); // prettier-ignore
    m.shape([[-108, -130], [-70, -186], [10, -200], [88, -186], [112, -140], [66, -98], [-50, -92]], "green-3"); // prettier-ignore
    m.dashes([[-84, -118], [-44, -148], [-8, -124], [32, -140]]); // prettier-ignore
    m.thing(68, -150, 1, (c) => cross(c, 18));
  };
  s.thing(980, 1000, 2, (g) =>
    girl(g, {
      left: [-150, -170],
      right: [150, -170],
      look: [0, 12],
      mouth: "open",
      carry: map,
    }),
  );
}

function theHill(s: Brush): void {
  s.b.group(() => {
    sky(s, "blue-1");
    s.flat([[1300, 590], [R, 590], [R, F], [1300, F]], "blue-3"); // prettier-ignore
    land(s, [[L, 900], [350, 850], [760, 690], [1100, 500], [1330, 450], [1540, 520], [1740, 720], [R, 850]], "green-3"); // prettier-ignore
  });
  s.thing(330, 250, 1, sun);
  s.thing(780, 220, 1.3, (c) => cloud(c, "white"));
  s.thing(1620, 230, 1, (c) => cloud(c, "white"));
  s.b.group(() => {
    // The way up, narrower as it goes, and the near meadow.
    const up = curve([[560, 960], [820, 850], [900, 730], [1080, 620], [1250, 476]], 5); // prettier-ignore
    const down = curve([[1290, 470], [1150, 640], [1010, 750], [960, 880], [760, 1000]], 5); // prettier-ignore
    s.flat([...up, ...down], "yellow-2");
    land(s, [[L, 960], [400, 930], [900, 960], [1400, 930], [R, 980]], "green-2"); // prettier-ignore
  });
  s.thing(330, 950, 1, (h) => house(h, false));
  s.thing(1450, 830, 1, tree);
  s.thing(1670, 900, 0.9, tree);
  s.thing(1190, 600, 1.05, (g) =>
    girl(g, { left: [-104, -128], right: [140, -286], look: [14, -4], mouth: "open" }),
  );
}

function theStorm(s: Brush): void {
  s.b.group(() => {
    sky(s, "gray-4");
    land(s, [[L, 800], [500, 760], [1000, 800], [1500, 770], [R, 810]], "green-5"); // prettier-ignore
  });
  s.thing(1540, 890, 1, (t) => {
    // Bent by the wind, all its leaves on one side.
    t.tube([[-60, 0], [-54, -160], [-20, -300], [90, -420]], 26, "bronze-5"); // prettier-ignore
    const back = curve([[-60, -360], [-40, -480], [70, -560], [200, -550], [320, -470]], 6); // prettier-ignore
    t.cut([...back, [250, -452], [340, -390], [240, -392], [300, -310], [180, -344], [170, -280], [90, -330], [30, -300], [10, -350]], "green-4"); // prettier-ignore
  });
  s.b.group(() => {
    for (const x of [310, 1590, 960]) s.thing(x, 190, 2.1, (c) => cloud(c, "gray-5"));
  });
  s.thing(250, 325, 1, (z) => {
    z.cut([[20, 0], [110, 0], [60, 140], [130, 140], [-40, 390], [10, 210], [-60, 210]], "yellow-3"); // prettier-ignore
  });
  s.b.group(() => {
    const drops = [[90, 470], [420, 620], [660, 380], [1290, 400], [1230, 640], [1330, 850], [1830, 620], [180, 880], [560, 900]] as const; // prettier-ignore
    for (const [x, y] of drops) s.rule([[x, y], [x + 50, y + 80]], "blue-2"); // prettier-ignore
  });
  // Held against the wind, which comes from the left.
  const umbrella = (u: Brush) => {
    u.tube([[-62, -200], [-142, -434]], 6, "bronze-4"); // prettier-ignore
    const hem: readonly (readonly Pt[])[] = [
      [[40, -420], [-6, -430], [-50, -398]], // prettier-ignore
      [[-50, -398], [-110, -424], [-172, -358]], // prettier-ignore
      [[-172, -358], [-226, -378], [-258, -336]], // prettier-ignore
      [[-258, -336], [-290, -352], [-318, -330]], // prettier-ignore
    ];
    const top = curve([[-318, -330], [-290, -430], [-170, -500], [-40, -486], [40, -420]]); // prettier-ignore
    u.cut([...top, ...hem.flatMap((part) => curve(part, 3))], "blue-3");
  };
  s.thing(950, 1000, 1.35, (g) =>
    girl(g, {
      left: [-84, -262],
      right: [-58, -226],
      look: [-12, 2],
      mouth: "worried",
      reaches: true,
      carry: umbrella,
    }),
  );
}

function theBoat(s: Brush): void {
  s.b.group(() => {
    sky(s, "orange-1");
    s.round(1430, 600, 160, 160, "yellow-3", { line: "none" });
    s.flat([...curve([[1620, 612], [1690, 540], [1750, 560], [1810, 520], [1890, 612]], 5), [1890, 640], [1620, 640]], "green-4"); // prettier-ignore
    land(s, waves(612, 5, 240), "blue-3", 4);
  });
  s.thing(330, 210, 1.3, (c) => cloud(c, "white"));
  s.thing(1560, 190, 1, (c) => cloud(c, "white"));
  s.thing(800, 850, 1.35, (t) => {
    t.tube([[-30, -60], [-30, -560]], 9, "bronze-5"); // prettier-ignore
    t.cut([...curve([[-10, -545], [120, -400], [170, -180]]), [-10, -150]], "white"); // prettier-ignore
    t.cut([...curve([[-50, -500], [-150, -340], [-180, -170]]), [-50, -150]], "red-2"); // prettier-ignore
    t.thing(250, 10, 0.85, (g) =>
      girl(g, { left: [-90, -130], right: [170, -262], look: [16, 0], sits: true }),
    );
    t.cut([[-300, -95], [390, -95], [310, 60], [-220, 60]], "bronze-4"); // prettier-ignore
    t.rule([[-280, -50], [366, -50]]); // prettier-ignore
  });
  s.thing(1600, 735, 1.1, (f) => {
    // A fish, out of the water for a moment.
    f.cut([[-62, 34], [-122, 30], [-92, 92]], "orange-4"); // prettier-ignore
    f.shape([[-74, 46], [-42, -14], [22, -42], [80, -26], [54, 24], [-8, 52]], "orange-4"); // prettier-ignore
    f.round(44, -18, 6, 7, "gray-5", { wobble: 0.1 });
    f.stroke([[-150, 128], [-128, 84]], "white"); // prettier-ignore
    f.stroke([[-48, 128], [-56, 84]], "white"); // prettier-ignore
  });
  s.b.group(() => {
    land(s, waves(905, 16, 320), "blue-4", 6);
    for (const [x, y] of [
      [180, 730],
      [420, 1000],
      [1120, 1010],
      [1680, 990],
    ] as const) {
      // prettier-ignore
      s.stroke([[x, y], [x + 30, y - 14], [x + 60, y], [x + 90, y - 14], [x + 120, y]], "white"); // prettier-ignore
    }
  });
}

function theIsland(s: Brush): void {
  s.b.group(() => {
    sky(s, "blue-2");
    s.flat([[L, 600], [R, 600], [R, F], [L, F]], "blue-4"); // prettier-ignore
    s.flat(curve([[60, F], [260, 860], [620, 760], [1100, 730], [1560, 780], [1800, 900], [1880, F]]), "yellow-2"); // prettier-ignore
  });
  s.thing(300, 220, 1, sun);
  s.thing(1610, 820, 1, (p) => {
    p.tube([[0, 20], [24, -160], [14, -330], [-40, -500]], 25, "bronze-4"); // prettier-ignore
    const leaf = (tip: Pt, bend: Pt) =>
      p.cut([...curve([[-40, -500], bend, tip], 8), ...curve([tip, [bend[0] * 0.9 - 4, bend[1] + 62], [-40, -500]], 8)], "green-5"); // prettier-ignore
    leaf([-330, -430], [-200, -590]);
    leaf([250, -430], [130, -590]);
    leaf([-250, -280], [-190, -460]);
    leaf([180, -280], [110, -460]);
    p.round(-64, -478, 22, 22, "bronze-5");
    p.round(-18, -470, 22, 22, "bronze-5");
  });
  s.thing(1010, 930, 1, (c) => cross(c, 62));
  s.thing(1330, 950, 1.35, dog, -1);
  s.thing(640, 980, 1.5, (g) =>
    girl(g, { left: [-136, -330], right: [136, -330], look: [14, 2], mouth: "open" }),
  );
}

function home(s: Brush): void {
  s.b.group(() => {
    sky(s, "blue-5");
    land(s, [[L, 760], [420, 690], [900, 740], [1400, 680], [R, 720]], "green-5"); // prettier-ignore
    for (const [x, y] of [
      [120, 420],
      [640, 130],
      [760, 360],
      [980, 190],
      [1780, 130],
    ] as const) {
      // prettier-ignore
      s.round(x, y, 9, 9, "yellow-2", { line: "none" });
    }
  });
  s.thing(
    360,
    230,
    1,
    (m) =>
    m.flat([...curve([[40, -110], [-60, -84], [-104, 10], [-60, 96], [40, 116]]), ...curve([[40, 116], [-16, 60], [-34, 0], [-16, -60], [40, -110]])], "yellow-2"), // prettier-ignore
  );
  // The light falls out of the door, along the way to it.
  const near = curve([[1245, 850], [1120, 900], [880, 930], [420, 950], [L, 930]], 6); // prettier-ignore
  const far = curve([[L, 1050], [440, 1062], [940, 1046], [1240, 980], [1371, 850]], 6); // prettier-ignore
  s.flat([...near, ...far], "yellow-2");
  s.thing(1460, 850, 1.65, (h) => house(h, true));
  s.stroke([[1600, 175], [1580, 140], [1620, 105], [1600, 65], [1630, 30]], "gray-2"); // prettier-ignore
  s.thing(470, 1030, 1.25, dog);
  s.thing(860, 1030, 1.25, (g) =>
    girl(g, { left: [-112, -130], right: [138, -300], look: [14, 0] }),
  );
}
