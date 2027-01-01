import { board, type Kit, type Pt, type Thing } from "./kit.ts";

/**
 * "Lost cat": one notice filled in on a phone, the same screen at four moments. The screen is
 * in plain letters, what is said about it in handwriting, under each phone.
 *
 * Blue is what one presses, and only that. All that the finished notice says was given on the
 * way there: the picture on the first screen, the pond on the third.
 */

const PHONE = { w: 360, h: 740 } as const;
/** From one phone to the next: across, and a little down, like stairs. */
const [ACROSS, DOWN] = [520, 80] as const;
/** The part of a screen that is used, from the phone's own corner. */
const [LEFT, WIDE] = [40, 280] as const;

const MOMENTS = [
  { name: "Nothing yet", clock: "18:10", draw: empty },
  { name: "The picture", clock: "18:10", draw: pictured },
  { name: "The place", clock: "18:11", draw: placed },
  { name: "The notice", clock: "18:12", draw: finished },
] as const;

const REMARKS = [
  "One thing to do, and no form to fill in.",
  "The picture takes its place. Only then comes a question.",
  "Moving a pin is easier than typing a street's name.",
] as const;

export default board("wireframe-phone", (b) => {
  b.text({ x: 0, y: -100, text: "A lost-cat notice in three presses", size: 36 });

  const phones: { body: Thing; pressed: Thing }[] = [];
  MOMENTS.forEach(({ name, clock, draw }, at) => {
    const [x, y] = [at * ACROSS, at * DOWN];
    const frame = b.frame(`${at + 1}. ${name}`, { x, y, ...PHONE });
    b.inside(frame, () => {
      const body = b.group(() => {
        const all = b.box({ x: x + 8, y: y + 8, w: 344, h: 724, fill: "gray-3" });
        b.box({ x: x + 22, y: y + 40, w: 316, h: 660, fill: "white", edges: "sharp" });
        b.line([[x + 150, y + 25], [x + 210, y + 25]], { line: "gray-5", width: "L" }); // prettier-ignore
        return all;
      });
      b.text({ x: x + LEFT, y: y + 52, text: clock, size: 16, font: "plain", ink: "gray-5" });
      phones.push({ body, pressed: draw(b, x, y) });
    });
  });

  // From what is pressed to the screen that it brings.
  phones.slice(1).forEach(({ body }, at) => {
    b.arrow(phones[at]!.pressed, body, {
      from: "right",
      to: ["left", LANDS[at]!],
      kind: "curved",
      line: "blue",
      width: "L",
    });
  });

  const under = (at: number): Pt => [at * ACROSS, at * DOWN + PHONE.h + 36];
  REMARKS.forEach((text, at) => {
    const [x, y] = under(at);
    b.group(() => {
      number(b, at + 1, x, y);
      b.text({ x: x + 68, y: y + 2, w: 290, text });
    });
  });
  const [x, y] = under(3);
  number(b, 4, x, y);
  const note = b.note({
    x: x + 80,
    y: y + 14,
    w: 200,
    h: 130,
    text: "No signal?\nKeep it for later.",
  });
  b.arrow(note, phones[3]!.pressed, { from: "top", to: "bottom" });
});

/** How far down the next phone each arrow lands: a little lower than it left. */
const LANDS = [0.58, 0.65, 0.69] as const;

const middle = { w: WIDE, align: "center", font: "plain" } as const;

function number(b: Kit, count: number, x: number, y: number): void {
  b.ellipse({ x, y, w: 52, h: 52, text: `${count}`, fill: "gray-5", ink: "white" });
}

// ---------------------------------------------------------------- the four moments

/** One large box, and nothing else. */
function empty(b: Kit, x: number, y: number): Thing {
  b.box({ x: x + LEFT, y: y + 90, w: WIDE, h: 580, fill: "blue", dash: "dashed" });
  camera(b, x + 180, y + 250);
  b.text({ ...middle, x: x + LEFT, y: y + 336, text: "Take a picture", size: 28 });
  return press(b, x + 226, y + 440);
}

function pictured(b: Kit, x: number, y: number): Thing {
  portrait(b, { x: x + LEFT, y: y + 90, w: WIDE, h: 250 });
  b.text({ ...middle, x: x + LEFT, y: y + 366, text: "Where was she\nlast seen?", size: 28 });
  button(b, x, y + 460, "Open map");
  return press(b, x + 278, y + 490);
}

function placed(b: Kit, x: number, y: number): Thing {
  portrait(b, { x: x + LEFT, y: y + 90, w: 90, h: 80 });
  b.text({ x: x + 148, y: y + 105, w: 172, text: "Where was she\nlast seen?", font: "plain" });
  map(b, x + LEFT, y + 190);
  button(b, x, y + 486, "Right here");
  return press(b, x + 278, y + 516);
}

/** As it will hang on everybody's phone. */
function finished(b: Kit, x: number, y: number): Thing {
  b.group(() => {
    b.box({ x: x + LEFT, y: y + 90, w: WIDE, h: 492, fill: "white", edges: "sharp" });
    b.text({ ...middle, x: x + LEFT, y: y + 100, text: "LOST", size: "slideTitle", ink: "red" });
    portrait(b, { x: x + 60, y: y + 190, w: 240, h: 214 });
    b.text({ ...middle, x: x + LEFT, y: y + 420, text: "Last seen today,\nby the pond", size: 28 });
    b.text({ ...middle, x: x + LEFT, y: y + 514, text: "Seen her?\nAnswer this message." });
  });
  return button(b, x, y + 610, "Send to the street");
}

// ---------------------------------------------------------------- what is on a screen

function button(b: Kit, x: number, y: number, text: string): Thing {
  return b.box({ x: x + LEFT, y, w: WIDE, h: 60, text, font: "plain", fill: "blue" });
}

/** A ring where it is pressed, and the hand that does it. An arrow leaves by the ring. */
function press(b: Kit, x: number, y: number): Thing {
  return b.group(() => {
    const ring = b.ellipse({ x: x - 26, y: y - 26, w: 52, h: 52, line: "blue", fill: "white", width: "L", hand: "fine" }); // prettier-ignore
    const skin = { fill: "orange-2", wobble: 0.3 } as const;
    b.blob(
      [
        [-13, 74],
        [-13, 12],
        [-9, 2],
        [0, -3],
        [9, 2],
        [13, 12],
        [13, 58], // the finger
        [20, 52],
        [29, 54],
        [33, 64],
        [40, 60],
        [48, 63],
        [51, 73],
        [58, 71],
        [64, 77],
        [66, 88], // three more, bent
        [64, 118],
        [52, 150],
        [2, 150],
        [-10, 128],
        [-32, 104],
        [-38, 90],
        [-30, 82],
        [-20, 88], // and the thumb
      ].map(([dx, dy]): Pt => [x + dx!, y + dy!]),
      skin,
    );
    b.stroke([[x - 6, y + 14], [x - 5, y + 5], [x, y + 2], [x + 5, y + 5], [x + 6, y + 14]], { width: "S", wobble: 0.1 }); // prettier-ignore
    for (const [dx, dy] of [
      [13, 58],
      [33, 64],
      [51, 73],
    ] as const) {
      b.stroke([[x + dx, y + dy], [x + dx + 1, y + dy + 20]], { width: "S", wobble: 0.1 }); // prettier-ignore
    }
    return ring;
  });
}

/** `(x, y)` is the middle of its lens. */
function camera(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.box({ x: x - 26, y: y - 62, w: 52, h: 30, fill: "white" });
    b.box({ x: x - 72, y: y - 46, w: 144, h: 96, fill: "white" });
    b.ellipse({ x: x - 32, y: y - 30, w: 64, h: 64, fill: "gray-3" });
    b.ellipse({ x: x - 15, y: y - 13, w: 30, h: 30, fill: "gray-5" });
  });
}

/** The picture that was taken: the cat on a cushion, before a green wall. */
function portrait(b: Kit, { x, y, w, h }: { x: number; y: number; w: number; h: number }): void {
  b.group(() => {
    b.box({ x, y, w, h, fill: "green", edges: "sharp", hand: "fine" });
    // The cat is drawn 200 high, and stands on the picture's lower edge.
    const by = (h - 18) / 200;
    cat(b, x + w / 2, y + h - 7, by);
  });
}

/** `(x, y)` is the middle of its feet. */
function cat(b: Kit, x: number, y: number, by: number): void {
  const to = (places: readonly Pt[]): Pt[] => places.map(([px, py]) => [x + px * by, y + py * by]);
  const width = by < 0.6 ? "S" : "M";
  const fur = { fill: "orange-3", width, wobble: 0.4 * by } as const;
  const thin = { width: "S", wobble: 0.3 * by } as const;
  // The tail, round the side; then the body, the ears, the head.
  b.blob(to([[40, -6], [78, -8], [92, -34], [80, -62], [90, -70], [108, -36], [94, -2], [70, 0], [40, 0]]), fur); // prettier-ignore
  b.blob(
    to([
      [-50, 0],
      [-54, -44],
      [-36, -92],
      [0, -104],
      [36, -92],
      [54, -44],
      [50, 0],
    ]),
    fur,
  );
  b.blob(to([[-20, -2], [-24, -50], [0, -84], [24, -50], [20, -2]]), { ...fur, fill: "white", line: "none" }); // prettier-ignore
  for (const side of [-1, 1]) {
    b.blob(
      to([
        [side * 54, -128],
        [side * 56, -196],
        [side * 14, -172],
      ]),
      { ...fur, sharp: true },
    );
    b.blob(to([[side * 46, -146], [side * 48, -180], [side * 26, -168]]), { ...fur, fill: "red", line: "none", sharp: true }); // prettier-ignore
  }
  b.round(x, y - 126 * by, 62 * by, 50 * by, fur);
  b.round(x, y - 104 * by, 26 * by, 18 * by, { ...fur, fill: "white", line: "none" });
  for (const at of [-16, 0, 16]) {
    b.stroke(to([[at, -174 + Math.abs(at) / 4], [at * 0.8, -154]]), { ...thin, width, line: "orange-5" }); // prettier-ignore
  }
  for (const side of [-1, 1]) {
    b.round(x + side * 26 * by, y - 130 * by, 7 * by, 10 * by, { ...thin, fill: "gray-5" });
    b.stroke(
      to([
        [0, -106],
        [side * 6, -98],
        [side * 14, -100],
      ]),
      { ...thin, width },
    );
    b.stroke(
      to([
        [side * 34, -112],
        [side * 78, -120],
      ]),
      thin,
    );
    b.stroke(
      to([
        [side * 34, -104],
        [side * 78, -102],
      ]),
      thin,
    );
  }
  b.blob(
    to([
      [-7, -114],
      [7, -114],
      [0, -106],
    ]),
    { ...thin, fill: "red-4", sharp: true },
  );
}

/** Streets, a pond, and the pin beside it: 280 by 276. */
function map(b: Kit, x: number, y: number): void {
  const to = (places: readonly Pt[]): Pt[] => places.map(([px, py]) => [x + px, y + py]);
  b.group(() => {
    b.box({ x, y, w: WIDE, h: 276, fill: "green", edges: "sharp", hand: "fine" });
    const street = { fill: "white", line: "gray-3", hand: "fine" } as const;
    b.closed(
      to([
        [2, 48],
        [278, 24],
        [278, 46],
        [2, 70],
      ]),
      street,
    );
    b.closed(
      to([
        [2, 222],
        [278, 236],
        [278, 258],
        [2, 244],
      ]),
      street,
    );
    b.closed(
      to([
        [56, 66],
        [78, 64],
        [66, 225],
        [44, 224],
      ]),
      street,
    );
    for (const [left, top] of [
      [96, 78],
      [8, 92],
      [8, 150],
      [206, 190],
      [110, 4],
    ] as const) {
      b.box({ x: x + left, y: y + top, w: 32, h: 26, fill: "gray-3", hand: "fine", width: "S" });
    }
    b.blob(to([[120, 170], [150, 140], [200, 138], [240, 160], [226, 182], [180, 184], [140, 204], [116, 192]]), { fill: "cyan-2", wobble: 0.5 }); // prettier-ignore
    b.text({ x: x + 148, y: y + 152, text: "Pond", size: 16, font: "plain" });
    pin(b, x + 214, y + 142);
  });
}

/** `(x, y)` is the place it stands on. */
function pin(b: Kit, x: number, y: number): void {
  b.blob([[x, y], [x - 22, y - 36], [x - 20, y - 58], [x, y - 70], [x + 20, y - 58], [x + 22, y - 36]], { fill: "red-4", wobble: 0.3 }); // prettier-ignore
  b.round(x, y - 46, 8, 8, { fill: "white", wobble: 0.1 });
}
