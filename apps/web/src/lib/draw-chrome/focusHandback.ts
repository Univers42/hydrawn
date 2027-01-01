/**
 * Taking the focus when an overlay opens, and giving it back when it closes.
 *
 * The pair is the oracle's, and both halves matter. An open overlay takes the focus so
 * that the board's keys stay on the board — both the engine's listener and the chrome's
 * ride on a focused element, so a key only reaches them while nothing inside an overlay
 * holds it (`Dialog.tsx@1118751f:63-68`, `Popover.tsx@1118751f:44-50`) — and it hands it
 * back on close, from `onClose` and against the element captured on mount
 * (`Dialog.tsx@1118751f:52`, `:99-104`). Taking it and dropping it on the way out is the
 * worse half of the bug: the overlay is gone and the focus is on `<body>`, so the board
 * underneath is unreachable from the keyboard until it is clicked, and the next key draws
 * nothing.
 *
 * `into` is what the overlay focuses. The oracle focuses the first focusable *control*;
 * this app focuses the card, as `VectorizeDialog.svelte` does here, or a named control
 * where there is one worth landing on (`DrawMermaidModal.svelte`'s textarea,
 * the board tab's first scene in `DrawInspector.svelte`).
 *
 * One divergence from the oracle, and it is this app's own rule rather than a new one:
 * when there is nowhere to go back to — the focus was on `<body>`, or on a control that
 * went away with the overlay that opened this one, as the palette's input does when a
 * palette command opens a dialog — the hand-back falls to "the next key is a board key"
 * (`giveKeysBack`). The oracle calls `.focus()` on a `lastActiveElement` it never checks
 * is still in the document, which in a browser is a call on a detached node and no focus
 * at all.
 *
 * And a second: a button pressed with the mouse by somebody whose keys were the board's
 * had the focus for that press only, so what it opened goes back to the board and not to
 * it (`keysHome.ts` › `goesHome`).
 */
import { goesHome } from "./keysHome.ts";
import { rootOf } from "./shadowRoot.ts";
import { giveKeysBack } from "./textEditor.ts";

/**
 * Focuses `into` and returns the hand-back, to be run when the overlay closes.
 *
 * `takeFocus(card)` is the whole of an `onMount` that does nothing else, and
 * `onDestroy(() => handBack())` is the other half of a picker that is mounted and
 * unmounted by its own `{#if}`.
 */
export function takeFocus(into?: HTMLElement | null): () => void {
  const handBack = keepFocus(rootOf(into), into);
  into?.focus();
  return handBack;
}

/** The hand-back alone, to where the focus is now: for what opens without taking it. */
export function keepFocus(root: ReturnType<typeof rootOf>, into?: HTMLElement | null): () => void {
  const returnTo = root.activeElement as HTMLElement | null;
  const home = goesHome(returnTo, into);
  return () => {
    if (!home && returnTo && returnTo !== document.body && returnTo.isConnected) returnTo.focus();
    else giveKeysBack(root);
  };
}

/**
 * Tab goes round what can be reached in `card`, for a dialog that covers what is behind it:
 * from the last back to the first, and with Shift the other way.
 */
export function tabStaysIn(
  card: HTMLElement,
  event: Pick<KeyboardEvent, "key" | "shiftKey" | "preventDefault">,
): void {
  if (event.key !== "Tab") return;
  const stops = Array.from(
    card.querySelectorAll<HTMLElement>('input, button:not([disabled]):not([tabindex="-1"])'),
  );
  const held = rootOf(card).activeElement;
  const [first, last] = [stops[0], stops.at(-1)];
  if (event.shiftKey ? held !== first && held !== card : held !== last) return;
  event.preventDefault();
  (event.shiftKey ? last : first)?.focus();
}

/** The keys to the board when nobody has them: whatever holds the focus keeps it. */
export function giveKeysIfNobodys(root: ReturnType<typeof rootOf>): void {
  const held = root.activeElement;
  if (held === null || held === document.body) giveKeysBack(root);
}

/**
 * The keys to a board that has just opened, as the oracle's app has them from the start
 * (`excalidraw-app/App.tsx@1118751f:991-992`, `autoFocus`). Without it a tool's key pressed
 * before any click went nowhere, and the drag after it drew nothing.
 *
 * Not on a board that is part of somebody else's page, `mounted` in it or `framed` by it:
 * the focus there is that page's to give. Asked once the chrome is drawn, so that a dialog
 * opened with the board is seen.
 */
export function keysOnOpening(
  root: ReturnType<typeof rootOf>,
  { mounted, framed }: { mounted: boolean; framed: boolean },
): void {
  if (mounted || framed) return;
  // A dialog that holds the page is up already: the keys are its, wherever the focus is.
  if (root.querySelector('[aria-modal="true"]') !== null) return;
  giveKeysIfNobodys(root);
}

/** The panel, on every form: the desktop's, a tablet's popover and a phone's sheet. */
const PANEL = ".draw-panel";

/**
 * What answers its own Enter and Escape, inside the panel: the colour picker, the font
 * picker and the board tab, each marked with the attribute. Not "anything with a
 * `role="dialog"`": on a tablet every row of the panel is inside a popover that is one,
 * and on a phone inside a sheet that is one.
 */
const OWN_KEYS = "[data-own-keys]";

/** What a field was when she entered it, and what it has said to its rows since. */
interface Entry {
  value: string;
  /** It has fired `input`: a row that shows a value while it is typed has shown one. */
  tried: boolean;
  /** It has fired `change`: its value has been written — the arrow keys do at each press. */
  written: boolean;
}

const entries = new WeakMap<HTMLInputElement, Entry>();

/** `target` as a field of the panel something is typed in, or `null`. */
function typedField(target: unknown): HTMLInputElement | null {
  const field = target as HTMLInputElement | null;
  if (field?.tagName !== "INPUT" || (field.type !== "number" && field.type !== "text")) return null;
  return field.closest(PANEL) && !field.closest(OWN_KEYS) ? field : null;
}

/** `target` as a slider of the panel, or `null`. */
function slider(target: unknown): HTMLInputElement | null {
  const field = target as HTMLInputElement | null;
  if (field?.tagName !== "INPUT" || field.type !== "range") return null;
  return field.closest(PANEL) && !field.closest(OWN_KEYS) ? field : null;
}

/**
 * The last thing she did was let go of a slider. The next press on the board is then the one
 * she makes to be done with it, as a press that leaves a field is (`pressedAway`).
 */
let letGo = false;

/**
 * A press on a slider of the panel: when it is let go, the keys go back to the board. A
 * slider keeps the focus a press gave it, and there Ctrl+Z, Delete and the arrows did
 * nothing to the drawing she had just changed. Whoever had come to the panel by Tab, to the
 * slider or to any other of its controls, keeps it: she is working the panel by its keys (`ux/DESIGN.md` › Where the focus goes).
 *
 * Heard on the window, which hears a release wherever it lands, and a moment later: the
 * browser fires the slider's `change` after the release, and that writes the value. Not once
 * she has begun something else, which a page busy drawing may hear first: another press, or
 * a key when the keys were home already. A slider she had since come to by Tab lost them.
 */
export function sliderPressed(
  event: Pick<Event, "target">,
  root: Parameters<typeof giveKeysBack>[0] & { activeElement: Element | null },
): void {
  const pressed = slider(event.target);
  if (!pressed) return;
  const had = root.activeElement;
  const tabbedTo = Boolean(had?.closest?.(PANEL)) && !typedField(had);
  const released = (): void => {
    window.removeEventListener("pointerup", released, true);
    window.removeEventListener("pointercancel", released, true);
    letGo = true;
    if (tabbedTo) return;
    const home = setTimeout(() => {
      forget();
      giveKeysBack(root);
    });
    const next = (event: Event): void => {
      if (event.type === "keydown" && root.activeElement === pressed) return;
      clearTimeout(home);
      forget();
    };
    const forget = (): void => {
      window.removeEventListener("pointerdown", next, true);
      window.removeEventListener("keydown", next, true);
    };
    window.addEventListener("pointerdown", next, true);
    window.addEventListener("keydown", next, true);
  };
  window.addEventListener("pointerup", released, true);
  window.addEventListener("pointercancel", released, true);
}

/** The focus has come to `target`: what the field holds now is what Escape puts back. */
export function fieldEntered(target: unknown): void {
  const field = typedField(target);
  if (field) entries.set(field, { value: field.value, tried: false, written: false });
}

/** A field has told its row something, by an `input` or a `change`. */
export function fieldSpoke(event: Pick<Event, "type" | "target">): void {
  const entry = entries.get(event.target as HTMLInputElement);
  if (!entry) return;
  if (event.type === "input") entry.tried = true;
  else entry.written = true;
}

/**
 * Puts back the value the field had when she entered it, through its own handlers and only
 * as far as it had gone: a row that was shown a value is shown the old one, and one that
 * wrote a value writes the old one. What only was typed is only untyped — writing the
 * value a field *showed* could write down one nobody had chosen (a scene's stay, worked
 * out from its words).
 */
function putBack(field: HTMLInputElement): void {
  const entry = entries.get(field);
  if (!entry || (field.value === entry.value && !entry.tried && !entry.written)) return;
  const { value, tried, written } = entry;
  field.value = value;
  if (tried) field.dispatchEvent(new Event("input", { bubbles: true }));
  if (written) field.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Leaves the field, which is what takes a changed value: `change` fires on the way out. */
function leave(field: HTMLInputElement): void {
  const root = rootOf(field);
  field.blur();
  giveKeysBack(root);
}

/**
 * Enter and Escape in one of the panel's typed fields — a font size, an angle, a scene's
 * "Stays for", an act's "After" — leave it and give the keys back to the board, the
 * selection as it was. Says whether it was one of these fields.
 *
 * Enter takes the value, as the oracle's number fields do (`handleInputValue(…);
 * app.focusContainer()`, `Stats/DragInput.tsx@1118751f:372-380`). Escape puts back the one
 * the field had when she entered it: it means "never mind" everywhere else, and must not
 * write a number she was backing out of.
 *
 * Left in the field, every chord after a typed value was typing: Ctrl+A selected its
 * digits and Ctrl+G went nowhere. And nothing in the panel took the focus away again — a
 * press on a panel button is deliberately not a focus — so the only way back was a click
 * on the board, which changes the selection the field was about.
 */
export function fieldDone(
  event: Pick<
    KeyboardEvent,
    "key" | "isComposing" | "target" | "preventDefault" | "stopPropagation"
  >,
): boolean {
  letGo = false;
  if ((event.key !== "Enter" && event.key !== "Escape") || event.isComposing) return false;
  const field = typedField(event.target);
  if (!field) return false;
  // The key is done with: not the popover's, which Escape shuts, nor the board's, which
  // the focus has just gone to.
  event.preventDefault();
  event.stopPropagation();
  if (event.key === "Escape") putBack(field);
  leave(field);
  return true;
}

/**
 * A press somewhere else while something is typed in a field of the panel takes the value
 * first. Heard twice, and acted on once:
 *
 * - **outside the panel, as the press lands** (`pointerdown`). The browser moves the focus
 *   only after the press has been heard, and by then the board has selected what was
 *   pressed: the value was written on that;
 * - **on a button of the panel, as it is clicked** (`click`, before the button's own). A
 *   press there is on purpose not a focus, so the button did its work without the value
 *   beside it. Not sooner: a value taken as the finger goes down can add a row above the
 *   button, which then comes up under something else, and the click is nobody's.
 *
 * Says whether it is a press outside the panel made to be done with a field or a slider of
 * it: with the pen in hand it is no tap, and leaves no dot (`closingPress.ts`).
 */
export function pressedAway(
  event: Pick<Event, "type" | "target">,
  root: { activeElement: Element | null },
): boolean {
  const field = typedField(root.activeElement);
  const target = event.target as Element | null;
  const inPanel = Boolean(target?.closest?.(PANEL));
  const click = event.type === "click";
  const done = !inPanel && !click && (field !== null || letGo);
  if (!click) letGo = false;
  if (field && target !== field && inPanel === click) leave(field);
  return done;
}
