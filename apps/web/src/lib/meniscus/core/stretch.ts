import type { Box } from "./shapes.ts";

// Caveat: 4000 px/s maps to the 0.3 cap, tuned for flicks across a phone
// width. Slower drags barely stretch; faster ones cannot exceed the cap.
const speedCap = 4000;
const amountCap = 0.3;
// Caveat: 0.45 squash keeps the area roughly constant but is not a true
// volume preservation; extreme aspect ratios can look thinner than glass.
const squash = 0.45;

// Elongate a rendered box along its velocity and squash the other axis,
// keeping the centre fixed so the shape settles back without drifting.
export function stretch(box: Box, vx: number, vy: number): Box {
  const speed = Math.hypot(vx, vy);
  const amount = Math.min(amountCap, speed / speedCap);
  if (!amount) return box;
  const ux = Math.abs(vx) / speed,
    uy = Math.abs(vy) / speed;
  const width = box.width * (1 + amount * (ux - squash * uy));
  const height = box.height * (1 + amount * (uy - squash * ux));
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}
