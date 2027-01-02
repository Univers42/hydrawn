import type { SceneBox } from "@osionos/draw-engine/types";

export type FilmName = string | null;
export interface Film {
  name: FilmName;
  scenes: string[];
}
export interface KeptFilm {
  name: FilmName;
  frameId: string | null;
}
type Boxed = Pick<SceneBox, "id" | "step" | "film">;
export const MAX_FILM_NAME = 64;
const order = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
export function cleanName(raw: string): FilmName {
  const one = raw
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .replace(/\p{Cc}/gu, "")
    .replace(/ +/g, " ")
    .trim();
  return (
    one
      .slice(0, MAX_FILM_NAME)
      .replace(/[\uD800-\uDBFF]$/u, "")
      .trimEnd() || null
  );
}
export function clipName(name: string, max = 24): string {
  if (name.length <= max) return name;
  return (
    name
      .slice(0, max - 1)
      .replace(/[\uD800-\uDBFF]$/u, "")
      .trimEnd() + "…"
  );
}
export function foldName(name: string) {
  return (cleanName(name) ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
export function sameName(a: string, b: string) {
  return foldName(a) === foldName(b);
}
export function filmsOf(boxes: readonly Boxed[]): Film[] {
  const groups = new Map<FilmName, string[]>();
  for (const box of [...boxes].sort((a, b) => a.step - b.step)) {
    const name = box.film ?? null;
    const ids = groups.get(name) ?? [];
    ids.push(box.id);
    groups.set(name, ids);
  }
  return [...groups]
    .map(([name, scenes]) => ({ name, scenes }))
    .sort(({ name: a }, { name: b }) =>
      a === b ? 0 : a === null ? 1 : b === null ? -1 : order.compare(a, b) || (a < b ? -1 : 1),
    );
}
export const isNamed = (films: readonly Film[]) => films.some((f) => f.name !== null);
export function filmOfScene(boxes: readonly Boxed[], id: string | null) {
  const box = boxes.find((b) => b.id === id);
  return box ? (box.film ?? null) : undefined;
}
export function scenesMeant(
  selected: readonly { id: string; type: string; frameId?: string | null }[],
) {
  const frames = selected.filter((el) => el.type === "frame");
  return {
    own: frames.length > 0,
    ids: frames.length
      ? frames.map((el) => el.id)
      : [...new Set(selected.flatMap((el) => (el.frameId ? [el.frameId] : [])))],
  };
}
export function filmsMeant(ids: readonly string[], boxes: readonly Boxed[]) {
  const wanted = new Set(ids);
  return [...new Set(boxes.filter((b) => wanted.has(b.id)).map((b) => b.film ?? null))];
}
export function rowValue(names: readonly FilmName[]) {
  if (names.length > 1) return { kind: "several" } as const;
  return names[0] ? ({ kind: "one", name: names[0] } as const) : ({ kind: "none" } as const);
}
export function resolveCurrent(
  kept: KeptFilm | null,
  boxes: readonly Boxed[],
  inView: () => string | null,
): KeptFilm {
  const anchor = boxes.find((b) => b.id === kept?.frameId);
  if (anchor && (anchor.film ?? null) === kept?.name) return kept;
  const chosen = (kept && boxes.find((b) => (b.film ?? null) === kept.name)) ?? anchor;
  if (!chosen) {
    const visible = inView();
    const box = boxes.find((b) => b.id === visible);
    if (box) return { name: box.film ?? null, frameId: box.id };
  }
  if (chosen) return { name: chosen.film ?? null, frameId: chosen.id };
  const first = filmsOf(boxes)[0];
  return { name: first?.name ?? null, frameId: first?.scenes[0] ?? null };
}
export function followSelection(
  current: KeptFilm,
  meant: readonly string[],
  boxes: readonly Boxed[],
): KeptFilm {
  const names = filmsMeant(meant, boxes);
  return names.length === 1 && names[0] && names[0] !== current.name
    ? { name: names[0], frameId: meant[0] ?? null }
    : current;
}
export function matches(films: readonly Film[], typed: string) {
  const key = foldName(typed);
  return {
    rows: films.filter((f) => f.name !== null && foldName(f.name).includes(key)),
    create: films.some((f) => f.name && sameName(f.name, typed)) ? null : cleanName(typed),
  };
}
export function freeName(base: string, taken: readonly string[]) {
  const first = cleanName(base) ?? "Presentation";
  let name = first;
  for (let i = 2; taken.some((n) => sameName(n, name)); i++) {
    const suffix = " " + i;
    name = (cleanName(first.slice(0, 64 - suffix.length)) ?? "") + suffix;
  }
  return name;
}
export function splitParts(
  order: readonly { id: string; name: string }[],
  starts: ReadonlySet<number>,
  names: ReadonlyMap<number, string>,
) {
  const parts: { film: string; ids: string[] }[] = [];
  let part: (typeof parts)[number] | null = null;
  order.forEach(({ id }, index) => {
    if (!index || starts.has(index)) {
      const film = cleanName(names.get(index) ?? "");
      part = film ? { film, ids: [] } : null;
      if (part) parts.push(part);
    }
    part?.ids.push(id);
  });
  return parts;
}
export function withFilm<T extends { type: string; film?: string | undefined }>(
  elements: readonly T[],
  film: string,
): T[] {
  return elements.map((el) => (el.type === "frame" ? { ...el, film } : el));
}
export function readKeptFilm(
  storage: Pick<Storage, "getItem"> | null | undefined,
  slug: string,
): KeptFilm | null {
  try {
    const kept = JSON.parse(
      storage?.getItem("drawnosaurus:film:" + slug) ?? "null",
    ) as KeptFilm | null;
    return kept &&
      (kept.name === null || typeof kept.name === "string") &&
      (kept.frameId === null || typeof kept.frameId === "string")
      ? kept
      : null;
  } catch {
    return null;
  }
}
export function keepFilm(
  storage: Pick<Storage, "setItem"> | null | undefined,
  slug: string,
  kept: KeptFilm,
) {
  try {
    storage?.setItem("drawnosaurus:film:" + slug, JSON.stringify(kept));
  } catch {
    /* Storage is optional on a host page. */
  }
}
/** Topmost visible scene box containing canvas-relative point `(x, y)`, or `null`. */
export function sceneAt(
  boxes: readonly Pick<SceneBox, "id" | "x" | "y" | "width" | "height" | "layer" | "visible">[],
  x: number,
  y: number,
): string | null {
  let hit: { id: string; layer: number } | null = null;
  for (const box of boxes) {
    if (!box.visible || x < box.x || x > box.x + box.width || y < box.y || y > box.y + box.height) {
      continue;
    }
    if (hit === null || box.layer >= hit.layer) hit = { id: box.id, layer: box.layer };
  }
  return hit?.id ?? null;
}
