/**
 * Every word of the timeline (`DrawBand.svelte`), its button and its keys, in English and
 * in French, side by side.
 *
 * Components read `BAND_WORDS`, which is the English until there is a switch.
 */
import { bandClock } from "./band.ts";
import { wordsFor } from "./wordsFor.ts";

export interface BandWords {
  /** The band's own name, and its heading. */
  title: string;
  open: string;
  close: string;
  /** The key that does either, in the shortcuts dialog and the palette. */
  shortcut: string;
  empty: string;
  newVideo: string;
  zoomOut: string;
  zoomIn: string;
  fit: string;
  /** A moment of the film: "0:07.4". */
  clock: (ms: number) => string;
  time: (at: string, total: string) => string;
  mark: string;
  /** What the mark says to a screen reader. */
  markAt: (at: string, scene: number, name: string) => string;
  block: (scene: number, name: string, length: string, voiced: boolean) => string;
  /** While an end is dragged. The engine may answer another length. */
  asked: (length: string) => string;
  /** What came of a length asked for. Short, all of these: a narrow tablet has room for some
   *  forty letters. */
  lasts: (scene: number, length: string) => string;
  /** The engine kept the scene longer than was asked: for its drawing… */
  keptDrawing: (length: string) => string;
  /** … or for something in it that is still moving… */
  keptMoving: (length: string) => string;
  /** … or for the pen seen drawing it, by itself or in a hand. */
  keptPen: (length: string) => string;
  /** What a press on a seam has just made of it. */
  nowGlides: (scene: number) => string;
  nowCuts: (scene: number) => string;
  /** The button on a seam, by what the camera does there now. */
  glides: (scene: number) => string;
  cuts: (scene: number) => string;
  moved: (scene: number, scenes: number) => string;
  keyMove: string;
  keyLength: string;
}

export const BAND_WORDS_EN: BandWords = {
  title: "Timeline",
  open: "Show the timeline",
  close: "Close the timeline",
  shortcut: "Show or hide the timeline",
  empty: "No scenes yet. Each frame you draw (F) becomes a scene.",
  newVideo: "New presentation…",
  zoomOut: "Zoom out on the timeline",
  zoomIn: "Zoom in on the timeline",
  fit: "Show the whole film",
  clock: bandClock,
  time: (at, total) => `${at} / ${total}`,
  mark: "Moment shown",
  markAt: (at, scene, name) => `${at}, scene ${scene}: ${name}`,
  block: (scene, name, length, voiced) =>
    `Scene ${scene}: ${name}, ${length}${voiced ? ", with a voice" : ""}`,
  asked: (length) => `Asks for ${length}`,
  lasts: (scene, length) => `Scene ${scene} now lasts ${length}`,
  keptDrawing: (length) => `Kept at ${length}: it takes that to draw.`,
  keptMoving: (length) => `Kept at ${length}: something still moves.`,
  keptPen: (length) => `Kept at ${length}: the pen is still leaving.`,
  nowGlides: (scene) => `The camera now glides after scene ${scene}`,
  nowCuts: (scene) => `It now cuts after scene ${scene}`,
  glides: (scene) => `After scene ${scene} the camera glides. Press to cut.`,
  cuts: (scene) => `After scene ${scene} it cuts. Press to glide.`,
  moved: (scene, scenes) => `Now scene ${scene} of ${scenes}`,
  keyMove: "Move the scene (in the timeline)",
  keyLength: "Scene shorter or longer (in the timeline)",
};

export const BAND_WORDS_FR: BandWords = {
  title: "Montage",
  open: "Afficher le montage",
  close: "Fermer le montage",
  shortcut: "Afficher ou masquer le montage",
  empty: "Pas encore de scène. Chaque cadre dessiné (F) devient une scène.",
  newVideo: "Nouvelle présentation…",
  zoomOut: "Zoom arrière sur le montage",
  zoomIn: "Zoom avant sur le montage",
  fit: "Voir tout le film",
  clock: (ms) => bandClock(ms).replace(".", ","),
  time: (at, total) => `${at} / ${total}`,
  mark: "Moment affiché",
  markAt: (at, scene, name) => `${at}, scène ${scene} : ${name}`,
  block: (scene, name, length, voiced) =>
    `Scène ${scene} : ${name}, ${length}${voiced ? ", avec une voix" : ""}`,
  asked: (length) => `Demande ${length}`,
  lasts: (scene, length) => `La scène ${scene} dure maintenant ${length}`,
  keptDrawing: (length) => `Reste à ${length} : le temps du dessin.`,
  keptMoving: (length) => `Reste à ${length} : ça bouge encore.`,
  keptPen: (length) => `Reste à ${length} : le feutre s'en va.`,
  nowGlides: (scene) => `La caméra glisse après la scène ${scene}`,
  nowCuts: (scene) => `Coupe après la scène ${scene}`,
  glides: (scene) => `Après la scène ${scene}, la caméra glisse. Appuyer pour couper.`,
  cuts: (scene) => `Après la scène ${scene}, coupe. Appuyer pour glisser.`,
  moved: (scene, scenes) => `Maintenant scène ${scene} sur ${scenes}`,
  keyMove: "Déplacer la scène (dans le montage)",
  keyLength: "Scène plus courte ou plus longue (dans le montage)",
};

export const BAND_WORDS: BandWords = wordsFor(BAND_WORDS_EN, BAND_WORDS_FR);
