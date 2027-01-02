/*! MIT · Copyright (c) 2026 Kelvin Zhang · glisse 91ea5e9, internal/refraction.ts */
// Caveat: 128 samples assume a squircle bezel with refractive index 1.5.
function profile(bezel: number, thickness: number): { samples: Float32Array; maximum: number } {
  const samples = new Float32Array(128);
  let maximum = 0;
  for (let i = 0; i < samples.length; i++) {
    const t = Math.max(0.001, i / (samples.length - 1));
    const surface = (1 - (1 - t) ** 4) ** 0.25;
    const incident = Math.atan((1 - t) ** 3 / surface ** 3);
    const refracted = Math.asin(Math.sin(incident) / 1.5);
    samples[i] = Math.tan(incident - refracted) * (thickness + surface * bezel);
    maximum = Math.max(maximum, samples[i]!);
  }
  return { samples, maximum };
}

// Caveat: keep the profile relative to bezel width so different thicknesses
// share one table, even when a shape changes size on every frame.
const { samples, maximum } = profile(1, 1.8);

export function bend(depth: number): number {
  if (depth >= 1) return 0;
  // A depth under 1 lands under the last sample, so `index + 1` is in the table.
  const p = Math.max(0, depth) * (samples.length - 1);
  const index = Math.floor(p);
  return (samples[index]! + (samples[index + 1]! - samples[index]!) * (p - index)) / maximum;
}
