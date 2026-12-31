/**
 * What the presentation's bar says about playing, in English and in French, side by side.
 * The keys it names are `presentation.ts` › `presentKeyAction`'s, while a film is on.
 */
import { wordsFor } from "./wordsFor.ts";

export interface PresentWords {
  /** The button's name, whatever a key does: what a screen reader says of it. */
  pause: string;
  play: string;
  /** Its tips: while it plays, while it waits, and with nothing playing. */
  pauseTip: string;
  playOnTip: string;
  startTip: string;
}

export const PRESENT_WORDS_EN: PresentWords = {
  pause: "Pause the video",
  play: "Play the video",
  pauseTip: "Pause: Space",
  playOnTip: "Play: Space",
  startTip: "Play: each scene drawn in, then the next",
};

export const PRESENT_WORDS_FR: PresentWords = {
  pause: "Mettre la vidéo en pause",
  play: "Lire la vidéo",
  pauseTip: "Pause : Espace",
  playOnTip: "Lire : Espace",
  startTip: "Lire : chaque scène se dessine, puis la suivante",
};

export const PRESENT_WORDS: PresentWords = wordsFor(PRESENT_WORDS_EN, PRESENT_WORDS_FR);
