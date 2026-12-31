/** A shape of the writer's stack, and whether her page knew the copy to have it. */
export interface Stacked {
  id: string;
  known: boolean;
}

/**
 * `merged` with what `held` lacks put where `stack`, the writer's, bottom first, has it.
 *
 * A merge adds a new shape on top. That is its place only while nothing was put over it, and a
 * peer's shape drawn over it may be in the copy first: their page saves on a timer of its own.
 * So each new shape goes directly under the nearest one a peer drew that is above it in `stack`
 * and that the copy has over everything this one lies on; with none, on top. The second half is
 * for a shape whose place she never heard: it is on top of her screen, and may be at the very
 * bottom of the copy. So nothing new ends up under what its writer drew it over.
 *
 * Nothing the copy has changes places: her stack may be behind theirs, and an order would put
 * all of it over a restack she has not heard.
 */
export function placeNew<T extends { id: string }>(
  held: readonly T[],
  merged: readonly T[],
  stack: readonly Stacked[],
): T[] {
  const places = new Map(held.map(({ id }, place) => [id, place]));
  const placeOf = (id: string): number => places.get(id) ?? -1;
  const added = new Map(
    merged.filter(({ id }) => !places.has(id)).map((element) => [element.id, element]),
  );

  const unknown = stack.filter(({ known }) => !known).map(({ id }) => id);
  const top: T[] = [];
  /** The new ones that go directly under each, bottom first. */
  const under = new Map<string, T[]>(unknown.map((id) => [id, []]));
  /** The highest place in the copy of what `stack` has up to here; -1 with nothing it has. */
  let floor = -1;
  /** Where the search in `unknown` goes on, not back at 0 for each shape: for speed alone. */
  let nearest = 0;
  for (const { id } of stack) {
    floor = Math.max(floor, placeOf(id));
    const element = added.get(id);
    if (element === undefined) continue;
    added.delete(id);
    // `floor` only rises, so one passed over here is of no use to the next either. What the copy
    // lacks is passed over too.
    while (nearest < unknown.length && placeOf(unknown[nearest]!) <= floor) nearest += 1;
    (under.get(unknown[nearest] ?? "") ?? top).push(element);
  }
  const placed = merged
    .filter(({ id }) => places.has(id))
    .flatMap((element) => [...(under.get(element.id) ?? []), element]);
  // Last, what `stack` does not have: a shape deleted before the copy ever had it.
  return [...placed, ...top, ...added.values()];
}
