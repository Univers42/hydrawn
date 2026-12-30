/**
 * Every word of the rows a drawn thing has that Excalidraw's panel has not, in one place,
 * in English and in French, so the translation layer can take them all at once. Nothing
 * here is logic: a name, and how a value is written. The rows of a text's letters are in
 * `fontWords.ts`.
 *
 * `DrawWords` is the shape; a language that lacks a word does not compile. Components read
 * `DRAW_WORDS`, which is the English until there is a switch.
 */
export interface DrawWords {
  angle: {
    label: string;
    /** The field's name, for a screen reader. */
    typed: string;
    /** A number of degrees, as it is written: "12°". */
    degrees: (degrees: number) => string;
  };
}

export const DRAW_WORDS_EN: DrawWords = {
  angle: {
    label: "Angle",
    typed: "Angle, in degrees",
    degrees: (degrees) => `${degrees}°`,
  },
};

export const DRAW_WORDS_FR: DrawWords = {
  angle: {
    label: "Angle",
    typed: "Angle, en degrés",
    degrees: (degrees) => `${String(degrees).replace(".", ",")}°`,
  },
};

/** The words the components show: English, until the language switch is built. */
export const DRAW_WORDS: DrawWords = DRAW_WORDS_EN;
