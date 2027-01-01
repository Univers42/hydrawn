import { board, type Kit, type Pt } from "./kit.ts";

/**
 * "A tool cupboard for our street": six slides that pitch an idea. What changes from one deck
 * to the next is the words; the order can stay: a title, the problem, the idea, how it works,
 * the plan, the ask.
 *
 * Yellow is the only colour, and it is always on the one thing to look at. The sums hold
 * together: 60 homes at 5 euros each are the 300 that are asked for.
 */

const SLIDE = { w: 1280, h: 720 } as const;
const GAP = 80;
/** Where the words of a slide begin. */
const LEFT = 88;
const ACCENT = "yellow-3";

const SLIDES = [
  ["Title", title],
  ["The problem", problem],
  ["The idea", idea],
  ["How it works", how],
  ["The plan", plan],
  ["The ask", ask],
] as const;

export default board(
  "deck-idea",
  (b) => {
    SLIDES.forEach(([name, draw], at) => {
      const x = (at % 3) * (SLIDE.w + GAP);
      const y = Math.floor(at / 3) * (SLIDE.h + GAP);
      const slide = b.frame(`${at + 1}. ${name}`, { x, y, ...SLIDE });
      b.inside(slide, () => {
        draw(b, x, y);
        b.text({ x: x + 1152, y: y + 648, w: 88, text: `${at + 1}`, size: 28, align: "right" });
      });
    });
  },
  { steps: true },
);

/** Places said from a corner, `by` times as large. */
const from =
  (x: number, y: number, by = 1) =>
  (...places: Pt[]): Pt[] =>
    places.map(([px, py]) => [x + px * by, y + py * by]);

// ---------------------------------------------------------------- the slides

function title(b: Kit, x: number, y: number): void {
  b.text({ x: x + LEFT, y: y + 212, w: 640, text: "A tool cupboard\nfor our street", size: "slideTitle", font: "title" }); // prettier-ignore
  b.text({ x: x + LEFT, y: y + 404, w: 600, text: "60 homes, one set of tools.", size: "slideBody" }); // prettier-ignore
  lamp(b, x + 980, y + 330);
}

function problem(b: Kit, x: number, y: number): void {
  b.text({ x: x + LEFT, y: y + 72, w: 1100, text: "Only one house has a long ladder,\nand every Saturday we queue for it.", size: "slideTitle", font: "title", }); // prettier-ignore
  const ground = y + 620;
  b.stroke([[x + LEFT, ground], [x + 500, ground + 3], [x + 1130, ground]], { width: "L" }); // prettier-ignore
  house(b, x + 800, ground, 300, 320);
  ladder(b, x + 911, ground, 250);
  [680, 500, 320].forEach((at, place) => {
    b.person({ x: x + at, y: ground - [196, 176, 200][place]!, h: [196, 176, 200][place]! });
  });
}

function idea(b: Kit, x: number, y: number): void {
  b.text({
    x: x + LEFT,
    y: y + 56,
    w: 1100,
    text: "One cupboard, open to us all",
    size: "slideTitle",
    font: "title",
  });
  const ground = y + 626;
  // The street behind it.
  house(b, x + 100, ground, 210, 230);
  house(b, x + 980, ground, 210, 230);
  b.stroke([[x + LEFT, ground], [x + 600, ground + 3], [x + 1200, ground]], { width: "L" }); // prettier-ignore
  cupboard(b, x + 430, ground);
}

function how(b: Kit, x: number, y: number): void {
  b.text({ x: x + LEFT, y: y + 56, text: "How it works", size: "slideTitle", font: "title" });
  const steps = [
    ["Write your name", "in the book on the door"],
    ["Take the tool", "for two days at most"],
    ["Bring it back", "clean, for the next person"],
  ] as const;
  const circles = steps.map(([does, more], at) => {
    const centre = x + 240 + at * 400;
    const circle = b.ellipse({
      x: centre - 80,
      y: y + 260,
      w: 160,
      h: 160,
      text: `${at + 1}`,
      size: "slideTitle",
      fill: ACCENT,
    });
    const middle = { x: centre - 190, w: 380, align: "center" } as const;
    b.text({ ...middle, y: y + 450, text: does, size: "slideBody" });
    b.text({ ...middle, y: y + 512, text: more, size: 28 });
    return circle;
  });
  circles.slice(1).forEach((circle, at) => {
    const [ax, bx] = [circles[at]!.x + 160, circle.x];
    const via: Pt[] = [[ax + 75, y + 285], [bx - 75, y + 285]]; // prettier-ignore
    b.arrow(circles[at]!, circle, { from: "right", to: "left", kind: "curved", via, width: "L" });
  });
}

function plan(b: Kit, x: number, y: number): void {
  b.text({ x: x + LEFT, y: y + 56, text: "Open in nine weeks", size: "slideTitle", font: "title" });
  // Three weeks from each to the next, so the dots are as far from one another.
  const days = [
    ["3 March", "Ask at\nevery door"],
    ["24 March", "Build the\ncupboard"],
    ["14 April", "Collect\nthe tools"],
    ["5 May", "Open\nthe doors"],
  ] as const;
  const line = y + 370;
  const at = (day: number) => x + 190 + day * 300;
  b.line([[at(0), line], [at(3), line]], { width: "L" }); // prettier-ignore
  days.forEach(([date, what], day) => {
    const r = day === 3 ? 34 : 20;
    b.ellipse({ x: at(day) - r, y: line - r, w: r * 2, h: r * 2, fill: day === 3 ? ACCENT : "white", width: "L" }); // prettier-ignore
    const middle = { x: at(day) - 140, w: 280, align: "center", size: "slideBody" } as const;
    b.text({ ...middle, y: line - 110, text: date });
    b.text({ ...middle, y: line + 60, text: what });
  });
}

function ask(b: Kit, x: number, y: number): void {
  b.blob(from(x + LEFT + 8, y + 336)([0, 4], [200, 0], [520, 3], [524, 22], [240, 26], [2, 24]), { fill: ACCENT, line: "none" }); // prettier-ignore
  b.text({ x: x + LEFT, y: y + 190, w: 720, text: "300 euros", size: "sceneTitle", font: "title" });
  b.text({ x: x + LEFT, y: y + 396, w: 620, text: "That is 5 euros from each of our 60 homes, for the wood, the paint and a good lock.", size: "slideBody" }); // prettier-ignore
  jar(b, x + 980, y + 590);
}

// ---------------------------------------------------------------- the drawings

/** A bulb, lit. `(x, y)` is the middle of its glass. */
function lamp(b: Kit, x: number, y: number): void {
  const to = from(x, y);
  b.group(() => {
    for (let ray = 0; ray < 9; ray += 1) {
      const turn = ((150 + ray * 30) * Math.PI) / 180;
      const [across, down] = [Math.cos(turn), Math.sin(turn)];
      const long = ray % 2 === 0 ? 250 : 225;
      b.stroke(to([across * 180, down * 180], [across * long, down * long]), { line: ACCENT, width: "L" }); // prettier-ignore
    }
    b.blob(to([-50, 150], [-54, 118], [-92, 78], [-124, 20], [-120, -50], [-76, -106], [0, -130], [76, -106], [120, -50], [124, 20], [92, 78], [54, 118], [50, 150]), { fill: ACCENT, width: "L" }); // prettier-ignore
    b.stroke(to([-22, 146], [-26, 70], [-44, 20], [-24, 2], [-8, 24], [0, 44], [8, 24], [24, 2], [44, 20], [26, 70], [22, 146])); // prettier-ignore
    b.box({ x: x - 52, y: y + 150, w: 104, h: 62, fill: "gray-2", width: "L" });
    b.stroke(to([-50, 172], [50, 166]));
    b.stroke(to([-50, 194], [50, 188]));
    b.blob(to([-28, 214], [28, 214], [16, 234], [-16, 234]), { fill: "gray-5", sharp: true });
  });
}

/** `(x, foot)` is its lower left corner; `h` is up to the top of the roof. */
function house(b: Kit, x: number, foot: number, w: number, h: number): void {
  const wall = h * 0.62;
  b.group(() => {
    b.box({ x, y: foot - wall, w, h: wall, fill: "white", edges: "sharp" });
    b.closed([[x - 22, foot - wall], [x + w / 2, foot - h], [x + w + 22, foot - wall]], { fill: "gray-2" }); // prettier-ignore
    b.box({ x: x + w * 0.64, y: foot - wall * 0.6, w: w * 0.22, h: wall * 0.6, fill: "gray-2", edges: "sharp" }); // prettier-ignore
    b.box({ x: x + w * 0.12, y: foot - wall * 0.72, w: w * 0.24, h: w * 0.22, fill: "white", edges: "sharp" }); // prettier-ignore
  });
}

/** Leaning to the right; `(x, foot)` is where it stands. */
function ladder(b: Kit, x: number, foot: number, h: number): void {
  const lean = h * 0.16;
  b.group(() => {
    const bar = (...places: Pt[]) => b.closed(places, { fill: ACCENT, hand: "fine" });
    for (let rung = 1; rung < 8; rung += 1) {
      const [left, up] = [x + (lean * rung) / 8, foot - (h * rung) / 8];
      bar([left + 6, up - 4], [left + 48, up - 4], [left + 48, up + 4], [left + 6, up + 4]);
    }
    for (const side of [0, 46]) {
      const [low, high] = [x + side, x + side + lean];
      bar([low, foot], [high, foot - h], [high + 9, foot - h], [low + 9, foot]);
    }
  });
}

/** Both doors open, two shelves. 420 wide and 440 high, from `(x, foot)`. */
function cupboard(b: Kit, x: number, foot: number): void {
  const top = foot - 440;
  b.group(() => {
    b.box({ x, y: top, w: 420, h: 424, fill: ACCENT, edges: "sharp", width: "L" });
    b.box({ x: x + 18, y: top + 18, w: 384, h: 388, fill: "white", edges: "sharp" });
    for (const side of [0, 1]) {
      const hinge = x + side * 420;
      const out = side === 0 ? -1 : 1;
      b.closed([[hinge, top], [hinge + out * 92, top - 24], [hinge + out * 92, foot + 8], [hinge, foot - 16]], { fill: ACCENT, width: "L" }); // prettier-ignore
      b.ellipse({ x: hinge + out * 76 - 7, y: top + 214, w: 14, h: 14, fill: "gray-5" });
    }
    b.line([[x + 18, top + 236], [x + 402, top + 236]], { width: "L" }); // prettier-ignore
  });
  // On the back wall, above the shelf; then on the shelf; then on the floor of it.
  saw(b, x + 36, top + 60);
  hammer(b, x + 226, top + 48);
  spanner(b, x + 340, top + 48);
  drill(b, x + 60, top + 406);
  paint(b, x + 236, top + 406);
  paint(b, x + 318, top + 406);
}

function saw(b: Kit, x: number, y: number): void {
  const to = from(x, y);
  const teeth = Array.from({ length: 15 }, (_, at): Pt => [120 - at * 8, at % 2 === 0 ? 76 : 66]);
  b.group(() => {
    b.blob(to([0, 50], [120, 20], ...teeth), { fill: "gray-2", sharp: true, wobble: 0.3 });
    b.blob(to([112, 14], [150, 10], [158, 40], [152, 84], [116, 84]), { fill: "gray-5", wobble: 0.3 }); // prettier-ignore
    b.blob(to([126, 32], [142, 30], [144, 62], [128, 66]), { fill: "white", wobble: 0.2 });
  });
}

function hammer(b: Kit, x: number, y: number): void {
  const to = from(x, y);
  b.group(() => {
    b.blob(to([30, 20], [46, 20], [50, 160], [28, 160]), { fill: "white", sharp: true, wobble: 0.4 }); // prettier-ignore
    b.blob(to([0, 6], [22, 0], [56, 2], [92, 22], [56, 32], [22, 34], [0, 30]), { fill: "gray-5", sharp: true, wobble: 0.3 }); // prettier-ignore
  });
}

function spanner(b: Kit, x: number, y: number): void {
  const to = from(x, y);
  b.blob(to([6, 0], [0, 22], [14, 44], [14, 128], [4, 146], [18, 162], [34, 146], [26, 128], [26, 44], [40, 22], [34, 0], [30, 22], [20, 28], [10, 22]), { fill: "gray-3", sharp: true, wobble: 0.3 }); // prettier-ignore
}

/** `(x, foot)` is the lower left of its battery. */
function drill(b: Kit, x: number, foot: number): void {
  const to = from(x, foot);
  b.group(() => {
    b.blob(to([10, -26], [18, -76], [56, -76], [50, -26]), { fill: "gray-3", sharp: true, wobble: 0.3 }); // prettier-ignore
    b.box({ x: x - 4, y: foot - 28, w: 68, h: 26, fill: "gray-5" });
    b.blob(to([0, -124], [90, -124], [98, -112], [98, -84], [90, -74], [0, -74]), { fill: ACCENT, sharp: true, wobble: 0.3 }); // prettier-ignore
    b.blob(to([98, -114], [120, -106], [120, -90], [98, -82]), { fill: "gray-5", sharp: true, wobble: 0.2 }); // prettier-ignore
    b.stroke(to([120, -98], [156, -98]), { width: "L", wobble: 0.2 });
  });
}

/** A tin of paint, by its handle. `(x, foot)` is its lower left. */
function paint(b: Kit, x: number, foot: number): void {
  b.group(() => {
    b.stroke([[x + 4, foot - 76], [x + 33, foot - 112], [x + 62, foot - 76]], { wobble: 0.3 }); // prettier-ignore
    b.figure("cylinder", { x, y: foot - 84, w: 66, h: 82, fill: "gray-2" });
  });
}

/** A glass jar with coins in it. `(x, foot)` is the middle of its foot. */
function jar(b: Kit, x: number, foot: number): void {
  const to = from(x, foot);
  const coin = (px: number, py: number) => {
    b.ellipse({ x: x + px - 36, y: foot + py - 20, w: 72, h: 40, fill: ACCENT });
  };
  b.group(() => {
    b.blob(to([-130, -12], [-136, -230], [-120, -272], [-92, -290], [92, -290], [120, -272], [136, -230], [130, -12], [110, 0], [-110, 0]), { fill: "white", width: "L" }); // prettier-ignore
    for (const [row, count] of [
      [0, 3],
      [1, 3],
      [2, 2],
      [3, 1],
    ] as const) {
      for (let at = 0; at < count; at += 1) {
        coin((at - (count - 1) / 2) * 76 + (row % 2) * 8, -34 - row * 34);
      }
    }
    b.box({ x: x - 104, y: foot - 322, w: 208, h: 34, fill: "gray-2", width: "L" });
    b.box({ x: x - 34, y: foot - 310, w: 68, h: 10, fill: "gray-5" });
    // One more, on its way in.
    b.ellipse({ x: x - 34, y: foot - 420, w: 68, h: 68, fill: ACCENT, text: "5", size: 28 });
  });
}
