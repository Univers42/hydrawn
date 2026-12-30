/**
 * The pieces of a scene (`docs/reference/pieces.md`): she draws, says "next piece", and the
 * scene comes in the order she drew it. The engine numbers them, keeps them and plays them;
 * here are the words, English and French side by side so the translation layer can take them
 * all at once, and what a typed pause reads as. Components read `PIECE_WORDS`, which is the
 * English until there is a switch.
 */
import { MAX_WAIT_MS, type NoPiece, type PieceBegun } from "@osionos/draw-engine/types";

export interface PieceWords {
  /** The row. */
  title: string;
  next: string;
  nextAfterPause: string;
  /** The hint, in the parts the three places show of it. */
  which: (piece: number) => string;
  joins: string;
  keys: string;
  /** The pause's row, and the names of its slider and of its typed field. */
  pause: (seconds: number) => string;
  pauseName: string;
  pauseTyped: string;
  /** Said on a press. */
  begun: (piece: number) => string;
  begunAfterPause: (piece: number) => string;
  first: string;
  /** Of a scene that was animated already: each thing is a piece, in the order they came. */
  kept: string;
  /** Said, and shown in place of `joins`, when what she drew last lies in no scene. */
  outside: string;
  noScene: string;
  atOnce: string;
  /** The notice's one button, and what is said once it is pressed. */
  inSteps: string;
  nowInSteps: string;
  forget: string;
  /** What the two keys are for, in the shortcuts dialog. */
  shortcuts: { next: string; nextAfterPause: string };
}

export const PIECE_WORDS_EN: PieceWords = {
  title: "Piece",
  next: "Next piece",
  nextAfterPause: "Next, after a pause",
  which: (piece) => `Piece ${piece} of this scene.`,
  joins: "What you draw joins it.",
  keys: "Enter works with a drawing tool in hand and nothing selected; the buttons always work.",
  pause: (seconds) => `Pause before it — ${seconds} s`,
  pauseName: "Pause before this piece",
  pauseTyped: "Pause before this piece, in seconds",
  begun: (piece) => `Piece ${piece}`,
  begunAfterPause: (piece) => `Piece ${piece}, after a pause`,
  first: "Everything drawn so far is piece 1, and comes in together. Undo to take that back.",
  kept: "What was here keeps its order and the way it comes in.",
  outside: "What you just drew is outside the scene: it is in no piece, and not in the video.",
  noScene: "Draw in a scene first. The Frame tool makes one.",
  atOnce: "Everything in this scene is there at once: it has no pieces.",
  inSteps: "Play this scene in steps",
  nowInSteps: "This scene now plays one piece at each step. Select the scene to change its rhythm.",
  forget: "Forget the pieces of this scene",
  shortcuts: {
    next: "Next piece of the scene (drawing tool in hand, nothing selected)",
    nextAfterPause: "Next piece, after a pause",
  },
};

export const PIECE_WORDS_FR: PieceWords = {
  title: "Morceau",
  next: "Morceau suivant",
  nextAfterPause: "Suivant, après une pause",
  which: (piece) => `Morceau ${piece} de cette scène.`,
  joins: "Ce que vous dessinez s’y ajoute.",
  keys: "Entrée fonctionne avec un outil de dessin en main et rien de sélectionné ; les boutons fonctionnent toujours.",
  pause: (seconds) => `Pause avant — ${String(seconds).replace(".", ",")} s`,
  pauseName: "Pause avant ce morceau",
  pauseTyped: "Pause avant ce morceau, en secondes",
  begun: (piece) => `Morceau ${piece}`,
  begunAfterPause: (piece) => `Morceau ${piece}, après une pause`,
  first:
    "Tout ce qui est déjà dessiné forme le morceau 1, et arrive ensemble. Annulez pour revenir en arrière.",
  kept: "Ce qui était là garde son ordre et sa façon d’arriver.",
  outside:
    "Ce que vous venez de dessiner est hors de la scène : ce n’est dans aucun morceau, ni dans la vidéo.",
  noScene: "Dessinez d’abord dans une scène. L’outil Cadre en crée une.",
  atOnce: "Tout ce que contient cette scène est là d’un coup : elle n’a pas de morceaux.",
  inSteps: "Jouer cette scène pas à pas",
  nowInSteps:
    "Cette scène se joue maintenant un morceau à chaque pas. Sélectionnez la scène pour changer son rythme.",
  forget: "Oublier les morceaux de cette scène",
  shortcuts: {
    next: "Morceau suivant de la scène (outil de dessin en main, rien de sélectionné)",
    nextAfterPause: "Morceau suivant, après une pause",
  },
};

export const PIECE_WORDS: PieceWords = PIECE_WORDS_EN;

/**
 * What a press of Next piece says, and the scene it offers to play in steps: a scene just
 * cut in pieces, or begun with one, whose rhythm is still smooth. Not one she had animated,
 * whose things say how they come: the panel's own button is there for it. Every press says
 * something — it draws nothing on the board, and the panel may be shut.
 */
export function pieceSays(
  begun: PieceBegun | NoPiece,
  words: PieceWords = PIECE_WORDS,
): { text: string; offer: string | null } {
  if ("none" in begun) {
    return { text: begun.none === "at-once" ? words.atOnce : words.noScene, offer: null };
  }
  const { piece, wait } = begun;
  const number = wait === null ? words.begun(piece) : words.begunAfterPause(piece);
  let text = number;
  if (begun.kept) text = `${words.kept} ${number}.`;
  else if (begun.first) text = wait === null ? words.first : `${words.first} ${number}`;
  const offered = (begun.first || piece === 1) && !begun.kept && !begun.steps;
  return { text, offer: offered ? begun.scene : null };
}

/** The pause's slider, in seconds: what a pause mostly is. A longer one is typed. */
export const PAUSE_SLIDER = { min: 0, max: 5, step: 0.1 } as const;
const PAUSE_TYPED = { min: 0, max: MAX_WAIT_MS / 1000 } as const;

/** A pause as seconds, to be shown. */
export const pauseSeconds = (ms: number | null): number => (ms ?? 0) / 1000;

/** What was typed or dragged as a pause, in milliseconds; null when it is not a time. */
export function readPause(typed: string): number | null {
  const seconds = Number(typed.replace(",", "."));
  if (typed.trim() === "" || !Number.isFinite(seconds)) return null;
  return Math.round(Math.min(Math.max(seconds, PAUSE_TYPED.min), PAUSE_TYPED.max) * 1000);
}
