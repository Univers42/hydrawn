import { afterEach, expect, it, vi } from "vitest";
import { Morph } from "./morph.ts";
import { Press } from "./press.ts";
import { resolve } from "./shapes.ts";
import type { GlassOptions } from "./types.ts";

// Ported from meniscus@3a23ac0, tests/press.test.ts.

class FakeElement extends EventTarget {
  tabIndex = -1;
  isContentEditable = false;
  children: FakeElement[] = [];
  disabled: boolean;
  constructor(disabled = false) {
    super();
    this.disabled = disabled;
  }
  matches(selector: string) {
    return selector === ":disabled" && this.disabled;
  }
  contains(other: EventTarget) {
    return other === this || this.children.includes(other as FakeElement);
  }
}
class FakeInput extends FakeElement {}
class FakePointerEvent extends Event {}

afterEach(() => vi.unstubAllGlobals());

function harness(options: GlassOptions) {
  vi.stubGlobal("HTMLElement", FakeElement);
  vi.stubGlobal("HTMLInputElement", FakeInput);
  vi.stubGlobal("HTMLTextAreaElement", class extends FakeElement {});
  vi.stubGlobal("PointerEvent", FakePointerEvent);
  vi.stubGlobal("document", new EventTarget());
  vi.stubGlobal("window", new EventTarget());
  const span = new FakeElement();
  const button = new FakeElement();
  button.tabIndex = 0;
  button.children.push(span);
  const geometry = resolve({ x: 10, y: 20, width: 40, height: 40 });
  const shape = new Morph({ elements: [span as unknown as HTMLElement], geometry, options });
  const wake = vi.fn();
  const press = new Press(new Map([["a", shape]]), wake, new AbortController().signal);
  const fire = (type: string, props: Record<string, unknown>, path: EventTarget[]) => {
    const { target, ...rest } = props;
    const event = Object.assign(new Event(type), rest, { composedPath: () => path });
    Object.defineProperty(event, "target", { value: target });
    document.dispatchEvent(event);
  };
  return { press, shape, span, button, fire };
}

const interactive: GlassOptions = { id: "a", interactive: true };

it("lifts from the centre on Enter and releases on keyup", () => {
  const { press, shape, button, fire } = harness(interactive);
  fire("keydown", { key: "Enter", repeat: false, target: button }, [button]);
  expect(shape.pressed).toBe(true);
  press.step(0.016);
  expect(press.read()).toMatchObject({ x: 30, y: 40 });
  fire("keyup", { key: "Enter" }, [button]);
  expect(shape.pressed).toBe(false);
});

it("never lifts while typing, and ignores held-key repeats", () => {
  const { shape, button, fire } = harness(interactive);
  fire("keydown", { key: " ", repeat: false, target: new FakeInput() }, [button]);
  expect(shape.pressed).toBe(false);
  fire("keydown", { key: "Enter", repeat: true, target: button }, [button]);
  expect(shape.pressed).toBe(false);
});

it("presses glass contained by the focused control, not only glass under the pointer", () => {
  const { shape, button, fire } = harness(interactive);
  fire("pointerdown", { button: 0, isPrimary: true, pointerId: 1, clientX: 5, clientY: 5 }, [
    button,
  ]);
  expect(shape.pressed).toBe(true);
  fire("pointerup", { pointerId: 1 }, [button]);
  expect(shape.pressed).toBe(false);
});

it("gives focusLift glass a soft centre light that focusout removes", () => {
  const { press, shape, span, fire } = harness({ ...interactive, focusLift: true });
  fire("focusin", {}, [span]);
  expect(shape.focused).toBe(true);
  expect(shape.pressed).toBe(false);
  for (let i = 0; i < 60; i++) press.step(1 / 60);
  expect(press.read()?.strength).toBeCloseTo(0.45);
  fire("focusout", {}, [span]);
  expect(shape.focused).toBe(false);
});

it("does not lift plain glass on focus", () => {
  const { shape, span, fire } = harness(interactive);
  fire("focusin", {}, [span]);
  expect(shape.focused).toBe(false);
});
