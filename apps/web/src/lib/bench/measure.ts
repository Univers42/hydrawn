/**
 * The arithmetic of the `/bench` page: frames into the few numbers a person can compare
 * between two devices. Pure, so it is tested; the page only runs the board and reads it.
 */

/** The value below which `share` of `values` fall. 0 for no values. */
export function quantile(values: readonly number[], share: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((one, other) => one - other);
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))]!;
}

export interface Pace {
  frames: number;
  /** Frames a second, from the median time between two. */
  perSecond: number;
  /** The median and the 95th percentile of the time between two frames, in ms. */
  medianMs: number;
  p95Ms: number;
  /** The longest the page went without a frame, in ms. */
  longestMs: number;
}

/** What a run of frame times (the page's clock, in ms) says about how the page kept up. */
export function pace(times: readonly number[]): Pace {
  const gaps = times.slice(1).map((time, index) => time - times[index]!);
  const medianMs = quantile(gaps, 0.5);
  return {
    frames: times.length,
    perSecond: medianMs > 0 ? 1000 / medianMs : 0,
    medianMs,
    p95Ms: quantile(gaps, 0.95),
    longestMs: gaps.reduce((longest, gap) => Math.max(longest, gap), 0),
  };
}

/** A number as the page writes it: one decimal under ten, none above. */
export function shown(value: number): string {
  return value < 10 ? value.toFixed(1) : String(Math.round(value));
}

/** A grid of plain shapes, forty across: a board zoomed all the way out. */
export function shapes(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `shape-${index}`,
    type: index % 3 === 0 ? "ellipse" : "rectangle",
    x: (index % 40) * 150,
    y: Math.floor(index / 40) * 110,
    width: 120,
    height: 80,
    angle: 0,
    strokeColor: "#1e1e1e",
    backgroundColor: index % 2 === 0 ? "#a5d8ff" : "transparent",
    fillStyle: index % 4 === 0 ? "hachure" : "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    opacity: 100,
    roundness: null,
    seed: index + 1,
    groupIds: [],
    version: 1,
    versionNonce: 1,
    updated: 0,
    isDeleted: false,
  }));
}
