import type { StrokeVariability, WidthUnit } from "@osionos/draw-engine/types";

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
  /** A number to a tenth, as it is written and as a field shows it: "2.4". */
  decimal: (value: number) => string;
  /** What a row says for things that differ. In French it has to go with every row's name. */
  mixed: string;
  /** The line that opens the rest of a small screen's rows. */
  more: string;
  width: {
    label: string;
    /** The three buttons' name, and the field's and the slider's, for a screen reader. */
    sizes: string;
    typed: string;
    slider: string;
  };
  fontSize: {
    label: string;
    /** The buttons' name, and the field's, for a screen reader. */
    sizes: string;
    typed: string;
  };
  /** After a width or a size of text, always: what the number counts. */
  units: Record<WidthUnit, string>;
  pressure: {
    label: string;
    names: Record<StrokeVariability, string>;
    /** For a hand that holds a mouse, which presses on nothing. */
    titles: Record<StrokeVariability, string>;
  };
  smoothing: {
    label: string;
    hint: string;
    /** Hundredths, as they are written: "50%". */
    percent: (hundredths: number) => string;
  };
}

export const DRAW_WORDS_EN: DrawWords = {
  angle: {
    label: "Angle",
    typed: "Angle, in degrees",
    degrees: (degrees) => `${degrees}°`,
  },
  decimal: (value) => String(value),
  mixed: "mixed",
  more: "More",
  width: {
    label: "Width",
    sizes: "Stroke width",
    typed: "Width, as a number",
    slider: "Width",
  },
  fontSize: { label: "Font size", sizes: "Font size", typed: "Font size, as a number" },
  units: { video: "px in the video", screen: "px on screen", board: "on the board" },
  pressure: {
    label: "Pressure",
    names: { constant: "Constant", variable: "Variable" },
    titles: { constant: "Even line", variable: "Line that thins" },
  },
  smoothing: {
    label: "Smoothing",
    hint: "Lower keeps sharp corners. Higher steadies the hand.",
    percent: (hundredths) => `${hundredths}%`,
  },
};

export const DRAW_WORDS_FR: DrawWords = {
  angle: {
    label: "Angle",
    typed: "Angle, en degrés",
    degrees: (degrees) => `${String(degrees).replace(".", ",")}°`,
  },
  decimal: (value) => String(value).replace(".", ","),
  mixed: "mixte",
  more: "Plus",
  // Not the oracle's « Largeur du contour », which reads as an outline's width, nor its
  // "Constant" (`fr-FR.json@1118751f:41`), which does not agree with « Pression ». The
  // title is one word: with the number and what it counts, more takes a second line.
  width: {
    label: "Trait",
    sizes: "Épaisseur du trait",
    typed: "Épaisseur, en chiffres",
    slider: "Épaisseur du trait",
  },
  fontSize: {
    label: "Taille",
    sizes: "Taille du texte",
    typed: "Taille du texte, en chiffres",
  },
  units: { video: "px dans la vidéo", screen: "px à l'écran", board: "sur le tableau" },
  pressure: {
    label: "Pression",
    names: { constant: "Constante", variable: "Variable" },
    titles: { constant: "Trait régulier", variable: "Trait qui s'affine" },
  },
  smoothing: {
    label: "Lissage",
    hint: "Plus bas : les angles restent nets. Plus haut : la main est stabilisée.",
    percent: (hundredths) => `${hundredths} %`,
  },
};

/** The words the components show: English, until the language switch is built. */
export const DRAW_WORDS: DrawWords = DRAW_WORDS_EN;
