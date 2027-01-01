import { board, type Kit, type Paper, type Pt, type Thing } from "./kit.ts";

/**
 * Two weeks of work, looked back at: what went well, what was hard, what to try. Read from left
 * to right. What was hard has its answer under "We will try", and the three lines below say who
 * starts with what, and by when.
 *
 * Each column is a frame, and its paper is its own. The last place in the first two is empty,
 * for whoever opens this.
 */

const COLUMN = { w: 540, h: 760, gap: 40 } as const;
const NOTE = { w: 225, h: 180, gap: 30 } as const;
/** The first row of notes, from the top of a frame. */
const FIRST = 120;

const WELL = [
  "The search page was ready on Tuesday",
  "Ten readers tried it. Nine found their book",
  "We drew first and built after",
  "Nobody worked late",
  "Every question had an answer the same day",
] as const;

const HARD = [
  "Three meetings a week were too many",
  "The photos came a week late",
  "We changed the menu three times",
  "Nobody knew who checks the words",
  "One phone to test on, for six of us",
] as const;

const TRY = [
  "One meeting a week, on Monday",
  "Ask for photos on the first day",
  "Agree on the menu before we build",
  "One person checks all the words",
] as const;

const NEXT = [
  ["Who", "What", "By when"],
  ["Ana", "Ask for the photos", "Monday"],
  ["Tom", "Borrow two more phones", "Wednesday"],
  ["Mia", "Check the words", "Friday"],
] as const;

export default board("retro-board", (b) => {
  b.text({ x: 0, y: -110, text: "The library's new website: two weeks of work", size: 36 });

  const well = column(b, 0, "Went well", WELL, "green", sun);
  const hard = column(b, 1, "Was hard", HARD, "pink", tangle);
  for (const frame of [well, hard]) {
    b.box({
      ...place(frame.x, 5),
      text: "Your note here",
      dash: "dashed",
      line: "gray-4",
      ink: "gray-5",
      in: frame,
    });
  }

  const tried = column(b, 2, "We will try", TRY, "blue", seedling);
  b.inside(tried, () => who(b, tried.x + NOTE.gap, FIRST + 2 * (NOTE.h + NOTE.gap)));
});

/** Who does what, and by when. A row, the heads' too, has room for two lines in each column. */
function who(b: Kit, x: number, top: number): void {
  const columns = [
    [x, 80],
    [x + 90, 270],
    [x + 370, 112],
  ] as const;
  const [head, each] = [50, 60];
  const first = top - 8;
  NEXT.forEach((row, at) => {
    const y = at === 0 ? first : first + head + (at - 1) * each;
    row.forEach((text, cell) => {
      const [left, w] = columns[cell]!;
      b.text({ x: left, y, w, text, size: at === 0 ? 16 : 20 });
    });
    if (at < NEXT.length - 1) {
      const under = first + head + at * each - 8;
      b.line([[x, under], [x + COLUMN.w - 2 * NOTE.gap, under]], { line: "gray-3", width: "S" }); // prettier-ignore
    }
  });
}

/** Where the note number `at` goes, two to a row. */
function place(left: number, at: number) {
  return {
    x: left + NOTE.gap + (at % 2) * (NOTE.w + NOTE.gap),
    y: FIRST + Math.floor(at / 2) * (NOTE.h + NOTE.gap),
    w: NOTE.w,
    h: NOTE.h,
  };
}

function column(
  b: Kit,
  at: number,
  name: string,
  notes: readonly string[],
  paper: Paper,
  draw: (b: Kit, x: number, y: number) => void,
): Thing {
  const x = at * (COLUMN.w + COLUMN.gap);
  const frame = b.frame(name, { x, y: 0, w: COLUMN.w, h: COLUMN.h });
  b.inside(frame, () => {
    b.text({ x: x + NOTE.gap, y: 38, text: name, size: 36 });
    b.group(() => draw(b, x + COLUMN.w - 74, 60));
    notes.forEach((text, n) => b.note({ ...place(x, n), text, paper }));
  });
  return frame;
}

// ---------------------------------------------------------------- one drawing for each column

function sun(b: Kit, x: number, y: number): void {
  for (let ray = 0; ray < 8; ray += 1) {
    const [across, down] = [Math.cos((ray * Math.PI) / 4), Math.sin((ray * Math.PI) / 4)];
    b.stroke([[x + across * 29, y + down * 29], [x + across * 41, y + down * 41]], { line: "orange", width: "L", wobble: 0.2 }); // prettier-ignore
  }
  b.round(x, y, 21, 21, { fill: "yellow-3", wobble: 0.4 });
}

/** A thread in a knot, both its ends out. */
function tangle(b: Kit, x: number, y: number): void {
  const places: Pt[] = [[x - 62, y + 24], [x - 40, y + 20]]; // prettier-ignore
  for (let turn = 0; turn <= 34; turn += 1) {
    const angle = Math.PI * 0.8 + turn * 0.9;
    const far = 20 + 9 * Math.sin(turn * 1.7);
    places.push([x + Math.cos(angle) * far * 1.25, y + Math.sin(angle) * far]);
  }
  places.push([x + 36, y - 16], [x + 50, y - 22]);
  b.stroke(places, { line: "red", wobble: 0.5 });
}

function seedling(b: Kit, x: number, y: number): void {
  b.stroke([[x, y + 34], [x - 2, y + 10], [x, y - 10]], { line: "green", width: "L", wobble: 0.3 }); // prettier-ignore
  b.blob([[x, y - 8], [x + 12, y - 30], [x + 38, y - 34], [x + 28, y - 10]], { fill: "green-3", wobble: 0.3 }); // prettier-ignore
  b.blob([[x - 1, y + 4], [x - 10, y - 16], [x - 34, y - 20], [x - 26, y + 2]], { fill: "green-3", wobble: 0.3 }); // prettier-ignore
  b.stroke([[x - 36, y + 36], [x - 12, y + 32], [x + 12, y + 35], [x + 36, y + 33]], { line: "bronze-5", width: "L", wobble: 0.3 }); // prettier-ignore
}
