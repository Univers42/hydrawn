import { board, type Kit, type Thing } from "./kit.ts";

/**
 * Borrowing a bicycle, as messages between four: read from the top down. A call is solid, its
 * answer dashed; the yellow part may be gone through again. What each of the four does is said
 * in plain words in the margin.
 */

// The middle of each of the four, and the left of the margin.
const [RIDER, PHONE, STATION, LOCK, MARGIN] = [90, 470, 850, 1230, 1430] as const;
const [HEADS, HEAD, FOOT] = [90, 144, 1030] as const;
// Where each message goes across, in order.
const SAID = [300, 375, 450, 525, 655, 735, 905, 980] as const;
const BAR = 20;

export default board("sequence-bicycle", (b) => {
  b.text({ x: RIDER - 80, y: 0, text: "Borrowing a bicycle, message by message", size: 36 });

  // Under all the rest: the part that may be gone through again.
  const again = { x: STATION - 50, y: 572, w: LOCK - STATION + 100, h: 206 };
  b.box({ ...again, fill: "yellow", dash: "dashed", edges: "sharp" });
  const between = { x: STATION + 20, w: LOCK - STATION - 40, align: "center" } as const;
  b.text({ ...between, y: again.y + 14, text: "try again, at most 3 times" });
  b.text({
    ...between,
    y: again.y + again.h + 14,
    text: "Still shut after the third?\nThe phone offers another bicycle.",
  });

  b.person({ x: RIDER, y: HEADS, h: 110, name: "Rider", fill: "white" });
  head(b, PHONE, "Phone", () => phone(b, PHONE, HEADS + 14));
  head(b, STATION, "Station", () => station(b, STATION, HEADS + 14));
  head(b, LOCK, "Lock", () => padlock(b, LOCK, HEADS + 14));

  for (const x of [RIDER, PHONE, STATION, LOCK]) {
    b.line([[x, HEADS + HEAD + 8], [x, FOOT]], { dash: "dotted" }); // prettier-ignore
  }

  /** Busy from its first message to its last. */
  const busy = (x: number, first: number, last: number) => {
    const y = SAID[first - 1]! - 15;
    const h = SAID[last - 1]! + 15 - y;
    return b.box({ x: x - BAR / 2, y, w: BAR, h, fill: "blue", edges: "sharp" });
  };
  const rider = busy(RIDER, 1, 8);
  const mobile = busy(PHONE, 1, 8);
  const place = busy(STATION, 2, 7);
  const lock = busy(LOCK, 3, 6);

  const says = (number: number, from: Thing, to: Thing, text: string, answer = false) => {
    const y = SAID[number - 1]!;
    const on = (thing: Thing) => (y - thing.y) / thing.h;
    const right = to.x > from.x;
    b.arrow(from, to, {
      from: [right ? "right" : "left", on(from)],
      to: [right ? "left" : "right", on(to)],
      text: `${number}. ${text}`,
      head: answer ? "arrow" : "triangle",
      dash: answer ? "dashed" : "solid",
    });
  };
  says(1, rider, mobile, "scan the code");
  says(2, mobile, place, "ask to open");
  says(3, place, lock, "is it free?");
  says(4, lock, place, "yes", true);
  says(5, place, lock, "open");
  says(6, lock, place, "opened", true);
  says(7, place, mobile, "the clock has started", true);
  says(8, mobile, rider, "enjoy the ride", true);

  margin(b);
});

function head(b: Kit, x: number, text: string, draw: () => void): void {
  b.group(() => {
    b.box({ x: x - 80, y: HEADS, w: 160, h: HEAD, text, valign: "bottom" });
    draw();
  });
}

/** What each of them does, and how the drawing is read. */
function margin(b: Kit): void {
  b.line([[MARGIN - 40, HEADS], [MARGIN - 40, FOOT]], { line: "gray-3" }); // prettier-ignore
  bicycle(b, MARGIN + 10, HEADS + 10);

  const does = [
    ["Rider", "Scans the code on the bicycle, and waits a moment."],
    ["Phone", "Passes the question on, and shows the answer."],
    ["Station", "Checks with the lock, has it opened, and starts the clock."],
    ["Lock", "Knows if the bicycle is free, and lets it go."],
  ] as const;
  does.forEach(([name, text], row) => {
    const y = 270 + row * 140;
    b.text({ x: MARGIN, y, text: name, size: 28 });
    b.text({ x: MARGIN, y: y + 38, w: 310, text });
  });

  b.group(() => {
    const middle = (row: number) => 850 + row * 48;
    const said = ["a call", "its answer", "busy", "may happen again"];
    b.arrow([MARGIN, middle(0)], [MARGIN + 80, middle(0)], { head: "triangle", loose: true });
    b.arrow([MARGIN + 80, middle(1)], [MARGIN, middle(1)], { dash: "dashed", loose: true });
    b.box({ x: MARGIN + 30, y: middle(2) - 17, w: BAR, h: 34, fill: "blue", edges: "sharp" });
    const yellow = { x: MARGIN + 15, y: middle(3) - 14, w: 50, h: 28 };
    b.box({ ...yellow, fill: "yellow", dash: "dashed", edges: "sharp" });
    said.forEach((text, row) => b.text({ x: MARGIN + 104, y: middle(row) - 12, text }));
  });
}

/** With the code it has just read. `(x, y)` is the middle of its top, as for the next two. */
function phone(b: Kit, x: number, y: number): void {
  b.box({ x: x - 25, y, w: 50, h: 84, fill: "white" });
  for (const [dx, dy] of [
    [-14, 20],
    [4, 20],
    [-14, 38],
    [4, 38],
  ] as const) {
    // prettier-ignore
    b.box({ x: x + dx, y: y + dy, w: 10, h: 10, fill: "gray-5", edges: "sharp", hand: "fine" });
  }
  b.stroke([[x - 7, y + 72], [x + 7, y + 72]], { wobble: 0.3 }); // prettier-ignore
}

/** A roof on a post, over a rail. */
function station(b: Kit, x: number, y: number): void {
  b.line([[x - 40, y + 26], [x - 40, y + 84]]); // prettier-ignore
  b.line([[x + 40, y + 26], [x + 40, y + 84]]); // prettier-ignore
  b.closed([[x - 58, y + 26], [x - 42, y + 2], [x + 42, y + 2], [x + 58, y + 26]], { fill: "red" }); // prettier-ignore
  b.round(x - 15, y + 66, 17, 17, { wobble: 0.4 });
  b.round(x + 15, y + 66, 17, 17, { wobble: 0.4 });
  b.line([[x - 58, y + 84], [x + 58, y + 84]]); // prettier-ignore
}

function padlock(b: Kit, x: number, y: number): void {
  b.stroke(
    [[x - 19, y + 38], [x - 19, y + 18], [x - 11, y + 5], [x, y + 1], [x + 11, y + 5], [x + 19, y + 18], [x + 19, y + 38]], // prettier-ignore
    { wobble: 0.3, width: "L" },
  );
  b.box({ x: x - 32, y: y + 36, w: 64, h: 48, fill: "gray-2" });
  b.round(x, y + 55, 5, 5, { fill: "gray-5", wobble: 0.2 });
  b.stroke([[x, y + 58], [x, y + 71]], { wobble: 0.2 }); // prettier-ignore
}

/** `(x, y)` is its top left corner; 210 by 125. */
function bicycle(b: Kit, x: number, y: number): void {
  const at = (dx: number, dy: number) => [x + dx, y + dy] as const;
  const [back, front, pedals, seat, bars] = [at(42, 83), at(168, 83), at(92, 83), at(74, 30), at(146, 26)]; // prettier-ignore
  b.group(() => {
    for (const [cx, cy] of [back, front]) {
      b.round(cx, cy, 40, 40, { wobble: 0.6 });
      b.round(cx, cy, 4, 4, { fill: "gray-5", wobble: 0.2 });
    }
    const tube = { line: "red", width: "L", sharp: true, wobble: 0.3 } as const;
    b.stroke([pedals, back, seat, pedals, bars, seat], tube);
    b.stroke([at(141, 8), bars, front], tube);
    b.stroke([seat, at(70, 16)], { wobble: 0.2 });
    b.stroke([at(54, 14), at(70, 15), at(88, 14)], { width: "L", wobble: 0.3 });
    b.stroke([at(141, 8), at(156, 4), at(163, 12)], { width: "L", wobble: 0.3 });
    b.round(pedals[0], pedals[1], 9, 9, { fill: "white", wobble: 0.3 });
  });
}
