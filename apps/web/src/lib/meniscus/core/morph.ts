import { bounds, gap, resolve, type Geometry } from "./shapes.ts";
import { approach, spring } from "./spring.ts";
import { stretch } from "./stretch.ts";
import type { GlassOptions, Surface } from "./types.ts";

export interface Target {
  elements: HTMLElement[];
  geometry: Geometry;
  options: GlassOptions;
}

export function measure(elements: Map<HTMLElement, GlassOptions>) {
  const groups = new Map<string, Target>();
  for (const [element, options] of elements) {
    const { x, y, width, height } = element.getBoundingClientRect();
    if (!width || !height) continue;
    const key = options.union === undefined ? "id:" + options.id : "union:" + options.union;
    const previous = options.union === undefined ? undefined : groups.get(key);
    const box = { x, y, width, height };
    const combined = previous ? bounds([previous.geometry, box]) : box;
    const members = previous ? [...previous.elements, element] : [element];
    const first = previous?.options ?? options;
    groups.set(key, {
      elements: members,
      geometry: resolve(combined, first.shape),
      options: first,
    });
  }
  return groups;
}

// Caveat: use the gap between layout boxes so a growing control can move
// its center by more than spacing while its anchored edge stays put.
export function match(previous: Geometry, next: Geometry, spacing: number) {
  return gap(previous, next) <= spacing ? "morph" : "materialize";
}

function springs({ x, y, width, height, radius, curve }: Geometry) {
  return {
    x: spring(x),
    y: spring(y),
    width: spring(width),
    height: spring(height),
    radius: spring(radius),
    curve: spring(curve),
  };
}

const axes = ["x", "y", "width", "height", "radius", "curve"] as const;
// Caveat: settle subpixel tails within a second even on a wide viewport.
const motion = { omega: 25, zeta: 0.82 };
const gel = { omega: 27, zeta: 0.58 };
export const critical = { omega: 26, zeta: 1 };

// Caveat: a held-still shape relaxes its stretch in ~0.7 s. The decay is
// exponential, so a very fast flick keeps a visible tail a little longer.
const carryDecay = 10;

export class Morph {
  target: Target;
  private box;
  private amount;
  private lift = spring(0);
  private lens = spring(0);
  private carried = { x: 0, y: 0 };
  active = true;
  pressed = false;
  focused = false;
  // While dragged the position follows the pointer 1:1; springs resume
  // on release, carrying the velocity handed in through fling.
  dragging = false;

  constructor(target: Target, present = true) {
    this.target = target;
    this.box = springs(target.geometry);
    this.amount = spring(present ? 1 : 0);
  }

  retarget(next: Target, spacing: number, scroll = false) {
    const from = this.target.geometry;
    const to = next.geometry;
    if (scroll) {
      this.box.x.x += to.x - from.x;
      this.box.y.x += to.y - from.y;
    } else if (!next.options.flow && match(from, to, spacing) === "materialize") {
      this.box = springs(to);
      this.amount = spring(0);
    }
    this.target = next;
    this.active = true;
  }

  fling({ x = 0, y = 0 }: { x?: number; y?: number }) {
    if (this.dragging) this.carried = { x, y };
    else {
      this.box.x.v = x;
      this.box.y.v = y;
    }
  }

  step(dt: number) {
    const held = this.pressed || this.dragging;
    let moving = approach(this.amount, this.active ? 1 : 0, dt, critical);
    moving = approach(this.lift, held ? 1 : this.focused ? 0.4 : 0, dt, gel) || moving;
    moving = approach(this.lens, held ? 1 : 0, dt, gel) || moving;
    for (const axis of axes) {
      if (this.dragging && (axis === "x" || axis === "y")) {
        this.box[axis].x = this.target.geometry[axis];
        this.box[axis].v = 0;
        continue;
      }
      moving = approach(this.box[axis], this.target.geometry[axis], dt, motion) || moving;
    }
    if (this.dragging) {
      const decay = Math.exp(-carryDecay * dt);
      this.carried.x *= decay;
      this.carried.y *= decay;
      if (Math.hypot(this.carried.x, this.carried.y) > 1) moving = true;
      else this.carried = { x: 0, y: 0 };
    }
    return moving;
  }

  read(id: string): Surface {
    const b = this.box;
    const { tint, variant, flow, density, frost } = this.target.options;
    // Caveat: cap the lift of wide panels so a press stays within reach;
    // control-sized glass reaches the full 1.16x lens lift.
    const scale = 1 + this.lift.x * Math.min(0.16, 22 / Math.max(1, b.width.x, b.height.x));
    const v = this.dragging ? this.carried : { x: b.x.v, y: b.y.v };
    const box =
      flow || this.dragging
        ? stretch({ x: b.x.x, y: b.y.x, width: b.width.x, height: b.height.x }, v.x, v.y)
        : { x: b.x.x, y: b.y.x, width: b.width.x, height: b.height.x };
    const width = Math.max(1, box.width * scale),
      height = Math.max(1, box.height * scale);
    return {
      id,
      tint,
      variant,
      density,
      frost,
      width,
      height,
      presence: this.amount.x,
      lens: this.lens.x || undefined,
      x: box.x + (box.width - width) / 2,
      y: box.y + (box.height - height) / 2,
      radius: Math.max(0, Math.min(b.radius.x * scale, width / 2, height / 2)),
      curve: Math.max(0, Math.min(1, b.curve.x)),
    };
  }
}
