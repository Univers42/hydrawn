/**
 * What the line over the Animate choices says (`PreviewLine.svelte`), in English and in
 * French, side by side: what to do to see a choice, what is being tried, what was kept.
 *
 * `PreviewWords` is the shape; a language that lacks a word does not compile. Components
 * read `PREVIEW_WORDS`, which is the English until there is a switch.
 *
 * In English a choice is called what its button says (`inspector.ts`), so the line and
 * the button are one word. `CHOICE_FR` is the French of those buttons.
 */
import type { EnterKind, EnterSpeed, MotionAmount, MotionKind } from "@osionos/draw-engine/types";
import { DRAW_ORDER_FR, ENTER_FROM_FR } from "./inspector.ts";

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

export const PREVIEW_WORDS: PreviewWords = PREVIEW_WORDS_EN;

const ENTER_FR: Record<EnterKind, string> = {
  draw: "Se dessine",
  fade: "En fondu",
  pop: "Surgit",
  none: "Déjà là",
  build: "Monte",
  drop: "Tombe",
  slide: "Glisse",
  grow: "Grandit",
  scratch: "Se gribouille",
  cut: "D'un coup",
  pieces: "Petit à petit",
  wipe: "Se dévoile",
};

const MOVE_FR: Record<MotionKind | "still", string> = {
  still: "Immobile",
  sway: "Se balance",
  bob: "Flotte",
  drift: "Dérive",
  wave: "Ondule",
  swing: "Oscille",
  flap: "Bat des ailes",
  dance: "Danse",
  spin: "Tourne",
  pulse: "Palpite",
  boil: "Tremble",
  talk: "Parle",
  blink: "Cligne",
};

const SPEED_FR: Record<EnterSpeed, string> = { slow: "Lent", normal: "Normal", fast: "Rapide" };

const AMOUNT_FR: Record<MotionAmount, string> = { small: "Peu", normal: "Normal", big: "Beaucoup" };

/** The ready-made ones, by their `id` (`animatePresets.ts`). */
const PRESET_FR: Record<string, string> = {
  wave: "Fait coucou",
  nod: "Hoche la tête",
  step: "Fait un pas",
  "step-other": "Fait un pas, autre jambe",
  walk: "Marche",
  "walk-other": "Marche, autre jambe",
  sway: "Se balance",
  breathe: "Respire",
  wag: "Remue",
  talk: "Parle",
  blink: "Cligne",
  "appear-later": "Apparaît plus tard",
  still: "Immobile",
};

/** The French of each choice the line can name, row by row. */
export const CHOICE_FR = {
  enter: ENTER_FR,
  from: ENTER_FROM_FR,
  order: DRAW_ORDER_FR,
  speed: SPEED_FR,
  move: MOVE_FR,
  pace: SPEED_FR,
  amount: AMOUNT_FR,
  preset: PRESET_FR,
} as const;
