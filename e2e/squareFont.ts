/**
 * A font whose every letter is a solid square, for the specs about where letters are put
 * and how wide they are drawn: a square's edges are exact on any browser, where a real
 * letter's are its hinting and its curves.
 *
 * In a thousand units: the square is 600 by 600, standing on the baseline at the letter's
 * left edge, and a letter's advance is 1,000. So at 100px a square is 60px across and the
 * next one starts 100px on. `a` to `z`, `A` to `Z`, and an empty space. Built here rather
 * than kept as a file, so what is in it can be read.
 */

const UNITS = 1000;
const SIDE = 600;

/** Big-endian numbers one after another: `n` is 16 bits, `N` is 32. */
function pack(fields: ReadonlyArray<readonly ["n" | "N", number]>): Buffer {
  return Buffer.concat(
    fields.map(([size, value]) => {
      const out = Buffer.alloc(size === "n" ? 2 : 4);
      if (size === "n") out.writeUInt16BE(value & 0xffff);
      else out.writeUInt32BE(value >>> 0);
      return out;
    }),
  );
}

const n = (...values: number[]) => pack(values.map((value) => ["n", value] as const));
const N = (...values: number[]) => pack(values.map((value) => ["N", value] as const));

const NOTHING = 0;
const SQUARE = 1;
const SPACE = 2;

/** Its letters, as a format 4 `cmap`: every one of them is the same glyph. */
function cmap(): Buffer {
  const letters = Array.from({ length: 26 }, () => SQUARE);
  // [first, last, glyphs]; the last segment is the one the format asks for.
  const segments: [number, number, number[]][] = [
    [0x20, 0x20, [SPACE]],
    [0x41, 0x5a, letters],
    [0x61, 0x7a, letters],
    [0xffff, 0xffff, [NOTHING]],
  ];
  const glyphs = segments.flatMap(([, , ids]) => ids);
  let before = 0;
  const offsets = segments.map(([, , ids], index) => {
    // From this segment's own entry in the list to its first glyph.
    const offset = (segments.length - index + before) * 2;
    before += ids.length;
    return offset;
  });
  const table = Buffer.concat([
    n(segments.length * 2, 8, 2, 0),
    n(...segments.map(([, last]) => last), 0),
    n(...segments.map(([first]) => first)),
    n(...segments.map(() => 0)),
    n(...offsets),
    n(...glyphs),
  ]);
  return Buffer.concat([n(0, 1, 3, 1), N(12), n(4, table.length + 6, 0), table]);
}

/** One contour of four corners, all on the outline. */
function square(): Buffer {
  const glyph = Buffer.concat([
    n(1, 0, 0, SIDE, SIDE),
    n(3, 0),
    Buffer.from([1, 1, 1, 1]),
    n(0, 0, SIDE, 0),
    n(0, SIDE, 0, -SIDE),
  ]);
  return Buffer.concat([glyph, Buffer.alloc((4 - (glyph.length % 4)) % 4)]);
}

function name(family: string): Buffer {
  const strings = [family, "Regular", family, family, "1", family].map((text) =>
    Buffer.from(text, "utf16le").swap16(),
  );
  let at = 0;
  const records = strings.map((text, index) => {
    const record = n(3, 1, 0x409, index + 1, text.length, at);
    at += text.length;
    return record;
  });
  return Buffer.concat([n(0, strings.length, 6 + strings.length * 12), ...records, ...strings]);
}

/** The font, as a TrueType file. */
export function squareFont(family = "Squares"): Buffer {
  const glyf = square();
  const tables: Record<string, Buffer> = {
    "OS/2": Buffer.concat([
      n(4, UNITS, 400, 5, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0),
      Buffer.alloc(10),
      N(1, 0, 0, 0),
      Buffer.from("TEST"),
      n(0x40, 0x20, 0x7a, 800, -200, 0, 800, 200),
      N(1, 0),
      n(500, SIDE, 0, 0x20, 1),
    ]),
    cmap: cmap(),
    glyf,
    head: Buffer.concat([
      N(0x10000, 0x10000, 0, 0x5f0f3cf5),
      n(0, UNITS),
      N(0, 0, 0, 0),
      n(0, 0, SIDE, SIDE, 0, 8, 2, 1, 0),
    ]),
    hhea: Buffer.concat([
      N(0x10000),
      n(800, -200, 0, UNITS, 0, 400, SIDE, 1, 0, 0, 0, 0, 0, 0, 0, 3),
    ]),
    hmtx: n(UNITS, 0, UNITS, 0, UNITS, 0),
    loca: N(0, 0, glyf.length, glyf.length),
    maxp: Buffer.concat([N(0x10000), n(3, 4, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]),
    name: name(family),
    post: Buffer.concat([N(0x30000, 0), n(-100, 50), N(0, 0, 0, 0, 0)]),
  };
  // By their bytes, as a font's directory is: a capital comes before every small letter.
  const names = Object.keys(tables).sort((a, b) => (a < b ? -1 : 1));
  let at = 12 + names.length * 16;
  const records: Buffer[] = [];
  const bodies: Buffer[] = [];
  for (const tag of names) {
    const body = tables[tag]!;
    const padded = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4)]);
    let sum = 0;
    for (let word = 0; word < padded.length; word += 4) {
      sum = (sum + padded.readUInt32BE(word)) >>> 0;
    }
    records.push(Buffer.from(tag), N(sum, at, body.length));
    bodies.push(padded);
    at += padded.length;
  }
  return Buffer.concat([N(0x10000), n(names.length, 128, 3, 32), ...records, ...bodies]);
}

/** An `@font-face` rule that draws `family` in squares, over whatever else has the name. */
export function squareFace(family: string): string {
  return `@font-face { font-family: "${family}"; src: url(data:font/ttf;base64,${squareFont(
    family,
  ).toString("base64")}); }`;
}
