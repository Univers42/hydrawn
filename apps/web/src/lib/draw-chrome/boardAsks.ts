/**
 * What a row of the panel asks of whoever holds the board, where the row is too deep to be
 * handed it: the same rows are in the desktop's panel, a tablet's popover and a phone's
 * sheet, and each would pass it through three components that do nothing with it.
 *
 * A Svelte context, as the ink a colour is shown in is (`ink.ts`). `DrawSurface.svelte`
 * sets it; a row with no board round it finds nothing and offers nothing.
 */
import type { ColorKind } from "./colors.ts";

export const BOARD_ASKS = Symbol("board asks");

export interface BoardAsks {
  /** The next press on the board picks a colour off it, for the line or for the fill. */
  pickColour: (kind: ColorKind) => void;
  /** Opens the file picker for a picture to trace over, in `frameId` or where she draws. */
  traceOver: (frameId: string | null) => void;
  /** What she draws next begins a piece of the scene, after a pause or not, and says so. */
  nextPiece: (afterPause: boolean) => void;
  /** Has the scene bring its pieces in one a step, and says so. */
  playInSteps: (frameId: string) => void;
  /** Lets go of the picture `id` as a tracing picture: an ordinary one, in hand. */
  untrace: (id: string) => void;
}
