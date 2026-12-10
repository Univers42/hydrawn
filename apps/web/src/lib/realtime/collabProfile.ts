/**
 * Who a person is to the others in a room, as they chose it: a name, a cursor colour and a
 * cursor shape. Kept in this browser only, and announced with every cursor and presence.
 *
 * Everything here is read from somewhere that cannot be trusted — a store another version
 * wrote, or a frame a stranger in the room sent — so each field has one function that turns
 * whatever arrived into something safe to draw.
 */

export type CursorShape =
  "arrow" | "bubble" | "kitty" | "pencil" | "wand" | "rocket" | "ghost" | "paw";

/** A touch drawn over a cursor's body: an eye, a flame, the lead of a pencil. */
export interface CursorDetail {
  d: string;
  /** `"body"` is the person's colour. */
  fill?: string;
  stroke?: string;
  width?: number;
}

export interface CursorShapeArt {
  label: string;
  /**
   * In a 24 × 24 box. Filled with the person's colour and outlined in white as one piece,
   * so the parts of a paw or a rocket read as a single cursor.
   */
  body: readonly string[];
  details?: readonly CursorDetail[];
  /** Where on the drawing the pointer is, in the box, after `rotate`. */
  hotspot: readonly [number, number];
  /** Degrees, about the box's centre: the rocket is drawn upright and flies to the top left. */
  rotate?: number;
}

export const DEFAULT_SHAPE: CursorShape = "arrow";

/** A circle, as a path. */
const dot = (x: number, y: number, r: number): string =>
  `M${x - r} ${y} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;

/** A four-pointed sparkle. */
const sparkle = (x: number, y: number, r: number, k = 0.2): string => {
  const q = r * k;
  return (
    `M${x} ${y - r} Q${x + q} ${y - q} ${x + r} ${y} Q${x + q} ${y + q} ${x} ${y + r} ` +
    `Q${x - q} ${y + q} ${x - r} ${y} Q${x - q} ${y - q} ${x} ${y - r} Z`
  );
};

/** White eyes with dark pupils, looking `look` up and to the left: the way a pointer points. */
const eyes = (
  left: [number, number],
  right: [number, number],
  r = 1.7,
  look = 0.45,
): CursorDetail[] => [
  { d: dot(left[0], left[1], r) + dot(right[0], right[1], r), fill: "#ffffff" },
  {
    d:
      dot(left[0] - look, left[1] - look, r * 0.52) +
      dot(right[0] - look, right[1] - look, r * 0.52),
    fill: "#1e1e1e",
  },
];

export const CURSOR_SHAPES: Readonly<Record<CursorShape, CursorShapeArt>> = {
  arrow: { label: "Arrow", body: ["M2 2 L21.5 10.4 L12 13.2 L9.2 22.5 Z"], hotspot: [2, 2] },
  // A drop with its point on the spot, the round of it behind: the modern pointer.
  bubble: {
    label: "Bubble",
    body: ["M2 2 L16.3 6.35 A8 8 0 1 1 6.35 16.3 Z"],
    hotspot: [2, 2],
  },
  // A cat's face, upright, on the spot.
  kitty: {
    label: "Kitty",
    body: [dot(12, 13.5, 8), "M4.6 10.5 L4.2 2.6 L10.6 6.2 Z", "M13.4 6.2 L19.8 2.6 L19.4 10.5 Z"],
    details: [
      { d: "M5.6 8.3 L5.4 4.6 L8.4 6.3 Z M18.4 8.3 L18.6 4.6 L15.6 6.3 Z", fill: "#ff8fab" },
      ...eyes([9, 12.6], [15, 12.6], 1.8, 0),
      { d: "M11 15.2 L13 15.2 L12 16.4 Z", fill: "#ff8fab" },
      {
        d: "M3.2 15 L7.4 15.6 M3.6 17.8 L7.6 16.6 M20.8 15 L16.6 15.6 M20.4 17.8 L16.4 16.6",
        stroke: "#ffffff",
        width: 0.9,
      },
    ],
    hotspot: [12, 13.5],
  },
  pencil: {
    label: "Pencil",
    body: ["M2 2 L8.7 3.8 L18.6 13.7 A3.5 3.5 0 0 1 13.7 18.6 L3.8 8.7 Z"],
    details: [
      { d: "M4.8 2.7 L8.7 3.8 L3.8 8.7 L2.7 4.8 Z", fill: "#ffe8cc" },
      { d: "M2 2 L4.8 2.7 L2.7 4.8 Z", fill: "#1e1e1e" },
      { d: "M16.5 11.6 L11.6 16.5", stroke: "#ffffff", width: 1.4 },
    ],
    hotspot: [2, 2],
  },
  wand: {
    label: "Magic wand",
    body: [
      sparkle(5.5, 5.5, 5),
      sparkle(17.5, 5, 2.6),
      sparkle(4.5, 17, 2),
      "M9.6 7.5 L22.1 20 L20 22.1 L7.5 9.6 Z",
    ],
    details: [{ d: "M19.3 17.2 L22.1 20 L20 22.1 L17.2 19.3 Z", fill: "#ffffff" }],
    hotspot: [5.5, 5.5],
  },
  rocket: {
    label: "Rocket",
    body: [
      "M12 1 C16 4 16.5 9 16 15.5 L8 15.5 C7.5 9 8 4 12 1 Z",
      "M8.2 10.5 L4.5 15.5 L5 19 L8.5 15.5 Z",
      "M15.8 10.5 L19.5 15.5 L19 19 L15.5 15.5 Z",
    ],
    details: [
      { d: "M9.4 16.3 L14.6 16.3 L12 22.8 Z", fill: "#ff922b" },
      { d: "M10.8 16.3 L13.2 16.3 L12 19.8 Z", fill: "#ffd43b" },
      { d: dot(12, 8, 2.3), fill: "#ffffff" },
      { d: dot(12, 8, 1.2), fill: "body" },
    ],
    hotspot: [4.2, 4.2],
    rotate: -45,
  },
  ghost: {
    label: "Ghost",
    body: [
      "M4.5 11 A7.5 7.5 0 0 1 19.5 11 L19.5 21 L17 19 L14.5 21 L12 19 L9.5 21 L7 19 L4.5 21 Z",
    ],
    details: eyes([9.3, 10.6], [14.7, 10.6], 1.9),
    hotspot: [12, 11],
  },
  paw: {
    label: "Paw",
    body: [
      "M12 11 C16.5 11 19.5 15 19 18 C18.5 21 15.5 20.5 12 20.5 C8.5 20.5 5.5 21 5 18 C4.5 15 7.5 11 12 11 Z",
      dot(4.3, 10.2, 2.6),
      dot(8.6, 5.4, 2.8),
      dot(15.4, 5.4, 2.8),
      dot(19.7, 10.2, 2.6),
    ],
    hotspot: [12, 13],
  },
};

export const SHAPE_ORDER: readonly CursorShape[] = [
  "arrow",
  "bubble",
  "kitty",
  "pencil",
  "wand",
  "rocket",
  "ghost",
  "paw",
];

/**
 * What an earlier version offered, read as the cursor nearest it: a choice kept in this
 * browser, or a peer still on that version, keeps something like what they picked.
 */
const EARLIER_SHAPES: Readonly<Record<string, CursorShape>> = {
  triangle: "arrow",
  diamond: "arrow",
  circle: "bubble",
  star: "wand",
  heart: "kitty",
};

/** What a person may pick. Dark enough, all of them, for a white name on top. */
export const PROFILE_COLORS: readonly string[] = [
  "#e03131",
  "#c2255c",
  "#9c36b5",
  "#6741d9",
  "#3b5bdb",
  "#1971c2",
  "#0c8599",
  "#099268",
  "#2f9e44",
  "#5c940d",
  "#e8590c",
  "#495057",
];

export const NAME_MAX_LENGTH = 24;

export interface ChosenProfile {
  name: string;
  color: string;
  shape: CursorShape;
}

/** A name fit to show: one line, trimmed, at most `NAME_MAX_LENGTH` characters; or "". */
export function cleanName(value: unknown): string {
  if (typeof value !== "string") return "";
  const oneLine = value.replace(/\s+/g, " ").trim();
  return Array.from(oneLine).slice(0, NAME_MAX_LENGTH).join("").trim();
}

/** A `#rrggbb` colour, or `fallback`: what arrives is put into a style attribute. */
export function cleanColor(value: unknown, fallback: string): string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)
    ? value.toLowerCase()
    : fallback;
}

/** A cursor this version draws, or the nearest to an earlier one's; anything else is the arrow. */
export function cleanShape(value: unknown): CursorShape {
  if (typeof value !== "string") return DEFAULT_SHAPE;
  if (Object.hasOwn(CURSOR_SHAPES, value)) return value as CursorShape;
  return Object.hasOwn(EARLIER_SHAPES, value)
    ? (EARLIER_SHAPES[value] ?? DEFAULT_SHAPE)
    : DEFAULT_SHAPE;
}

const STORAGE_KEY = "drawnosaurus:collabProfile";

type Store = Pick<Storage, "getItem" | "setItem">;

/** What this browser's person chose before, or null if they never did. */
export function readChosenProfile(store: Store | null): ChosenProfile | null {
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (typeof parsed !== "object" || parsed === null) return null;
    const name = cleanName(parsed.name);
    const color = cleanColor(parsed.color, "");
    if (!name || !color) return null;
    return { name, color, shape: cleanShape(parsed.shape) };
  } catch {
    return null;
  }
}

/** Keeps the choice for the next visit. A browser that refuses storage just asks again. */
export function keepChosenProfile(store: Store | null, profile: ChosenProfile): void {
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(profile));
  } catch {
    // Private mode, or full: the choice lasts for this page.
  }
}

/** This browser's `localStorage`, or null where there is none or it may not be read. */
export function profileStore(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
