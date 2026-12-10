/**
 * How a peer's cursor gets from where it was drawn to where it was last said to be.
 *
 * Positions arrive when the network delivers them: evenly on a good link, in bursts and
 * gaps on any other. Drawn as they arrive, a cursor stalls and jumps; drawn with a CSS
 * transition restarted on every arrival, it lurches, and it swims across the board whenever
 * the viewer pans, because the transition is on the screen position and the camera moved it.
 *
 * So the cursor is a point in the board's own coordinates that chases its target as a
 * critically damped spring: no overshoot, and its speed never jumps, whatever the rhythm
 * of what arrives. The step is the spring's exact solution, so a long frame — a tab that
 * was hidden — lands where many short ones would have.
 *
 * This smooths *when* a cursor is shown where, not where anything is: the positions are
 * the peers', and turning them into screen positions stays the engine's (`cameraMath`).
 */

export interface Glide {
  /** Where the cursor is drawn. */
  x: number;
  y: number;
  /** How fast it is moving, per millisecond. */
  vx: number;
  vy: number;
  /** Where it was last said to be. */
  tx: number;
  ty: number;
}

/** A cursor first heard of: it is simply there. */
export function startGlide(x: number, y: number): Glide {
  return { x, y, vx: 0, vy: 0, tx: x, ty: y };
}

/** The cursor is somewhere else now, and is to be shown there without travelling. */
export function snapGlide(glide: Glide, x: number, y: number): void {
  glide.x = glide.tx = x;
  glide.y = glide.ty = y;
  glide.vx = glide.vy = 0;
}

/**
 * The least time a cursor takes to catch up: short enough to feel live, long enough to
 * cover the gap between two frames on a link that delivers them unevenly.
 */
export const GLIDE_MIN_MS = 70;

/**
 * The spring's time constant for a room whose cursors are repeated every `interval` ms
 * (`cursorInterval`, 0 when unpaced): about half the gap between two positions, so a
 * cursor moving steadily is still moving when the next one arrives.
 */
export function glideTime(interval: number): number {
  return Math.max(GLIDE_MIN_MS, interval * 0.5);
}

/**
 * Moves `glide` on by `dt` ms toward its target, and says whether it is still travelling.
 * Within `rest` of the target and slower than `rest` per `smooth`, it is put on the target.
 */
export function stepGlide(glide: Glide, dt: number, smooth: number, rest: number): boolean {
  if (!(dt > 0) || !(smooth > 0)) {
    snapGlide(glide, glide.tx, glide.ty);
    return false;
  }
  const omega = 2 / smooth;
  const decay = Math.exp(-omega * dt);

  const cx = glide.x - glide.tx;
  const kx = glide.vx + omega * cx;
  glide.x = glide.tx + (cx + kx * dt) * decay;
  glide.vx = (glide.vx - omega * kx * dt) * decay;

  const cy = glide.y - glide.ty;
  const ky = glide.vy + omega * cy;
  glide.y = glide.ty + (cy + ky * dt) * decay;
  glide.vy = (glide.vy - omega * ky * dt) * decay;

  const away = Math.hypot(glide.x - glide.tx, glide.y - glide.ty);
  const speed = Math.hypot(glide.vx, glide.vy) * smooth;
  if (away < rest && speed < rest) {
    snapGlide(glide, glide.tx, glide.ty);
    return false;
  }
  return true;
}
