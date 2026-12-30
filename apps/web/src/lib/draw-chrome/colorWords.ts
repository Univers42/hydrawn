/**
 * What a colour is called aloud, in English and in French, side by side. A swatch has no
 * word on it: a screen reader used to say "#e03131" for it, and "Shade" five times.
 *
 * The English names are the oracle's (`locales/en.json@1118751f` › `colors`, which
 * `colors.ts` holds); the shades are numbered as its picker's keys number them.
 */
import { COLOR_LABELS, colorNameAndShade, isTransparent, type ColorName } from "./colors.ts";
import { wordsFor } from "./wordsFor.ts";

export interface ColorWords {
  names: Readonly<Record<ColorName, string>>;
  /** The papers and the quick picks that are no colour of the palette, by what is stored. */
  others: Readonly<Record<string, string>>;
  shade: (name: string, shade: number) => string;
}

export const COLOR_WORDS_EN: ColorWords = {
  names: COLOR_LABELS,
  others: {
    "#f5faff": "Pale blue",
    "#fffce8": "Pale yellow",
    "#fdf8f6": "Pale pink",
    "#74c0fc": "Light blue",
    "#ffdf6b": "Note yellow",
    "#5c2b29": "Dark red",
    "#1b4729": "Dark green",
    "#183b5e": "Dark blue",
    "#5e4514": "Dark yellow",
  },
  shade: (name, shade) => `${name}, shade ${shade}`,
};

export const COLOR_WORDS_FR: ColorWords = {
  names: {
    transparent: "Transparent",
    black: "Noir",
    white: "Blanc",
    red: "Rouge",
    pink: "Rose",
    grape: "Prune",
    violet: "Violet",
    gray: "Gris",
    blue: "Bleu",
    cyan: "Cyan",
    teal: "Turquoise",
    green: "Vert",
    yellow: "Jaune",
    orange: "Orange",
    bronze: "Bronze",
  },
  others: {
    "#f5faff": "Bleu pâle",
    "#fffce8": "Jaune pâle",
    "#fdf8f6": "Rose pâle",
    "#74c0fc": "Bleu clair",
    "#ffdf6b": "Jaune des notes",
    "#5c2b29": "Rouge foncé",
    "#1b4729": "Vert foncé",
    "#183b5e": "Bleu foncé",
    "#5e4514": "Jaune foncé",
  },
  shade: (name, shade) => `${name}, nuance ${shade}`,
};

export const COLOR_WORDS: ColorWords = wordsFor(COLOR_WORDS_EN, COLOR_WORDS_FR);

/** "Red, shade 5"; a colour that has no name is said as it is written. */
export function colorSaid(color: string, words: ColorWords = COLOR_WORDS): string {
  if (isTransparent(color)) return words.names.transparent;
  const known = colorNameAndShade(color);
  if (known === null) return words.others[color] ?? color;
  const name = words.names[known.name];
  return known.shade === null ? name : words.shade(name, known.shade + 1);
}
