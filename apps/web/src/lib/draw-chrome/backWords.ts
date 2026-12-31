/**
 * The words of the back of a scene (`docs/reference/flip.md`), in English and in French,
 * side by side.
 */
import { wordsFor } from "./wordsFor.ts";

export interface BackWords {
  /** The button by a scene's name; whether it is turned is said by its state. */
  button: (name: string) => string;
  /** What pressing it would do now: its tip, and the same as a command and a menu's row. */
  over: string;
  back: string;
  /** In "Find a command…", where nothing on the screen says which scene. */
  overThis: string;
  backThis: string;
  /** The command for every scene at once: in the Scenes section and in the palette. */
  overAll: string;
  backAll: string;
  /** The card itself, for a screen reader. */
  card: (name: string) => string;
  /** Where nothing is said yet: what the back is for, as a question. */
  empty: string;
  /** The second part of the back, its field for a screen reader, and what it asks. */
  shows: string;
  showsIn: (scene: number) => string;
  showsEmpty: string;
  voice: string;
  noVoice: string;
  /** Somebody else has the scene: words typed here are written once they let go. */
  held: (name: string) => string;
  /** The scene words were written for is no more: what they were, and to have them all. */
  gone: (words: string) => string;
  copy: string;
  /** Said as a card turns: which of its sides is up. */
  saidBack: (name: string) => string;
  saidFront: (name: string) => string;
  /** The same of all of them at once. */
  allScenes: string;
  /** The key, in the list of shortcuts. */
  key: string;
}

export const BACK_WORDS_EN: BackWords = {
  button: (name) => `Turn “${name}” over`,
  over: "Turn over to what is said",
  back: "Turn back to the drawing",
  overThis: "Turn this scene over",
  backThis: "Turn this scene back",
  overAll: "Turn all scenes over",
  backAll: "Turn all scenes back",
  card: (name) => `The back of ${name}`,
  empty: "What is said here?",
  shows: "What it shows",
  showsIn: (scene) => `What scene ${scene} shows`,
  showsEmpty: "What happens here? What is there to draw?",
  voice: "Voice recorded",
  noVoice: "No voice yet",
  held: (name) => `${name} has this scene. What you write waits until they let go.`,
  gone: (words) => `That scene was deleted before your words were on it: “${words}”`,
  copy: "Copy them",
  saidBack: (name) => `${name}: what is said`,
  saidFront: (name) => `${name}: the drawing`,
  allScenes: "All scenes",
  key: "Turn this scene over, or back",
};

export const BACK_WORDS_FR: BackWords = {
  button: (name) => `Retourner « ${name} »`,
  over: "Retourner : ce qui est dit",
  back: "Revenir au dessin",
  overThis: "Retourner cette scène",
  backThis: "Remettre cette scène côté dessin",
  overAll: "Retourner toutes les scènes",
  backAll: "Remettre toutes les scènes côté dessin",
  card: (name) => `Le dos de ${name}`,
  empty: "Que dit-on ici ?",
  shows: "Ce qu'on voit",
  showsIn: (scene) => `Ce qu'on voit dans la scène ${scene}`,
  showsEmpty: "Que se passe-t-il ici ? Que faut-il dessiner ?",
  voice: "Voix enregistrée",
  noVoice: "Pas encore de voix",
  held: (name) => `${name} tient cette scène. Vos mots attendent qu'elle soit libre.`,
  gone: (words) => `Cette scène a été supprimée avant d'avoir vos mots : « ${words} »`,
  copy: "Les copier",
  saidBack: (name) => `${name} : ce qui est dit`,
  saidFront: (name) => `${name} : le dessin`,
  allScenes: "Toutes les scènes",
  key: "Retourner cette scène, dans un sens ou dans l'autre",
};

export const BACK_WORDS: BackWords = wordsFor(BACK_WORDS_EN, BACK_WORDS_FR);
