/**
 * Which items of the library are chosen, to be inserted or removed together
 * (`LibraryMenuItems.tsx@1118751f:124-208`). Pure: ids in, ids out, in the order asked.
 */
export interface Choice {
  ids: readonly string[];
  /** The last one chosen: where a range begins. None once one was let go of. */
  from: string | null;
}

export const NO_CHOICE: Choice = { ids: [], from: null };

/**
 * The choice after `id` was pressed. `range` — Shift held — takes everything from the last
 * one chosen to this one, whichever way that is, beside what was chosen already. Of the
 * items there are, in their order.
 */
export function choose(
  choice: Choice,
  id: string,
  { range = false, items }: { range?: boolean; items: readonly string[] },
): Choice {
  if (choice.ids.includes(id)) {
    return { ids: choice.ids.filter((each) => each !== id), from: null };
  }
  const [one, other] = [items.indexOf(id), range ? items.indexOf(choice.from ?? "") : -1];
  const [first, last] = other < 0 ? [one, one] : [Math.min(one, other), Math.max(one, other)];
  return {
    ids: items.filter(
      (each, at) => choice.ids.includes(each) || (at >= first && at <= last && first >= 0),
    ),
    from: id,
  };
}

/** The choice once the items are `items`: what is not there any more is not chosen. */
export function stillThere(choice: Choice, items: readonly string[]): Choice {
  const ids = items.filter((id) => choice.ids.includes(id));
  if (ids.length === 0) return NO_CHOICE;
  return { ids, from: choice.from !== null && ids.includes(choice.from) ? choice.from : null };
}

/** What a press on `id` inserts: all the chosen ones when it is one of them, else it alone. */
export const pressed = (choice: Choice, id: string): readonly string[] =>
  choice.ids.includes(id) ? choice.ids : [id];
