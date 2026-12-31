import type { ThemeMode } from "../draw-chrome/theme.ts";
import type { Template } from "./index.ts";

/** The open board, as far as a template's ink is concerned. */
export interface Sheet {
  mode: ThemeMode;
  /** The canvas colour she chose, or null for the theme's. Those to choose from are all light. */
  paper: string | null;
  /** One ink for both themes, drawn light on dark (`docs/reference/theme.md`). */
  oneInk: boolean;
}

/**
 * Whether some of a template is black on a dark sheet, so that she is told and offered the light
 * theme. A notice and not a cure: the cure is `oneInk`, which is every drawing's.
 */
export function hardToRead(
  template: Pick<Template, "ownGround">,
  { mode, paper, oneInk }: Sheet,
): boolean {
  return mode === "dark" && paper === null && !oneInk && template.ownGround !== true;
}
