/**
 * Every word of the rows that say how a text's letters are drawn — how heavy, how far
 * apart, how wide — in one place, in English and in French, so the translation layer can
 * take them all at once. Nothing here is logic: a name, a sentence, and how a value is
 * written. The faces' own names are not here: they are the same in every language
 * (`fonts.ts` › `FONT_CHOICES`).
 *
 * The French is plain words and not the trade's: "graisse" and "interlettrage" say nothing
 * to someone who has never set type.
 *
 * `FontWords` is the shape; a language that lacks a word does not compile. Components read
 * `FONT_WORDS`, which is the English until there is a switch.
 */
export interface FontWords {
  weight: {
    label: string;
    /** The typed field beside the slider. */
    typed: string;
    /** The stops that have a name; the others show their number. */
    names: Readonly<Record<number, string>>;
    /** Under the slider, while the face has no weight so heavy and the letters are thickened. */
    thickened: string;
  };
  spacing: { label: string; typed: string };
  width: { label: string; typed: string };
  /** A number of hundredths, as it is written: "4%". */
  percent: (percent: number) => string;
  /** The texts selected do not agree. */
  mixed: string;
}

export const FONT_WORDS_EN: FontWords = {
  weight: {
    label: "Weight",
    typed: "Weight, from 100 to 900",
    names: { 300: "Light", 400: "Normal", 700: "Bold", 900: "Black" },
    thickened: "Drawn thicker: this font has one weight.",
  },
  spacing: { label: "Letter spacing", typed: "Letter spacing, in percent of the size" },
  width: { label: "Letter width", typed: "Letter width, in percent" },
  percent: (percent) => `${percent}%`,
  mixed: "mixed",
};

export const FONT_WORDS_FR: FontWords = {
  weight: {
    label: "Épaisseur",
    typed: "Épaisseur, de 100 à 900",
    names: { 300: "Fin", 400: "Normal", 700: "Gras", 900: "Très gras" },
    thickened: "Épaissie : cette police n'a qu'une épaisseur.",
  },
  spacing: {
    label: "Espacement des lettres",
    typed: "Espacement des lettres, en pourcentage de la taille",
  },
  width: { label: "Largeur des lettres", typed: "Largeur des lettres, en pourcentage" },
  percent: (percent) => `${String(percent).replace(".", ",")} %`,
  mixed: "différents",
};

/** The words the components show: English, until the language switch is built. */
export const FONT_WORDS: FontWords = FONT_WORDS_EN;
