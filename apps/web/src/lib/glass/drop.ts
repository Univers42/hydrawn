/**
 * Where the tool in hand is in its bar, for the drop of glass that lies under it
 * (`draw-chrome/GlassDrop.svelte`).
 *
 * A bar marks its tools with `data-tool` and the one in hand with `.active`; the drop is a
 * child of the bar, laid over that button's own box.
 */
export interface DropBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What a bar has to tell for its drop to be placed: its own box, its border, its tools. */
export interface DropBar {
  getBoundingClientRect(): { left: number; top: number };
  clientLeft: number;
  clientTop: number;
  querySelector(selector: string): { getBoundingClientRect(): DropBox } | null;
}

/** The box of the tool in hand, from the bar's padding edge; `null` when none is in hand. */
export function heldBox(bar: DropBar): DropBox | null {
  const held = bar.querySelector(".active[data-tool]");
  if (!held) return null;
  const from = bar.getBoundingClientRect();
  const box = held.getBoundingClientRect();
  return {
    left: box.left - from.left - bar.clientLeft,
    top: box.top - from.top - bar.clientTop,
    width: box.width,
    height: box.height,
  };
}

/** One number that is another whenever the drop is somewhere else (`LiquidShape.at`). */
export function dropAt(box: DropBox): number {
  return box.left * 4096 + box.top;
}
