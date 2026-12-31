import { readsFrench } from "./language.ts";

/**
 * What the pages shown in place of one that could not open say: `routes/+error.svelte`, and
 * `error.html` where not even that one can be loaded. Each is in one language at a time.
 */
export interface ErrorWords {
  couldNotOpen: string;
  /** The tab's title at an address that is no page. */
  noSuchPage: string;
  nothingHere: string;
  /** The public build's, whose drawings are in the browser. */
  kept: string;
  toDrawing: string;
  again: string;
}

export const ERROR_WORDS: Record<"en" | "fr", ErrorWords> = {
  en: {
    couldNotOpen: "This page could not open.",
    noSuchPage: "No such page",
    nothingHere: "There is no page at this address.",
    kept: "Your drawings are kept in this browser.",
    toDrawing: "Go to your drawing",
    again: "Load it again",
  },
  fr: {
    couldNotOpen: "Cette page n'a pas pu s'ouvrir.",
    noSuchPage: "Page introuvable",
    nothingHere: "Il n'y a pas de page à cette adresse.",
    kept: "Vos dessins sont gardés dans ce navigateur.",
    toDrawing: "Aller à votre dessin",
    again: "Recharger la page",
  },
};

export function errorWords(language: string | undefined): ErrorWords {
  return ERROR_WORDS[readsFrench(language) ? "fr" : "en"];
}
