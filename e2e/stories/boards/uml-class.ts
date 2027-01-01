import { board, type Kit, type Thing } from "./kit.ts";

/**
 * A theatre as six classes: a tree from the top (what is made of what, then the two kinds of
 * seat), and the performances standing apart at its right.
 */

const WIDE = 340;
const LINE = 25;
// The left of the two kinds, of the tree's trunk between them, and of what stands apart.
const [LEFT, TRUNK, RIGHT, APART] = [0, 220, 440, 900] as const;
const [THEATRE, ROOM, SEAT, KINDS] = [90, 370, 650, 950] as const;

interface Class {
  name: string;
  fill: "blue" | "green";
  fields: readonly string[];
  methods: readonly string[];
}

/** What an arrow can hold: the name at the top, the fields at the sides, the methods below. */
interface Drawn {
  name: Thing;
  fields: Thing;
  methods: Thing;
}

export default board("uml-class", (b) => {
  b.text({ x: LEFT, y: 0, text: "A theatre, its seats and its shows", size: 36 });

  const theatre = classBox(b, TRUNK, THEATRE, {
    name: "Theatre",
    fill: "blue",
    fields: ["name: String", "address: String"],
    methods: ["open()"],
  });
  const room = classBox(b, TRUNK, ROOM, {
    name: "Room",
    fill: "blue",
    fields: ["name: String", "floor: Integer"],
    methods: ["countSeats(): Integer"],
  });
  const seat = classBox(b, TRUNK, SEAT, {
    name: "Seat (abstract)",
    fill: "blue",
    fields: ["row: String", "number: Integer"],
    methods: ["price(): Money"],
  });
  const balcony = classBox(b, LEFT, KINDS, {
    name: "Balcony seat",
    fill: "blue",
    fields: ["clearView: Boolean"],
    methods: ["price(): Money"],
  });
  const wheelchair = classBox(b, RIGHT, KINDS, {
    name: "Wheelchair place",
    fill: "blue",
    fields: ["helperSeat: Boolean"],
    methods: ["price(): Money"],
  });
  const performance = classBox(b, APART, ROOM, {
    name: "Performance",
    fill: "green",
    fields: ["show: String", "startsAt: Date"],
    methods: ["cancel()"],
  });

  const many = (x: number, y: number, text: string) => b.text({ x, y, text });
  const owns = (whole: Drawn, part: Drawn) => {
    b.arrow(whole.methods, part.name, {
      from: "bottom",
      to: "top",
      tail: "diamond",
      head: "none",
    });
    const x = TRUNK + WIDE / 2 + 18;
    many(x, whole.methods.y + whole.methods.h + 10, "1");
    many(x, part.name.y - 34, "1..*");
  };
  owns(theatre, room);
  owns(room, seat);

  for (const kind of [balcony, wheelchair]) {
    b.arrow(kind.name, seat.methods, {
      from: "top",
      to: "bottom",
      kind: "elbow",
      head: "triangle_outline",
    });
  }

  const aside = room.fields.y + room.fields.h / 2;
  b.arrow(room.fields, performance.fields, {
    from: "right",
    to: "left",
    head: "none",
    text: "hosts",
  });
  many(TRUNK + WIDE + 14, aside - 34, "1");
  many(APART - 50, aside - 34, "0..*");

  const note = b.note({
    x: APART,
    y: seat.fields.y + seat.fields.h / 2 - 60,
    w: 240,
    h: 120,
    text: "A seat cannot exist without its room",
  });
  b.arrow(seat.fields, note, { from: "right", to: "left", head: "none", dash: "dashed" });

  key(b, APART, KINDS);
});

function classBox(b: Kit, x: number, y: number, { name, fill, fields, methods }: Class): Drawn {
  const list = (top: number, lines: readonly string[]) =>
    b.box({
      x,
      y: top,
      w: WIDE,
      h: lines.length * LINE + 24,
      text: lines.join("\n"),
      font: "code",
      align: "left",
      edges: "sharp",
      fill: "white",
    });
  return b.group(() => {
    const title = b.box({ x, y, w: WIDE, h: 52, text: name, size: 28, fill, edges: "sharp" });
    const first = list(y + title.h, fields);
    return { name: title, fields: first, methods: list(first.y + first.h, methods) };
  });
}

/** The four lines and the two colours, and what each is read as. */
function key(b: Kit, x: number, y: number): void {
  const lines = [
    ["diamond", "solid", "is made of"],
    ["triangle_outline", "solid", "is a kind of"],
    ["none", "solid", "is linked to"],
    ["none", "dashed", "has a remark"],
  ] as const;
  const fills = [
    ["blue", "part of the building"],
    ["green", "what happens in it"],
  ] as const;
  const middle = (row: number) => y - 50 + row * 38;
  b.group(() => {
    lines.forEach(([head, dash, text], row) => {
      b.arrow([x + 80, middle(row)], [x, middle(row)], { head, dash, loose: true });
      b.text({ x: x + 100, y: middle(row) - 12, text });
    });
    fills.forEach(([fill, text], at) => {
      const row = lines.length + at;
      b.box({ x: x + 20, y: middle(row) - 13, w: 40, h: 26, fill, edges: "sharp" });
      b.text({ x: x + 100, y: middle(row) - 12, text });
    });
  });
}
