/**
 * The chrome's liquid glass.
 *
 * A bar is a shape in an optical field (`meniscus`): what lies under it is seen through it,
 * scattered a little and bent at its rim, and the field is what draws its body, its light
 * and its shadow. A component says so with one action, `use:liquid`, on the element it
 * already has; where there is no liquid glass the action does nothing and the element keeps
 * the body its own CSS gives it (`draw-chrome.css` › "What the chrome is made of").
 *
 * Nothing here runs while the board is drawn on: a field is worked out again only when one
 * of its shapes is resized, pressed or moved, and a frame is asked for only while a spring
 * is still moving. What a stroke under a bar costs is the compositor's, as a blur's is
 * (`docs/reference/glass.md` › "What it costs").
 */
import { Registry } from "../meniscus/core/container";
import { selectBackend } from "../meniscus/optics/select";
import { frost } from "../meniscus/optics/snapshot/index";
import type { ContainerOptions, GlassOptions } from "../meniscus/core/types";

export { capsule, rect, concentric } from "../meniscus/core/shapes";

/**
 * What this browser was told about the glass, under this key: `"off"` and the chrome is
 * sheets here whatever the machine, `"on"` and it is liquid even on a machine that would be
 * spared it (`leanMachine`). Neither is said by anything in the app yet: it is the way out
 * for a person the guess is wrong about.
 */
export const LIQUID_KEY = "hydrawn:glass";

/** What one element asks for: the field it is a shape of, and the shape's own options. */
export interface LiquidShape extends GlassOptions {
  /** A colour, or the name of one of the chrome's tokens (`--fill`): the glass is tinted with it. */
  tint?: string;
  /** The field's name. Shapes of one field flow into each other when they come close. */
  field: string;
  /** How close two shapes of the field blend, in CSS pixels. The first shape's word holds. */
  spacing?: number;
  /**
   * Where the element is, when it is moved without being resized: a field hears of a
   * resize by itself, and of a move only when this changes.
   */
  at?: number;
}

/** The three things a person's system can ask for that glass must give way to. */
const GIVES_WAY = [
  "(prefers-reduced-transparency: reduce)",
  "(prefers-contrast: more)",
  "(forced-colors: active)",
];

/** What decides whether the chrome's glass is liquid here. */
export interface LiquidFacts {
  /** The browser can show what is under an element through it (`backdrop-filter`). */
  sees: boolean;
  /** The machine is one a blur on every frame would be felt on (`leanMachine`). */
  lean: boolean;
  /** The person's system asks for less: less transparency, more contrast, a forced palette. */
  givesWay: boolean;
  /** What this browser keeps under `LIQUID_KEY`. */
  stored: string | null;
}

/**
 * Whether the glass is liquid here. The browser has to be able to, and a person who asked
 * their system for less is given less whatever else is said. Then this browser's own word
 * holds, and where there is none, the machine decides: one to spare is spared.
 */
export function liquidOn(facts: LiquidFacts): boolean {
  if (!facts.sees || facts.givesWay || facts.stored === "off") return false;
  return facts.stored === "on" || !facts.lean;
}

/**
 * Whether what is under the glass is seen through it. On a phone it is not, unless this
 * browser was told "on": each bar that looks through is filtered again on every frame the
 * drawing changes, and a phone's frames are the dearest. Its glass is painted instead: the
 * same light, shadow and drop, over a body thick enough to need no blur behind it.
 */
export function seesThrough(facts: { phone: boolean; stored: string | null }): boolean {
  return !facts.phone || facts.stored === "on";
}

/**
 * Whether a machine is one to spare a blur: two cores or fewer, or two gigabytes or less.
 *
 * Caveat: a guess from two numbers a browser rounds and may not give at all. Only Chromium
 * tells its memory, and it says 8 for anything above; a machine that tells neither is taken
 * for an able one. It names the phones sold as the cheapest, not every slow one: a person on
 * one of those has `LIQUID_KEY`.
 */
export function leanMachine(machine: {
  cores?: number | undefined;
  gigabytes?: number | undefined;
}): boolean {
  return (machine.cores ?? 8) <= 2 || (machine.gigabytes ?? 8) <= 2;
}

interface Field {
  registry: Registry;
  dispose: () => void;
  shapes: number;
}

/** One chrome's liquid glass: its fields, the elements that are shapes of them, and whether it is on. */
class Chrome {
  private readonly fields = new Map<string, Field>();
  private readonly asked = new Map<HTMLElement, LiquidShape>();
  private readonly placed = new Map<HTMLElement, { name: string; field: Field; off: () => void }>();
  private readonly watch: MutationObserver;
  private readonly stop = new AbortController();
  private readonly spacingOf = new WeakMap<Field, number>();
  private readonly root: HTMLElement;
  private on = false;
  private dark = false;
  private colours = "";
  private through = true;

  constructor(root: HTMLElement) {
    this.root = root;
    this.watch = new MutationObserver(() => this.look());
    // Where the theme is said and where a host says its colours: a class, or a style.
    const themed = root.closest(".hydrawn-board") ?? root.ownerDocument.documentElement;
    this.watch.observe(themed, { attributes: true, attributeFilter: ["class", "style"] });
    // A window made narrow is a phone: the root says which it is by its class.
    this.watch.observe(root, { attributes: true, attributeFilter: ["class"] });
    for (const query of GIVES_WAY) {
      matchMedia(query).addEventListener("change", () => this.look(), { signal: this.stop.signal });
    }
    this.look();
  }

  private facts(): LiquidFacts {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(LIQUID_KEY);
    } catch {
      // A browser that keeps nothing has no word against it.
    }
    const machine: Navigator & { deviceMemory?: number } = navigator;
    return {
      sees:
        CSS.supports("backdrop-filter", "blur(1px)") ||
        CSS.supports("-webkit-backdrop-filter", "blur(1px)"),
      lean: leanMachine({ cores: machine.hardwareConcurrency, gigabytes: machine.deviceMemory }),
      givesWay: GIVES_WAY.some((query) => matchMedia(query).matches),
      stored,
    };
  }

  /** Reads what decides the glass, and puts every shape in or out of its field to match. */
  private look(): void {
    const facts = this.facts();
    const on = liquidOn(facts);
    const phone = this.root.classList.contains("phone");
    const through = seesThrough({ phone, stored: facts.stored });
    const dark = this.root.closest(".dark") !== null;
    // The two colours glass is made of here. A host that changes one where this looks (the
    // class or the style of the themed element) has glass of the new one at once; one that
    // changes it from a stylesheet has it from the next time a shape is placed.
    const colours = on ? `${this.token("--chrome")} ${this.token("--fill")}` : "";
    const same = through === this.through;
    if (on === this.on && dark === this.dark && colours === this.colours && same) return;
    if (!same) {
      // A field is of one kind for as long as it is there: out of the old ones first.
      this.on = false;
      for (const [node] of this.asked) this.settle(node);
      this.through = through;
    }
    this.on = on;
    this.dark = dark;
    this.colours = colours;
    this.root.classList.toggle("liquid", on);
    this.root.classList.toggle("painted", on && !through);
    for (const field of this.fields.values()) field.registry.configure(this.options(field));
    for (const [node] of this.asked) this.settle(node);
  }

  /**
   * What a bar is made of when it does not say: the sheet's own colour, thinned, over what
   * is scattered under it. Thin enough that a drawing is seen through the bar, thick enough
   * that the bar's icons are read over any of it: 3 to 1 over the drawing hardest on them,
   * which a dark bar over white paper is, and why dark glass is the thicker
   * (`e2e/liquidGlass.spec.ts` holds both).
   */
  private body(): { tint: string; density: number; frost: number } {
    return {
      tint: this.token("--chrome") || (this.dark ? "#262c29" : "#f6f8f7"),
      density: this.through ? (this.dark ? 0.66 : 0.5) : 0.9,
      frost: 9,
    };
  }

  /** The colour a token of the chrome stands for here (`--fill`), as the canvas is told it. */
  private token(name: string): string {
    return getComputedStyle(this.root).getPropertyValue(name).trim();
  }

  private options(field: Field): ContainerOptions {
    return { spacing: this.spacingOf.get(field) ?? 10, tone: this.dark ? "dark" : "light" };
  }

  private field(name: string, spacing: number | undefined): Field {
    let field = this.fields.get(name);
    if (!field) {
      const registry = new Registry();
      const dispose = registry.mount(
        this.through ? selectBackend(navigator.userAgent)() : frost(),
        name,
        this.root,
      );
      field = { registry, dispose, shapes: 0 };
      this.spacingOf.set(field, spacing ?? 10);
      registry.configure(this.options(field));
      this.fields.set(name, field);
    }
    return field;
  }

  /** Puts one element in the field it asks for, or takes it out of the one it was in. */
  private settle(node: HTMLElement): void {
    const shape = this.asked.get(node);
    const was = this.placed.get(node);
    if (was && (!shape || !this.on || shape.field !== was.name)) {
      was.off();
      this.placed.delete(node);
      was.field.shapes -= 1;
      if (was.field.shapes === 0) {
        was.field.dispose();
        this.fields.delete(was.name);
      }
    }
    if (!shape || !this.on) return;
    const name = shape.field;
    const field = this.field(name, shape.spacing);
    const made = { ...this.body(), ...shape };
    if (made.tint.startsWith("--")) made.tint = this.token(made.tint) || this.body().tint;
    // Registered again, a shape that is already there is only measured again: it keeps
    // its springs, and flows to where it is now.
    const off = field.registry.register(node, made);
    if (this.placed.get(node)) return;
    field.shapes += 1;
    this.placed.set(node, { name, field, off });
  }

  set(node: HTMLElement, shape: LiquidShape | null): void {
    if (shape) this.asked.set(node, shape);
    else this.asked.delete(node);
    this.settle(node);
  }

  get idle(): boolean {
    return this.asked.size === 0;
  }

  end(): void {
    this.watch.disconnect();
    this.stop.abort();
    this.root.classList.remove("liquid", "painted");
  }
}

const chromes = new WeakMap<HTMLElement, Chrome>();

/**
 * `use:liquid={{ field, id, shape }}`: the element is a shape of that field for as long
 * as it is there, and `null` takes it out. The chrome it belongs to is the `.draw-chrome`
 * round it; outside one the action does nothing.
 */
export function liquid(node: HTMLElement, given: LiquidShape | null) {
  const root = node.closest<HTMLElement>(".draw-chrome");
  if (!root) return {};
  let chrome = chromes.get(root);
  if (!chrome) {
    chrome = new Chrome(root);
    chromes.set(root, chrome);
  }
  const mine = chrome;
  mine.set(node, given);
  return {
    update(next: LiquidShape | null) {
      mine.set(node, next);
    },
    destroy() {
      mine.set(node, null);
      if (mine.idle) {
        mine.end();
        chromes.delete(root);
      }
    },
  };
}
