/**
 * The words the chrome writes about keys: the ones printed off a Mac where a Mac has a
 * glyph, and how a tool's tip names its two keys — in English and in French, side by side.
 */
import { wordsFor } from "./wordsFor.ts";

export interface KeyWords {
  /** Names of keys a chord is written with, by the token `shortcutLabel` is given. */
  names: Readonly<Record<string, string>>;
  /** Between two ways to press the same thing. */
  or: string;
  /** "Rectangle: R or 2": what a button is, and its keys. */
  tip: (name: string, keys: readonly string[]) => string;
}

export const KEY_WORDS_EN: KeyWords = {
  names: { PageUp: "Page Up", PageDown: "Page Down" },
  or: "or",
  tip: (name, keys) => `${name}: ${keys.join(" or ")}`,
};

export const KEY_WORDS_FR: KeyWords = {
  names: { Shift: "Maj", PageUp: "Page préc.", PageDown: "Page suiv.", Space: "Espace" },
  or: "ou",
  tip: (name, keys) => `${name} : ${keys.join(" ou ")}`,
};

export const KEY_WORDS: KeyWords = wordsFor(KEY_WORDS_EN, KEY_WORDS_FR);
