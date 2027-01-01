import { board, type Kit, type Pt, type Thing } from "./kit.ts";

/**
 * "Ten weeks to the village fair": three teams, a band and a colour each. Weeks count down
 * to the day, so a bar is given by the week it starts and the week it ends, and every end
 * falls on a week's line.
 */

const WEEK = 160;
const FIRST = 220;
/** Where a week's line is. Ten weeks to go is at the left, the fair at the right. */
const at = (week: number) => FIRST + (10 - week) * WEEK;

const [TOP, BAND, ROW, BAR] = [170, 220, 64, 48] as const;
const BOTTOM = TOP + 3 * BAND;
/** The top of a bar: three to a band, one lower than the other. */
const rowOf = (band: number, row: number) => TOP + band * BAND + 22 + row * ROW;

const NOW = 4;

export default board("gantt-fair", (b) => {
  b.text({ x: 0, y: 0, text: "Ten weeks to the village fair", size: 36 });

  // The paper: the weeks gone by, a line a week, a line under each band.
  b.box({
    ...{ x: FIRST, y: TOP, w: at(NOW) - FIRST, h: 3 * BAND },
    ...{ line: "gray-2", fill: "gray-2", edges: "sharp", hand: "fine" },
  });
  for (let week = 10; week >= 0; week -= 1) {
    if (week > 0)
      b.line([[at(week), TOP], [at(week), BOTTOM]], { line: "gray-3", width: "S", hand: "fine" }); // prettier-ignore
    b.text({ x: at(week) - 40, y: BOTTOM + 14, w: 80, text: `${week}`, align: "center" });
  }
  b.text({ x: 0, y: BOTTOM + 14, w: 170, text: "Weeks to go" });
  for (let band = 0; band <= 3; band += 1) {
    const y = TOP + band * BAND;
    b.line([[0, y], [at(0), y]], { width: "S", hand: "fine" }); // prettier-ignore
  }

  // Today.
  b.line([[at(NOW), TOP - 34], [at(NOW), BOTTOM]], { dash: "dashed", hand: "fine" }); // prettier-ignore
  b.text({ x: at(NOW) - 100, y: TOP - 66, w: 200, text: "We are here", align: "center" });

  // The day: a pole through all the bands.
  b.group(() => {
    /** Along an edge of the flag, in the wind. */
    const wave = (left: number): Pt => [at(0) - left, 28 + 7 * Math.sin(left / 32)];
    const edge = [0, 25, 50, 75, 100, 125, 150, 175, 200].map(wave);
    const under = edge.map(([x, y]): Pt => [x, y + 80]).reverse();
    b.blob([...edge, [at(0) - 172, 66], ...under], { fill: "red", sharp: true, wobble: 0.3 });
    b.line([[at(0), 20], [at(0), BOTTOM]], { width: "L", hand: "fine" }); // prettier-ignore
    b.text({ x: at(0) - 160, y: 48, w: 140, text: "The fair", size: 28, align: "center" });
  });
  b.text({ x: at(0) - 440, y: 54, w: 220, text: "This day cannot move", align: "right" });

  const teams = ["Place", "Food", "Music"];
  const signs = [tent, pot, drum];
  teams.forEach((name, band) => {
    const y = TOP + band * BAND;
    signs[band]?.(b, 90, y + 86);
    b.text({ x: 0, y: y + 156, w: 180, text: name, size: 28, align: "center" });
  });

  const fills = ["green", "yellow", "blue"] as const;
  const bar = (band: number, row: number, from: number, to: number, text: string, late = false) =>
    b.box({
      ...{ x: at(from), y: rowOf(band, row), w: (from - to) * WEEK, h: BAR },
      ...{ text, fill: fills[band] ?? "none", width: late ? "L" : "S" },
    });
  /** One that waits for another team, with its hourglass: the two are moved together. */
  const waiting = (...of: Parameters<typeof bar>) =>
    b.group(() => {
      const box = bar(...of);
      hourglass(b, box.x - 6, box.y + BAR / 2);
      return box;
    });

  const ask = bar(0, 0, 10, 8, "Ask the town");
  bar(0, 1, 7, 5, "Rent tents", true);
  const tents = bar(0, 2, 2, 1, "Put up tents");
  const cooks = waiting(1, 0, 8, 5, "Find cooks");
  bar(1, 1, 5, 2, "Order the food");
  const cook = waiting(1, 2, 1, 0, "Cook");
  const bands = waiting(2, 0, 8, 6, "Find bands");
  bar(2, 1, 6, 2, "Rehearse");
  const sound = waiting(2, 2, 1, 0, "Sound check");

  /** `later` cannot start before `first` is done: down from the one to the other's start. */
  const waits = (later: Thing, first: Thing, leaves: number, via: readonly Pt[] = []) => {
    b.arrow(first, later, {
      ...{ from: ["bottom", (first.w - leaves) / first.w], to: ["top", 28 / later.w] },
      ...{ kind: "curved", hand: "fine", via },
    });
  };
  waits(cooks, ask, 24, [[at(8) - 14, rowOf(0, 2) + 16]]);
  waits(cook, tents, 24, [[at(1) - 14, rowOf(1, 0) + 16]]);
  // Past the start of the Food bar, on its left.
  waits(bands, ask, 80, [[at(8) - 58, rowOf(1, 0) + BAR]]);
  waits(sound, tents, 80, [[at(1) - 58, rowOf(1, 2) + BAR]]);

  // How to read it.
  const foot = BOTTOM + 86;
  hourglass(b, FIRST + 14, foot + 12);
  b.text({ x: FIRST + 42, y: foot, w: 262, text: "waits for another team" });
  b.box({ x: at(8), y: foot - 4, w: 48, h: 32, width: "L" });
  b.text({
    ...{ x: at(8) + 64, y: foot },
    text: "late: the tents should be rented by now, and they go up in two weeks",
  });
});

/** Sand still running: someone is waiting. `(x, y)` is its middle. */
function hourglass(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.closed([[x - 12, y - 18], [x + 12, y - 18], [x - 12, y + 18], [x + 12, y + 18]], { fill: "white", width: "S", hand: "fine" }); // prettier-ignore
    b.closed([[x - 8, y + 16], [x + 8, y + 16], [x, y + 5]], { line: "orange", fill: "orange-3", width: "S", hand: "fine" }); // prettier-ignore
    b.line([[x - 15, y - 19], [x + 15, y - 19]], { hand: "fine" }); // prettier-ignore
    b.line([[x - 15, y + 19], [x + 15, y + 19]], { hand: "fine" }); // prettier-ignore
  });
}

function tent(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.blob([[x, y - 50], [x + 64, y + 44], [x - 64, y + 44]], { fill: "green", sharp: true }); // prettier-ignore
    b.blob([[x, y - 8], [x + 20, y + 44], [x - 20, y + 44]], { fill: "white", sharp: true, wobble: 0.6 }); // prettier-ignore
    b.stroke([[x, y - 50], [x, y - 70], [x + 20, y - 63], [x, y - 56]], { sharp: true, wobble: 0.4 }); // prettier-ignore
  });
}

function pot(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.stroke([[x - 48, y + 2], [x - 66, y + 4], [x - 64, y + 18], [x - 46, y + 18]], { wobble: 0.4 }); // prettier-ignore
    b.stroke([[x + 48, y + 2], [x + 66, y + 4], [x + 64, y + 18], [x + 46, y + 18]], { wobble: 0.4 }); // prettier-ignore
    b.box({ x: x - 50, y: y - 14, w: 100, h: 60, fill: "yellow" });
    b.line([[x - 58, y - 14], [x + 58, y - 14]]); // prettier-ignore
    for (const dx of [-24, 0, 24]) {
      b.stroke([[x + dx, y - 26], [x + dx + 6, y - 36], [x + dx - 4, y - 48], [x + dx + 3, y - 60]], { wobble: 0.4 }); // prettier-ignore
    }
  });
}

function drum(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.figure("cylinder", { x: x - 48, y: y - 26, w: 96, h: 72, fill: "blue" });
    b.stroke([[x - 60, y - 58], [x - 10, y - 16]], { width: "M", wobble: 0.4 }); // prettier-ignore
    b.stroke([[x + 60, y - 58], [x + 10, y - 16]], { width: "M", wobble: 0.4 }); // prettier-ignore
    b.round(x - 8, y - 15, 5, 5, { fill: "white", wobble: 0.3 });
    b.round(x + 8, y - 15, 5, 5, { fill: "white", wobble: 0.3 });
  });
}
