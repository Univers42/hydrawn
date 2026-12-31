/**
 * Every word about the eraser: the menu on its button, what is said when a key changes it,
 * its commands and its keys in the list of shortcuts — in English and in French, side by
 * side, so the translation layer can take them at once.
 *
 * `EraserWords` is the shape; a language that lacks a word does not compile. Components
 * read `ERASER_WORDS`, which is the English until there is a switch.
 */
import type { EraserMode } from "@osionos/draw-engine/types";
import { wordsFor } from "./wordsFor.ts";

export interface EraserKindWords {
  /** What goes. */
  name: string;
  /** How, in a few words. */
  line: string;
}

export interface EraserWords {
  tool: string;
  /** The menu's two groups, said aloud and not drawn. */
  kindsGroup: string;
  sizesGroup: string;
  kinds: Record<EraserMode, EraserKindWords>;
  /** "part of a line, size M": what is in hand, after the tool's name. */
  inHand: (kind: EraserMode, size: string) => string;
  /** "Eraser, part of a line, size M": said when a key took it or changed it. */
  said: (kind: EraserMode, size: string) => string;
  /** "Eraser: part of a line", in Find a command. */
  command: (kind: EraserMode) => string;
  /** The two keys, in the list of shortcuts. */
  nextKind: string;
  changeSize: string;
}

const lower = (word: string): string => word.charAt(0).toLowerCase() + word.slice(1);

const EN_KINDS: Record<EraserMode, EraserKindWords> = {
  object: { name: "Whole things", line: "Each thing you touch" },
  cut: { name: "Part of a line", line: "Only what the ring covers" },
  trim: { name: "What sticks out", line: "Up to the line it crosses, or all of it" },
};

const FR_KINDS: Record<EraserMode, EraserKindWords> = {
  object: { name: "Des objets entiers", line: "Chaque chose touchée" },
  cut: { name: "Un bout de trait", line: "Seulement sous le rond" },
  trim: { name: "Ce qui dépasse", line: "Jusqu'au trait qu'il croise, sinon tout" },
};

export const ERASER_WORDS_EN: EraserWords = {
  tool: "Eraser",
  kindsGroup: "What it rubs out",
  sizesGroup: "Size",
  kinds: EN_KINDS,
  inHand: (kind, size) => `${EN_KINDS[kind].name}, size ${size}`,
  said: (kind, size) => `Eraser, ${lower(EN_KINDS[kind].name)}, size ${size}`,
  command: (kind) => `Eraser: ${lower(EN_KINDS[kind].name)}`,
  nextKind: "Eraser, then its next kind",
  changeSize: "Eraser size, eraser in hand",
};

export const ERASER_WORDS_FR: EraserWords = {
  tool: "Gomme",
  kindsGroup: "Ce qu'elle efface",
  sizesGroup: "Taille",
  kinds: FR_KINDS,
  inHand: (kind, size) => `${FR_KINDS[kind].name}, taille ${size}`,
  said: (kind, size) => `Gomme, ${lower(FR_KINDS[kind].name)}, taille ${size}`,
  command: (kind) => `Gomme : ${lower(FR_KINDS[kind].name)}`,
  nextKind: "La gomme, puis sa sorte suivante",
  changeSize: "Taille de la gomme, gomme en main",
};

export const ERASER_WORDS: EraserWords = wordsFor(ERASER_WORDS_EN, ERASER_WORDS_FR);

/**
 * What else finds each kind in Find a command, in both languages: the names they had, and
 * the words a person tries. "eraser cut" and not "cut" alone: with something selected, the
 * Cut that puts it on the clipboard is the better answer to "cut".
 */
export const ERASER_KEYWORDS: Record<EraserMode, readonly string[]> = {
  object: ["eraser object", "rubber object", "gomme objet", ERASER_WORDS_FR.command("object")],
  cut: ["eraser cut", "rubber cut", "gomme couper", ERASER_WORDS_FR.command("cut")],
  trim: ["eraser trim", "rubber trim", "gomme tailler", ERASER_WORDS_FR.command("trim")],
};

/** What else finds the tool itself. */
export const ERASER_TOOL_KEYWORDS: readonly string[] = ["rubber", "rub out", "gomme", "effacer"];
