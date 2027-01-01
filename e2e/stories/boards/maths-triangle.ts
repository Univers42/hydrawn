import { board, type Fill, type Kit, type Pt } from "./kit.ts";

/**
 * Two things to look at in a maths lesson, each a frame. On the left the squares on the sides
 * of a 3-4-5 triangle: the large one is made of the small squares of the other two, in their
 * colours, so that the sum is seen before it is read. On the right a ball in the air, seen
 * five times, on paper where one square is half a metre.
 */

const SQUARES = { x: 0, y: 0, w: 860, h: 900 } as const;
const BALL = { x: 920, y: 0, w: 980, h: 900 } as const;

export default board("maths-triangle", (b) => {
  const squares = b.frame("Pythagoras", SQUARES);
  const ball = b.frame("How high?", BALL);
  b.inside(squares, () => pythagoras(b));
  b.inside(ball, () => thrown(b));
});

function pythagoras(b: Kit): void {
  /** One small square's side. */
  const unit = 62;
  // The right angle. Everything else is counted from it, in small squares.
  const [cx, cy] = [306, 530];
  const at = (across: number, down: number): Pt => [cx + across * unit, cy + down * unit];

  b.text({ x: 40, y: 28, w: 780, text: "Three squares on one triangle", size: 36 });

  /** A piece cut into small squares: `to` turns a count along and a count down into a place. */
  const cut = (to: (along: number, down: number) => Pt, side: number, fills: () => void) =>
    b.group(() => {
      fills();
      for (let line = 1; line < side; line += 1) {
        b.line([to(line, 0), to(line, side)], { width: "S", hand: "fine" });
        b.line([to(0, line), to(side, line)], { width: "S", hand: "fine" });
      }
    });
  const plain = (to: (along: number, down: number) => Pt, side: number, fill: Fill) =>
    cut(to, side, () => b.closed([to(0, 0), to(side, 0), to(side, side), to(0, side)], { fill }));

  plain((along, down) => at(along - 3, down - 3), 3, "red");
  plain((along, down) => at(along, down), 4, "blue");

  // The large one leans: one along its side is (0.8, 0.6), and one away from it (0.6, -0.8).
  const lean = (along: number, out: number): Pt =>
    at(along * 0.8 + out * 0.6, -3 + along * 0.6 - out * 0.8);
  cut(lean, 5, () => {
    b.closed([lean(1, 0), lean(5, 0), lean(5, 4), lean(1, 4)], { fill: "blue" });
    b.closed([lean(0, 0), lean(1, 0), lean(1, 4), lean(5, 4), lean(5, 5), lean(0, 5)], { fill: "red" }); // prettier-ignore
  });

  b.group(() => {
    b.closed([at(0, 0), at(0, -3), at(4, 0)], { fill: "yellow", width: "L" });
    b.line([at(0, -0.4), at(0.4, -0.4), at(0.4, 0)]);
  });
  const [x, y] = at(0, 0);
  b.text({ x: x + 14, y: y - 112, text: "3", size: 28 });
  b.text({ x: x + 96, y: y - 42, text: "4", size: 28 });
  b.text({ x: x + 74, y: y - 98, text: "5", size: 28 });

  b.text({ x: 120, y: y + 16, w: 176, text: "3 × 3 = 9", size: 28, align: "center" });
  b.text({ x: x + 4 * unit + 20, y: y + 106, text: "4 × 4 = 16", size: 28 });
  b.text({ x: 190, y: 160, w: 200, text: "5 × 5 = 25", size: 28, align: "center" });

  b.text({
    x: 40,
    y: 806,
    w: 780,
    text: "When one angle is a right angle, the two smaller squares\nfill the large one exactly: 9 + 16 = 25.",
    size: 28,
    align: "center",
  });
}

function thrown(b: Kit): void {
  const metre = 100;
  // Where the ball leaves her hand, at the ground.
  const [x0, y0] = [1150, 620];
  const [left, right, top] = [x0 - 1.5 * metre, x0 + 7 * metre, y0 - 5 * metre];
  const at = (along: number, up: number): Pt => [x0 + along * metre, y0 - up * metre];
  const height = (along: number) => 4 - (along - 2) ** 2;

  b.text({ x: BALL.x + 40, y: 28, w: 900, text: "How high does the ball go?", size: 36 });

  b.group(() => {
    const ruled = { line: "blue-2", width: "S", hand: "fine" } as const;
    for (let x = left; x <= right; x += metre / 2) b.line([[x, top], [x, y0]], ruled); // prettier-ignore
    for (let y = top; y < y0; y += metre / 2) b.line([[left, y], [right, y]], ruled); // prettier-ignore
    b.line([[left, y0], [right, y0]], { line: "green", width: "L" }); // prettier-ignore
  });
  b.text({ x: left, y: top - 28, text: "How high, in metres", size: 16 });
  for (let up = 1; up <= 5; up += 1) {
    b.text({ x: left - 34, y: y0 - up * metre - 10, w: 24, text: `${up}`, size: 16, align: "right" }); // prettier-ignore
  }

  b.line([at(2, 4), at(2, 0)], { dash: "dashed" });
  b.text({ x: x0 + 2 * metre + 14, y: y0 - 2.2 * metre, w: 110, text: "4 metres", size: 20 });
  const path = Array.from({ length: 17 }, (_, step) => at(step / 4, height(step / 4)));
  b.line(path, { line: "red", width: "L", hand: "fine", curved: true });
  child(b, x0, y0);
  for (let along = 0; along <= 4; along += 1) {
    b.round(...at(along, height(along)), 12, 12, { fill: "red-3", wobble: 0.3 });
  }
  // After the balls on the ground, and the numbers last: a press near one of them is its own.
  b.text({ x: right - 300, y: y0 + 40, w: 300, text: "How far, in metres", size: 16, align: "right" }); // prettier-ignore
  for (let along = 0; along <= 7; along += 1) {
    const x = x0 + along * metre - 15;
    b.text({ x, y: y0 + 17, w: 30, text: `${along}`, size: 16, align: "center" });
  }

  b.group(() => {
    const rows = [
      ["How far", (along: number) => along],
      ["How high", height],
    ] as const;
    rows.forEach(([name, value], row) => {
      const cell = { y: 690 + row * 48, h: 48, edges: "sharp", hand: "fine" } as const;
      b.box({ x: left, w: 150, text: name, fill: "yellow", ...cell });
      for (let along = 0; along <= 4; along += 1) {
        b.box({ x: left + 150 + along * 140, w: 140, text: `${value(along)} m`, ...cell });
      }
    });
  });

  pencil(b, left + 4, 866);
  b.text({
    x: left + 70,
    y: 822,
    w: 810,
    text: "Where will it land if she throws harder?",
    size: 28,
    ink: "gray-5",
  });
}

/** Down on one knee, the ball in her hand at `(x, y)`, on the ground. */
function child(b: Kit, x: number, y: number): void {
  const at = (dx: number, dy: number): Pt => [x + dx * 1.25, y + dy * 1.25];
  const limb = (...places: Pt[]) => b.stroke(places, { width: "L", wobble: 0.3 });
  b.group(() => {
    limb(at(-92, -36), at(-84, -12), at(-112, -3));
    limb(at(-92, -36), at(-56, -36), at(-60, -3), at(-50, -3));
    b.blob([at(-78, -76), at(-62, -70), at(-72, -28), at(-104, -28)], { fill: "yellow-3", wobble: 0.3 }); // prettier-ignore
    limb(at(-68, -66), at(-40, -42), at(-8, -6));
    b.stroke([at(-76, -104), at(-94, -104), at(-102, -88)], { width: "L", line: "bronze-5", wobble: 0.3 }); // prettier-ignore
    b.round(...at(-62, -93), 22, 22, { fill: "orange-2", wobble: 0.3 });
    b.blob([at(-79, -92), at(-76, -108), at(-60, -113), at(-46, -104), at(-62, -101)], { fill: "bronze-5", line: "bronze-5", wobble: 0.3 }); // prettier-ignore
    b.stroke([at(-54, -96), at(-54, -93)], { wobble: 0.1 });
    b.stroke([at(-58, -84), at(-52, -83), at(-48, -87)], { wobble: 0.1 });
  });
}

/** Its point at `(x, y)`, leaning to the right. */
function pencil(b: Kit, x: number, y: number): void {
  const at = (along: number, side: number): Pt => [
    x + (along + side) * 0.71,
    y - (along - side) * 0.71,
  ];
  b.group(() => {
    b.closed([at(0, 0), at(16, -8), at(16, 8)], { fill: "orange-2", hand: "fine" });
    b.closed([at(16, -8), at(62, -8), at(62, 8), at(16, 8)], { fill: "yellow-3", hand: "fine" });
    b.closed([at(62, -8), at(74, -8), at(74, 8), at(62, 8)], { fill: "red", hand: "fine" });
  });
}
