import { board, type Kit, type Thing } from "./kit.ts";

/**
 * "Something is found": one path that goes along the top to the right, turns, and comes back
 * along the bottom. Yellow asks, blue does, green is an end.
 *
 * The pattern for the other boards: places are worked out from a few columns and rows at the
 * top, so that things line up because they were given the same number.
 */

// The middle of each column and of each row. A thing is placed by its middle.
const [START, WRITE, ASK, WORTH, POLICE] = [170, 500, 860, 1240, 1590] as const;
const [ALONG, TURN, BACK] = [290, 640, 990] as const;

const about = (x: number, y: number, w: number, h: number) => ({
  x: x - w / 2,
  y: y - h / 2,
  w,
  h,
});

export default board("flow-found", (b) => {
  const asks = (x: number, y: number, text: string) =>
    b.diamond({ ...about(x, y, 260, 170), text, fill: "yellow" });
  const does = (x: number, y: number, text: string) =>
    b.box({ ...about(x, y, 220, 80), text, fill: "blue" });
  /** A box with a small drawing over its words: the start, and the three ends. */
  const shows = (x: number, y: number, text: string, fill: "green" | "none", draw: () => void) =>
    b.group(() => {
      const box = b.box({ ...about(x, y, 220, 170), text, fill, valign: "bottom" });
      draw();
      return box;
    });

  b.text({ x: 60, y: 0, text: "Something is found. What now?", size: 36 });

  // Along the top.
  const found = shows(START, ALONG, "Found on the bus", "none", () =>
    umbrella(b, START, ALONG - 12, 1),
  );
  const write = does(WRITE, ALONG, "Write it in the book");
  const book = b.figure("document", {
    ...about(WRITE, 140, 220, 110),
    ratio: 0.1,
    text: "The book of\nfound things",
  });
  const name = asks(ASK, ALONG, "A name\non it?");
  const worth = asks(WORTH, ALONG, "Worth more than 50?");
  const police = does(POLICE, ALONG, "Take it to the police");

  // The turn.
  const ring = does(ASK, 490, "Ring the owner");
  const owner = shows(WRITE, TURN, "Back with its owner", "green", () => {
    b.person({ x: WRITE - 32, y: TURN - 74, h: 100, fill: "white" });
    umbrella(b, WRITE + 34, TURN - 12, 0.7);
  });
  const check = does(ASK, 790, "Check that\nit is theirs");
  const shelf = does(WORTH, TURN, "Put it on the shelf");
  clock(b, 1050, TURN - 14);
  const station = shows(POLICE, TURN, "With the police", "green", () =>
    badge(b, POLICE, TURN - 20),
  );

  // And back.
  const month = asks(ASK, BACK, "Asked for\nin a month?");
  const give = does(WRITE, BACK, "Give it to charity");
  const shop = shows(START, BACK, "In a charity shop", "green", () =>
    shopFront(b, START, BACK - 70),
  );

  const then = (from: Thing, to: Thing) => b.arrow(from, to, { from: "right", to: "left" });
  then(found, write);
  b.arrow(write, book, { from: "top", to: "bottom", dash: "dashed", head: "none" });
  then(write, name);
  b.arrow(name, worth, { from: "right", to: "left", kind: "elbow", text: "No" });
  b.arrow(name, ring, { from: "bottom", to: "top", kind: "elbow", text: "Yes" });
  b.arrow(ring, owner, { from: "left", to: "top", kind: "elbow" });
  b.arrow(worth, police, { from: "right", to: "left", kind: "elbow", text: "Yes" });
  b.arrow(police, station, { from: "bottom", to: "top" });
  b.arrow(worth, shelf, { from: "bottom", to: "top", kind: "elbow", text: "No" });
  b.arrow(shelf, month, { from: "bottom", to: "right", kind: "elbow" });
  b.arrow(month, check, { from: "top", to: "bottom", kind: "elbow", text: "Yes" });
  b.arrow(check, owner, { from: "left", to: "bottom", kind: "elbow" });
  b.arrow(month, give, { from: "left", to: "right", kind: "elbow", text: "No" });
  b.arrow(give, shop, { from: "left", to: "right" });

  // What the colours say, in the corner the path does not go through.
  b.group(() => {
    const said = [
      ["yellow", "a question"],
      ["blue", "something to do"],
      ["green", "the end of it"],
    ] as const;
    said.forEach(([fill, text], row) => {
      const y = BACK - 50 + row * 44;
      b.box({ x: 1480, y, w: 36, h: 26, fill });
      b.text({ x: 1532, y: y + 3, text, size: 16 });
    });
  });
});

/** Open, its handle's foot turned up. `(x, y)` is where the cloth ends on the stick. */
function umbrella(b: Kit, x: number, y: number, by: number): void {
  const at = (dx: number, dy: number) => [x + dx * by, y + dy * by] as const;
  b.stroke([at(0, -52), at(0, 34), at(6, 44), at(16, 42), at(18, 32)], { wobble: 0.4 });
  b.blob(
    [at(-58, 0), at(-46, -28), at(-22, -45), at(0, -49), at(22, -45), at(46, -28), at(58, 0)]
      .concat([at(39, -8), at(20, 0), at(0, -8), at(-20, 0), at(-39, -8)]), // prettier-ignore
    { fill: "red", wobble: 0.4 },
  );
}

/** The wait: a month on the shelf. */
function clock(b: Kit, x: number, y: number): void {
  b.group(() => {
    b.round(x, y, 38, 38, { fill: "white", wobble: 0.6 });
    b.stroke([[x, y - 24], [x, y], [x + 16, y + 9]], { sharp: true, wobble: 0.3 }); // prettier-ignore
    b.text({ x: x - 50, y: y + 46, w: 100, text: "one month", size: 16, align: "center" });
  });
}

function badge(b: Kit, x: number, y: number): void {
  b.blob(
    [
      [x, y - 52],
      [x + 40, y - 38],
      [x + 36, y + 8],
      [x, y + 42],
      [x - 36, y + 8],
      [x - 40, y - 38],
    ],
    { fill: "blue", wobble: 0.6 },
  );
  b.figure("star", { x: x - 20, y: y - 28, w: 40, h: 40, fill: "yellow" });
}

function shopFront(b: Kit, x: number, y: number): void {
  b.box({ x: x - 56, y: y + 18, w: 112, h: 74, fill: "white", edges: "sharp" });
  b.box({ x: x + 14, y: y + 40, w: 28, h: 52, edges: "sharp" });
  b.box({ x: x - 44, y: y + 40, w: 44, h: 30, edges: "sharp" });
  for (let stripe = 0; stripe < 4; stripe += 1) {
    const left = x - 64 + stripe * 32;
    b.closed(
      [
        [left, y + 24],
        [left + 4, y],
        [left + 28, y],
        [left + 32, y + 24],
      ],
      { fill: stripe % 2 === 0 ? "red" : "white" },
    );
  }
}
