/**
 * A number typed into the panel, a comma as good as a point: in France 12,5 is how it is
 * written, and a browser's own number field drops the comma it was not told of, so 12,5
 * became 125.
 *
 * So the field is a text field, and this gives it back what a number field has of its own:
 * the arrow keys, the name a screen reader has for it, and the value the engine holds put
 * back in it once something was typed — whether that was brought into range or was no
 * number at all. What the row does with a number is the row's (`onchange`, as ever).
 */
import type { ActionReturn } from "svelte/action";

export interface NumberRange {
  readonly min: number;
  readonly max: number;
  readonly step: number;
}

/** What was typed, as a number; `null` when it is none. */
export function readNumber(typed: string): number | null {
  const text = typed.trim().replace(",", ".");
  const value = text === "" ? Number.NaN : Number(text);
  return Number.isFinite(value) ? value : null;
}

/** What was typed, brought into `range`; `null` when it is no number. */
export function readWithin(typed: string, range: NumberRange): number | null {
  const value = readNumber(typed);
  return value === null ? null : Math.min(range.max, Math.max(range.min, value));
}

/** Where an arrow key takes `value`: a step on, kept in range and free of a sum's dust. */
export function stepped(value: number, up: boolean, range: NumberRange): number {
  const next = value + (up ? range.step : -range.step);
  return Math.round(Math.min(range.max, Math.max(range.min, next)) * 1000) / 1000;
}

export interface NumberField extends Partial<NumberRange> {
  /** What the field shows when nobody is typing in it; "" where the things selected differ. */
  shown: string | number;
  /** Where an arrow key with Shift goes, for a field that has such a step. */
  shifted?: (value: number, up: boolean) => number;
}

const UNBOUNDED: NumberRange = { min: -Infinity, max: Infinity, step: 1 };

/** `use:numberField={{ min, max, step, shown }}`, on a text field. */
export function numberField(
  node: HTMLInputElement,
  options: NumberField,
): ActionReturn<NumberField> {
  let field = options;

  const range = (): NumberRange => ({ ...UNBOUNDED, ...field });

  function describe(): void {
    const { min, max } = range();
    const now = readNumber(String(field.shown));
    // The keypad of a phone that has one for numbers has no minus sign on every phone.
    node.inputMode = min < 0 ? "text" : "decimal";
    for (const [name, value] of [
      ["aria-valuemin", min],
      ["aria-valuemax", max],
      ["aria-valuenow", now],
    ] as const) {
      if (value === null || !Number.isFinite(value)) node.removeAttribute(name);
      else node.setAttribute(name, String(value));
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const from = readNumber(node.value);
    if (from === null) return;
    event.preventDefault();
    const up = event.key === "ArrowUp";
    const to =
      event.shiftKey && field.shifted ? field.shifted(from, up) : stepped(from, up, range());
    node.value = String(to);
    // As a number field says it: tried, then written.
    node.dispatchEvent(new Event("input", { bubbles: true }));
    node.dispatchEvent(new Event("change", { bubbles: true }));
  }

  /**
   * A moment later, once the row has read what was typed: it hears the change at the root
   * of the page, after this does, and what is awaited here is done before that when it is
   * the browser that moved the focus — a Tab, a press elsewhere. The value was lost.
   * What has been typed since then is left alone.
   */
  function onChange(): void {
    const said = node.value;
    setTimeout(() => {
      if (node.isConnected && node.value === said) node.value = String(field.shown);
    });
  }

  node.type = "text";
  node.autocomplete = "off";
  node.setAttribute("role", "spinbutton");
  describe();
  node.addEventListener("keydown", onKeydown);
  node.addEventListener("change", onChange);
  return {
    update(next) {
      field = next;
      describe();
    },
    destroy() {
      node.removeEventListener("keydown", onKeydown);
      node.removeEventListener("change", onChange);
    },
  };
}
