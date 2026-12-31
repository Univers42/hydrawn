/**
 * The keys come home: a press beside the board borrows the focus, and the board has it
 * again when the press is over (`docs/reference/shortcuts.md` › "The keys come home").
 *
 * Every key of a tool is heard only while the board holds the focus. A button of the panel
 * keeps a press from taking it, and so nothing here is about them; but a slider needs the
 * focus to be dragged, a row that can itself be dragged cannot refuse it, and a dialog is
 * there to hold it. After any of those the next letter used to do nothing.
 *
 * **Only for somebody who had the keys on the board.** Whoever works in the panel by
 * keyboard keeps her place there, whatever she then presses with the mouse. And a press
 * itself moves nothing: it is when it is over that the keys go back.
 *
 * Nothing here is called by a component: it is one action on the chrome's root, beside
 * which a component's own hand-back (`focusHandback.ts`) stays as it was.
 */
import { tick } from "svelte";
import { rootOf } from "./shadowRoot.ts";
import { isTyping } from "./shortcuts.ts";
import { giveKeysBack } from "./textEditor.ts";

/** As much of an element as the questions below ask. */
export type Asked = Pick<Element, "closest" | "tagName"> & { isContentEditable?: boolean };

export const BOARD = '[role="application"]';

/**
 * What lies over the board and holds the focus on purpose, while it is open. `data-over-board`
 * is for one that is neither a dialog nor a menu: the card with one's name.
 */
const OVERLAY =
  '[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"], [role="menu"], [data-over-board], [popover]';

/** Whether something is open over the board: a menu, a list, a picker, a dialog. Other than
 *  what `but` selects, when it is given. */
export function overlayOpen(root: ParentNode, but?: string): boolean {
  const open = OVERLAY.split(", ").map((each) =>
    each === "[popover]" ? ":popover-open" : `${each}:not([popover])`,
  );
  const not = but === undefined ? "" : `:not(${but})`;
  return root.querySelector(open.map((each) => each + not).join(", ")) !== null;
}

/**
 * What keeps the keys after a press: a text, a list of the browser's own, a page inside
 * the board, or whatever is open over it. Everything else only borrowed them.
 */
export function keepsTheKeys(focused: Asked): boolean {
  return (
    isTyping(focused as unknown as EventTarget) ||
    /^(SELECT|IFRAME)$/.test(focused.tagName) ||
    focused.closest(OVERLAY) !== null
  );
}

/**
 * The overlays whose keys go back to the board: they were opened from it. A press inside
 * one — "Scenes…" in the board's own menu — is then the press of somebody who had the
 * keys on the board.
 */
const lent = new WeakSet<Element>();

/** The thing last pressed by somebody whose keys were the board's, until the next act. */
let borrowed: Element | null = null;

/**
 * Whether whoever is about to take the focus gives it back to the board rather than to
 * `returnTo`: the button that opened a dialog under the mouse had it for that press only.
 */
export function goesHome(returnTo: Element | null, into: Element | null | undefined): boolean {
  const home =
    returnTo !== null && (returnTo.matches(BOARD) || borrowed?.contains(returnTo) === true);
  const overlay = into?.closest(OVERLAY);
  if (home && overlay) lent.add(overlay);
  return home;
}

function hadTheKeys(focused: Element | null): boolean {
  if (focused === null) return false;
  if (focused.matches(BOARD)) return true;
  const overlay = focused.closest(OVERLAY);
  return overlay !== null && lent.has(overlay);
}

/** Whether nothing of this page has the focus: not the board, and not a host's field. */
function nowhere(root: Pick<Document, "activeElement">): boolean {
  const here = root.activeElement;
  if (here !== null && here !== document.body) return false;
  const there = document.activeElement;
  return there === null || there === document.body;
}

/**
 * The action, on the chrome's root. `quiet` while the keys are somebody else's for the
 * whole time — the presentation's bar.
 */
export function keysHome(node: HTMLElement, quiet: () => boolean): { destroy: () => void } {
  const root = rootOf(node);
  /** The keys were the board's before the press, and what was pressed. */
  let had = false;
  let pressed: Element | null = null;

  function settle(): void {
    if (quiet() || !document.hasFocus()) return;
    const focused = root.activeElement;
    if (nowhere(root)) {
      // Something is open over the board: the keys are its own, wherever it put them.
      if (node.querySelector('[aria-modal="true"]') !== null) return;
    } else if (!had || focused === null || !node.contains(focused) || keepsTheKeys(focused)) {
      return;
    }
    giveKeysBack(root);
  }

  function onPointerdown(event: PointerEvent): void {
    byTab = false;
    noRing();
    const on = event.composedPath()[0];
    presses += 1;
    had = hadTheKeys(root.activeElement);
    pressed = on instanceof Element ? on.closest("button, a, input, label, [tabindex]") : null;
    borrowed = had && pressed !== null && pressed.closest(OVERLAY) === null ? pressed : null;
  }

  /** Which press it is, so that the end of one never speaks for the next. */
  let presses = 0;
  /** A click is being heard: what it sets off, as a label its box's, is of the same press. */
  let clicking = false;

  /**
   * A press is over with its click. A click nobody pressed for — a voice's, a screen
   * reader's: it says of itself that it counts no presses — is none of the mouse's, and
   * whoever made it keeps the focus where she put it.
   */
  function onClickBegins(event: MouseEvent): void {
    if (event.detail === 0 && !clicking) {
      had = false;
      pressed = null;
      borrowed = null;
    }
    clicking = true;
    const press = presses;
    setTimeout(() => {
      clicking = false;
      if (press === presses) had = false;
    });
  }

  /** The press has done what it does: once the page has drawn that, the keys go back. */
  function onClick(): void {
    void tick().then(settle);
  }

  /**
   * A press that ends without a click on it — a slider let go somewhere else on the page.
   * Only what was pressed gives the keys up here: anything else has them for a reason. And
   * not once another press has begun, which a page that is busy drawing may hear first: a
   * slider then lost the focus, and wrote its value, in the middle of its drag.
   */
  function onRelease(): void {
    const press = presses;
    setTimeout(() => {
      if (press === presses && pressed !== null && root.activeElement === pressed) settle();
    });
  }

  /** Tab was the last act: the board, reached so, shows that it is there. */
  let byTab = false;

  /**
   * The ring inside the board (`draw-chrome.css`), for whoever came to it by Tab. Never
   * for the mouse, whose hand is on it, nor for the keys brought home by a press.
   */
  function onFocusin(event: FocusEvent): void {
    const on = event.composedPath()[0];
    if (on instanceof Element && on.matches(BOARD)) on.toggleAttribute("data-by-tab", byTab);
  }

  function noRing(): void {
    node.querySelector(`${BOARD}[data-by-tab]`)?.removeAttribute("data-by-tab");
  }

  function onKeydown(event: KeyboardEvent): void {
    byTab = event.key === "Tab";
    had = false;
    pressed = null;
    borrowed = null;
    // A button that was pressed and is gone took the focus with it. Two frames: the one
    // that takes it away, and the browser's own notice of a button that went dead.
    // Unless something has been pressed since, which settles for itself.
    const press = presses;
    if (event.key === "Tab") return;
    requestAnimationFrame(() => setTimeout(() => void (press === presses && settle())));
  }

  // Heard on the window, past every handler of the page's own.
  const inside = (event: Event): boolean => event.composedPath().includes(node);
  const onWindowClick = (event: MouseEvent): void => void (inside(event) && onClick());
  const onWindowClickBegins = (event: MouseEvent): void =>
    void (inside(event) && onClickBegins(event));
  node.addEventListener("pointerdown", onPointerdown, true);
  node.addEventListener("keydown", onKeydown, true);
  node.addEventListener("focusin", onFocusin);
  window.addEventListener("click", onWindowClickBegins, true);
  window.addEventListener("click", onWindowClick);
  window.addEventListener("pointerup", onRelease, true);
  window.addEventListener("pointercancel", onRelease, true);
  return {
    destroy: () => {
      node.removeEventListener("pointerdown", onPointerdown, true);
      node.removeEventListener("keydown", onKeydown, true);
      node.removeEventListener("focusin", onFocusin);
      window.removeEventListener("click", onWindowClickBegins, true);
      window.removeEventListener("click", onWindowClick);
      window.removeEventListener("pointerup", onRelease, true);
      window.removeEventListener("pointercancel", onRelease, true);
    },
  };
}

/**
 * The page has opened, or a presentation has been left: the board has the keys unless
 * something of the page has them. Never asked for by a board in a host's page, which has
 * fields of its own (`DrawSurface.svelte`).
 */
export function boardTakesKeys(node: Node | undefined): void {
  const root = rootOf(node);
  if (!nowhere(root)) return;
  if (root.querySelector('[aria-modal="true"]') !== null) return;
  giveKeysBack(root);
}
