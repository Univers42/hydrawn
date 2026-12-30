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
  /** The engine kept the scene longer than was asked. */
  floor: (length: string) => string;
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
  newVideo: "New video…",
  zoomOut: "Show more of the film",
  zoomIn: "Show less, larger",
  fit: "Show the whole film",
  clock: bandClock,
  time: (at, total) => `${at} / ${total}`,
  mark: "Moment shown",
  markAt: (at, scene, name) => `${at}, scene ${scene}: ${name}`,
  block: (scene, name, length, voiced) =>
    `Scene ${scene}: ${name}, ${length}${voiced ? ", with a voice" : ""}`,
  asked: (length) => `Asks for ${length}`,
  floor: (length) => `This scene cannot be shorter than what is drawn in it: ${length}.`,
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
  newVideo: "Nouvelle vidéo…",
  zoomOut: "Voir plus du film",
  zoomIn: "Voir moins, en plus grand",
  fit: "Voir tout le film",
  clock: (ms) => bandClock(ms).replace(".", ","),
  time: (at, total) => `${at} / ${total}`,
  mark: "Moment affiché",
  markAt: (at, scene, name) => `${at}, scène ${scene} : ${name}`,
  block: (scene, name, length, voiced) =>
    `Scène ${scene} : ${name}, ${length}${voiced ? ", avec une voix" : ""}`,
  asked: (length) => `Demande ${length}`,
  floor: (length) => `Cette scène ne peut pas être plus courte que ce qui s'y dessine : ${length}.`,
  glides: (scene) => `Après la scène ${scene}, la caméra glisse. Appuyer pour couper.`,
  cuts: (scene) => `Après la scène ${scene}, coupe. Appuyer pour glisser.`,
  moved: (scene, scenes) => `Maintenant scène ${scene} sur ${scenes}`,
  keyMove: "Déplacer la scène (dans le montage)",
  keyLength: "Scène plus courte ou plus longue (dans le montage)",
};

export const BAND_WORDS: BandWords = wordsFor(BAND_WORDS_EN, BAND_WORDS_FR);
