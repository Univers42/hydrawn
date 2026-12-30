/**
 * Every word of the tracing picture (`docs/reference/tracing.md`): a picture she draws
 * over, faint, and in nothing the board makes. English and French side by side, so the
 * translation layer can take them all at once. A language that lacks a word does not
 * compile. Components read `TRACE_WORDS`, which is the English until there is a switch.
 */
export interface TraceWords {
  /** The Scene rows' button, the main menu's row and the palette's. */
  choose: string;
  /** The rows' title, and the first-level button of a tablet and a phone. */
  title: string;
  /** The board tab's row: how many there are. */
  all: (count: number) => string;
  strength: (percent: number) => string;
  /** The slider's name, without its number: a screen reader says the value itself. */
  strengthName: string;
  adjust: string;
  remove: string;
  removeAll: string;
  /** The way back from tracing, and what is said once it is taken. */
  ordinary: string;
  ordinaryNow: string;
  show: string;
  hide: string;
  hint: string;
  /** The canvas menu's row on one selected picture. */
  thisPicture: string;
  /** Its rows on a tracing picture, where "Remove" alone would not say what. */
  adjustThis: string;
  removeThis: string;
  /** Said once it has landed: she may never have seen the hint. */
  landed: string;
  /** The bar while it is moved or resized, and its button. */
  adjusting: string;
  done: string;
  /** Why it is not on the board, though Show is chosen. */
  hushed: string;
  /** What Show and Hide are for, in the shortcuts dialog. */
  shortcut: string;
}

export const TRACE_WORDS_EN: TraceWords = {
  choose: "Trace over a picture…",
  title: "Tracing picture",
  all: (count) => `Tracing pictures (${count})`,
  strength: (percent) => `Strength — ${percent} %`,
  strengthName: "Strength of the tracing picture",
  adjust: "Move or resize",
  remove: "Remove",
  removeAll: "Remove all",
  ordinary: "Make it an ordinary picture",
  ordinaryNow: "It is an ordinary picture now. It is in the video, and in a picture you export.",
  show: "Show",
  hide: "Hide",
  hint: "Only for drawing over. It is never in the video, in a picture you export, or in a play. It stays in this drawing: people you share the drawing with can see it.",
  thisPicture: "Trace over this picture",
  adjustThis: "Move or resize the tracing picture",
  removeThis: "Remove the tracing picture",
  landed: "Draw over it. It is never in the video, nor in a picture you export.",
  adjusting: "Drag the picture, or its corners.",
  done: "Done",
  hushed: "Off the board during a presentation or a recording.",
  shortcut: "Show or hide the tracing pictures",
};

export const TRACE_WORDS_FR: TraceWords = {
  choose: "Décalquer une image…",
  title: "Image à décalquer",
  all: (count) => `Images à décalquer (${count})`,
  strength: (percent) => `Intensité — ${percent} %`,
  strengthName: "Intensité de l’image à décalquer",
  adjust: "Déplacer ou redimensionner",
  remove: "Retirer",
  removeAll: "Tout retirer",
  ordinary: "En faire une image ordinaire",
  ordinaryNow:
    "C’est maintenant une image ordinaire. Elle est dans la vidéo et dans une image exportée.",
  show: "Afficher",
  hide: "Masquer",
  hint: "Elle ne sert qu’à dessiner par-dessus. Elle n’est jamais dans la vidéo, dans une image exportée ni à la lecture. Elle reste dans ce dessin : les personnes avec qui vous le partagez peuvent la voir.",
  thisPicture: "Décalquer cette image",
  adjustThis: "Déplacer ou redimensionner l’image à décalquer",
  removeThis: "Retirer l’image à décalquer",
  landed: "Dessinez par-dessus. Elle n’est jamais dans la vidéo ni dans une image exportée.",
  adjusting: "Faites glisser l’image, ou ses coins.",
  done: "Terminé",
  hushed: "Hors du tableau pendant une présentation ou un enregistrement.",
  shortcut: "Afficher ou masquer les images à décalquer",
};

export const TRACE_WORDS: TraceWords = TRACE_WORDS_EN;
