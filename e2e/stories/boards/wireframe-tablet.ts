import { board, type Kit, type Pt, type Thing } from "./kit.ts";

/**
 * "Bus stop": what a tablet on the wall of a bus stop shows. The screen is in plain letters,
 * what is said about it in handwriting, under the frame.
 *
 * It is 10:42. The next bus is 4 minutes away, and one goes every quarter of an hour:
 * whoever changes a time changes the others with it. So no time is in a group with another: each
 * opens at the first double press.
 */

const TABLET = { x: 0, y: 0, w: 1180, h: 820 };
const SCREEN = { x: 44, y: 44, w: 1092, h: 732 };
/** The middle of the left third, and of the four times along the bottom. */
const NEXT = 222;
const LATER = [475, 665, 855, 1045] as const;
/** Where the left third ends, and where the row of later buses begins. */
const [ACROSS, DOWN] = [400, 620] as const;

/** The line on the map: a wave whose tops and bottoms stand over the times under it. */
const wave = (x: number) => 355 - 110 * Math.cos(((x - LATER[0]) / 190) * Math.PI);

export default board("wireframe-tablet", (b) => {
  b.text({ x: 0, y: -90, text: "A screen for the bus stop", size: 36 });
  const stop = b.frame("Bus stop", TABLET);
  b.inside(stop, () => {
    b.group(() => {
      b.box({ x: 8, y: 8, w: 1164, h: 804, fill: "gray-2" });
      b.box({ ...SCREEN, fill: "white", edges: "sharp" });
    });
    b.line([[ACROSS, 84], [ACROSS, 580]], { line: "gray-3" }); // prettier-ignore
    b.line([[84, DOWN], [1096, DOWN]], { line: "gray-3" }); // prettier-ignore

    nextBus(b);
    map(b);
    laterBuses(b);

    // On the parts the remarks speak of.
    number(b, 1, 58, 230);
    number(b, 2, LATER[1] - 26, 328);
    number(b, 3, 542, 656);
  });

  const remarks = [
    "The minutes are the largest thing here: they are read from across the street.",
    "The bus moves along the line. One sees that it is really on its way.",
    "A cancelled bus stays in the row, struck out, or people would wait for it.",
  ];
  remarks.forEach((text, at) => {
    const x = at * 410;
    number(b, at + 1, x, 866);
    b.text({ x: x + 66, y: 874, w: 294, text });
  });
});

/** A remark's number, in its circle. */
function number(b: Kit, count: number, x: number, y: number): void {
  b.ellipse({ x, y, w: 52, h: 52, text: String(count), fill: "gray-5", ink: "white" });
}

/** The left third: which bus, where to, and how long to wait. */
function nextBus(b: Kit): void {
  const middle = { x: NEXT - 165, w: 330, align: "center", font: "plain" } as const;
  b.ellipse({ x: 84, y: 96, w: 100, h: 100, text: "12", size: 36, font: "plain", fill: "blue" });
  b.text({ x: 204, y: 111, w: 180, text: "to the\nHarbour", size: 28, font: "plain" });
  // The number by itself: "14" and "104" have room where "14 min" had none.
  b.text({ ...middle, y: 270, text: "4", size: "sceneTitle" });
  b.text({ ...middle, y: 422, text: "minutes", size: 36 });
  b.text({ ...middle, y: 496, text: "at 10:46", size: 28 });
}

/** The right two thirds: the whole line, the bus on it, and where one stands. */
function map(b: Kit): void {
  b.text({ x: 976, y: 76, w: 120, text: "10:42", size: 28, font: "plain", align: "right" });
  b.group(() => {
    b.closed(road(8), { fill: "blue-3", line: "blue-3", curved: true, hand: "fine" });
    const name = (
      x: number,
      y: number,
      w: number,
      text: string,
      align: "left" | "center" | "right",
    ) => b.text({ x, y, w, text, align, font: "plain" });
    halt(b, LATER[0]);
    name(415, 199, 120, "Station", "center");
    halt(b, 538);
    name(413, wave(538) + 2, 104, "Market", "right");
    halt(b, 596);
    name(466, wave(596) + 6, 108, "School", "right");
    halt(b, 745);
    name(767, wave(745) + 4, 80, "Bridge", "left");
    const here = halt(b, LATER[2], 18);
    name(795, 309, 120, "Mill Lane", "center");
    halt(b, 955);
    name(978, wave(955) - 26, 80, "Park", "left");
    halt(b, LATER[3]);
    name(985, 490, 120, "Harbour", "center");

    const sign = b.box({ x: 775, y: 118, w: 160, h: 48, text: "You are here", font: "plain", fill: "yellow" }); // prettier-ignore
    b.arrow(sign, here, { from: "bottom", to: "top" });
  });
  bus(b, LATER[1], wave(LATER[1]) - 8);
}

function halt(b: Kit, x: number, r = 13): Thing {
  const fill = r > 13 ? "yellow" : "white";
  return b.ellipse({ x: x - r, y: wave(x) - r, w: r * 2, h: r * 2, fill, hand: "fine" });
}

/** The line as a band, `half` wide to each side: there one way, and back the other. */
function road(half: number): Pt[] {
  const side = (by: number): Pt[] =>
    Array.from({ length: 25 }, (_, at): Pt => {
      const x = LATER[0] + at * 23.75;
      const slope = (wave(x + 1) - wave(x - 1)) / 2;
      const long = Math.hypot(1, slope);
      return [x - (slope / long) * by, wave(x) + by / long];
    });
  return [...side(-half), ...side(half).reverse()];
}

/** Going right. `(x, y)` is the road under the middle of it. */
function bus(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.box({ x: x - 52, y: y - 66, w: 104, h: 56, fill: "blue", hand: "fine" });
    for (const left of [-42, -14, 14]) {
      b.box({ x: x + left, y: y - 56, w: left === 14 ? 32 : 22, h: 22, fill: "white", edges: "sharp", hand: "fine" }); // prettier-ignore
    }
    for (const wheel of [-28, 28]) {
      b.ellipse({ x: x + wheel - 10, y: y - 20, w: 20, h: 20, fill: "gray-5", hand: "fine" });
    }
  });
}

/** Along the bottom: one row, the times first. */
function laterBuses(b: Kit): void {
  b.text({ x: 84, y: 680, text: "Later buses", size: 28, font: "plain" });
  const rows = [
    ["11:01", "in 19 min"],
    ["11:16", "Cancelled"],
    ["11:31", "in 49 min"],
    ["11:46", "in 64 min"],
  ] as const;
  rows.forEach(([time, under], at) => {
    const x = LATER[at]!;
    const off = under === "Cancelled";
    const middle = { x: x - 65, w: 130, align: "center", font: "plain" } as const;
    const due = () =>
      b.text({ ...middle, y: 660, text: time, size: 36, ink: off ? "gray-4" : "black" });
    if (!off) due();
    else {
      // The stroke goes where the time it crosses out goes.
      b.group(() => {
        due();
        b.line([[x - 58, 684], [x + 58, 680]], { line: "red", width: "L" }); // prettier-ignore
      });
    }
    b.text({ ...middle, y: 712, text: under, ink: off ? "red" : "black" });
  });
}
