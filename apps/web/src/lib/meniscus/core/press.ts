import { critical, type Morph } from "./morph.ts";
import { approach, spring } from "./spring.ts";

function focusable(node: EventTarget): node is HTMLElement {
  return node instanceof HTMLElement && node.tabIndex >= 0 && !node.matches(":disabled");
}

function typing(node: EventTarget): boolean {
  return (
    node instanceof HTMLInputElement ||
    node instanceof HTMLTextAreaElement ||
    (node instanceof HTMLElement && node.isContentEditable)
  );
}

export class Press {
  private shapes: Map<string, Morph>;
  private wake: () => void;
  private at = { x: 0, y: 0 };
  private power = spring(0);
  private spread = spring(0);
  private held: Morph | undefined;
  private pointer: number | undefined;
  private soft = false;
  private reach = 0;

  constructor(shapes: Map<string, Morph>, wake: () => void, signal: AbortSignal) {
    this.shapes = shapes;
    this.wake = wake;
    const options = { signal, capture: true };
    document.addEventListener("pointerdown", this.down, options);
    document.addEventListener("pointerup", this.release, options);
    document.addEventListener("pointercancel", this.release, options);
    document.addEventListener("keydown", this.keyDown, options);
    document.addEventListener("keyup", this.keyUp, options);
    document.addEventListener("focusin", this.focusIn, options);
    document.addEventListener("focusout", this.focusOut, options);
    window.addEventListener("blur", this.release, options);
  }

  // A press counts when it lands on the glass itself or on a focusable
  // control that contains it (a switch button around its thumb).
  private hit(path: EventTarget[]): Morph | undefined {
    for (const shape of this.shapes.values()) {
      if (!shape.active || !shape.target.options.interactive) continue;
      const touched = shape.target.elements.some(
        (el) =>
          !el.matches(":disabled") &&
          (path.includes(el) || path.some((node) => focusable(node) && node.contains(el))),
      );
      if (touched) return shape;
    }
    return undefined;
  }

  private grab(shape: Morph, x: number, y: number, soft: boolean) {
    this.release();
    this.held = shape;
    this.soft = soft;
    if (soft) shape.focused = true;
    else shape.pressed = true;
    this.at = { x, y };
    const { width, height } = shape.target.geometry;
    // Caveat: limit the halo to a control and its immediate neighbours.
    this.reach = Math.max(175, Math.hypot(width, height) * 1.2);
    this.spread = spring(0);
    this.power = spring(soft ? 0.2 : 0.35);
    this.wake();
  }

  private down = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const shape = this.hit(event.composedPath());
    if (!shape) return;
    this.pointer = event.pointerId;
    this.grab(shape, event.clientX, event.clientY, false);
  };

  private keyDown = (event: KeyboardEvent) => {
    if (event.repeat || (event.key !== "Enter" && event.key !== " ")) return;
    if (event.target && typing(event.target)) return;
    const shape = this.hit(event.composedPath());
    if (!shape) return;
    const { x, y, width, height } = shape.target.geometry;
    this.grab(shape, x + width / 2, y + height / 2, false);
  };

  private keyUp = (event: KeyboardEvent) => {
    if (event.key !== "Enter" && event.key !== " ") return;
    if (this.pointer === undefined && !this.soft) this.release();
  };

  private focusIn = (event: FocusEvent) => {
    if (this.held) return;
    const path = event.composedPath();
    for (const shape of this.shapes.values()) {
      if (!shape.active || !shape.target.options.focusLift) continue;
      if (!shape.target.elements.some((el) => path.includes(el))) continue;
      const { x, y, width, height } = shape.target.geometry;
      this.grab(shape, x + width / 2, y + height / 2, true);
      return;
    }
  };

  private focusOut = () => {
    if (this.soft) this.release();
  };

  private release = (event?: Event) => {
    if (!this.held || (event instanceof PointerEvent && event.pointerId !== this.pointer)) return;
    this.held.pressed = false;
    this.held.focused = false;
    this.held = undefined;
    this.pointer = undefined;
    this.soft = false;
    this.wake();
  };

  step(dt: number) {
    const lit = approach(this.power, this.held ? (this.soft ? 0.45 : 1) : 0, dt, critical);
    return approach(this.spread, this.reach, dt, critical) || lit;
  }

  read() {
    if (this.power.x <= 0) return undefined;
    return { ...this.at, radius: 12 + this.spread.x, strength: this.power.x };
  }
}
