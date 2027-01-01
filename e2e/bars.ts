import type { Page } from "@playwright/test";
import type { SceneElement } from "./board.ts";

/**
 * What of the drawing lies under a bar or the panel, as the fits that keep clear of them are
 * held to: `id is under bar`, one line each.
 */
export function underTheBars(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const engine = window.__drawEngine!;
    const { x, y, scale } = engine.camera;
    const canvas = document.querySelector("canvas")!.getBoundingClientRect();
    const { elements } = JSON.parse(engine.exportJson()) as {
      elements: SceneElement[];
    };
    const bars = [
              ...document.querySelectorAll(
                '[data-viewport-ui], .draw-header button, [aria-label="Hydrawn on GitHub"]',
              ),
            ].map((bar) => [
              bar.getAttribute("aria-label") ?? bar.className,
              bar.getBoundingClientRect(),
            ] as const); // prettier-ignore
    return elements.flatMap((element) => {
      const spots = element.points ?? [[0, 0], [element.width, element.height]]; // prettier-ignore
      const at = (axis: 0 | 1, side: "min" | "max") =>
        (axis === 0 ? canvas.left + x : canvas.top + y) +
        (element[axis === 0 ? "x" : "y"] + Math[side](...spots.map((spot) => spot[axis]!))) * scale;
      return bars
        .filter(
          ([, bar]) =>
            at(0, "max") > bar.left &&
            at(0, "min") < bar.right &&
            at(1, "max") > bar.top &&
            at(1, "min") < bar.bottom,
        )
        .map(([bar]) => `${element.id} is under ${bar}`);
    });
  });
}
