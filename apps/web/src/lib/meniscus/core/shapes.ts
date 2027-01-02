export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type Shape =
  | { kind: "capsule" }
  | { kind: "rect"; radius: number }
  | { kind: "concentric"; parent: number | undefined; padding: number; fallback: number };

export const capsule: Shape = { kind: "capsule" };
export const rect = (radius: number): Shape => ({ kind: "rect", radius });
export const concentric = (parent: number | undefined, padding: number, fallback = 12): Shape => ({
  kind: "concentric",
  parent,
  padding,
  fallback,
});

export interface Geometry extends Box {
  radius: number;
  curve: number;
}

export function resolve(box: Box, shape: Shape = capsule): Geometry {
  const limit = Math.min(box.width, box.height) / 2;
  const desired =
    shape.kind === "capsule"
      ? limit
      : shape.kind === "rect"
        ? shape.radius
        : shape.parent === undefined
          ? shape.fallback
          : shape.parent - shape.padding;
  const radius = Math.max(0, Math.min(limit, desired));
  return { ...box, radius, curve: shape.kind === "capsule" ? 0 : 1 };
}

export function bounds(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  const width = Math.max(...boxes.map((b) => b.x + b.width)) - x;
  const height = Math.max(...boxes.map((b) => b.y + b.height)) - y;
  return { x, y, width, height };
}

export function gap(a: Box, b: Box): number {
  return Math.hypot(
    Math.max(a.x - b.x - b.width, b.x - a.x - a.width, 0),
    Math.max(a.y - b.y - b.height, b.y - a.y - a.height, 0),
  );
}
