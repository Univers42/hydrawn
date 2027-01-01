import { board, type Kit, type Pt, type Thing } from "./kit.ts";

/**
 * A weather app for sailors, read from left to right: three sources, one pipe that everything
 * goes through, what takes from it, and who is told. The thick red path is the one that must
 * be quick, from the buoy to the bell.
 */

// The middle of each column and of each row.
const [SOURCE, COLLECT, STORE, WORK, TOLD] = [110, 520, 880, 1230, 1700] as const;
const [HIGH, MID, LOW] = [210, 490, 770] as const;
const CARD = { w: 220, h: 180 } as const;
const PIPE = { left: 790, right: 1340, h: 110, cap: 22 } as const;

const about = (x: number, y: number, w: number, h: number) => ({
  x: x - w / 2,
  y: y - h / 2,
  w,
  h,
});

export default board("arch-services", (b) => {
  const card = (x: number, y: number, text: string, draw: () => void) =>
    b.group(() => {
      const box = b.box({ ...about(x, y, CARD.w, CARD.h), text, valign: "bottom", fill: "white" });
      draw();
      return box;
    });
  const runs = (x: number, y: number, text: string) =>
    b.box({ ...about(x, y, 220, 110), text, fill: "blue" });

  b.text({ x: 0, y: 0, text: "A weather app for sailors", size: 36 });

  // What is ours: all of it but the satellite, which the line goes round.
  b.closed(
    [
      [280, 80],
      [1850, 80],
      [1850, 900],
      [-40, 900],
      [-40, 350],
      [280, 350],
    ],
    { dash: "dashed" },
  );
  b.text({ x: 300, y: 94, text: "Ours" });

  const satellite = card(SOURCE, HIGH, "Satellite", () => drawSatellite(b, SOURCE, HIGH - 22));
  const buoy = card(SOURCE, MID, "Buoy", () => drawBuoy(b, SOURCE, MID - 22));
  const lookout = card(SOURCE, LOW, "Lookout", () => drawLookout(b, SOURCE, LOW - 22));

  const collect = runs(COLLECT, MID, "Collect");
  const pipe = drawPipe(b, "Everything, in order");
  const storm = runs(WORK, HIGH, "Storm watch");
  const forecast = runs(WORK, LOW, "Forecast");
  const store = b.figure("cylinder", {
    ...about(STORE, LOW, 180, 170),
    text: "Ten years\nof weather",
    valign: "bottom",
    fill: "blue",
  });

  const bell = card(TOLD, HIGH, "Harbour bell", () => drawBell(b, TOLD, HIGH - 22));
  const phone = card(TOLD, MID, "Phone app", () => drawPhone(b, TOLD, MID - 22));
  const screen = card(TOLD, LOW, "Harbour screen", () => drawScreen(b, TOLD, LOW - 22));

  // The quick path.
  const quick = { kind: "elbow", line: "red", width: "L", ink: "red" } as const;
  b.arrow(buoy, collect, { ...quick, from: "right", to: "left", text: "wind, waves" });
  b.arrow(collect, pipe.mouth, { ...quick, from: "right", to: "left", text: "readings" });
  const over = (x: number) => (x - pipe.body.x) / pipe.body.w;
  b.arrow(pipe.body, storm, {
    ...quick,
    from: ["top", over(WORK)],
    to: "bottom",
    text: "each reading",
  });
  b.arrow(storm, bell, { ...quick, from: "right", to: "left", text: "alarm" });
  b.text({
    x: 1365,
    y: 120,
    w: 200,
    text: "under 1 minute",
    size: 28,
    ink: "red",
    align: "center",
  });

  // All the rest.
  b.arrow(satellite, collect, {
    from: "right",
    to: "top",
    kind: "elbow",
    text: "pictures",
    textAt: 0.36,
  });
  b.arrow(lookout, collect, {
    from: "right",
    to: "bottom",
    kind: "elbow",
    text: "what they see",
    textAt: 0.36,
  });
  b.arrow(pipe.body, store, {
    from: ["bottom", over(STORE)],
    to: "top",
    kind: "elbow",
    text: "a copy",
  });
  b.arrow(pipe.body, forecast, {
    from: ["bottom", over(WORK)],
    to: "top",
    kind: "elbow",
    text: "each hour",
    textAt: 0.44,
  });
  b.arrow(store, forecast, { from: "right", to: "left", kind: "elbow", text: "the past" });
  b.arrow(forecast, phone, {
    from: ["right", 0.2],
    to: "left",
    kind: "elbow",
    text: "next 5 days",
  });
  b.arrow(forecast, screen, {
    from: ["right", 0.8],
    to: ["left", (LOW + 33 - (LOW - CARD.h / 2)) / CARD.h],
    kind: "elbow",
    text: "sea map",
  });

  key(b, 950);
});

function key(b: Kit, y: number): void {
  b.group(() => {
    b.arrow([-40, y], [30, y], { line: "red", width: "L", loose: true });
    b.text({ x: 46, y: y - 12, w: 390, text: "buoy to bell in under 1 minute" });
    b.line([[460, y], [530, y]], { dash: "dashed" }); // prettier-ignore
    b.text({ x: 546, y: y - 12, w: 280, text: "what is ours is inside" });
    b.box({ x: 850, y: y - 17, w: 50, h: 34, fill: "blue" });
    b.text({ x: 916, y: y - 12, text: "runs on our computers" });
  });
}

/** Lying down, its near end open. `mouth` is where things go in. */
function drawPipe(b: Kit, text: string): { mouth: Thing; body: Thing } {
  const { left, right, h, cap } = PIPE;
  const [top, foot] = [MID - h / 2, MID + h / 2];
  return b.group(() => {
    const mouth = b.ellipse({ x: left, y: top, w: cap * 2, h, fill: "blue" });
    const body = b.box({
      x: left + cap,
      y: top,
      w: right - left - cap * 2,
      h,
      text,
      fill: "blue",
      line: "blue-2",
      edges: "sharp",
      hand: "fine",
    });
    for (const y of [top, foot]) b.line([[left + cap, y], [right - cap, y]]); // prettier-ignore
    b.ellipse({ x: right - cap * 2, y: top, w: cap * 2, h, fill: "blue-1" });
    return { mouth, body };
  });
}

function drawSatellite(b: Kit, x: number, y: number): void {
  for (const side of [-1, 1]) {
    b.line([[x + side * 18, y], [x + side * 32, y]]); // prettier-ignore
    const wing = side < 0 ? x - 84 : x + 32;
    b.box({ x: wing, y: y - 18, w: 52, h: 36, fill: "gray-3", edges: "sharp", width: "S" });
    for (const bar of [17, 35]) {
      b.line([[wing + bar, y - 18], [wing + bar, y + 18]], { width: "S" }); // prettier-ignore
    }
  }
  b.box({ x: x - 18, y: y - 26, w: 36, h: 52, fill: "white" });
  b.stroke([[x - 20, y + 36], [x - 12, y + 46], [x, y + 50], [x + 12, y + 46], [x + 20, y + 36]], { wobble: 0.3 }); // prettier-ignore
  b.line([[x, y + 26], [x, y + 49]]); // prettier-ignore
}

function drawBuoy(b: Kit, x: number, y: number): void {
  b.line([[x, y - 34], [x, y - 14]]); // prettier-ignore
  b.round(x, y - 42, 9, 9, { fill: "yellow", wobble: 0.3 });
  b.closed([[x - 12, y - 14], [x + 12, y - 14], [x + 24, y + 20], [x - 24, y + 20]], { fill: "white" }); // prettier-ignore
  b.closed([[x - 42, y + 20], [x + 42, y + 20], [x + 30, y + 44], [x - 30, y + 44]], { fill: "red-3" }); // prettier-ignore
  waves(b, x, y + 44, 84);
}

/** Someone with a spyglass, beside the lighthouse. */
function drawLookout(b: Kit, x: number, y: number): void {
  const house = x + 44;
  b.closed([[house - 14, y - 26], [house + 14, y - 26], [house + 22, y + 50], [house - 22, y + 50]], { fill: "white" }); // prettier-ignore
  b.closed([[house - 17, y - 2], [house + 17, y - 2], [house + 19, y + 22], [house - 19, y + 22]], { fill: "red-3" }); // prettier-ignore
  b.box({ x: house - 10, y: y - 42, w: 20, h: 16, fill: "yellow", edges: "sharp" });
  b.closed([[house - 15, y - 42], [house, y - 56], [house + 15, y - 42]], { fill: "red-3" }); // prettier-ignore
  // One arm holds the spyglass up, so this is not the kit's own figure.
  const [who, head] = [x - 36, y - 28];
  const limb = (...places: Pt[]) => b.stroke(places, { wobble: 0.4 });
  limb([who, head + 14], [who, y + 18]);
  limb([who - 15, y + 50], [who, y + 18]);
  limb([who, y + 18], [who + 15, y + 50]);
  limb([who, y - 6], [who + 19, y + 10]);
  limb([who, y - 6], [who - 20, y + 2], [who - 27, head + 5]);
  b.ellipse({ x: who - 14, y: head - 14, w: 28, h: 28, fill: "white" });
  b.closed([[who - 13, head - 3], [who - 44, head - 10], [who - 44, head + 8], [who - 13, head + 3]], { fill: "gray-3" }); // prettier-ignore
}

function drawBell(b: Kit, x: number, y: number): void {
  b.round(x, y + 34, 9, 9, { fill: "gray-3", wobble: 0.3 });
  b.blob(
    [
      [x, y - 44],
      [x + 22, y - 34],
      [x + 28, y - 4],
      [x + 42, y + 28],
      [x, y + 32],
      [x - 42, y + 28],
      [x - 28, y - 4],
      [x - 22, y - 34],
    ],
    { fill: "yellow", wobble: 0.4 },
  );
  for (const side of [-1, 1]) {
    for (const far of [54, 70]) {
      const arc: Pt[] = [
        [x + side * (far - 6), y - 26],
        [x + side * far, y - 6],
        [x + side * (far - 2), y + 14],
      ];
      b.stroke(arc, { line: "red", wobble: 0.3 });
    }
  }
}

function drawPhone(b: Kit, x: number, y: number): void {
  b.box({ x: x - 32, y: y - 56, w: 64, h: 112, fill: "white" });
  b.round(x + 8, y - 28, 12, 12, { fill: "yellow", wobble: 0.3 });
  b.blob([[x - 22, y - 10], [x - 16, y - 24], [x - 4, y - 28], [x + 6, y - 20], [x + 14, y - 10]], { fill: "gray-2", wobble: 0.3 }); // prettier-ignore
  [22, 34, 16].forEach((long, row) => {
    b.line([[x - 18, y + 8 + row * 14], [x - 18 + long, y + 8 + row * 14]], { line: "blue" }); // prettier-ignore
  });
}

function drawScreen(b: Kit, x: number, y: number): void {
  b.line([[x, y + 30], [x, y + 50]], { width: "L" }); // prettier-ignore
  b.line([[x - 28, y + 50], [x + 28, y + 50]], { width: "L" }); // prettier-ignore
  b.box({ x: x - 72, y: y - 52, w: 144, h: 82, fill: "white" });
  b.closed([[x - 24, y - 2], [x + 28, y - 2], [x + 16, y + 12], [x - 14, y + 12]], { fill: "red-3" }); // prettier-ignore
  b.closed([[x + 2, y - 40], [x + 2, y - 8], [x + 26, y - 8]], { fill: "yellow" }); // prettier-ignore
  waves(b, x, y + 14, 56);
}

function waves(b: Kit, x: number, y: number, reach: number): void {
  const places = Array.from({ length: 9 }, (_, at): Pt => [
    x - reach + (at * reach) / 4,
    y + (at % 2 === 0 ? 4 : -4),
  ]);
  b.stroke(places, { line: "blue", wobble: 0.3 });
}
