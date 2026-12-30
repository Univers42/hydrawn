/**
 * What the line over the Animate choices says (`PreviewLine.svelte`), in English and in
 * French, side by side: what to do to see a choice, what is being tried, what was kept.
 *
 * `PreviewWords` is the shape; a language that lacks a word does not compile. Components
 * read `PREVIEW_WORDS`, which is the English until there is a switch.
 *
 * A choice is called what its button says (`animateWords.ts`), so the line and the button
 * are one word in either language.
 */
import { wordsFor } from "./wordsFor.ts";

export interface PreviewWords {
  /** Nothing is being tried: how to see one. */
  rest: {
    /** The things selected do not agree, so no choice is pressed. */
    mixed: string;
    mouse: string;
    finger: string;
    lessMotion: string;
  };
  /** One is shown and not kept. By a mouse, and by the arrow keys. */
  tryingMouse: (name: string) => string;
  tryingKeys: (name: string) => string;
  /** The one shown is what the thing does already. */
  already: (name: string) => string;
  kept: (name: string) => string;
  undo: string;
  /** Plays what only a still picture showed. */
  showIt: string;
  /** For a screen reader, once the arrow keys have rested. */
  said: (name: string) => string;
}

export const PREVIEW_WORDS_EN: PreviewWords = {
  rest: {
    mixed: "Pick one to see it.",
    mouse: "Point at one to see it.",
    finger: "Tap one: it is kept, and it plays.",
    lessMotion: "Choose one: a still picture shows it.",
  },
  tryingMouse: (name) => `Trying ${name}. Click to keep it.`,
  tryingKeys: (name) => `Trying ${name}. Enter keeps it.`,
  already: (name) => `${name}: what it does now.`,
  kept: (name) => `${name}: kept.`,
  undo: "Undo",
  showIt: "Show it",
  said: (name) => `Trying ${name}`,
};

export const PREVIEW_WORDS_FR: PreviewWords = {
  rest: {
    mixed: "Choisissez pour voir.",
    mouse: "Survolez pour voir.",
    finger: "Touchez : c'est gardé, et ça se joue.",
    lessMotion: "Choisissez : une image fixe le montre.",
  },
  tryingMouse: (name) => `Essai : ${name}. Cliquez pour garder.`,
  tryingKeys: (name) => `Essai : ${name}. Entrée le garde.`,
  already: (name) => `${name} : c'est déjà le cas.`,
  kept: (name) => `${name} : c'est gardé.`,
  undo: "Annuler",
  showIt: "Le jouer",
  said: (name) => `Essai : ${name}`,
};

export const PREVIEW_WORDS: PreviewWords = wordsFor(PREVIEW_WORDS_EN, PREVIEW_WORDS_FR);
