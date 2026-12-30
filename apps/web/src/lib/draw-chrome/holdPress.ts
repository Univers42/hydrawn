/**
 * The button of a tool that has a menu: a press, a hold, a right-click and the two keys that
 * open it, told apart and handed on as one `ButtonAct` (`toolMenu.ts`).
 *
 * **One gesture**: held for `HOLD_MS`, the menu opens under the finger that is still down;
 * slid to an item and let go, that item is chosen. Let go anywhere else, the menu stays
 * open, to be pressed as any menu is.
 *
 * The move and the lift are heard on the window: a finger's events go on arriving at the
 * button it came down on, a mouse's at whatever is under it, and the window has both. What
 * is under the pointer is asked of the document, for the same reason.
 */
import type { ButtonAct } from "./toolMenu.ts";

/** How long a press is held before it is a hold. */
export const HOLD_MS = 400;

/** The item under the pointer while a hold slides over the menu: `ToolMenu.svelte` fills it. */
export const UNDER = "data-under";

const ITEM = '[role="menuitemradio"]';

export function opensMenu(
  button: HTMLElement,
  onAct: (act: ButtonAct) => void,
): { update: (next: (act: ButtonAct) => void) => void; destroy: () => void } {
  let act = onAct;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The pointer that is down on the button, and whether it has become a hold. */
  let down: number | null = null;
  let held = false;
  /** The click a hold's own lift makes is not a press. */
  let clickIsHolds = false;
  let under: Element | null = null;

  function itemAt(event: PointerEvent): HTMLElement | null {
    const root = button.getRootNode() as Document | ShadowRoot;
    return root.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>(ITEM) ?? null;
  }

  function mark(item: Element | null): void {
    if (item === under) return;
    under?.removeAttribute(UNDER);
    item?.setAttribute(UNDER, "");
    under = item;
  }

  function end(): void {
    clearTimeout(timer);
    mark(null);
    down = null;
    held = false;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
  }

  function onDown(event: PointerEvent): void {
    clickIsHolds = false;
    if (event.button !== 0 || down !== null) return;
    down = event.pointerId;
    timer = setTimeout(() => {
      held = true;
      act("hold");
    }, HOLD_MS);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
  }

  function onMove(event: PointerEvent): void {
    if (held && event.pointerId === down) mark(itemAt(event));
  }

  function onUp(event: PointerEvent): void {
    if (event.pointerId !== down) return;
    const item = held ? itemAt(event) : null;
    clickIsHolds = held;
    end();
    item?.click();
  }

  function onCancel(event: PointerEvent): void {
    if (event.pointerId === down) end();
  }

  function onClick(event: MouseEvent): void {
    // `detail` is 0 for a click no pointer made: Enter, Space, a screen reader.
    if (event.detail === 0) act("enter");
    else if (!clickIsHolds) act("press");
    clickIsHolds = false;
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowDown" || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    act("down");
  }

  function onContextMenu(event: MouseEvent): void {
    event.preventDefault();
    act("hold");
  }

  button.addEventListener("pointerdown", onDown);
  button.addEventListener("click", onClick);
  button.addEventListener("keydown", onKeydown);
  button.addEventListener("contextmenu", onContextMenu);
  return {
    update: (next) => (act = next),
    destroy: () => {
      end();
      button.removeEventListener("pointerdown", onDown);
      button.removeEventListener("click", onClick);
      button.removeEventListener("keydown", onKeydown);
      button.removeEventListener("contextmenu", onContextMenu);
    },
  };
}
