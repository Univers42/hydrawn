/**
 * The press on the board that also shuts something: a popover, the phone's sheet, a colour
 * or font list, a menu — or that only leaves a field or a slider of the panel.
 *
 * It reaches the board like any other, on purpose: a stroke begun with it is a stroke, and
 * shutting a popover costs nobody a second press. But a **tap** with the pen is a dot
 * (`engine/pointer_end.rs` › `end_freedraw`), and a tap made to be rid of a popover would
 * leave one she never drew. So whatever shuts itself on a press outside says so here, and
 * the engine leaves nothing for that press unless it goes on to draw.
 *
 * Said after the board has heard the press: these listen on the window, which hears it last.
 */
import { getContext } from "svelte";

/**
 * Runs `told` once the board has heard `press`, which is being heard on its way to it: at
 * the window, on its way back.
 */
export function onceBoardHeard(press: Event, told: () => void): void {
  window.addEventListener(
    press.type,
    (heard) => {
      if (heard === press) told();
    },
    { once: true },
  );
}

/** The context the board's holder answers under: "the press just made also shut something". */
export const CLOSING_PRESS = Symbol("closing-press");

/**
 * What a component that shuts on a press outside calls as it does, with whether it had
 * anything open. For a component's top level: it reads the context.
 */
export function pressThatCloses(): (wasOpen: boolean) => void {
  const told = getContext<(() => void) | undefined>(CLOSING_PRESS);
  return (wasOpen) => {
    if (wasOpen) told?.();
  };
}
