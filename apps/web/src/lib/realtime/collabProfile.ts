/**
 * Who a person is to the others in a room, as they chose it: a name, a cursor colour and a
 * cursor shape. Kept in this browser only, and announced with every cursor and presence.
 *
 * Everything here is read from somewhere that cannot be trusted — a store another version
 * wrote, or a frame a stranger in the room sent — so each field has one function that turns
 * whatever arrived into something safe to draw.
 */

export type CursorShape = "arrow" | "triangle" | "circle" | "diamond" | "star" | "heart";

export interface CursorShapeArt {
  label: string;
  /** In a 16 × 16 box. */
  path: string;
  /** Whether the shape sits around the point rather than pointing at it from below-right. */
  centered: boolean;
}

export const DEFAULT_SHAPE: CursorShape = "arrow";

export const CURSOR_SHAPES: Readonly<Record<CursorShape, CursorShapeArt>> = {
  arrow: { label: "Arrow", path: "M0 0 L14 6 L7 8 L5 15 Z", centered: false },
  triangle: { label: "Triangle", path: "M0 0 L15 4 L4 15 Z", centered: false },
  circle: { label: "Circle", path: "M8 1 A7 7 0 1 0 8 15 A7 7 0 1 0 8 1 Z", centered: true },
  diamond: { label: "Diamond", path: "M8 0.5 L15.5 8 L8 15.5 L0.5 8 Z", centered: true },
  star: {
    label: "Star",
    path: "M8 0.5 L10.2 5.6 L15.7 6.1 L11.5 9.8 L12.8 15.2 L8 12.3 L3.2 15.2 L4.5 9.8 L0.3 6.1 L5.8 5.6 Z",
    centered: true,
  },
  heart: {
    label: "Heart",
    path: "M8 14.5 C2 10 0.5 7.5 0.5 5 A3.75 3.75 0 0 1 8 3.6 A3.75 3.75 0 0 1 15.5 5 C15.5 7.5 14 10 8 14.5 Z",
    centered: true,
  },
};

export const SHAPE_ORDER: readonly CursorShape[] = [
  "arrow",
  "triangle",
  "circle",
  "diamond",
  "star",
  "heart",
];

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

/** A shape this version draws; anything else — a newer peer's, or none — is the arrow. */
export function cleanShape(value: unknown): CursorShape {
  return typeof value === "string" && Object.hasOwn(CURSOR_SHAPES, value)
    ? (value as CursorShape)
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
