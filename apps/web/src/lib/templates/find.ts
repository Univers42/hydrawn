import { GROUPS, type Group, type Template } from "./index.ts";

/** As it is compared: no case, no accents, and the two letters French writes as one apart. */
const plain = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe");

/** The templates with every word of `asked` somewhere in what is said of them. */
export function find(templates: readonly Template[], asked: string): readonly Template[] {
  const words = plain(asked).split(/\s+/).filter(Boolean);
  if (words.length === 0) return templates;
  return templates.filter(({ name, description, group, words: also }) => {
    const said = plain([name, description, group, ...also].join("\n"));
    return words.every((word) => said.includes(word));
  });
}

/** The categories that have something in them, in their order. */
export function groupsOf(templates: readonly Template[]): Group[] {
  return GROUPS.filter((group) => templates.some((template) => template.group === group));
}

/** A few to look at when nothing was found, each of another category while there are some. */
export function suggestions(templates: readonly Template[], count = 3): readonly Template[] {
  const firsts = groupsOf(templates).map((group) =>
    templates.find((each) => each.group === group)!,
  );
  return [...new Set([...firsts, ...templates])].slice(0, count);
}

/** What the large view shows: a template, and which of its frames, counted from 0. */
export interface Look {
  id: string;
  step: number;
}

/**
 * The one after `look` in `templates`, or before it: a template's frames first, then the next
 * template, and round again at the end.
 */
export function look(
  templates: readonly Pick<Template, "id" | "steps">[],
  from: Look,
  by: 1 | -1,
): Look {
  const pages = templates.flatMap(({ id, steps = 1 }) =>
    Array.from({ length: steps }, (_, step): Look => ({ id, step })),
  );
  const at = pages.findIndex(({ id, step }) => id === from.id && step === from.step);
  return pages[(at + by + pages.length) % pages.length] ?? from;
}
