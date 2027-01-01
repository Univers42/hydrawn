/**
 * When an empty board shows its welcome, and every word of it (`WelcomeHints.svelte`): the
 * name and a line about it in the middle, the ways to start as rows under them, and a few
 * words under the menu, the tools and help.
 *
 * The oracle's rule, `App.tsx@1118751f:2511-2518`: not while loading, only with the
 * selection tool in hand, not in zen mode, and only while the scene has never held an
 * element — `getElementsIncludingDeleted()`, so something drawn and erased again does not
 * bring it back. Picking a tool hides it; going back to the selection tool on a board still
 * untouched shows it again.
 *
 * The words are this project's own, in English and in French, side by side. A mouse and a
 * finger are told different things, because they do different things: a finger has no wheel
 * and no key to hold, and two of them move the board where a mouse scrolls it
 * (`touchGesture.ts`).
 */
import type { DrawTool } from "@osionos/draw-engine/types";
import { wordsFor } from "./wordsFor.ts";

export interface WelcomeState {
  /** The engine is up and the board's scene is loaded. */
  ready: boolean;
  /** Something was drawn, here or by a peer, since the board opened. */
  touched: boolean;
  /** The board opened with nothing on it. */
  emptyScene: boolean;
  tool: DrawTool;
  zenMode: boolean;
  presenting: boolean;
}

export function welcomeVisible(state: WelcomeState): boolean {
  return (
    state.ready &&
    state.emptyScene &&
    !state.touched &&
    state.tool === "select" &&
    !state.zenMode &&
    !state.presenting
  );
}

export interface WelcomeWords {
  /** Under the name: what Hydrawn is, as `lib/ai/prompt.ts` and `llms.txt` put it. */
  what: string;
  /** Under the menu, under the tools and under help. */
  menu: string;
  tools: string;
  help: string;
  /** The rows. The first is the same under a mouse and under a finger. */
  draw: string;
  write: { mouse: string; touch: string };
  move: {
    /** Round the key that zooms, which is drawn as a key between the two. */
    mouse: { before: string; after: string };
    touch: string;
  };
  /** Only on a board that can be shared. */
  share: string;
}

export const WELCOME_WORDS_EN: WelcomeWords = {
  what: "A hand-drawn style whiteboard",
  menu: "Export, preferences, and more...",
  tools: "Pick a tool & start drawing!",
  help: "Shortcuts & help",
  draw: "Pick a tool, then drag on the board",
  write: {
    mouse: "Double-click anywhere to write",
    touch: "Double-tap anywhere to write",
  },
  move: {
    mouse: { before: "Scroll to move around, ", after: " + scroll to zoom" },
    touch: "Drag with two fingers to move, pinch to zoom",
  },
  share: "Share to draw together, live",
};

export const WELCOME_WORDS_FR: WelcomeWords = {
  what: "Un tableau blanc au style dessiné à la main",
  menu: "Export, préférences et plus...",
  tools: "Prenez un outil et dessinez !",
  help: "Raccourcis et aide",
  draw: "Prenez un outil, puis faites glisser sur le tableau",
  write: {
    mouse: "Double-cliquez n'importe où pour écrire",
    touch: "Touchez deux fois n'importe où pour écrire",
  },
  move: {
    mouse: { before: "Faites défiler pour vous déplacer, ", after: " + défilement pour zoomer" },
    touch: "Glissez à deux doigts pour bouger, pincez pour zoomer",
  },
  share: "Partagez pour dessiner ensemble, en direct",
};

export const WELCOME_WORDS: WelcomeWords = wordsFor(WELCOME_WORDS_EN, WELCOME_WORDS_FR);
