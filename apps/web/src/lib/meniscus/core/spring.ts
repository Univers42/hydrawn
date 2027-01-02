export interface Spring {
  x: number;
  v: number;
}
export interface Response {
  omega: number;
  zeta: number;
}
export const spring = (x: number): Spring => ({ x, v: 0 });

/*! MIT · Copyright (c) 2026 Bilal Abdullah Gürşen · liquid-glass 4fe6b2c, engine.ts */
// Caveat: near critical damping the critical solution avoids division by tiny wd.
export function stepSpring(s: Spring, target: number, { omega, zeta }: Response, dt: number) {
  const d = s.x - target;
  if (zeta > 0.9995) {
    const b = s.v + omega * d;
    const e = Math.exp(-omega * dt);
    s.x = target + (d + b * dt) * e;
    s.v = (s.v - omega * b * dt) * e;
  } else {
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    const b = (s.v + zeta * omega * d) / wd;
    const e = Math.exp(-zeta * omega * dt);
    const cos = Math.cos(wd * dt);
    const sin = Math.sin(wd * dt);
    const x = (d * cos + b * sin) * e;
    s.x = target + x;
    s.v = e * wd * (b * cos - d * sin) - zeta * omega * x;
  }
  // Caveat: absolute tolerances keep the tail independent of screen position.
  if (Math.abs(s.x - target) > 0.0005 || Math.abs(s.v) > 0.01) return true;
  s.x = target;
  s.v = 0;
  return false;
}

export function approach(s: Spring, target: number, dt: number, response: Response): boolean {
  if (s.x === target && s.v === 0) return false;
  if (dt === Infinity) {
    Object.assign(s, spring(target));
    return false;
  }
  return stepSpring(s, target, response, dt);
}
