/**
 * How far the chrome floating over the canvas reaches in from each side — Excalidraw's
 * `getOffsets` measurement (`packages/excalidraw/components/App.viewport.ts@1118751f:502-560`),
 * without its 24px padding, which the engine adds. A flowchart reveal brings what it shows
 * into the room left over, so a new node never counts as "on screen" under the toolbar.
 *
 * A surface opts in with `data-viewport-ui`, as the oracle's do: `top` covers down to its
 * bottom edge, `bottom` up to its top edge, and `side` in from whichever side its centre
 * is nearer. Ours: `corner` is a bar in a corner at the bottom, which the oracle's rule does
 * not count, and which is counted only for who asks.
 */

export interface ViewportOffsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Rect {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
}

export interface ViewportSurface {
  dock: string | undefined;
  rect: Rect;
}

/** The offsets `surfaces` leave on `canvas`, all in client coordinates. */
export function viewportOffsets(
  canvas: Rect & { height: number },
  surfaces: Iterable<ViewportSurface>,
): ViewportOffsets {
  const offsets = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const { dock, rect } of surfaces) {
    const top = rect.top - canvas.top;
    const right = rect.right - canvas.left;
    const bottom = rect.bottom - canvas.top;
    const left = rect.left - canvas.left;
    if (dock === "top") {
      offsets.top = Math.max(offsets.top, bottom);
    } else if (dock === "bottom") {
      offsets.bottom = Math.max(offsets.bottom, canvas.height - top);
    } else if (dock === "side") {
      if (left + rect.width / 2 < canvas.width / 2) offsets.left = Math.max(offsets.left, right);
      else offsets.right = Math.max(offsets.right, canvas.width - left);
    }
  }
  return offsets;
}

/** The part of `canvas` that `node` is over, in the canvas's own pixels. */
export function coveredBy(node: Element, canvas: Element): ViewportOffsets {
  const [over, under] = [node.getBoundingClientRect(), canvas.getBoundingClientRect()];
  return {
    left: over.left - under.left,
    top: over.top - under.top,
    right: over.right - under.left,
    bottom: over.bottom - under.top,
  };
}

/**
 * Measures every `[data-viewport-ui]` surface under `root` against `canvas`'s box. With
 * `corners`, the bar in a corner counts as one along the whole bottom.
 */
export function measureViewportOffsets(
  root: ParentNode,
  canvas: Element,
  corners = false,
): ViewportOffsets {
  const surfaces = Array.from(root.querySelectorAll<HTMLElement>("[data-viewport-ui]"), (node) => {
    const dock = node.dataset.viewportUi;
    return {
      dock: corners && dock === "corner" ? "bottom" : dock,
      rect: node.getBoundingClientRect(),
    };
  });
  return viewportOffsets(canvas.getBoundingClientRect(), surfaces);
}

/**
 * Where a phone's sheet leaves room: over it, and beside it on a phone held on its side,
 * where nothing worth looking at fits between the header and the sheet.
 */
export function sheetDock(width: number, height: number): "bottom" | "side" {
  return width > height ? "side" : "bottom";
}
