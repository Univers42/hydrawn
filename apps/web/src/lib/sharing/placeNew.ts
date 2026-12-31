/**
 * `merged` with what `held` lacks put where `stack` has it.
 *
 * A merge adds a new shape on top. That is its place only while nothing was put over it, and a
 * peer's shape drawn over it may be in the copy first: their page saves on a timer of its own.
 * So each new shape goes directly under the nearest one that is above it in `stack`, the
 * writer's, and in the copy; with none, on top, as they stand there. Nothing the copy has changes places: her stack
 * may be behind theirs, and an order would put all of it over a restack she has not heard.
 */
export function placeNew<T extends { id: string }>(
  held: readonly T[],
  merged: readonly T[],
  stack: readonly string[],
): T[] {
  const had = new Set(held.map(({ id }) => id));
  const added = new Map(
    merged.filter(({ id }) => !had.has(id)).map((element) => [element.id, element]),
  );

  const top: T[] = [];
  /** The new ones that go directly under each, top first, as `top` is. */
  const under = new Map<string, T[]>();
  let group = top;
  for (const id of [...stack].reverse()) {
    if (had.has(id)) under.set(id, (group = []));
    const element = added.get(id);
    if (element === undefined) continue;
    group.push(element);
    added.delete(id);
  }
  const placed = merged
    .filter(({ id }) => had.has(id))
    .flatMap((element) => [...(under.get(element.id) ?? []).reverse(), element]);
  // Last, what `stack` does not have: a shape deleted before the copy ever had it.
  return [...placed, ...top.reverse(), ...added.values()];
}
