/**
 * How well one colour is read on another: the WCAG 2 ratio, from 1 to 21. The board's
 * tokens are held to it (`contrast.test.ts`), and a letter on a swatch is inked by it.
 */
export type Rgba = readonly [red: number, green: number, blue: number, alpha: number];

/** `#rrggbb` or `rgba(r, g, b, a)`; it throws on any other way to write a colour. */
export function parseColor(text: string): Rgba {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text.trim());
  if (hex) {
    const [red = 0, green = 0, blue = 0] = hex.slice(1).map((pair) => Number.parseInt(pair, 16));
    return [red, green, blue, 1];
  }
  const parts = /^rgba?\(([^)]+)\)$/.exec(text.trim())?.[1]?.split(",").map(Number);
  if (!parts || parts.length < 3 || parts.some(Number.isNaN)) throw new Error(`no colour: ${text}`);
  const [red = 0, green = 0, blue = 0, alpha = 1] = parts;
  return [red, green, blue, alpha];
}

/** `top` painted over an opaque `ground`. */
export function over(top: Rgba, ground: Rgba): Rgba {
  const mix = (at: 0 | 1 | 2): number => top[at] * top[3] + ground[at] * (1 - top[3]);
  return [mix(0), mix(1), mix(2), 1];
}

/** WCAG 2.2's relative luminance. */
function luminance([red, green, blue]: Rgba): number {
  const linear = (value: number): number => {
    const part = value / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue);
}

export function contrast(one: Rgba, other: Rgba): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [
    number,
    number,
  ];
  return (light + 0.05) / (dark + 0.05);
}

/** Black or white, whichever is read on `ground`: one of the two always reaches 4.5. */
export function readableOn(ground: string): "#000000" | "#ffffff" {
  try {
    const under = over(parseColor(ground), [255, 255, 255, 1]);
    return contrast([0, 0, 0, 1], under) >= contrast([255, 255, 255, 1], under)
      ? "#000000"
      : "#ffffff";
  } catch {
    // Transparent, or a colour written in words: black, as every one of them was.
    return "#000000";
  }
}
