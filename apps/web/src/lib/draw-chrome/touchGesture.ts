/**
 * Two fingers on the canvas: pinch-zoom, two-finger pan, and the long-press menu.
 *
 * Port of the oracle's gesture state machine (`App.tsx@1118751f:9100-9212`): the
 * active touches live in a map; the second finger's arrival captures the centre and
 * the starting finger distance; every later move re-pan with the centre's travel —
 * times two, the oracle's two-thumb multiplier (`:9160-9212`) — and re-zoom with the
 * distance ratio. Both hooks only fire on a change: a pure pinch sends no pan, a pure
 * drag sends no zoom, and the two of them travel in one paired move.
 *
 * `zoomAt`'s factor multiplies the scale the engine holds *right now*
 * (`camera.ts@1118751f` — `target.scale / after.scale` at the WASM boundary), so the
 * ratio is measured against where the last paired move left the fingers, not the
 * gesture's start: each move is one engine-sized step.
 *
 * The oracle's second-finger rule throws away whatever the first finger was drawing
 * (freedraw discard, `App.tsx@1118751f:8618-8630`); the front end can't see strokes,
 * so it surrogate-reports the arrival through `cancelGesture` and the engine decides
 * what to discard — everything it was holding, where the oracle keeps ten-point
 * strokes. See the report's concerns for the narrowed semantics.
 *
 * **Nor is the press the first finger made a click.** The oracle ends it as a release: the
 * second press runs the first one's pointer-up (`App.tsx@1118751f:8574`, the handler kept at
 * `:9014-9016`, replayed with the pointer-down event, `:11420-11424`) and is itself refused
 * (`:8771-8774`), so a shape the first finger landed on stays selected (taken at its press,
 * `:9646-9775`) and what was selected before it is let go of (at the same press,
 * `:9580-9589`). Here two fingers are the camera's and nothing else's: the board is read as
 * the first finger lands (`beforePress`), which is before the board has heard of that press
 * — the caller listens on the capture phase — and `cancelGesture` is handed it to put back.
 *
 * A single finger that loiters past the long-press opens the context menu where it
 * rests (`maybeOpenContextMenuAfterPointerDownOnTouchDevices`, `:9093-9110`): a
 * synthetic menu event the board routes through its own menu path. Travel past a
 * finger's slop, a second finger, or a lift cancel the press. **Only with a tool that
 * selects** (`mayOpenMenu`): with any other the finger may rest and then draw, as in the
 * oracle, whose menu refuses a touch then (`:13264-13273`).
 *
 * While the gesture lives — two fingers down, counting down fingers, or a fired menu
 * — every touch event is swallowed (`swallow === true`), so the board draws nothing
 * under the fingers; the caller drops them before the engine's own pointer handling
 * sees a thing. Mouse pointers are none of its business and pass untouched.
 */

export type TouchHooks<Before> = {
  /** Zoom the engine's camera: focal point in screen pixels, a multiplicative factor. */
  zoomAt: (screenX: number, screenY: number, factor: number) => void;
  /** Pan the engine's camera, in screen pixels. */
  panBy: (dx: number, dy: number) => void;
  /**
   * What a second finger is to find again. Asked once a gesture, as its first finger lands
   * and before the board has heard of that press: it is on every touch, so it is to be cheap.
   */
  beforePress: () => Before;
  /**
   * The engine drops whatever it was holding from the swallowed first finger, and the board
   * is put back to `before`, which is what `beforePress` answered as that finger landed.
   */
  cancelGesture: (before: Before) => void;
  /** Open the canvas menu at a screen position, in the board's own path. */
  openContextMenu: (screenX: number, screenY: number) => void;
  /** Whether a finger at rest may open a menu: with a tool that draws, it is about to. */
  mayOpenMenu: () => boolean;
};

/**
 * Whether a `contextmenu` the platform sent came of a finger or a pen that rested, and not
 * of a button: Android sends one of its own for a long press, whatever this module does. A
 * pen's side button is a button (`App.tsx@1118751f:13264-13273`).
 */
export function isRestingPress(event: MouseEvent): boolean {
  const { pointerType } = event as Partial<PointerEvent>;
  return pointerType === "touch" || (pointerType === "pen" && event.button !== 2);
}

/** A touch pointer, addressed as the events address them. */
type TouchPointerLike = {
  pointerId: number;
  x: number;
  y: number;
  pointerType: string;
};

const LONG_PRESS_MS = 500;
/** A loitering finger means a press; a moving one means a drawing stroke. */
const SLOP_PX = 10;
/** The oracle's multiplier on the centre's travel: two thumbs scroll half a screen. */
const PAN_GAIN = 2;

type TrackedPointer = {
  x: number;
  y: number;
  /** Reported since the last paired zoom/pan flush. */
  moved: boolean;
};

export function createTouchController<Before>(hooks: TouchHooks<Before>) {
  const pointers = new Map<number, TrackedPointer>();
  /** The board as the first finger found it, while that finger may yet be one of two. */
  let found: { before: Before } | null = null;
  /** Two fingers down (counting down), or a long-press: everything touch is swallowed. */
  let engaged = false;
  /** The press fired and traded its pointer-up for the menu. */
  let menuFired = false;
  /** The click the lift of that press produced, waiting to be claimed. */
  let clickToClaim = false;
  let lastDistance = 0;
  let lastCentre = { x: 0, y: 0 };
  let pressAnchor = { x: 0, y: 0 };
  let pressTimer: ReturnType<typeof setTimeout> | null = null;

  function clearPressTimer(): void {
    if (pressTimer !== null) {
      clearTimeout(pressTimer);
      pressTimer = null;
    }
  }

  function resetGesture(): void {
    found = null;
    engaged = false;
    menuFired = false;
    lastDistance = 0;
    pressAnchor = { x: 0, y: 0 };
  }

  function flushPinch(): void {
    const [first, second] = [...pointers.values()].slice(0, 2);
    if (!first || !second || !(first.moved && second.moved)) return;
    first.moved = false;
    second.moved = false;

    const centre = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const dx = (centre.x - lastCentre.x) * PAN_GAIN;
    const dy = (centre.y - lastCentre.y) * PAN_GAIN;
    if (dx !== 0 || dy !== 0) hooks.panBy(dx, dy);

    const distance = Math.hypot(second.x - first.x, second.y - first.y);
    const factor = lastDistance <= 0 ? 1 : distance / lastDistance;
    if (factor !== 1) hooks.zoomAt(centre.x, centre.y, factor);

    lastCentre = centre;
    lastDistance = distance;
  }

  function engageGesture(): void {
    const [first, second] = [...pointers.values()].slice(0, 2);
    if (first && second) {
      lastCentre = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      lastDistance = Math.hypot(second.x - first.x, second.y - first.y);
      first.moved = false;
      second.moved = false;
    }
    engaged = true;
  }

  function isTouch(event: TouchPointerLike): boolean {
    return event.pointerType === "touch";
  }

  const swallow = (swallowed: boolean) => ({ swallow: swallowed });

  return {
    down(event: TouchPointerLike) {
      if (!isTouch(event)) return swallow(false);
      if (engaged) {
        pointers.set(event.pointerId, { x: event.x, y: event.y, moved: false });
        return swallow(true);
      }
      if (pointers.size === 0) {
        // Now, and not when the second finger lands: by then the board's own press has
        // taken what is under this finger, or let go of everything on the open board.
        found = { before: hooks.beforePress() };
        pointers.set(event.pointerId, { x: event.x, y: event.y, moved: false });
        pressAnchor = { x: event.x, y: event.y };
        pressTimer = setTimeout(() => {
          pressTimer = null;
          if (!hooks.mayOpenMenu()) return;
          menuFired = true;
          engaged = true;
          clickToClaim = true;
          hooks.openContextMenu(event.x, event.y);
        }, LONG_PRESS_MS);
        return swallow(false);
      }
      // A second finger instead of a menu: the first finger's stroke is no longer
      // wanted — the engine decides what its own pointer was holding — and its press
      // was no click: the board goes back to what that finger found.
      clearPressTimer();
      if (pointers.size === 1 && found !== null) hooks.cancelGesture(found.before);
      pointers.set(event.pointerId, { x: event.x, y: event.y, moved: false });
      engageGesture();
      return swallow(true);
    },

    move(event: TouchPointerLike) {
      if (!isTouch(event)) return swallow(false);
      if (engaged) {
        const tracked = pointers.get(event.pointerId);
        if (tracked && pointers.size >= 2) {
          tracked.x = event.x;
          tracked.y = event.y;
          tracked.moved = true;
          flushPinch();
        }
        return swallow(true);
      }
      // Not engaged: a single finger is the board's to handle. Only the loitering
      // press cares — travel past the slop means a moving finger, not a resting one.
      if (
        pressTimer !== null &&
        Math.hypot(event.x - pressAnchor.x, event.y - pressAnchor.y) > SLOP_PX
      ) {
        clearPressTimer();
      }
      return swallow(false);
    },

    up(event: TouchPointerLike) {
      if (!isTouch(event)) return swallow(false);
      if (!pointers.has(event.pointerId)) return swallow(false);
      clearPressTimer();
      pointers.delete(event.pointerId);
      // Every finger's lift is swallowed while the gesture lives, except the last
      // one: the board saw that first pointerdown, so it gets the matching pointerup
      // — inert because the engine's stroke was cancelled underneath it — and the
      // next plain touch is a plain touch again.
      const swallowed = pointers.size > 0 || menuFired;
      if (pointers.size === 0) resetGesture();
      return swallow(swallowed);
    },

    /**
     * Whether the click that follows this gesture belongs to it.
     *
     * A finger that opened a menu is still down when the menu appears, and the menu is
     * under it: the lift produces a click, and that click lands on the menu's own
     * backdrop — which would close the menu the long press had just opened. The
     * browser's compatibility click cannot be prevented (the press was not, and the
     * engine needs it), so the caller swallows it here instead.
     *
     * Claimed once: the click after that is the person's. And no later than the next
     * press (`pressed`): not every lift makes a click, and the claim nobody had used then
     * took the tap that was to shut the menu.
     */
    consumeClick() {
      if (!clickToClaim) return false;
      clickToClaim = false;
      return true;
    },

    /** Something was pressed, on the board or off it: the next click is that press's. */
    pressed() {
      clickToClaim = false;
    },
  };
}

export type TouchController = ReturnType<typeof createTouchController>;
