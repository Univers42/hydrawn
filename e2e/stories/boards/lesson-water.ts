import { board, type Kit, type Pt } from "./kit.ts";

/**
 * Where rain comes from: one drawing gone round once, from the sea and back to it, then the
 * four words, then what the class does. Each part is a frame, so it is also three slides.
 *
 * A number has the same yellow badge in the drawing and beside its word.
 */

const PICTURE = { x: 0, y: 0, w: 1360, h: 765 } as const;
const WORDS = { x: 0, y: 825, w: 1360, h: 215 } as const;
const QUESTIONS = { x: 1420, y: 0, w: 660, h: 1040 } as const;

const STEPS = [
  ["Evaporation", "The sun warms the sea. Some water rises into the air as vapour."],
  ["Condensation", "High up it is cold. The vapour turns into tiny drops. They make a cloud."],
  ["Rain", "The drops join and grow. When they are too heavy, they fall."],
  ["Back to the sea", "Streams and rivers carry the water down, and it all starts again."],
] as const;

const ASKED = [
  "Where does the water in a puddle go?",
  "The sea is salty. Why is rain not?",
  "What would change without the sun?",
] as const;

export default board("lesson-water", (b) => {
  const picture = b.frame("The picture", PICTURE);
  const words = b.frame("The words", WORDS);
  const questions = b.frame("The questions", QUESTIONS);

  b.inside(picture, () => {
    landscape(b);
    b.text({ x: 40, y: 24, text: "Where does rain come from?", size: "slideTitle" });

    const step = (number: number, x: number, y: number) => {
      badge(b, number, x, y);
      b.text({ x: x + 62, y: y + 8, text: STEPS[number - 1]![0], size: 28 });
    };
    /** Bent over `bend`, through two places a third of the way along each. */
    const goes = (from: Pt, bend: Pt, to: Pt) => {
      const on = (t: number, axis: 0 | 1) =>
        (1 - t) ** 2 * from[axis] + 2 * (1 - t) * t * bend[axis] + t ** 2 * to[axis];
      const via = [1 / 3, 2 / 3].map((t): Pt => [on(t, 0), on(t, 1)]);
      b.arrow(from, to, { kind: "curved", via, width: "L", loose: true });
    };
    goes([300, 570], [225, 450], [340, 340]);
    step(1, 330, 440);
    goes([362, 296], [410, 215], [508, 212]);
    step(2, 268, 140);
    goes([850, 330], [795, 410], [850, 490]);
    step(3, 680, 385);
    goes([1105, 648], [960, 700], [732, 712]);
    step(4, 985, 698);
  });

  b.inside(words, () => {
    STEPS.forEach(([word, line], at) => {
      const x = 32 + at * 334;
      badge(b, at + 1, x, WORDS.y + 28);
      b.text({ x: x + 62, y: WORDS.y + 36, text: word, size: 28 });
      b.text({ x, y: WORDS.y + 100, w: 290, text: line });
    });
  });

  b.inside(questions, () => {
    const left = QUESTIONS.x + 32;
    const wide = QUESTIONS.w - 64;
    b.text({ x: left, y: 28, text: "Now you", size: 36 });
    ASKED.forEach((text, at) => {
      const y = 100 + at * 205;
      b.note({ x: left, y, w: 185, h: 180, text });
      // Room for the answer.
      for (const down of [58, 113, 168]) {
        b.line([[left + 215, y + down], [left + wide, y + down]], { line: "gray-3", width: "S" }); // prettier-ignore
      }
    });
    b.box({
      x: left,
      y: 720,
      w: wide,
      h: 288,
      text: "Your drawing here",
      dash: "dashed",
    });
  });
});

function badge(b: Kit, number: number, x: number, y: number): void {
  b.ellipse({ x, y, w: 52, h: 52, text: `${number}`, fill: "yellow" });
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

function landscape(b: Kit): void {
  const [left, right, foot] = [4, PICTURE.w - 4, PICTURE.h - 4];
  const ground = { sharp: true, wobble: 0.6 } as const;
  b.group(() => {
    b.blob([[left, 4], [right, 4], [right, foot], [left, foot]], { ...ground, line: "none", fill: "blue-1", wobble: 0 }); // prettier-ignore
    sun(b, 130, 230);
    // The far hills, the near ones, and the river between them.
    b.blob(
      [
        ...curve([[700, 600], [820, 510], [930, 470], [1030, 500], [1130, 440], [1240, 400], [right, 450]]), // prettier-ignore
        [right, foot],
        [700, foot],
      ],
      { ...ground, fill: "green-3" },
    );
    b.blob(
      [
        ...curve([
          [540, 625],
          [700, 585],
          [860, 570],
          [1000, 590],
          [1160, 560],
          [right, 520],
        ]),
        [right, foot],
        [540, foot],
      ],
      { ...ground, fill: "green-2" },
    );
    b.blob(
      [
        ...curve([
          [1040, 497],
          [1010, 540],
          [1040, 575],
          [960, 610],
          [800, 615],
          [590, 655],
        ]),
        ...curve([
          [600, 700],
          [840, 655],
          [1000, 645],
          [1085, 590],
          [1045, 545],
          [1052, 494],
        ]),
      ],
      { ...ground, fill: "blue-2" },
    );
    b.blob(
      [
        ...curve([[left, 592], [80, 584], [160, 594], [240, 584], [320, 594], [400, 584], [480, 594], [560, 588], [620, 620], [680, 680], [700, foot]]), // prettier-ignore
        [left, foot],
      ],
      { ...ground, fill: "blue-3" },
    );
    for (const [x, y] of [
      [70, 660],
      [240, 710],
      [400, 650],
      [520, 715],
    ] as const) {
      b.stroke([[x, y], [x + 18, y - 8], [x + 36, y], [x + 54, y - 8], [x + 72, y]], { line: "white", wobble: 0.4 }); // prettier-ignore
    }
    boat(b, 455, 590);
    for (const [x, y, by] of [
      [1190, 610, 1],
      [1255, 640, 1.2],
      [1310, 590, 0.9],
    ] as const) {
      tree(b, x, y, by);
    }
    // Vapour: three wisps between the sea and the sun.
    for (const x of [90, 145, 200]) {
      b.stroke([[x, 560], [x - 10, 530], [x + 10, 495], [x - 10, 460], [x, 430]], { line: "blue-4", wobble: 0.4 }); // prettier-ignore
    }
    cloud(b, 640, 225, 0.9, "white");
    for (let drop = 0; drop < 11; drop += 1) {
      const x = 900 + (drop % 6) * 52 + (drop > 5 ? 24 : 0);
      const y = drop > 5 ? 385 : 325;
      b.stroke([[x, y], [x - 12, y + 34]], { line: "blue", wobble: 0.3 }); // prettier-ignore
    }
    cloud(b, 1020, 230, 1.5, "gray-3");
  });
}

function sun(b: Kit, x: number, y: number): void {
  for (let ray = 0; ray < 12; ray += 1) {
    const [across, down] = [Math.cos((ray * Math.PI) / 6), Math.sin((ray * Math.PI) / 6)];
    b.stroke([[x + across * 72, y + down * 72], [x + across * 96, y + down * 96]], { line: "orange", width: "L", wobble: 0.3 }); // prettier-ignore
  }
  b.round(x, y, 56, 56, { fill: "yellow-3" });
}

/** Flat below and in heaps above. `(x, y)` is its middle. */
function cloud(b: Kit, x: number, y: number, by: number, fill: "white" | "gray-3"): void {
  const heaps: Pt[] = [];
  // Each heap is an arc from one place to the next along the cloud's back.
  const feet: Pt[] = [[-115, 40], [-95, -10], [-45, -45], [30, -45], [85, -10], [115, 40]]; // prettier-ignore
  for (let at = 0; at < feet.length - 1; at += 1) {
    const [[ax, ay], [bx, by2]] = [feet[at]!, feet[at + 1]!];
    const [mx, my] = [(ax + bx) / 2, (ay + by2) / 2];
    const [rx, ry] = [ax - mx, ay - my];
    for (let step = 0; step < 10; step += 1) {
      const turn = (step / 10) * Math.PI;
      heaps.push([
        x + (mx + rx * Math.cos(turn) - ry * Math.sin(turn)) * by,
        y + (my + rx * Math.sin(turn) + ry * Math.cos(turn)) * by,
      ]);
    }
  }
  // It sags a little: a side that is quite straight is coloured in past its corners.
  const base = Array.from({ length: 12 }, (_, at): Pt => [
    x + (115 - at * 20) * by,
    y + (40 + 8 * Math.sin((at / 11.5) * Math.PI)) * by,
  ]);
  b.blob([...heaps, ...base], {
    fill,
    sharp: true,
    wobble: 0.4,
  });
}

/** `(x, y)` is where it sits on the water. */
function boat(b: Kit, x: number, y: number): void {
  b.blob([[x - 4, y - 18], [x - 4, y - 92], [x - 48, y - 18]], { sharp: true, fill: "white", wobble: 0.4 }); // prettier-ignore
  b.blob([[x + 4, y - 18], [x + 4, y - 80], [x + 38, y - 18]], { sharp: true, fill: "red", wobble: 0.4 }); // prettier-ignore
  b.blob([[x - 56, y - 12], [x + 52, y - 12], [x + 34, y + 14], [x - 38, y + 14]], { sharp: true, fill: "bronze-4", wobble: 0.4 }); // prettier-ignore
}

/** `(x, y)` is its foot. */
function tree(b: Kit, x: number, y: number, by: number): void {
  b.stroke([[x, y], [x, y - 36 * by]], { line: "bronze-5", width: "L", wobble: 0.3 }); // prettier-ignore
  b.round(x, y - 52 * by, 22 * by, 27 * by, { fill: "green-4", wobble: 0.8 });
}
