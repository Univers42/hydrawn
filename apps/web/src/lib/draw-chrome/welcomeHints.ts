/**
 * When an empty board shows its welcome: the hand-written hints pointing at the tools,
 * the menu and help, and the few words in the middle (`WelcomeHints.svelte`).
 *
 * The oracle's rule, `App.tsx@1118751f:2511-2518`: not while loading, only with the
 * selection tool in hand, not in zen mode, and only while the scene has never held an
 * element — `getElementsIncludingDeleted()`, so something drawn and erased again does not
 * bring it back. Picking a tool hides it; going back to the selection tool on a board still
 * untouched shows it again.
 */
import type { DrawTool } from "@osionos/draw-engine/types";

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
