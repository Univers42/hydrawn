import type { Geometry } from "./shapes.ts";
import type { ContainerOptions, Frame } from "./types.ts";

export function preferences(refresh: () => void, signal: AbortSignal) {
  const watch = (query: string) => {
    const condition = matchMedia(query);
    condition.addEventListener("change", refresh, { signal });
    return condition;
  };
  const motion = watch("(prefers-reduced-motion: reduce)");
  const transparency = watch("(prefers-reduced-transparency: reduce)");
  const contrast = watch("(prefers-contrast: more)");
  const forced = watch("(forced-colors: active)");
  return (options: ContainerOptions) => {
    const solid = options.increasedContrast || contrast.matches || forced.matches;
    const frost = options.reducedTransparency || transparency.matches;
    const ground: Frame["ground"] = solid ? "solid" : frost ? "frost" : "glass";
    return { snap: options.reducedMotion || motion.matches, ground };
  };
}

// One channel of a computed colour, 0..255 as CSS prints it, as linear light.
function linear(channel: string) {
  const c = Number(channel) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

// Caveat: computed opaque CSS colors tell us nothing about pixels in an
// image or a video. Hosts can supply their own linear luminance in that case.
function background(box: Geometry, host: HTMLElement): number | undefined {
  const stack = document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  for (const element of stack) {
    if (host.contains(element) || element.closest("[data-meniscus-host]")) continue;
    const style = getComputedStyle(element);
    if (style.backgroundImage !== "none") return undefined;
    const rgb = style.backgroundColor.match(/^rgb\((\d+), (\d+), (\d+)\)$/);
    if (!rgb) continue;
    const [, r, g, b] = rgb;
    // A colour that matched has its three channels; the types cannot say so.
    if (r === undefined || g === undefined || b === undefined) continue;
    return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  }
  return undefined;
}

// Caveat: use the shorter side to distinguish controls from panels. The
// crossover is the point where black and white give similar contrast.
export function setTone(host: HTMLElement, box: Geometry, ground: Frame["ground"], hint?: number) {
  const small = Math.min(box.width, box.height) <= 72;
  const luminance = small ? (hint ?? background(box, host)) : undefined;
  if (ground !== "glass") host.dataset.meniscusTone = "dark";
  else if (luminance === undefined) delete host.dataset.meniscusTone;
  else host.dataset.meniscusTone = luminance > 0.18 ? "dark" : "light";
}
