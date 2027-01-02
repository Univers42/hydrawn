import type { Geometry } from "./shapes.ts";

/*! MIT · Copyright (c) 2026 Amir Abushanab · liquid-glass-js c8775f6, group-map.ts */
export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

/*! MIT · Copyright (c) 2026 Kelvin Zhang · glisse 91ea5e9, internal/lens.ts */
// A fourth-power corner has zero curvature at the join with the straight edge.
// Caveat: gradient normalization estimates Euclidean distance close to the rim.
function corner(x: number, y: number, radius: number): number {
  const x2 = x * x,
    y2 = y * y;
  const level = Math.sqrt(Math.sqrt(x2 * x2 + y2 * y2));
  const slope = Math.sqrt(x2 ** 3 + y2 ** 3) / level ** 3;
  return (level - radius) / (1 - (1 - slope) * Math.min(1, level / radius));
}

export function distance(s: Geometry, x: number, y: number): number {
  const dx = Math.abs(x - s.x - s.width / 2) - s.width / 2 + s.radius;
  const dy = Math.abs(y - s.y - s.height / 2) - s.height / 2 + s.radius;
  if (dx <= 0 || dy <= 0) return Math.max(dx, dy) - s.radius;
  const arc = Math.sqrt(dx * dx + dy * dy) - s.radius;
  return s.curve && s.radius ? arc + s.curve * (corner(dx, dy, s.radius) - arc) : arc;
}

// Caveat: estimate submersion along the short axis. A swallowed shape must
// stop inflating its host before the two silhouettes become coincident.
function exposure(a: Geometry, b: Geometry): number {
  const [small, large] = a.width * a.height <= b.width * b.height ? [a, b] : [b, a];
  const depth = -distance(large, small.x + small.width / 2, small.y + small.height / 2);
  const size = Math.max(1, Math.min(small.width, small.height));
  const t = Math.max(0, Math.min(1, 0.5 + depth / size));
  return 1 - t * t * (3 - 2 * t);
}

// Convexity makes the four corners a conservative containment proof.
// A submerged child has no rim or material of its own until it emerges.
function inside(s: Geometry, host: Geometry) {
  if (s.width * s.height >= host.width * host.height) return false;
  const right = s.x + s.width,
    bottom = s.y + s.height;
  return (
    distance(host, s.x, s.y) <= 0 &&
    distance(host, right, s.y) <= 0 &&
    distance(host, s.x, bottom) <= 0 &&
    distance(host, right, bottom) <= 0
  );
}

export interface FieldSample {
  nearest: number;
  distance: number;
}

export function field(shapes: readonly Geometry[], spacing: number) {
  // At equal distances the quadratic min subtracts k/4. The midpoint
  // is gap/2 outside each surface, hence k = 2 * spacing.
  // One list in three columns: the shapes that are not inside another, the
  // index each was given, and how far each blends into those before it.
  const visible: number[] = [];
  const bodies: Geometry[] = [];
  shapes.forEach((shape, i) => {
    if (shapes.some((host) => inside(shape, host))) return;
    visible.push(i);
    bodies.push(shape);
  });
  const blend = bodies.map(
    (a, i) =>
      2 * spacing * bodies.slice(0, i).reduce((gate, b) => Math.min(gate, exposure(a, b)), 1),
  );
  return (x: number, y: number, out?: FieldSample): number => {
    let d = Infinity,
      closest = Infinity,
      nearest = 0;
    // `i` is under the length the three columns share, so each has a row there.
    for (let i = 0; i < visible.length; i++) {
      const current = distance(bodies[i]!, x, y);
      d = i ? smin(d, current, blend[i]!) : current;
      if (current < closest) {
        closest = current;
        nearest = visible[i]!;
      }
    }
    if (out) {
      out.nearest = nearest;
      out.distance = d;
    }
    return d;
  };
}

// Caveat: a centered half-pixel stencil smooths sharp cusps at a pinch.
export function normal(sample: ReturnType<typeof field>, x: number, y: number, h = 0.5) {
  const dx = sample(x + h, y) - sample(x - h, y);
  const dy = sample(x, y + h) - sample(x, y - h);
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}
