/**
 * A row of choices worked by the arrow keys and by pointing (`ChoiceRow.svelte`): which
 * choice a key goes to, and when pointing at one is meant.
 *
 * It is a radio group — one Tab stop, the arrows inside — with one difference: an arrow
 * **shows** a choice and does not take it. Enter, Space or a click takes it
 * (`docs/reference/shortcuts.md`). No oracle: Excalidraw's rows are buttons, each its own
 * Tab stop, and show nothing before a press.
 */

/** How long a mouse rests on a choice before it is shown. */
export const REST_MS = 300;
/**
 * How long a still picture outlasts the mouse leaving its row: the way to "Show it", which
 * stands over the row. What plays needs no such button and stops at once.
 */
export const STILL_LINGER_MS = 500;

/** `Déjà là` and `déjà` begin alike. */
const fold = (word: string): string => word.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** What each choice begins with, for {@link choiceForKey} and {@link rowTakesKey}. */
export const initials = (labels: readonly string[]): string =>
  labels.map((label) => fold(label).charAt(0)).join("");

type Key = Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey">;

/**
 * The choice `key` goes to from the one at `at`, in a row whose choices begin with
 * `letters`, laid out `columns` to a line — or `null` for a key that is not the row's.
 *
 * Left and Right go through all of them and round, as a radio group does. Up and Down go
 * by lines and stop at the first and the last, landing on the last choice when the line
 * below is short of one there; on a single line they are Left and Right. A letter goes to
 * the next choice that begins with it.
 */
export function choiceForKey(
  event: Key,
  at: number,
  letters: string,
  columns = letters.length,
): number | null {
  if (event.ctrlKey || event.metaKey || event.altKey) return null;
  const count = letters.length;
  if (count === 0) return null;
  const line = columns >= count;
  switch (event.key) {
    case "Home":
      return 0;
    case "End":
      return count - 1;
    case "ArrowRight":
      return (at + 1) % count;
    case "ArrowLeft":
      return (at - 1 + count) % count;
    case "ArrowDown": {
      if (line) return (at + 1) % count;
      if (at + columns < count) return at + columns;
      const lastLine = Math.floor((count - 1) / columns);
      return Math.floor(at / columns) < lastLine ? count - 1 : at;
    }
    case "ArrowUp":
      if (line) return (at - 1 + count) % count;
      return at >= columns ? at - columns : at;
    default: {
      if (event.key.length !== 1) return null;
      const letter = fold(event.key);
      for (let step = 1; step <= count; step += 1) {
        const next = (at + step) % count;
        if (letters.charAt(next) === letter) return next;
      }
      return null;
    }
  }
}

/**
 * Whether a key pressed on a choice is its row's: one that goes to another choice, one
 * that takes this one, or the Escape that goes back. The board's own keys are heard first,
 * on the way down (`DrawSurface.svelte`), and they leave these be: S on a choice is
 * "Slide" and not the colour of the line.
 */
export function rowTakesKey(event: Key & { target: EventTarget | null }): boolean {
  const target = event.target as Element | null;
  const row = target?.closest?.<HTMLElement>("[data-choices]");
  if (!row || target?.getAttribute("role") !== "radio") return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  if (event.key === "Enter" || event.key === " " || event.key === "Escape") return true;
  return choiceForKey(event, 0, row.dataset.choices ?? "") !== null;
}

export interface PointingDeps {
  after: (run: () => void, ms: number) => number;
  cancel: (timer: number) => void;
  /** The mouse means the choice at `index`: show it. */
  show: (index: number) => void;
  /** It has left the row it was showing a choice of. */
  leave: () => void;
  /** Whether what is shown is a still picture: see {@link STILL_LINGER_MS}. */
  still: () => boolean;
}

/**
 * When pointing is meant. The first choice of a row is shown once the mouse has rested on
 * it for {@link REST_MS}: passing over the panel plays nothing. The one beside it is then
 * shown at once — somebody is comparing — unless what is shown is a still picture: then
 * each asks for its rest, or the way to "Show it" would change what it shows.
 */
export class Pointing {
  private timer: number | null = null;
  private showing = false;

  constructor(private readonly deps: PointingDeps) {}

  private wait(run: () => void, ms: number): void {
    this.forget();
    this.timer = this.deps.after(() => {
      this.timer = null;
      run();
    }, ms);
  }

  private forget(): void {
    if (this.timer !== null) this.deps.cancel(this.timer);
    this.timer = null;
  }

  over(index: number): void {
    const show = (): void => {
      this.showing = true;
      this.deps.show(index);
    };
    if (this.showing && !this.deps.still()) {
      this.forget();
      show();
    } else this.wait(show, REST_MS);
  }

  /** The mouse has left the row. */
  out(): void {
    this.forget();
    if (!this.showing) return;
    const leave = (): void => {
      this.showing = false;
      this.deps.leave();
    };
    if (this.deps.still()) this.wait(leave, STILL_LINGER_MS);
    else leave();
  }

  /** Taken, or shown no longer: the next choice asks for its own rest. */
  settle(): void {
    this.forget();
    this.showing = false;
  }
}

/** The row whose choice was just taken with the mouse: what goes on in it. */
let picked: ((event: KeyboardEvent) => void) | null = null;

const bareArrow = (event: KeyboardEvent): boolean =>
  event.key.startsWith("Arrow") &&
  !(event.ctrlKey || event.metaKey || event.altKey || event.shiftKey);

function forgetPick(event: Event): void {
  if (event instanceof KeyboardEvent && bareArrow(event)) return;
  picked = null;
  window.removeEventListener("pointerdown", forgetPick, true);
  window.removeEventListener("keydown", forgetPick, true);
}

/**
 * A choice was taken with the mouse: **the arrows that follow go on in its row**, as they
 * do in every radio group, though the keys are the board's again. They moved the drawing,
 * which nobody comparing two choices meant. Until the next press of the mouse or of any
 * other key: then an arrow moves the drawing.
 */
export function pickedByMouse(goOn: (event: KeyboardEvent) => void): void {
  picked = goOn;
  window.addEventListener("pointerdown", forgetPick, true);
  window.addEventListener("keydown", forgetPick, true);
}

/** Whether an arrow pressed on the board went on in the row just picked in. */
export function arrowGoesOn(event: KeyboardEvent): boolean {
  if (picked === null || !bareArrow(event)) return false;
  picked(event);
  return event.defaultPrevented;
}
