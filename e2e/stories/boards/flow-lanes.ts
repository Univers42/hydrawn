import { board, type Kit, type Thing } from "./kit.ts";

/**
 * "A class goes to the museum": a lane for each of the four who have something to do, and the
 * weeks going down. Blue does, yellow asks, green is where it was all going.
 */

const [LEFT, LANE] = [180, 360] as const;
const WHO = ["Teacher", "Parents", "Office", "Museum"] as const;
// The middle of each lane, and of each row.
const [TEACHER, PARENTS, OFFICE, MUSEUM] = [360, 720, 1080, 1440] as const;
const [PICK, BUS, LETTER, SIGNED, COUNT, RIDE, WELCOME] = [
  330, 460, 630, 790, 950, 1140, 1340,
] as const;
// Where the lanes begin, where each stretch of time begins, and where it all ends.
const [TOP, SIX, TWO, DAY, END] = [80, 255, 545, 1025, 1450] as const;
const RIGHT = LEFT + 4 * LANE;

const about = (x: number, y: number, w: number, h: number) => ({
  x: x - w / 2,
  y: y - h / 2,
  w,
  h,
});

export default board("flow-lanes", (b) => {
  b.text({ x: 0, y: 0, text: "A class goes to the museum", size: 36 });
  key(b);
  lanes(b);
  time(b);

  const does = (x: number, y: number, text: string) =>
    b.box({ ...about(x, y, 190, 76), text, fill: "blue" });
  /** With a small drawing over its words. */
  const shows = (x: number, y: number, text: string, fill: "blue" | "green", draw: () => void) =>
    b.group(() => {
      const box = b.box({ ...about(x, y, 210, 160), text, fill, valign: "bottom" });
      draw();
      return box;
    });

  const pick = does(TEACHER, PICK, "Pick a day");
  const hold = does(MUSEUM, PICK, "Keep 30 places");
  const bus = does(OFFICE, BUS, "Book the bus");
  const write = does(TEACHER, LETTER, "Write to\nthe parents");
  const read = does(PARENTS, LETTER, "Read the letter");
  const signed = b.diamond({
    ...about(PARENTS, SIGNED, 190, 130),
    text: "Signed?",
    fill: "yellow",
  });
  const count = does(OFFICE, COUNT, "Count the\nsigned letters");
  const guide = does(MUSEUM, COUNT, "Find a guide");
  const ride = shows(TEACHER, RIDE, "Get on the bus", "blue", () => coach(b, TEACHER, RIDE - 62));
  const welcome = shows(MUSEUM, WELCOME, "Welcome the class", "green", () =>
    museum(b, MUSEUM, WELCOME - 70),
  );

  const across = (from: Thing, to: Thing) => b.arrow(from, to, { from: "right", to: "left" });
  across(pick, hold);
  b.arrow(hold, bus, { from: "bottom", to: "right", kind: "elbow" });
  b.arrow(bus, write, { from: "left", to: "top", kind: "elbow" });
  across(write, read);
  b.arrow(read, signed, { from: "bottom", to: "top" });
  b.arrow(signed, read, {
    from: "right",
    to: "right",
    kind: "elbow",
    dash: "dashed",
    text: "No:\nremind",
    size: 16,
  });
  b.arrow(signed, count, { from: "bottom", to: "left", kind: "elbow", text: "Yes", textAt: 0.6 });
  across(count, guide);
  b.arrow(count, ride, { from: "bottom", to: "right", kind: "elbow" });
  b.arrow(ride, welcome, { from: "bottom", to: "left", kind: "elbow" });
  b.arrow(guide, welcome, { from: "bottom", to: "top" });
});

/** What the colours say, at the end of the title's line. */
function key(b: Kit): void {
  const said = [
    [1070, "yellow", "a question"],
    [1240, "blue", "something to do"],
    [1460, "green", "the end of it"],
  ] as const;
  b.group(() => {
    for (const [x, fill, text] of said) {
      b.box({ x, y: 12, w: 36, h: 26, fill });
      b.text({ x: x + 48, y: 15, text, size: 16 });
    }
  });
}

/** Four boxes side by side, and who each is for at its head. */
function lanes(b: Kit): void {
  WHO.forEach((_, at) => {
    const fill = at % 2 === 0 ? "gray-1" : "white";
    const x = LEFT + at * LANE;
    b.box({ x, y: TOP, w: LANE, h: END - TOP, fill, line: "gray-4", edges: "sharp" });
  });
  b.line([[LEFT, SIX], [RIGHT, SIX]], { line: "gray-4" }); // prettier-ignore
  for (const y of [TWO, DAY]) {
    b.line([[0, y], [RIGHT, y]], { line: "gray-3", dash: "dashed" }); // prettier-ignore
  }

  const y = TOP + 18;
  const person = (x: number, name?: string) =>
    b.person({ x, y, h: 108, fill: "white", ...(name === undefined ? {} : { name }) });
  b.group(() => {
    person(TEACHER, WHO[0]);
    // A book, held out.
    b.box({ x: TEACHER + 26, y: y + 34, w: 24, h: 32, fill: "red", edges: "sharp" });
  });
  b.group(() => {
    person(PARENTS - 32);
    person(PARENTS + 32);
    const w = 120;
    b.text({ x: PARENTS - w / 2, y: y + 116, w, text: WHO[1], align: "center" });
  });
  b.group(() => {
    person(OFFICE, WHO[2]);
    // A sheet with two lines on it.
    b.box({ x: OFFICE + 26, y: y + 30, w: 28, h: 36, fill: "white", edges: "sharp" });
    for (const line of [y + 42, y + 53]) {
      b.stroke([[OFFICE + 32, line], [OFFICE + 48, line]], { wobble: 0.3 }); // prettier-ignore
    }
  });
  b.group(() => {
    person(MUSEUM, WHO[3]);
    // The flag a guide is followed by.
    b.line([[MUSEUM + 24, y + 62], [MUSEUM + 24, y + 2]]); // prettier-ignore
    b.closed([[MUSEUM + 24, y + 2], [MUSEUM + 54, y + 13], [MUSEUM + 24, y + 24]], { fill: "red" }); // prettier-ignore
  });
}

/** The weeks, down the left side. */
function time(b: Kit): void {
  b.arrow([12, SIX], [12, END], { loose: true });
  const when = [
    [SIX, "6 weeks\nbefore"],
    [TWO, "2 weeks\nbefore"],
    [DAY, "The day"],
  ] as const;
  for (const [y, text] of when) {
    b.ellipse({ ...about(12, y, 20, 20), fill: "white" });
    b.text({ x: 40, y: y + 16, text, size: 28 });
  }
}

/** A bus seen from the side. `(x, y)` is the middle of its top, as for the museum. */
function coach(b: Kit, x: number, y: number): void {
  b.box({ x: x - 62, y, w: 124, h: 62, fill: "red" });
  for (const dx of [-50, -22, 6]) {
    b.box({ x: x + dx, y: y + 12, w: 22, h: 20, fill: "white", edges: "sharp" });
  }
  b.box({ x: x + 36, y: y + 12, w: 16, h: 46, fill: "white", edges: "sharp" });
  for (const dx of [-36, 20]) b.round(x + dx, y + 64, 12, 12, { fill: "white", wobble: 0.4 });
}

function museum(b: Kit, x: number, y: number): void {
  b.closed([[x - 64, y + 32], [x, y], [x + 64, y + 32]], { fill: "white" }); // prettier-ignore
  for (const dx of [-50, -22, 8, 36]) {
    b.box({ x: x + dx, y: y + 34, w: 14, h: 48, fill: "white", edges: "sharp" });
  }
  b.box({ x: x - 64, y: y + 84, w: 128, h: 12, fill: "white", edges: "sharp" });
}
